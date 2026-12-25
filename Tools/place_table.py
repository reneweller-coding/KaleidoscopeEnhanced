# -*- coding: utf-8 -*-
r"""The places of the 2D scenes: which numbers and knobs may move, and what they do (docs/engine-internals.md (120)).

The modulation and the music move numbers inside the scenes' shaders.  Source/ShaderModScan.h reads from the text which
ones may move; it has to hold back a third of them, because the text does not prove them harmless.  This tool has the
program measure them instead (Source/PlaceProbe.h): every scene is shown for a second on the review bench, and out of
sight it is drawn again and again with one number at a time moved a little further, at three moments and with other
knobs.  A number that may move changes the picture little by little; one that may not makes a piece of it jump.

    python Tools/place_table.py --run                     # measure every 2D scene of Komplett (about an hour and a half)
    python Tools/place_table.py --run --part 3/16         # one of sixteen parts of them
    python Tools/place_table.py --run --scenes A,B        # only these
    python Tools/place_table.py --run --missing           # what no run has measured yet, or in another version
    python Tools/place_table.py --table                   # write Engine/places.tsv from everything measured
    python Tools/place_table.py --report                  # how many places the scenes have, and what they do
    python Tools/place_table.py --show NAME               # what was measured of one scene

The measurements lie in .screen/places/ (raw_*.tsv, one line per scene, moment and place); the table is a file of the
repository, one line a scene with the hash of its source: a scene that has changed since falls back to the scan.
"""
import argparse
import collections
import glob
import io
import os
import re
import subprocess
import sys

import numpy as np

import jump_screen as bench

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = os.path.join(ROOT, ".screen", "places")
TABLE = os.path.join(ROOT, "Engine", "places.tsv")
RELEASE = os.path.join(ROOT, "Release")
CHUNK = 60                 # scenes a preset
FIELDS = ("scene look kind place vis disp glob whole light gain mean contrast far steps step stay fine worst curve").split()

# What counts as smooth: no area larger than this may change at once in any step of any look (texels of 480 x 272 inside
# such areas) ...
JUMP_TEXELS = 12
# ... and a sixteenth of a step may leave no area changed, nor more than this share of a step's change.
STAY = 0.35
FINE_TEXELS = 12
# A place that changes less than this over its whole way (the change over the picture's contrast) shows nothing.
SHOWS = 0.05
SLOTS = 12                 # EffectShader::ModSlots


def source_hash(path):
    """FNV-1a of a shader's source as the program reads it: what the table's line is valid for."""
    h = 1469598103934665603
    for c in open(path, "rb").read().replace(b"\r\n", b"\n"):
        h = ((h ^ c) * 1099511628211) & 0xFFFFFFFFFFFFFFFF
    return "%016x" % h


def scene_path(name):
    """The source of a 2D scene."""
    return os.path.join(ROOT, "Scene2D", name + ".frag")


def run_chunk(tag, names, scenes, plain, cross):
    """Shows some scenes for a second each while the program measures them; returns the names it has measured."""
    os.makedirs(WORK, exist_ok=True)
    preset = "TestPlaces%s" % tag
    path = os.path.join(ROOT, "Presets", preset + ".xml")
    raw = os.path.join(WORK, "raw_%s.tsv" % tag)
    body = "".join(scenes[n] for n in names)
    body = re.sub(r' (?:min|max)TimeSolo="[^"]*"', "", body)
    body = body.replace("<TextureShader ", '<TextureShader minTimeSolo="1" maxTimeSolo="1" ') + plain + cross
    io.open(path, "w", encoding="utf-8").write(
        '<?xml version="1.0" encoding="utf-8" ?>\n<configuration ImageDirectory="..\\\\Images" ConfigurationName="%s"'
        ' hidden="true" >\n%s</configuration>\n' % (preset, body))
    secs = 2.0 * (len(names) + 2) + 6
    wav = bench.music(secs, WORK)
    ini = os.path.join(WORK, preset + ".ini")
    io.open(ini, "w").write("")
    for old in (raw,):
        if os.path.exists(old):
            os.replace(old, old + ".old")
    env = dict(os.environ, KALEIDO_SETTINGS=ini, KALEIDO_NO_ACTIVATE="1", KALEIDO_MAX_RUNTIME_SECS="2400", KALEIDO_SEED="7",
               KALEIDO_NP_FAKE="none|none@999999", KALEIDO_PLACES=raw, KALEIDO_FADE_LOG="1")
    video = os.path.join(WORK, preset + ".mp4")
    try:
        r = subprocess.run([os.path.join(RELEASE, os.environ.get("KALEIDO_EXE", "Kaleidoscope.exe")), "-c", preset, "-e", wav,
                            "-g", "480x270", "-p", "30", "-d", video, "-t", "0"], cwd=RELEASE, env=env, capture_output=True,
                           text=True, encoding="utf-8", errors="replace", timeout=2700)
        log = (r.stdout or "") + (r.stderr or "")
    finally:
        os.remove(path)
    io.open(os.path.join(WORK, preset + ".log"), "w", encoding="utf-8").write(log)
    if os.path.exists(video):
        os.unlink(video)
    got = set()
    if os.path.exists(raw):
        for line in io.open(raw, encoding="utf-8", errors="replace"):
            f = line.rstrip("\n").split("\t")
            if len(f) > 2 and f[1] == "-1":
                got.add(stem(f[0]))
    # which version of each source was measured
    with io.open(os.path.join(WORK, "raw_%s.hash" % tag), "w", encoding="utf-8") as o:
        for n in sorted(got):
            o.write("%s\t%s\n" % (n, source_hash(scene_path(n))))
    return got


