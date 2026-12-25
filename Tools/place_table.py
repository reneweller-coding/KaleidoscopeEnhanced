# -*- coding: utf-8 -*-
r"""The places of the scenes: which numbers and knobs may move, and what they do (docs/engine-internals.md (120)).

The modulation and the music move numbers inside the scenes' shaders.  Source/ShaderModScan.h reads from the text which
ones may move; it has to hold back a third of them, because the text does not prove them harmless.  This tool has the
program measure them instead (Source/PlaceProbe.h): every scene is shown for a second on the review bench, and out of
sight it is drawn again and again with one number at a time moved a little further, at three moments and with other
knobs.  A number that may move changes the picture little by little; one that may not makes a piece of it jump, dots blink
or a seam open.  Then the numbers chosen move all together, as they do in the show, and nothing may jump there either.

A 3D scene (its name: Scene3D/Aperture) has two stages whose numbers may move, the fragments' and, where its shape is
computed, the corners' (a v before the number); of a scene with a loaded model only the surface moves.  Such a shader often
has several entries in the preset, a model and other knobs each: all of them are measured, and the worst counts.

    python Tools/place_table.py --run                     # measure every scene of Komplett (some hours)
    python Tools/place_table.py --run --part 3/16         # one of sixteen parts of them
    python Tools/place_table.py --run --scenes A,B        # only these (or @file)
    python Tools/place_table.py --run --missing           # what no run has measured yet, or in another version
    python Tools/place_table.py --table                   # write Engine/places.tsv from everything measured
    python Tools/place_table.py --prove [--part 3/16]     # move the table's places together; what jumps goes, until nothing does
    python Tools/place_table.py --faults                  # what jumps in the scenes themselves: seams, rounds that do not close
    python Tools/place_table.py --report                  # how many places the scenes have, and what they do
    python Tools/place_table.py --show NAME               # what was measured of one scene

The measurements lie in .screen/places/ (raw_*.tsv: a line per scene, moment and place; proof_*.tsv: the places moved
together; limits.tsv: what the proofs took back); the table is a file of the repository, one line a scene with the hash of
its source: a scene that has changed since falls back to the scan.  A scene nobody has measured here keeps its line, so one
changed scene can be measured in any checkout: --run --missing, then --prove.

Every step can be stopped and started again: what is measured stays, and a proof that found something takes it back when
the next one begins.
"""
import argparse
import collections
import glob
import io
import os
import re
import subprocess
import sys
import time
import wave

import numpy as np

import jump_screen as bench

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = os.path.join(ROOT, ".screen", "places")
TABLE = os.path.join(ROOT, "Engine", "places.tsv")
LIMITS = os.path.join(WORK, "limits.tsv")
RELEASE = os.path.join(ROOT, "Release")
CHUNK = 60                 # scenes a preset
FIELDS = ("scene look kind place vis disp glob whole light gain mean contrast way steps step stay fine pops seam free hard "
          "looked at cuts curve mark").split()

# What is no motion: a sixteenth of a step may change no area of this size (texels of 480 x 272 inside such areas; the jumps
# themselves are judged by Source/PlaceProbe.cpp) nor leave more than this share of a step's change ...
FINE_TEXELS = 12
STAY = 0.35
# ... at either end of its way the picture may not say more than this about where atan() jumps by a whole turn (texels that
# differ when it jumps somewhere else): a seam opens there ...
SEAM_TEXELS = 24
# ... and no more dots than this may come or go on the whole way.
POPS = 40
# A place that changes less than this over its whole way (the change over the picture's contrast) shows nothing.
SHOWS = 0.05
# A knob with more jumps than this in its range is a switch.
CUTS = 3
# So often the places move together: first what jumps goes less far, from the fifth time on it stays, and what is not clean
# then does not move at all.
ROUNDS = 10
SHRINK = 4
SLOTS = 12                 # EffectShader::ModSlots
# The stages of a 3D scene beside its fragments (EffectShader::prepareModulation()).
STAGES = (".vert", ".tesc", ".tese", ".geom", ".comp")
KNOB = re.compile(r'<float name="(\w+)" minValue="([^"]+)" maxValue="([^"]+)"')
# What the program itself starts anew (PlaceProbe.cpp, Bench::what()).
ENDS = ("the phrase ends", "a bar ends", "a beat ends", "the day ends", "the tune moves on", "a new part begins")


