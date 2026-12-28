# -*- coding: utf-8 -*-
"""The scene plan of a long run, computed by the real scheduler, against the standing rules.

    python Tools/check_schedule.py                        # the genre presets: 12 h of silence, 6 h of music each
    python Tools/check_schedule.py Club,Ambient 24        # presets, hours of silence (music: half of it)
    python Tools/check_schedule.py --quick                # 6 h + 6 h (release_check's step "schedule")
    python Tools/check_schedule.py --audio song.wav Club  # this 16-bit WAV as the music, looped
    python Tools/check_schedule.py --audio song.wav --cues song.cues.tsv Club   # ... steered by its score cues
    python Tools/check_schedule.py --tsv plan.tsv         # check a plan written before
    python Tools/check_schedule.py --evening SpaceAmbient # ... and print the ships' chapters: time, ship, chapter, scenes

Kaleidoscope.exe --schedule (Source/ScheduleSim.h) runs SceneScheduler on a virtual clock -- the conditioner, the
scheduler's tick and its combine half, the labs' walk decision, no window -- and writes every change with its
reason.  The music is Tools/make_structure_wav.py's track (groove, build-up, vacuum, drop, three times; 128 BPM),
which makes drops, sections and phrases; silence runs on the solo times alone.  The rules checked:

  entries  the solo ranges the app read are the preset's (minTimeSolo/maxTimeSolo, absent: 20..90 s), and so are
           the transitions' minFade and the preset's timeSceneFadeMin and labShare
  solo     every planned solo is a roll of its entry: solo_planned x timing (1 for a walking lab) within
           minTimeSolo..maxTimeSolo -- the taste is neutral in this run; the scenes of the long route, which stand at
           least their share of the half hour, are left out
  stay     a change by the timer came after the planned solo, and at most the downbeat wait later (2.5 s; 33 beats
           when the phrase held it); a drop cut not before 2 s on screen, a section or harmonic cut not before 4 s
           (20 s in a calm preset)
  labs     never two walking labs in a row from a roll, in a preset with a lab share
  share    the labs' share of the screen time (solo and fade out, as the lab clock books it) within 3 points of
           labShare, in runs of 6 hours or more
  floor    every natural fade (timer; a musical trigger in a calm preset) at least max(timeSceneFadeMin, the
           transition's minFade); a calm preset never cuts (no "music" or "drop" change) and no fade there ends
           sooner than timeSceneFadeMin
  soft     (in floor) a change into a calmer section (score cues: a break, an outro, less energy) fades over at least
           eight beats
  voyage   a space journey (Source/VoyagePlanner.h) follows its route: three to five scenes in the order of the
           stages -- of its chapter's places, where the ships have stories --, never a file twice, all but one (of
           five: two) showing its ship; only a drop skips scenes, and only those before the leap (the chapter's turning
           point); six other scenes at least between two journeys, and no ship again within the next four (two, where
           each journey is a chapter)
  story    where the ships have stories (a chapter in the journey's line): every ship tells her chapters in order,
           from where the plan's line "stories" says she stood, and one she did not get to the turning point of again;
           none is passed over but those the preset has no scenes for; five stories at most run side by side; a ship
           that came home begins again only after others have come home; two ships meet only while both are on their
           way, in a scene that shows the two, and four journeys at least lie between two meetings; and no scene of a
           chapter was on within the last forty (the labs, which the no-repeat memory leaves out, do not count)
  route    the long route of one freighter (the journeys' line with the chapter "route"): twelve to eighteen scenes, never
           a file twice, at least eight of her own ten and those in their order, the leap among them; only a drop
           skips scenes, and only to a leap at most three ahead; four hours of show between two (KALEIDO_LONG_ROUTE)
  labtrip  one photo through several labs (Source/LabJourney.h, the plan's line "labtrip"): three to five labs, all of
           which can hand a photo on, never one twice, never two of a kind in a row; the show follows them; each but the
           last hands over when the photo stands whole (reason "whole"), after 60 % of its visit at the earliest and 40 s
           after it at the latest, or is left by hand; five other scenes at least between two journeys; and in runs of
           6 hours or more a preset that can have them does, for no more of its visits to labs than the share it asks for
           (labJourneys, absent 0: none), chance reckoned in: four standard deviations of so many throws
  fxfloor  the same for the overlay (combine) fades of a calm preset: a natural one at least timeSceneFadeMin, a
           musical trigger only after 20 s and as a natural change, never a cut

Exit code 1 on any violation.  Each run's TSV stays in .screen/schedule/ for a look.
"""
import collections
import io
import math
import os
import re
import subprocess
import sys
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "Tools"))
import ship_stories                                             # noqa: E402 (the chapters' table)
EXE = os.path.join(ROOT, "Release", "Kaleidoscope.exe")
QT_BIN = os.environ.get("QTDIR", r"C:\Qt\6.11.1\msvc2022_64") + r"\bin"   # QTDIR: the CI runner's Qt
OUTDIR = os.path.join(ROOT, ".screen", "schedule")
GENRES = ("Ambient", "Downtempo", "SpaceAmbient", "Cinematic", "Club", "Electronic", "Psytrance", "Psychedelic",
          "Noir", "Kaleidoscopes", "Allround")