def stem(name):
    """A shader's name without folder and ending."""
    return re.sub(r".*[\\/]", "", name).replace(".frag", "")


def measured():
    """Everything measured: {scene: (hash, [rows])}, the newest run of a scene first come."""
    out = {}
    for path in sorted(glob.glob(os.path.join(WORK, "raw_*.tsv")), key=os.path.getmtime, reverse=True):
        side = path[:-4] + ".hash"
        if not os.path.exists(side):
            continue
        hashes = dict(l.rstrip("\n").split("\t") for l in io.open(side, encoding="utf-8"))
        rows = collections.defaultdict(list)
        for line in io.open(path, encoding="utf-8", errors="replace"):
            f = line.rstrip("\n").split("\t")
            if len(f) == len(FIELDS):
                d = dict(zip(FIELDS, f))
                for k in "vis disp glob whole light gain mean contrast far step stay".split():
                    d[k] = float(d[k])
                for k in "look steps fine worst".split():
                    d[k] = int(d[k])
                rows[stem(d["scene"])].append(d)
        for n, h in hashes.items():
            out.setdefault(n, (h, rows.get(n, [])))
    return out


def free_way(curve, limit):
    """How far a place may go to either side (share of its way) before a step jumps by more than the limit's size."""
    size = [0 if c == "0" else 2 ** ((int(c) if c.isdigit() else ord(c) - 87) - 1) for c in curve]
    n = len(size)
    lo = next((k for k in range(n // 2) if size[n // 2 - 1 - k] > limit), n // 2)
    hi = next((k for k in range(n - n // 2) if size[n // 2 + k] > limit), n - n // 2)
    return lo / max(n // 2, 1), hi / max(n - n // 2, 1)


def places(rows):
    """The places of one scene: [{name, kind, smooth, far, shows, ...}] from its rows (one per moment and place)."""
    by = collections.OrderedDict()
    for r in rows:
        by.setdefault((r["kind"], r["place"]), []).append(r)
    out = []
    for (kind, name), rs in by.items():
        swept = [r for r in rs if r["steps"] > 0]
        chaos = any(r["stay"] > STAY or r["fine"] > FINE_TEXELS for r in swept)
        ways = [min(free_way(r["curve"], JUMP_TEXELS)) * r["far"] for r in swept]
        far = min(ways) if ways else 0.0
        shows = [r["vis"] * r["far"] for r in rs]
        out.append(dict(kind=kind, name=name, looks=len(rs), swept=len(swept), chaos=chaos, far=far,
                        wanted=min([r["far"] for r in swept] or [0]), shows=float(np.median(shows)), best=max(shows),
                        disp=float(np.median([r["disp"] for r in rs])), glob=float(np.median([r["glob"] for r in rs])),
                        light=float(np.median([r["light"] for r in rs])), gain=float(np.median([r["gain"] for r in rs])),
                        worst=max([r["worst"] for r in swept] or [0]), stay=max([r["stay"] for r in swept] or [0])))
    return out


def choose(ps):
    """The numbers a scene offers, the best first, and its knobs: [(name, way)], [(name, way)].

    A place is offered when it is smooth as far as it may go and shows something on that way.  The best ones reach what
    a voice of the music wants to show (MusicPatch.h), bend or move things rather than only light them, do not turn or
    zoom the picture as a whole, and do so at every moment."""
    nums, knobs = [], []
    for p in ps:
        if p["chaos"] or not p["swept"] or p["far"] < (0.03 if p["kind"] == "const" else 0.2):
            continue
        shows = p["shows"] * p["far"] / max(p["wanted"], 1e-6)
        if p["kind"] == "knob":
            knobs.append((p["name"], p["far"]))
            continue
        if max(shows, 0.5 * p["best"] * p["far"] / max(p["wanted"], 1e-6)) < SHOWS:
            continue
        score = min(shows / 0.5, 1.0) * (1 - 0.5 * p["light"]) * (0.35 if p["glob"] > 0.7 else 1.0) * (0.4 + 0.6 * p["swept"] / p["looks"])
        nums.append((score, p["name"].split(" ")[0], p["far"]))
    nums.sort(reverse=True)
    return [(n, f) for s, n, f in nums[:SLOTS]], knobs


def write_table():
    """Engine/places.tsv from everything measured."""
    have = measured()
    rows, stale = [], 0
    for n in sorted(have):
        h, rs = have[n]
        if not os.path.exists(scene_path(n)) or source_hash(scene_path(n)) != h:
            stale += 1
            continue
        nums, knobs = choose(places(rs))
        rows.append("%s\t%s\t%s\t%s\n" % (n, h, " ".join("%s:%.2f" % x for x in nums), " ".join("%s:%.2f" % x for x in knobs)))
    with io.open(TABLE, "w", encoding="utf-8", newline="\n") as o:
        o.write("# The places of the 2D scenes, measured by Tools/place_table.py (docs/engine-internals.md (120)): the shader, the\n"
                "# hash of its source, the numbers that may move with how far each may go to either side (relative), the best\n"
                "# first, and the knobs that may (halves of their range).  A scene that has changed since falls back to the scan.\n")
        o.writelines(rows)
    print("%s: %d scenes (%d have changed since they were measured)" % (os.path.relpath(TABLE, ROOT), len(rows), stale))
    return rows


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--run", action="store_true")
    ap.add_argument("--part", default="1/1")
    ap.add_argument("--scenes", default="")
    ap.add_argument("--missing", action="store_true")
    ap.add_argument("--tag", default="")
    ap.add_argument("--table", action="store_true")
    ap.add_argument("--report", action="store_true")
    ap.add_argument("--show", default="")
    a = ap.parse_args()
    if a.run:
        scenes, plain, cross = bench.blocks()
        names = sorted(n for n in scenes if os.path.exists(scene_path(n)) and not bench.lab_kind(n))
        if a.scenes:
            wish = io.open(a.scenes[1:], encoding="utf-8").read() if a.scenes[0] == "@" else a.scenes
            names = [n for n in re.split(r"[,\s]+", wish) if n in scenes]
        if a.missing:
            have = measured()
            names = [n for n in names if have.get(n, ("",))[0] != source_hash(scene_path(n))]
        k, n_parts = (int(x) for x in a.part.split("/"))
        names = names[k - 1::n_parts]
        done = 0
        for i in range(0, len(names), CHUNK):
            some = names[i:i + CHUNK]
            tag = "%s%02d_%02d" % (a.tag, k, i // CHUNK)
            got = run_chunk(tag, some, scenes, plain, cross)
            done += len(got & set(some))
            left = sorted(set(some) - got)
            print("%s: %d of %d measured%s" % (tag, len(got & set(some)), len(some), (", not: " + " ".join(left[:8])) if left else ""), flush=True)
        print("measured %d of %d scenes" % (done, len(names)))
        return 0 if done == len(names) else 1
    if a.show:
        h, rows = measured()[a.show]
        for p in places(rows):
            print("%-5s %-34s looks %d swept %d  shows %5.2f (best %5.2f)  moves %.3f glob %.2f light %.2f gain %.2f  free %.2f of %.2f  worst %d stay %.2f%s" % (
                p["kind"], p["name"][:34], p["looks"], p["swept"], p["shows"], p["best"], p["disp"], p["glob"], p["light"], p["gain"], p["far"], p["wanted"], p["worst"], p["stay"], "  CHAOS" if p["chaos"] else ""))
        return 0
    if a.table:
        rows = [r.rstrip("\n").split("\t") for r in write_table()]
        n = np.array([len(r[2].split()) for r in rows])
        k = np.array([len(r[3].split()) for r in rows])
        if len(n):
            print("numbers a scene: median %d, none %d, under four %d, all twelve %d; knobs: median %d" % (np.median(n), (n == 0).sum(), (n < 4).sum(), (n == SLOTS).sum(), np.median(k)))
        return 0
    if a.report:
        have = measured()
        P = [(n, p) for n, (h, rows) in have.items() for p in places(rows)]
        print("%d scenes measured, %d places" % (len(have), len(P)))
        for kind in ("const", "knob"):
            Q = [(n, p) for n, p in P if p["kind"] == kind]
            seen = [(n, p) for n, p in Q if p["best"] > SHOWS]
            ok = [(n, p) for n, p in seen if not p["chaos"] and p["far"] >= 0.6 * p["wanted"]]
            print("%s: %d places, %d show something, %d of these are smooth" % (kind, len(Q), len(seen), len(ok)))
        return 0
    return 0


if __name__ == "__main__":
    sys.exit(main())