def fnv(data):
    """FNV-1a, 64 bits, as sixteen digits."""
    h = 1469598103934665603
    for c in data:
        h = ((h ^ c) * 1099511628211) & 0xFFFFFFFFFFFFFFFF
    return "%016x" % h


def source_hash(path):
    """FNV-1a of a shader's source as the program reads it, a 3D scene's other stages behind it in the order they run, the
    generator last: what the table's line is valid for."""
    every = [path] + ([path[:-5] + ext for ext in STAGES] if solid(path) else [])
    return fnv(b"".join(open(p, "rb").read() for p in every if os.path.exists(p)).replace(b"\r\n", b"\n"))


def solid(path):
    """True for the source of a scene with a geometry of its own."""
    return os.path.basename(os.path.dirname(path)) == "Scene3D"


def scene_path(name):
    """The source of a scene."""
    return os.path.join(ROOT, *(name if "/" in name else "Scene2D/" + name).split("/")) + ".frag"


def stem(name):
    """A scene's name in the table from its shader's file: a 2D scene's without its folder."""
    return re.sub(r".*(Scene3D)[\\/]+", r"\1/", name).replace(".frag", "") if "Scene3D" in name else re.sub(
        r".*[\\/]", "", name).replace(".frag", "")


def entries():
    """Komplett's scenes: {name: [its entries]}."""
    out = collections.OrderedDict()
    for m in bench.BLOCK.finditer(io.open(bench.KOMPLETT, encoding="utf-8").read()):
        f = re.search(r'file="([^"]+\.frag)"', m.group(0).split(">", 1)[0])
        if f and m.group(1) == "TextureShader":
            out.setdefault(stem(f.group(1)), []).append(m.group(0))
    return out


def uneven(blocks):
    """The knobs that have another range in some entry of the scene: how far they may go was measured in halves of it."""
    out = [dict((n, (float(a), float(b))) for n, a, b in KNOB.findall(b)) for b in blocks]
    return {n for d in out for n in d if any(e.get(n) != d[n] for e in out)}


def music(seconds):
    """A wav of a steady beat over a chord: what sounds matters little here, but the scenes' light needs something."""
    path = os.path.join(WORK, "beat_%d.wav" % int(seconds))
    if not os.path.exists(path):
        rate = 44100
        t = np.arange(int(seconds * rate)) / rate
        beat = t % 0.5
        x = 0.5 * np.exp(-beat * 14) * np.sin(2 * np.pi * (48 * beat + 60 * (1 - np.exp(-beat * 40)) / 40))
        for f in (220.0, 277.2, 329.6, 440.0):
            x += 0.05 * np.sin(2 * np.pi * f * t + 0.4 * np.sin(2 * np.pi * 0.21 * t))
        x += 0.05 * np.random.default_rng(1).standard_normal(len(t)) * np.exp(-((t + 0.25) % 0.5) * 60)
        with wave.open(path, "wb") as w:
            w.setparams((2, 2, rate, 0, "NONE", ""))
            w.writeframes(np.repeat((np.clip(x, -1, 1) * 30000).astype(np.int16), 2).tobytes())
    return path


def feedback(name):
    """True for a scene that draws over its own last picture: what a number does adds up there, frame after frame, and a
    single picture does not show it; and for one that is drawn in two passes, of which the bench sees the first.  Their
    numbers stay (EffectShader::prepareModulation())."""
    text = io.open(scene_path(name), encoding="utf-8", errors="replace").read()
    return "texPrevFrame" in text or "oitPass" in text


def lines_of(path):
    """A tab-separated file's rows; a last one that a killed program did not finish is none."""
    if not os.path.exists(path):
        return []
    with io.open(path, encoding="utf-8", errors="replace") as f:
        return [line.rstrip("\n").split("\t") for line in f if line.endswith("\n")]