STRUCTURE = os.path.join(ROOT, ".screen", "structure128.wav")


def schedule(preset, audio, hours, out, cues=None):
    """Kaleidoscope.exe --schedule (with the WAV's score cues, if given); returns its summary line."""
    env = dict(os.environ)
    env["PATH"] = QT_BIN + os.pathsep + env.get("PATH", "")
    extra = ["--cues", cues] if cues and audio != "silence" else []
    p = subprocess.run([EXE, "--schedule", preset, audio, "%g" % hours, out] + extra, cwd=os.path.dirname(EXE), env=env,
                       capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=3600)
    if p.returncode != 0:
        raise RuntimeError("--schedule %s %s: rc %d\n%s" % (preset, audio, p.returncode, p.stderr[-800:]))
    return p.stdout.strip().splitlines()[-1]


def read_plan(path):
    """The head (preset, entries, transitions) and the rows of a plan."""
    head, entries, trans, rows = {}, [], {}, []
    cols = None
    for line in io.open(path, encoding="utf-8"):
        v = line.rstrip("\n").split("\t")
        if v[0] == "# schedule":
            head = dict(x.split("=", 1) for x in v[1:])
        elif v[0] == "# entry":
            entries.append({"file": v[2], "min": int(v[3]), "max": int(v[4]), "lab": v[5] == "1",
                            "interest": int(v[6]), "voyage": v[7] if len(v) > 7 else "-",
                            "kind": v[8] if len(v) > 8 else "-", "route": v[9] if len(v) > 9 else "-"})
        elif v[0] == "# transition":
            trans[v[2]] = float(v[3])
        elif v[0] == "kind":
            cols = v
        elif cols:
            rows.append(dict(zip(cols, v)))
    return head, entries, trans, rows


def xml_entries(preset_file):
    """The preset's own numbers, read as Configuration reads them (Source/Configuration.cpp)."""
    root = ET.parse(os.path.join(ROOT, "Presets", preset_file)).getroot()
    scenes = []
    for el in root.iter("TextureShader"):
        lo = int(el.get("minTimeSolo", "0") or 0) or 20
        hi = int(el.get("maxTimeSolo", "0") or 0)
        if hi <= lo:
            hi = 90 if lo == 20 else lo + 1
        scenes.append((re.split(r"[\\/]", el.get("file", ""))[-1], lo, hi))
    fades = {}
    for el in root.iter("TransitionShader"):
        fades[re.split(r"[\\/]", el.get("file", ""))[-1]] = float(el.get("minFade", "0") or 0)
    return (scenes, fades, float(root.get("timeSceneFadeMin", "0") or 0), float(root.get("labShare", "0") or 0))


STAGES = ship_stories.STAGES[:4]                             # of a journey that stands alone
CHAPTERS = {c[0]: i for i, c in enumerate(ship_stories.CHAPTERS)}
STORY_REPEAT = 40                                            # SceneScheduler::StoryRepeatSpan


def in_order(files, places, can):
    """Whether files can stand in a chapter's places in this order: each in one that can(file, place) lets it."""
    if not files:
        return True
    return any(can(files[0], p) and in_order(files[1:], places[i + 1:], can) for i, p in enumerate(places))


def check_long(at, r, files, own, journeys, gap, bad):
    """The rule "route" (see above) against one long route: its row, its files, her own scenes {file: place}."""
    places = [own[f] for f in files if own.get(f)]
    if not 12 <= len(files) <= 18 or len(set(files)) < len(files):
        bad["route"].append("%s: %d scenes, %d files" % (at, len(files), len(set(files))))
    if len(places) < 8 or places != sorted(places) or 5 not in places:
        bad["route"].append("%s: her own scenes come as %s" % (at, places))
    last = [j for j in journeys if j["chapter"] == "route"]
    if last and float(r["start"]) - last[-1]["end"] < gap:
        bad["route"].append("%s: only %.1f h after the last one" % (at, (float(r["start"]) - last[-1]["end"]) / 3600))


def long_rows(rows):
    """The ids of the rows whose scene stood on the long route: those that left one of its scenes."""
    ids, files = set(), []
    for r in rows:
        if r["kind"] == "voyage":
            files = r["scene"].split(": ", 1)[1].split(" > ") if r.get("next") == "route" else []  # (no stories: no chapter)
        elif r["scene"] in files:
            ids.add(id(r))
        elif r["next"] not in files:
            files = []
    return ids