def run_chunk(kind, tag, names, scenes, plain, cross, keys):
    """Shows some scenes, every entry of theirs, for a second each while the program measures them (kind "raw") or proves the
    table ("proof"); returns the names it is done with.  What was run -- keys: a text per scene -- is written down before the
    start, with the number of entries."""
    os.makedirs(WORK, exist_ok=True)
    preset = "TestPlaces%s" % tag
    path = os.path.join(ROOT, "Presets", preset + ".xml")
    raw = os.path.join(WORK, "%s_%s.tsv" % (kind, tag))
    body = "".join("".join(scenes[n]) for n in names)
    body = re.sub(r' (?:min|max)TimeSolo="[^"]*"', "", body)
    body = body.replace("<TextureShader ", '<TextureShader minTimeSolo="1" maxTimeSolo="1" ') + plain + cross
    with io.open(raw[:-4] + ".hash", "w", encoding="utf-8") as o:
        o.writelines("%s\t%s\t%d\n" % (n, keys[n], len(scenes[n])) for n in names)
    with io.open(path, "w", encoding="utf-8") as o:
        o.write('<?xml version="1.0" encoding="utf-8" ?>\n<configuration ImageDirectory="..\\\\Images" ConfigurationName="%s"'
                ' hidden="true" >\n%s</configuration>\n' % (preset, body))
    secs = 2.0 * (sum(len(scenes[n]) for n in names) + 2) + 6
    wav = music(secs)
    ini = os.path.join(WORK, preset + ".ini")
    io.open(ini, "w").close()
    env = dict(os.environ, KALEIDO_SETTINGS=ini, KALEIDO_NO_ACTIVATE="1", KALEIDO_MAX_RUNTIME_SECS="2400", KALEIDO_SEED="7",
               KALEIDO_NP_FAKE="none|none@999999", KALEIDO_PLACES=raw, KALEIDO_FADE_LOG="1")
    env.pop("KALEIDO_NO_PLACES", None)
    env.pop("KALEIDO_PLACES_PROOF", None)
    if kind == "proof":
        env["KALEIDO_PLACES_PROOF"] = "1"
    video = os.path.join(WORK, preset + ".mp4")
    try:
        r = subprocess.run([os.path.join(RELEASE, os.environ.get("KALEIDO_EXE", "Kaleidoscope.exe")), "-c", preset, "-e", wav,
                            "-g", "480x270", "-p", "30", "-d", video, "-t", "0"], cwd=RELEASE, env=env, capture_output=True,
                           text=True, encoding="utf-8", errors="replace", timeout=2700)
        log = "%s%s\nexit code %d\n" % (r.stdout or "", r.stderr or "", r.returncode)
    except subprocess.TimeoutExpired:
        log = "stopped after 45 minutes\n"
    finally:
        os.remove(path)
    with io.open(os.path.join(WORK, preset + ".log"), "w", encoding="utf-8") as o:
        o.write(log)
    for rest in (video, ini):
        if os.path.exists(rest):
            os.unlink(rest)
    done = collections.Counter(stem(f[0]) for f in lines_of(raw) if len(f) > 2 and f[2] == "done")
    return {n for n in names if done[n] >= len(scenes[n])}