def check_voyages(entries, rows, bad):
    """The rules "voyage" and "story" (see above) against a plan's rows; returns the journeys, each a dictionary:
    start (s), ship, chapter (empty: it stands alone), met, files, seen (those that came on screen), drop (one took it
    to its turning point), told (that scene came on)."""
    shows = collections.defaultdict(set)                     # (file, ship) -> stages; a meeting: (file, "A+B")
    for e in entries:
        for stage, ship in ship_stories.parts(e["voyage"]):
            shows[e["file"], ship].add(stage)
    stage_of = {k: {STAGES.index(x) for x in v if x in STAGES} for k, v in shows.items()}
    long_own, long_leaps = {}, set()                         # the long route's own scenes, and those that are a leap
    for e in entries:
        stage = e["route"].split(":")[0].split("@")[0]
        if stage.isdigit():
            long_own[e["file"]] = int(stage)
        if stage in ("5", "jump"):
            long_leaps.add(e["file"])
    fleet = ship_stories.fleet_of([(e["file"], e["voyage"]) for e in entries])
    running = min(max(len(fleet) // 2, 2), ship_stories.MAX_RUNNING)
    between, rest = min(ship_stories.BETWEEN, running - 1), max((len(fleet) - running) // 2, 1)
    labs = {e["file"] for e in entries if e["lab"]}
    shown = []                                               # the scenes that came on, without the labs
    rows = [r for r in rows if r["kind"] in ("scene", "voyage", "stories")]
    journeys, since = [], None
    stands, homes, home_at = {}, 0, {}                       # per ship: the next chapter; stories ended, and when hers
    fresh = False                                            # no chapter told yet since the stories' stand was written
    for r in [r for r in rows if r["kind"] == "stories"]:
        fresh = True
        rows.remove(r)
        stands = {s.split(":")[0]: CHAPTERS.get(s.split(":")[1], len(CHAPTERS)) for s in r["scene"].split("|") if s}
    k = 0
    while k < len(rows):
        r = rows[k]
        k += 1
        if r["kind"] == "scene":
            since = None if since is None else since + 1
            if r["next"] not in labs:
                shown.append(r["next"])
            continue
        ship, files = r["scene"].split(": ", 1)
        files = files.split(" > ")
        chapter = r["next"] if r.get("next") in CHAPTERS else ""
        met = r["why"] if chapter and r.get("why", "-") not in ("-", "") else ""
        at = "%s at %.0f s" % (r["scene"], float(r["start"]))
        if r.get("next") == "route":
            check_long(at, r, files, long_own, journeys, 3600 * float(os.environ.get("KALEIDO_LONG_ROUTE", "4")), bad)
            journey = {"start": float(r["start"]), "end": float(r["start"]), "ship": ship, "chapter": "route", "met": "",
                       "files": files, "seen": files[:1], "drop": False, "told": True}
            journeys.append(journey)
            pos = 0
            while pos < len(files) - 1 and k < len(rows):
                r = rows[k]
                k += 1
                if r["next"] not in labs:
                    shown.append(r["next"])
                if r["next"] == files[pos + 1]:
                    pos += 1
                elif r["next"] in files[pos + 1:pos + 4] and r["next"] in long_leaps:
                    pos = files.index(r["next"])             # a drop: to a leap that is near
                    journey["drop"] = True
                else:
                    bad["route"].append("%s: left its route for %s (%s, %s)" % (at, r["next"], r["why"], r["how"]))
                    break
                journey["seen"].append(files[pos])
                journey["end"] = float(r["start"])
            since = 0
            continue
        pair = {"+".join(p) for p in ((ship, met), (met, ship))} if met else set()
        meets = [f for f in files if any("meet" in shows.get((f, p), ()) for p in pair)]
        own = [bool(shows.get((f, ship))) or f in meets for f in files]
        if not 3 <= len(files) <= 5 or len(set(files)) < len(files):
            bad["voyage"].append("%s: %d scenes, %d files" % (at, len(files), len(set(files))))
        if own.count(False) > (2 if len(files) == 5 else 1):
            bad["voyage"].append("%s: %d scenes without the ship" % (at, own.count(False)))
        if chapter:
            name, turn, places = ship_stories.CHAPTERS[CHAPTERS[chapter]]

            def can(f, place):
                """Whether a file can stand in a place of the chapter; a meeting is a scene under way."""
                stage, who, _ = place
                return (stage == "way" and f in meets or who != "*" and stage in shows.get((f, ship), ())
                        or who != "" and stage in shows.get((f, "*"), ()))
            if not in_order(files, places, can):
                bad["voyage"].append("%s: not the order of the chapter %s" % (at, name))
            turns = [i for i, f in enumerate(files) if turn in shows.get((f, ship), ()) or turn == "way" and f in meets]
        else:
            low = 0                                          # the lowest stage each scene can stand for, in order
            for f in files:
                can = [s for s in stage_of.get((f, ship), set()) | stage_of.get((f, "*"), set()) if s >= low]
                if not can:
                    bad["voyage"].append("%s: %s is out of order" % (at, f))
                    break
                low = min(can)
            # The leap, or without one the strange place itself -- also one that shows no ship of its own ("far:*"), which
            # VoyagePlanner::setOut() goes to as well.
            turns = [i for i, f in enumerate(files) if any(s >= 2 for s in stage_of.get((f, ship), set()))
                     or stage_of.get((f, "*"), set()) & {STAGES.index("jump"), STAGES.index("far")}]
        if since is not None and since - 1 < 6:              # the row that brought this journey's first scene in
            bad["voyage"].append("%s: only %d scenes after the last journey" % (at, since - 1))
        last = [j["ship"] for j in journeys[-(between if chapter else 4):]]
        if ship in last:
            bad["voyage"].append("%s: the ship travelled within the last %d journeys" % (at, len(last)))
        if k > 1 and rows[k - 2]["kind"] == "scene" and rows[k - 2]["next"] != files[0]:
            bad["voyage"].append("%s: began on %s" % (at, rows[k - 2]["next"]))
        journey = {"start": float(r["start"]), "ship": ship, "chapter": chapter, "met": met, "files": files,
                   "seen": files[:1], "drop": False, "told": 0 in turns}
        journeys.append(journey)
        pos = 0
        begun = len(shown) - 1                               # where the first scene stands in the list
        while pos < len(files) - 1 and k < len(rows):
            r = rows[k]
            k += 1
            if r["next"] not in labs:
                shown.append(r["next"])
            if r["next"] == files[pos + 1]:
                pos += 1
            elif r["next"] in files[pos + 1:] and r["why"] in ("drop", "music", "music-calm", "timer"):
                pos = files.index(r["next"])                 # a drop: to the leap
                journey["drop"] = True
                if pos not in turns:
                    bad["voyage"].append("%s: a drop skipped to %s" % (at, r["next"]))
            else:
                bad["voyage"].append("%s: left its route for %s (%s, %s)" % (at, r["next"], r["why"], r["how"]))
                break
            journey["seen"].append(files[pos])
            journey["told"] = journey["told"] or bool(turns) and pos >= turns[0]
        since = 0
        if not chapter:
            if fleet and os.environ.get("KALEIDO_SHIP_STORIES") != "0":
                bad["story"].append("%s: tells no chapter, and %d ships have a story" % (at, len(fleet)))
            continue

        # The ship's story: this is the chapter she had come to, or the next one the preset has scenes for.
        # The plan writes that stand down once the first of them is under way: one whose turning point is its very first
        # scene counts as told there already.
        if fresh and 0 in turns and stands.get(ship) == CHAPTERS[chapter] + 1:
            stands[ship] = CHAPTERS[chapter]
        fresh = False
        was = stands.get(ship, 0)
        if was >= len(CHAPTERS):                             # she had come home
            if homes - home_at.get(ship, 0) < rest:
                bad["story"].append("%s: only %d ships came home since she did, %d expected" % (
                    at, homes - home_at.get(ship, 0), rest))
            was = 0
        due = [c for c in range(was, len(CHAPTERS)) if c in fleet.get(ship, ())]
        if not due or CHAPTERS[chapter] != due[0]:
            bad["story"].append("%s: tells %s, her story stood at %s" % (at, chapter, ship_stories.CHAPTERS[was][0]))
        if met:
            if not meets:
                bad["story"].append("%s: no scene shows her with %s" % (at, met))
            if not 1 <= stands.get(met, 0) < len(CHAPTERS) or stands[met] == CHAPTERS["repair"]:
                bad["story"].append("%s: met %s, who is not on her way" % (at, met))
            if any(j["met"] for j in journeys[-1 - ship_stories.MEET_REST:-1]):
                bad["story"].append("%s: a meeting within the last %d journeys" % (at, ship_stories.MEET_REST))
        if journey["told"]:
            stands[ship] = CHAPTERS[chapter] + 1
            if not [c for c in range(stands[ship], len(CHAPTERS)) if c in fleet.get(ship, ())]:
                stands[ship] = len(CHAPTERS)                 # the last one this preset can tell
                homes += 1
                home_at[ship] = homes
        side = sum(1 for c in stands.values() if 0 < c < len(CHAPTERS))
        if side > running:
            bad["story"].append("%s: %d stories run side by side, %d allowed" % (at, side, running))
        for i, f in enumerate(shown[begun:begun + len(journey["seen"])]):
            if f in labs:
                continue
            before = [n for n in range(begun + i) if shown[n] == f]
            if before and begun + i - before[-1] - 1 < STORY_REPEAT:
                bad["story"].append("%s: %s was on %d scenes ago" % (at, f, begun + i - before[-1] - 1))
    return journeys


def lab_journeys(preset_file):
    """How many of the visits to a lab the preset wants to become a journey, 0..1 (its attribute labJourneys)."""
    return float(ET.parse(os.path.join(ROOT, "Presets", preset_file)).getroot().get("labJourneys", "0"))


def check_labtrips(entries, scene_rows, trip_rows, hours, bad, share=0.0):
    """The rule "labtrip" (see above); returns the journeys, each {start, files, rows}: rows are the scene changes that
    left its labs -- they have solos of their own.  share: how many of the visits to a lab may become a journey."""
    kind = {e["file"]: e["kind"] for e in entries if e["kind"] != "-"}
    trips, ended = [], None
    for r in trip_rows:
        files, stays = r["scene"].split(" > "), [float(x) for x in r["next"].split("|") if x]
        at = "%s at %.0f s" % (r["scene"], float(r["start"]))
        if not 3 <= len(files) <= 5 or len(set(files)) < len(files) or len(stays) != len(files):
            bad["labtrip"].append("%s: %d labs, %d files" % (at, len(files), len(set(files))))
        for f in files:
            if f not in kind:
                bad["labtrip"].append("%s: %s cannot hand a photo on" % (at, f))
        for a, b in zip(files, files[1:]):
            if kind.get(a) == kind.get(b):
                bad["labtrip"].append("%s: %s and %s are both %s" % (at, a, b, kind.get(a)))
        k = next((i for i, s in enumerate(scene_rows) if float(s["start"]) >= float(r["start"]) - 0.1), None)
        if k is None:
            break                                            # the run ended with it
        if ended is not None and k - ended < 5:
            bad["labtrip"].append("%s: only %d scenes after the last journey" % (at, k - ended))
        trip = {"start": float(r["start"]), "files": files, "rows": []}
        trips.append(trip)
        for i, f in enumerate(files):
            if k + i >= len(scene_rows):
                break
            s = scene_rows[k + i]
            solo, planned = float(s["solo"]), float(s["solo_planned"])
            trip["rows"].append(s)
            if s["scene"] != f or abs(planned - stays[i]) > 0.1:
                bad["labtrip"].append("%s: %s for %.1f s where %s for %.1f s was due" % (at, s["scene"], planned, f,
                                                                                         stays[i]))
                break
            if i + 1 == len(files):
                break
            if s["next"] != files[i + 1] or s["why"] not in ("whole", "manual", "guard"):
                bad["labtrip"].append("%s: %s left for %s (%s)" % (at, f, s["next"], s["why"]))
                break
            if s["why"] == "whole" and not 0.6 * planned < solo < planned + 40.0:
                bad["labtrip"].append("%s: %s handed over after %.1f s of %.1f s" % (at, f, solo, planned))
        ended = k + len(trip["rows"]) - 1
    if hours >= 6 and len(set(kind.values())) >= 3 and os.environ.get("KALEIDO_LAB_JOURNEYS") is None:
        labs = {e["file"] for e in entries if e["lab"]} | set(kind)
        inside = {id(s) for t in trips for s in t["rows"]}
        visits = len(trips) + sum(1 for s in scene_rows if s["scene"] in labs and id(s) not in inside)
        # Every visit throws for itself: seventeen visits may well bring nine journeys, seventy may not bring thirty-five.
        most = share * visits + 4.0 * (share * (1.0 - share) * visits) ** 0.5
        if (share > 0.0 and not trips) or len(trips) > most:
            bad["labtrip"].append("%d journeys among %d visits to labs, %.1f at most" % (len(trips), visits, most))
    return trips


def titles():
    """The ships' names in words, {model: "the liner Evening Tide"} (Tools/shipyard/yard.tsv)."""
    kinds = {"Merchanter": "freighter", "Hauler": "hauler", "Survey": "survey ship", "Carrier": "carrier",
             "Liner": "liner", "Tanker": "tanker", "OreCarrier": "ore carrier"}
    out = {}
    for line in io.open(os.path.join(ROOT, "Tools", "shipyard", "yard.tsv"), encoding="utf-8"):
        v = line.rstrip("\n").split("\t")
        kind = [k for k in sorted(kinds, key=len, reverse=True) if v[0].startswith(k)]
        if kind and len(v) > 4:
            out[v[0]] = "the %s %s" % (kinds[kind[0]], v[4] or re.sub("(?<=[a-z])(?=[A-Z])", " ", v[0][len(kind[0]):]))
    return out


def evening(journeys):
    """Prints a plan's journeys as a list one can read: time, ship, chapter, scenes (in brackets those a drop skipped)."""
    name = titles()
    words = lambda f: re.sub("(?<=[a-z])(?=[A-Z])", " ", f.replace(".frag", ""))
    for j in journeys:
        t = int(j["start"] / 60)
        seen = " > ".join(words(f) if f in j["seen"] else "(%s)" % words(f) for f in j["files"])
        print("  %2d:%02d  %-32s %-10s %s%s%s" % (t // 60, t % 60, name.get(j["ship"], j["ship"]),
                                                  j["chapter"] or "journey", seen,
                                                  "; meets " + name.get(j["met"], j["met"]) if j["met"] else "",
                                                  "; a drop took it there" if j["drop"] else ""))


def story_numbers(journeys):
    """The stories of a plan in one line: chapters told, stories ended, meetings, hours between two chapters of a ship."""
    told = [j for j in journeys if j["chapter"] and j["told"]]
    if not told:
        return ""
    last, began, gaps, whole = {}, {}, [], []
    for j in told:
        ship, at = j["ship"], j["start"] / 3600
        if j["chapter"] == "departure":
            began[ship] = at
        elif ship in last:
            gaps.append(at - last[ship])
        if j["chapter"] == "arrival" and ship in began:
            whole.append(at - began.pop(ship))
        last[ship] = at
    middle = lambda v: sorted(v)[len(v) // 2]
    ends = sum(1 for j in told if j["chapter"] == "arrival")
    return "%d chapters of %d ships, %d stories ended%s, %d meetings%s" % (
        len(told), len(last), ends, " (a whole one in %.1f h)" % middle(whole) if whole else "",
        sum(1 for j in told if j["met"]),
        ", %.1f h between two chapters of a ship (%.1f to %.1f)" % (middle(gaps), min(gaps), max(gaps)) if gaps else "")


def check(path):
    """The rules against one plan; returns (summary, violations, the ships' journeys, the photos' journeys)."""
    head, entries, trans, rows = read_plan(path)
    bad = collections.defaultdict(list)
    fps = float(head.get("fps", 60))
    frame = 1.0 / fps
    fade_min = float(head["sceneFadeMin"])
    share_want = float(head["labShare"])
    calm = fade_min > 0
    hours = float(head["hours"])

    # entries: what the app read, against the preset file
    scenes, fades, x_fade_min, x_share = xml_entries(head["file"])
    if abs(x_fade_min - fade_min) > 1e-3 or abs(x_share - share_want) > 1e-3:
        bad["entries"].append("timeSceneFadeMin/labShare %g/%g in the file, %g/%g read"
                              % (x_fade_min, x_share, fade_min, share_want))
    k = 0
    for e in entries:
        while k < len(scenes) and scenes[k][0] != e["file"]:
            k += 1                                       # an entry the loader skipped (a mesh without its model)
        if k == len(scenes):
            bad["entries"].append("%s: not in the file's order" % e["file"])
            break
        if (scenes[k][1], scenes[k][2]) != (e["min"], e["max"]):
            bad["entries"].append("%s: %d..%d in the file, %d..%d read" % (e["file"], scenes[k][1], scenes[k][2],
                                                                           e["min"], e["max"]))
        k += 1
    for name, m in trans.items():
        if name in fades and abs(fades[name] - m) > 1e-3:
            bad["entries"].append("%s: minFade %g in the file, %g read" % (name, fades[name], m))

    by_file = collections.defaultdict(list)
    for e in entries:
        by_file[e["file"]].append(e)
    lab_files = set(e["file"] for e in entries if e["lab"])
    whys = collections.Counter()
    lab_secs = all_secs = 0.0
    scene_rows = [r for r in rows if r["kind"] == "scene"]
    trips = check_labtrips(entries, scene_rows, [r for r in rows if r["kind"] == "labtrip"], hours, bad,
                           lab_journeys(head["file"]))
    on_trip = {id(s) for t in trips for s in t["rows"]}
    on_route = long_rows([r for r in rows if r["kind"] in ("scene", "voyage")])
    # The long route shows no lab for half an hour, and the lab clock makes up for it afterwards: a run that ends within
    # an hour and a half of its start is measured up to there.
    routes = [float(r["start"]) for r in rows if r["kind"] == "voyage" and r.get("next") == "route"]
    share_end = next((s for s in routes if s > 3600.0 * (hours - 1.5)), math.inf)
    for r in scene_rows:
        why, f = r["why"], r["scene"]
        whys[why] += 1
        planned, solo, timing = float(r["solo_planned"]), float(r["solo"]), float(r["timing"])
        fade_planned, fade = float(r["fade_planned"]), float(r["fade"])
        at = "%s at %.0f s" % (f, float(r["start"]))

        # solo: a roll inside the entry's range (several entries may share a file: any of them)
        raw = planned * (1.0 if r["walk"] == "1" else timing)
        if id(r) not in on_trip and id(r) not in on_route \
                and not any(e["min"] - 0.01 <= raw <= e["max"] + 0.01 for e in by_file[f]):
            bad["solo"].append("%s: planned %.1f s (x %.3f = %.1f), range %s" % (
                at, planned, timing, raw, ", ".join("%d..%d" % (e["min"], e["max"]) for e in by_file[f])))

        # stay
        if why == "timer":
            # held at most until the downbeat wait gave up (2.5 s), or 33 beats where the phrase could hold it -- the
            # scheduler reports which (hold), and a hold is never longer than 33 beats at the slowest tempo
            wait, hold = solo - planned, float(r["hold"])
            if wait < -2 * frame or wait > hold + 3 * frame or hold > 33 * 60.0 / 40.0 + 0.01:
                bad["stay"].append("%s: on screen %.2f s for a planned %.2f s (hold %.2f s)" % (at, solo, planned,
                                                                                                hold))
            # a change on the phrase starts with four beats left (its four-beat fade ends on the boundary)
            bpm = float(r["bpm"])
            if r["phrase"] == "1" and bpm > 0:
                beats = float(r["phrase_left"]) * bpm / 60.0
                if not 3.0 - 0.1 < beats <= 4.0 + 0.1:
                    bad["stay"].append("%s: on the phrase with %.2f beats left" % (at, beats))
        elif why in ("music", "drop", "music-calm", "music-soft"):
            # a drop may cut after 2 s; a section or a harmonic jump within 4 s of a change was answered by it
            least = 20.0 if calm else 4.0 if why in ("music", "music-soft") else 2.0
            if solo < least - frame:
                bad["stay"].append("%s: cut (%s) after %.2f s, before %.0f s" % (at, why, solo, least))

        # labs
        if share_want > 0 and r["how"] == "roll" and f in lab_files and r["next"] in lab_files:
            bad["labs"].append("%s -> %s" % (at, r["next"]))
        on_screen = solo + fade
        if float(r["start"]) < share_end:
            all_secs += on_screen
            if f in lab_files or id(r) in on_trip:
                lab_secs += on_screen

        # floor
        if why in ("timer", "music-calm", "music-soft"):
            floor = max(fade_min, trans.get(r["transition"], 0.0))
            if fade_planned < floor - 1e-3:
                bad["floor"].append("%s: fade %.2f s via %s, floor %.2f s" % (at, fade_planned, r["transition"],
                                                                               floor))
        if why == "music-soft" and fade_planned < 8 * 60.0 / 200.0 - 1e-3:
            bad["floor"].append("%s: into a calmer section in %.2f s, under eight beats" % (at, fade_planned))
        if calm and why in ("music", "drop", "music-soft"):
            bad["floor"].append("%s: a %s cut in a calm preset" % (at, why))
        if calm and why != "whole" and fade < fade_min - 2 * frame:
            bad["floor"].append("%s: the fade ended after %.2f s, timeSceneFadeMin %.0f s" % (at, fade, fade_min))

    # fxfloor: the overlay fades of a calm preset (a plan written before 22.10.2026 has no "why" for them)
    for r in rows:
        if r["kind"] != "fx" or r["why"] == "-" or not calm:
            continue
        why = r["why"]
        at = "%s -> %s at %.0f s" % (r["scene"], r["next"], float(r["start"]))
        if why == "music":
            bad["fxfloor"].append("%s: a cut in a calm preset" % at)
        if why == "music-calm" and float(r["solo"]) < 20.0 - frame:
            bad["fxfloor"].append("%s: a trigger after %.2f s, before 20 s" % (at, float(r["solo"])))
        if why in ("timer", "music-calm") and float(r["fade_planned"]) < fade_min - 1e-3:
            bad["fxfloor"].append("%s: fade %.2f s, floor %.2f s" % (at, float(r["fade_planned"]), fade_min))
        if why != "manual" and float(r["fade"]) < fade_min - 2 * frame:
            bad["fxfloor"].append("%s: the fade ended after %.2f s, timeSceneFadeMin %.0f s" % (at, float(r["fade"]),
                                                                                                 fade_min))

    share = lab_secs / all_secs if all_secs else 0.0
    if share_want > 0 and hours >= 6 and abs(share - share_want) > 0.03:
        bad["share"].append("labs %.1f %% of the screen time, asked %.0f %%" % (100 * share, 100 * share_want))
    journeys = check_voyages(entries, rows, bad)
    on_phrase = sum(1 for r in scene_rows if r["phrase"] == "1")
    drops = [r for r in scene_rows if r["why"] == "drop"]
    # a drop "on a spectacle": the scene it cut to has a show value >= 8 (reserved ahead or picked by the drop itself)
    best = {e["file"]: max(x["interest"] for x in by_file[e["file"]]) for e in entries}
    summary = "%-12s %-17s %5.1f h %5d changes (%s)  labs %4.1f %% of %2.0f %%  phrase %d  drop cuts %d (%d on a " \
              "spectacle)  journeys %d (%d to the leap by a drop)" % (head["preset"], head["audio"], hours, len(scene_rows),
                              " ".join("%s %d" % kv for kv in sorted(whys.items())), 100 * share, 100 * share_want,
                              on_phrase, len(drops), sum(1 for r in drops if best.get(r["next"], 0) >= 8),
                              len(journeys), sum(1 for j in journeys if j["drop"]))
    kinds = {e["file"] for e in entries if e["kind"] != "-"} | lab_files
    if trips:
        alone = sum(1 for r in scene_rows if r["scene"] in kinds and id(r) not in on_trip)
        waits = sorted(float(r["solo"]) - float(r["solo_planned"]) for t in trips for r in t["rows"] if r["why"] == "whole")
        summary += "\n     one photo through several labs: %d journeys of %.1f labs, %.1f an hour, %d labs visited alone" \
                   " (a journey in %.0f %% of the visits), %.0f s a lab, handed over %+.0f .. %+.0f s from its time" % (
                       len(trips), sum(len(t["files"]) for t in trips) / len(trips), len(trips) / hours, alone,
                       100.0 * len(trips) / (len(trips) + alone),
                       sum(float(r["solo"]) for t in trips for r in t["rows"])
                       / max(sum(len(t["rows"]) for t in trips), 1),
                       waits[0] if waits else 0.0, waits[-1] if waits else 0.0)
    numbers = story_numbers(journeys)
    return summary + ("\n     stories: " + numbers if numbers else ""), bad, journeys, trips


def main():
    opts, args, it = sys.argv[1:], [], iter(sys.argv[1:])
    for a in it:
        if a in ("--audio", "--tsv", "--cues"):
            next(it, None)                                   # its value is not a preset
        elif not a.startswith("--"):
            args.append(a)
    if "--tsv" in opts:
        plans = [opts[opts.index("--tsv") + 1]]
    else:
        quick = "--quick" in opts
        presets = args[0].split(",") if args else GENRES
        hours = float(args[1]) if len(args) > 1 else (6.0 if quick else 12.0)
        music_hours = 6.0 if quick and len(args) < 2 else hours / 2.0
        if "--audio" in opts:
            music = os.path.abspath(opts[opts.index("--audio") + 1])
        else:
            music = STRUCTURE
            if not os.path.exists(music):
                os.makedirs(os.path.dirname(music), exist_ok=True)
                subprocess.run([sys.executable, os.path.join(ROOT, "Tools", "make_structure_wav.py"), music],
                               check=True, cwd=ROOT, stdout=subprocess.DEVNULL)
        cues = os.path.abspath(opts[opts.index("--cues") + 1]) if "--cues" in opts else None
        os.makedirs(OUTDIR, exist_ok=True)
        plans = []
        for p in presets:
            for audio, h in (("silence", hours), (music, music_hours)):
                tag = "silence" if audio == "silence" else os.path.splitext(os.path.basename(audio))[0]
                if cues and audio != "silence":
                    tag += "_cues"
                out = os.path.join(OUTDIR, "%s_%s.tsv" % (p, tag))
                schedule(p, audio, h, out, cues)
                plans.append(out)
    failed = 0
    for path in plans:
        summary, bad, journeys, trips = check(path)
        n = sum(len(v) for v in bad.values())
        print(("FAIL " if n else "ok   ") + summary)
        for rule, items in sorted(bad.items()):
            for item in items[:6]:
                print("       %-7s %s" % (rule, item))
            if len(items) > 6:
                print("       %-7s ... and %d more" % (rule, len(items) - 6))
        if "--evening" in opts:
            evening(journeys)
            for t in trips:
                m = int(t["start"] / 60)
                print("  %2d:%02d  one photo: %s" % (m // 60, m % 60, " > ".join(
                    "%s %.0f s" % (r["scene"].replace(".frag", ""), float(r["solo"])) for r in t["rows"])))
        failed += 1 if n else 0
    print("schedule: %d plan(s), %d with violations" % (len(plans), failed))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