def run_all(kind, names, keys, stamp):
    """Runs scenes in chunks; returns those that are done.  A scene that ends the program takes the ones behind it with it:
    they run again, in halves if nothing was done at all, until the one to blame is alone."""
    scenes, (plain, cross) = entries(), bench.blocks()[1:]
    work = [[]]
    for n in names:
        if work[-1] and sum(len(scenes[m]) for m in work[-1] + [n]) > CHUNK:
            work.append([])
        work[-1].append(n)
    work = [w for w in work if w]
    done, alone, k = set(), [], 0
    while work:
        some = work.pop(0)
        tag = "%s_%02d" % (stamp, k)
        k += 1
        got = run_chunk(kind, tag, some, scenes, plain, cross, keys) & set(some)
        done |= got
        left = [n for n in some if n not in got]
        print("%s: %d of %d %s%s" % (tag, len(got), len(some), "measured" if kind == "raw" else "tried",
                                     (", not: " + " ".join(left[:8]) + (" ..." if len(left) > 8 else "")) if left else ""), flush=True)
        if not done and k > 8:
            sys.exit("the program finishes nothing: see %s" % os.path.join(WORK, "TestPlaces%s.log" % tag))
        if len(some) == 1:
            alone += left
        elif left:
            work[:0] = [left] if got else [left[:len(left) // 2], left[len(left) // 2:]]
    if alone:
        print("the program does not get through with: %s" % " ".join(alone), flush=True)
    return done


def hashes(path):
    """What a run was made for: {scene: (its text, its number of entries)}."""
    return {f[0]: (f[1], int(f[2]) if len(f) > 2 else 1) for f in lines_of(path[:-4] + ".hash") if len(f) > 1}


def measured(only=None):
    """Everything measured: {scene: (hash, rows, notes)}, the newest finished run of a scene; the looks of its second entry
    have numbers from 10 on, those of the third from 20 on.  The notes: "view" (names the
    music must not have), "rival" (pairs of names), "cut" (the scene's own seam), "wrap" ((size, look, text) of its own
    rounds that do not close)."""
    out, odd = {}, collections.Counter()
    for path in sorted(glob.glob(os.path.join(WORK, "raw_*.tsv")), key=os.path.getmtime, reverse=True):
        keys = hashes(path)
        rows, notes, done = collections.defaultdict(list), {}, collections.defaultdict(list)
        for f in lines_of(path):
            n = stem(f[0])
            if n not in keys or n in out or (only and n != only):
                continue
            note = notes.setdefault(n, dict(view=set(), rival=[], cut=0, wrap=[]))
            what = f[2] if len(f) > 2 else ""
            if len(f) == len(FIELDS):
                d = dict(zip(FIELDS, f))
                for k in "vis disp glob whole light gain mean contrast way step stay free at".split():
                    d[k] = float(d[k])
                for k in "look steps fine pops seam hard looked".split():
                    d[k] = int(d[k])
                d["look"] += 10 * len(done[n])
                d["cuts"] = [] if d["cuts"] == "-" else [float(x) for x in d["cuts"].split(",")]
                rows[n].append(d)
            elif what == "view" and len(f) == 4:
                note["view"].add(f[3])
            elif what == "rival" and len(f) == 5:
                note["rival"].append((f[3], f[4]))
            elif what == "cut" and len(f) == 4:
                note["cut"] = max(note["cut"], int(f[3]))
            elif what == "wrap" and len(f) == 9:
                if int(f[6]) and int(f[7]) > 0:
                    note["wrap"].append((int(f[7]), int(f[1]) + 10 * len(done[n]), f[8]))
            elif what == "done" and len(f) == 4:
                done[n].append(sum(int(x) for x in re.findall(r"(\d+) (?:numbers|knobs)", f[3])))
            else:
                odd[os.path.basename(path)] += 1
        for n, has in done.items():
            if len(has) >= keys[n][1] and (rows.get(n) or not any(has)): # (places, but no readable row: another build's)
                out[n] = (keys[n][0], rows.get(n, []), notes[n])
    if odd:
        print("not read, another build's format: %s" % ", ".join("%d rows of %s" % (c, f) for f, c in odd.most_common(5)))
    return out


def limits():
    """What the proofs took back: {(scene, hash): {place: {way: how far it may still go, cuts: where a knob may not pass}}};
    the place "*" stands for all of them."""
    out = collections.defaultdict(dict)
    for f in lines_of(LIMITS):
        if len(f) == 4:
            d = out[f[0], f[1]].setdefault(f[2], dict(way=9.0, cuts=[]))
            if f[3][0] == "@":
                d["cuts"].append(float(f[3][1:]))
            else:
                d["way"] = min(float(f[3]), d["way"])
    return out


def unit(text):
    """A place's mark as a vector of length one (musicpatch::EffectS::mark, folded to 64 numbers)."""
    x = np.array([int(c, 16) for c in text], float) - 7.5
    return x / max(float(np.sqrt((x * x).sum())), 1e-9)


def clusters(xs, near=0.06):
    """Jumps of a knob from several looks, those that may be the same one put together: [(from, to)]."""
    out = []
    for x in sorted(xs):
        if out and x - out[-1][0] < near:
            out[-1][1] = x
        else:
            out.append([x, x])
    return out


def runs_away(rs):
    """True for a place whose effect grows with the scene's clock (its looks are at 4, 40 and 160 s): it is multiplied with
    it, though the scan did not see that.  Moved a little it would turn the whole picture after some minutes."""
    d = {r["look"]: r["disp"] for r in rs if r["vis"] > 0.02}
    return all(k in d for k in (0, 1, 2)) and d[0] > 0 and d[1] > 2 * d[0] and d[2] > 1.7 * d[1] and d[2] > 8 * d[0]


def places(rows, notes, limit):
    """The places of one scene: [{name, kind, chaos, free, shows, ...}] from its rows (one per moment and place) and what the
    proofs took back."""
    by = collections.OrderedDict()
    for r in rows:
        by.setdefault((r["kind"], r["place"]), []).append(r)
    out = []
    for (kind, name), rs in by.items():
        swept = [r for r in rs if r["steps"] > 0]
        # a letter per place in the source: what the scan thinks of it (a: a factor of an angle)
        scan = "".join(p[-1] for p in name.split(" in ")[1].split("+")) if kind == "const" else ""
        glob_share = [r["glob"] for r in rs if r["vis"] > 0.02] or [0.0]
        key = name.split(" ")[0]
        least = limit.get(key, dict(way=9.0, cuts=[]))
        jumps = clusters([c for r in swept for c in r["cuts"]] + least["cuts"])
        out.append(dict(kind=kind, name=name, key=key, scan=scan, looks=len(rs), swept=len(swept),
                        chaos=any(r["stay"] > STAY or r["fine"] > FINE_TEXELS for r in swept),
                        pops=max([r["pops"] for r in swept] or [0]), seam=max([r["seam"] for r in swept] or [0]),
                        free=min([r["free"] for r in swept] or [0]), way=min([r["way"] for r in swept] or [0]),
                        limit=least["way"], switch=max([len(r["cuts"]) for r in swept] + [len(jumps)]) > CUTS,
                        cuts=[c for j in jumps for c in (j if j[1] - j[0] > 0.01 else j[:1])],
                        mark={r["look"]: unit(r["mark"]) for r in rs if r["vis"] * r["way"] > SHOWS},
                        shows=float(np.median([r["vis"] for r in rs])), best=max(r["vis"] * r["way"] for r in rs),
                        disp=float(np.median([r["disp"] for r in rs])), glob=float(np.median(glob_share)),
                        most=tuple(max(r[k] for r in rs) for k in ("vis", "disp", "whole", "gain")),
                        light=float(np.median([r["light"] for r in rs])), gain=float(np.median([r["gain"] for r in rs])),
                        hard=max([r["hard"] for r in swept] or [0]), stay=max([r["stay"] for r in swept] or [0]),
                        runs=runs_away(rs), still=name in notes["view"] or float(np.median(glob_share)) > 0.6,
                        own=notes["cut"]))
    return out


def smooth(p):
    """True for a place that moves the picture without a jump, a flicker or a seam."""
    if p["swept"] == 0 or p["chaos"] or p["runs"] or p["pops"] > POPS:
        return False
    if p["own"] > SEAM_TEXELS: # the scene has a seam already: what turns there cannot be judged, the rest roughly
        return "a" not in p["scan"] and p["seam"] <= SEAM_TEXELS + p["own"] // 4
    return p["seam"] <= SEAM_TEXELS


def alike(a, b):
    """How much two places do the same to the picture, 0..1: their marks' correlation at the best of the shared looks."""
    r = 0.0
    for look, x in a["mark"].items():
        y = b["mark"].get(look)
        if y is not None:
            r = max(r, abs(float(np.dot(x, y))))
    return min(r, 1.0)


def choose(ps, notes):
    """The numbers a scene offers, the best first, and its knobs: [(place, way)], [(place, way)].

    A place is offered when it is smooth and shows something on the way it may go.  The best ones reach what a voice of
    the music wants to show (MusicPatch.h), bend or move things rather than only light them, do not turn or zoom the
    picture as a whole, do so at every moment, and do something that no better one does.  Of two numbers at the two ends of
    one ramp only the better one is offered."""
    nums, knobs = [], []
    for p in ps:
        free = min(p["free"], p["limit"])
        if not smooth(p) or free < (0.03 if p["kind"] == "const" else 0.2):
            continue
        if p["kind"] == "knob":
            if not p["switch"] and p["best"] > SHOWS and p["key"] not in notes.get("uneven", ()):
                knobs.append((p, free))
            continue
        shows = max(p["shows"] * free, 0.5 * p["best"] * free / max(p["way"], 1e-6))
        if shows < SHOWS:
            continue
        score = min(shows / 0.5, 1.0) * (1 - 0.5 * p["light"]) * (0.35 if p["still"] else 1.0) * (0.4 + 0.6 * p["swept"] / p["looks"])
        nums.append([score, p, free])
    rivals = collections.defaultdict(set)
    for a, b in notes["rival"]:
        rivals[a].add(b)
        rivals[b].add(a)
    # one after the other, and what does the same as one that is in already comes late
    out = []
    while nums and len(out) < SLOTS:
        best = max(nums, key=lambda x: x[0])
        nums = [x for x in nums if x is not best and x[1]["name"] not in rivals[best[1]["name"]]]
        out.append((best[1], best[2]))
        for x in nums:
            x[0] = min(x[0], x[0] * (1 - 0.7 * alike(x[1], best[1])))
    return out, knobs


def table_line(name, h, rows, notes, limit):
    """A scene's line of the table (placeprobe::KnownS); without places if the proofs gave it up."""
    nums, knobs = ([], []) if "*" in limit else choose(places(rows, notes, limit), notes)
    down = lambda x: int(x * 100) / 100.0
    a = " ".join("%s:%.2f%s/%s" % (p["key"], down(f), "z" if p["still"] else "", "/".join("%.3g" % x for x in p["most"])) for p, f in nums)
    b = " ".join("%s:%.2f%s%s" % (p["key"], down(f), "z" if p["still"] else "",
                                  "@" + ",".join("%.3f" % c for c in p["cuts"]) if p["cuts"] else "") for p, f in knobs)
    return "%s\t%s\t%s\t%s" % (name, h, a, b)


def write_table(have=None, tell=True):
    """Engine/places.tsv from everything measured, without what the proofs took back; returns its lines by scene.  A scene
    that was not measured here keeps the line it has, as long as its source is still the same."""
    have, limit, blocks = measured() if have is None else have, limits(), entries()
    old = {f[0]: "\t".join(f) for f in lines_of(TABLE) if len(f) == 4 and f[0][:1] != "#"}
    out, stale, kept = collections.OrderedDict(), 0, 0
    for n in sorted(set(have) | set(old)):
        h = source_hash(scene_path(n)) if os.path.exists(scene_path(n)) else ""
        if n in have and have[n][0] == h:
            out[n] = table_line(n, h, have[n][1], dict(have[n][2], uneven=uneven(blocks.get(n, []))), limit[n, h])
        elif n in old and old[n].split("\t")[1] == h:
            out[n] = old[n]
            kept += 1
        else:
            stale += 1
    with io.open(TABLE, "w", encoding="utf-8", newline="\n") as o:
        o.write("# The places of the scenes, measured by Tools/place_table.py (docs/engine-internals.md (120)): the shader; the\n"
                "# hash of its source; the numbers that may move, the best first (a v: in the vertex stage), each with how far it\n"
                "# may go to either side (relative), a z if the music must not have it, and the most it does: how much of the\n"
                "# picture changes, how far things move, how far the picture as a whole, and its light; the knobs that may (halves\n"
                "# of their range), with the places they may not pass.  A 2D scene that has changed since falls back to the scan,\n"
                "# a 3D scene rests.\n")
        o.writelines(line + "\n" for line in out.values())
    if tell:
        found, open_ = proofs(), 0
        for n, line in out.items():
            if n in have and out[n] is not old.get(n) and has_places(line):
                bad = found.get((n, fnv(line.encode())))
                open_ += bad is None or bool(blamed(bad, have[n][2]))
        print("%s: %d scenes (%d as they stood there, measured elsewhere; %d have changed since; %d not proven yet)" % (
            os.path.relpath(TABLE, ROOT), len(out), kept, stale, open_))
    return out


def has_places(line):
    """True for a line of the table with something that moves."""
    return bool(line.split("\t", 2)[2].strip())


def proofs():
    """What the proofs found: {(scene, key of its line): [failures]}, a failure (kind, share of the way that was good, {place:
    where it stood -- a number how far off, a knob where in its range}, the call whose round does not close)."""
    out = {}
    for path in glob.glob(os.path.join(WORK, "proof_*.tsv")):
        keys = hashes(path)
        bad, done = collections.defaultdict(list), collections.Counter()
        for f in lines_of(path):
            n = stem(f[0])
            if len(f) == 10 and f[2] == "joint" and f[4] != "-":
                who = {} if f[8] == "-" else {x.split(" ")[0].split("=")[0]: float(x.rsplit("=", 1)[1]) for x in f[8].split(",")}
                bad[n].append((f[4], float(f[6]), who, f[9]))
            elif len(f) > 2 and f[2] == "done":
                done[n] += 1
        for n, (key, count) in keys.items():
            if done[n] >= count:
                out[n, key] = bad[n]
    return out


def blamed(failures, notes):
    """The failures the places are to blame for: a round that does not close in some other look with every place at rest is
    the scene's own (--faults)."""
    own = {text for size, look, text in notes["wrap"]}
    return [f for f in failures if not (f[0] == "round" and f[3] in own)]


def learn(line, failures, firm):
    """What a failed proof takes back: [(place, limit)], a limit "0.31" (how far it may still go) or "@-0.420" (a knob: where
    it may not pass).  Late on the way the places that take part in it go a little less far; otherwise, or if firm, the
    least of them stays where it is."""
    f = line.split("\t")
    way, order = {}, []
    for item in f[2].split() + f[3].split():
        key, rest = item.split(":")
        way[key] = float(re.match(r"[\d.]+", rest).group())
        order.append(key)
    numbers = set(order[:len(f[2].split())])
    out = []
    for kind, free, who, what in failures:
        who = {w: x for w, x in who.items() if w in way}
        if not who:
            continue
        if kind == "jump" and not firm and (free > 0.5 or not numbers & set(who)):
            out += [(w, "%.3f" % max(abs(x) - 0.06 * way[w], 0.0) if w in numbers else "@%.3f" % x) for w, x in who.items()]
        else:
            out.append((max([w for w in who if w in numbers] or who, key=order.index), "0"))
    if failures and not out: # (none of them has a name: more than the program looks into)
        out.append((order[len(numbers) - 1] if numbers else order[-1], "0"))
    return out


def prove(part, only, stamp):
    """Moves the table's places together, takes back what jumps, and so on until nothing does."""
    have = measured()
    lines = write_table(have)
    k, n_parts = (int(x) for x in part.split("/"))
    first = [n for n in (only or sorted(lines)[k - 1::n_parts]) if n in lines and n in have]
    unfinished = set()
    for turn in range(ROUNDS + 1):
        # what has been found, in this run or one that was stopped; a line that stays the same would not be tried again
        for firm in (turn > SHRINK, True, None):
            found, rows = proofs(), []
            for n in first:
                h, _, notes = have[n]
                bad = blamed(found.get((n, fnv(lines[n].encode())), []), notes)
                if bad:
                    rows += [(n, h, w, x) for w, x in ([("*", "0")] if firm is None else learn(lines[n], bad, firm))]
            if not rows:
                break
            with io.open(LIMITS, "a", encoding="utf-8") as o:
                o.writelines("%s\t%s\t%s\t%s\n" % r for r in rows)
            lines = write_table(have, False)
        todo = [n for n in first if n not in unfinished and has_places(lines[n]) and (n, fnv(lines[n].encode())) not in found]
        if not todo:
            break
        if turn == ROUNDS:
            with io.open(LIMITS, "a", encoding="utf-8") as o:
                o.writelines("%s\t%s\t*\t0\n" % (n, have[n][0]) for n in todo)
            write_table(have, False)
            print("given up, nothing of them moves: %s" % " ".join(todo))
            break
        done = run_all("proof", todo, {n: fnv(lines[n].encode()) for n in todo}, "%s%d" % (stamp, turn))
        unfinished |= set(todo) - done
        found = proofs()
        failed = sum(bool(blamed(found.get((n, fnv(lines[n].encode())), []), have[n][2])) for n in todo)
        print("round %d: %d scenes moved, something jumped in %d" % (turn + 1, len(done), failed), flush=True)
    write_table(have)
    print("proven: nothing jumps in %d of %d scenes%s" % (
        len(first) - len(unfinished), len(first), ("; not tried: " + " ".join(sorted(unfinished))) if unfinished else ""))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--run", action="store_true")
    ap.add_argument("--part", default="1/1")
    ap.add_argument("--scenes", default="")
    ap.add_argument("--missing", action="store_true")
    ap.add_argument("--table", action="store_true")
    ap.add_argument("--prove", action="store_true")
    ap.add_argument("--faults", action="store_true")
    ap.add_argument("--report", action="store_true")
    ap.add_argument("--show", default="")
    a = ap.parse_args()
    stamp = time.strftime("%m%d%H%M%S") + "p" + a.part.split("/")[0]
    wish = []
    if a.scenes:
        text = io.open(a.scenes[1:], encoding="utf-8").read() if a.scenes[0] == "@" else a.scenes
        wish = [n for n in re.split(r"[,\s]+", text) if n]
    if a.run:
        names = sorted(n for n in entries() if os.path.exists(scene_path(n)) and not feedback(n)
                       and (solid(scene_path(n)) or not bench.lab_kind(n)))
        if wish:
            print("".join("%s has no numbers to measure\n" % n for n in wish if n not in names), end="")
            names = [n for n in wish if n in names]
        k, n_parts = (int(x) for x in a.part.split("/"))
        names = names[k - 1::n_parts]
        if a.missing:
            have = measured()
            names = [n for n in names if have.get(n, ("",))[0] != source_hash(scene_path(n))]
        done = run_all("raw", names, {n: source_hash(scene_path(n)) for n in names}, stamp)
        print("measured %d of %d scenes" % (len(done), len(names)))
        return 0 if len(done) == len(names) else 1
    if a.prove:
        prove(a.part, wish, stamp)
        return 0
    if a.show:
        h, rows, notes = measured(a.show)[a.show]
        limit = limits()[a.show, h]
        for p in places(rows, notes, limit):
            print("%-5s %-34s looks %d swept %d  shows %6.2f  moves %.3f glob %.2f light %.2f gain %.2f  free %.2f of %.2f  "
                  "jump %d stay %.2f seam %d dots %d%s%s%s%s" % (
                      p["kind"], p["name"][:34], p["looks"], p["swept"], p["shows"], p["disp"], p["glob"], p["light"], p["gain"],
                      p["free"], p["way"], p["hard"], p["stay"], p["seam"], p["pops"],
                      " cuts " + ",".join("%.2f" % c for c in p["cuts"]) if p["cuts"] else "", " still" if p["still"] else " runs away" if p["runs"] else "",
                      " a switch" if p["switch"] else " limit %.2f" % p["limit"] if p["limit"] < 9 else "",
                      "" if smooth(p) else "  NOT SMOOTH" if p["swept"] else "  shows nothing"))
        print("own seam %d, rivals %s, rounds that do not close %s" % (notes["cut"], notes["rival"], notes["wrap"]))
        print(table_line(a.show, h, rows, dict(notes, uneven=uneven(entries().get(a.show, []))), limit))
        return 0
    if a.faults:
        for n, (h, rows, notes) in sorted(measured().items()):
            if notes["cut"] > SEAM_TEXELS:
                print("%-36s seam of %d texels" % (n, notes["cut"]))
            seen = {}
            for size, look, text in notes["wrap"]:
                seen[text] = max(seen.get(text, 0), size)
            for text, size in seen.items(): # (a flash on the beat is meant; whatever else springs there is not)
                print("%-36s %s %d texels  %s" % (n, "music" if text in ENDS else "round", size, text))
        return 0
    if a.table:
        rows = [r.split("\t") for r in write_table().values()]
        n = np.array([len(r[2].split()) for r in rows])
        still = np.array([sum("z/" in x for x in r[2].split()) for r in rows])
        k = np.array([len(r[3].split()) for r in rows])
        if len(n):
            print("numbers a scene: median %d (%d for the music), none %d, under four %d, all twelve %d; knobs: median %d" % (
                np.median(n), np.median(n - still), (n == 0).sum(), (n < 4).sum(), (n == SLOTS).sum(), np.median(k)))
        return 0
    if a.report:
        have, limit = measured(), limits()
        P = [(n, p) for n, (h, rows, notes) in have.items() for p in places(rows, notes, limit[n, h])]
        print("%d scenes measured, %d places" % (len(have), len(P)))
        for kind in ("const", "knob"):
            Q = [(n, p) for n, p in P if p["kind"] == kind]
            seen = [(n, p) for n, p in Q if p["best"] > SHOWS]
            ok = [p for n, p in seen if smooth(p) and not p["switch"] and p["free"] > (0.03 if kind == "const" else 0.2)]
            print("%s: %d places, %d show something, %d of these are smooth, %d all their way, %d still" % (
                kind, len(Q), len(seen), len(ok), sum(p["free"] >= 0.99 * p["way"] for p in ok), sum(p["still"] for p in ok)))
            print("  not smooth: %d by their dots alone, %d by a seam alone, %d flicker, %d run away with the clock" % (
                sum(p["pops"] > POPS and not p["chaos"] and p["seam"] <= SEAM_TEXELS for n, p in seen),
                sum(p["pops"] <= POPS and not p["chaos"] and p["seam"] > SEAM_TEXELS for n, p in seen), sum(p["chaos"] for n, p in seen),
                sum(p["runs"] for n, p in seen)))
        return 0
    return 0


if __name__ == "__main__":
    sys.exit(main())
