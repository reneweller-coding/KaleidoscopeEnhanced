# -*- coding: utf-8 -*-
r"""Each scene alone on the review bench for 78 s: what a scene does once in a while.

Tools/jump_screen.py gives a scene 25 s between two fades.  A zoom that wraps every 46 s, a count that starts over
with every fourth change of the harmony, colours that hang on the number of the turn -- such a scene passes there
more often than not (FordCirclesCascade, GravityLensingZoom and PowersOfTenZoom had passed: 03.12.2026,
docs/engine-internals.md (85)).  A scene that is alone in its preset keeps running (the scheduler starts no fade onto
the scene on screen), and jump_screen.py then measures the whole clip: three solos, 78 s, no fade.  This runs it so
for every scene named, one after the other, and collects the rows.

    python Tools/long_bench.py Long --scenes A,B,C            # these scenes
    python Tools/long_bench.py Long --scenes @list.txt        # the names from a file
    python Tools/long_bench.py Long --scenes @list.txt --calm # with a calm preset's audio (jump_screen.py --calm)
    python Tools/long_bench.py --report Long                  # what was measured

The rows land in .screen/jumps/<name>/long.tsv (as jump_screen.py's jumps.tsv); a scene measured before is skipped,
so a run that was stopped goes on where it was.  A scene with a jump keeps its video (.screen/jumps/<name>/<scene>/).
"""
import argparse
import io
import os
import re
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("name")
    ap.add_argument("--scenes", default="")
    ap.add_argument("--calm", action="store_true")
    ap.add_argument("--report", action="store_true")
    a = ap.parse_args()
    work = os.path.join(ROOT, ".screen", "jumps", a.name)
    os.makedirs(work, exist_ok=True)
    tsv = os.path.join(work, "long.tsv")
    if not a.report:
        spec = io.open(a.scenes[1:], encoding="utf-8").read() if a.scenes.startswith("@") else a.scenes
        names = [n.strip() for n in re.split(r"[,\s]+", spec) if n.strip()]
        done = set()
        if os.path.exists(tsv):
            done = {l.split("\t")[0] for l in io.open(tsv, encoding="utf-8") if l.strip()}
        todo = [n for n in names if n not in done]
        print("%d scenes, %d measured before, %d to go" % (len(names), len(done), len(todo)), flush=True)
        for n in todo:
            sub = "%s/%s" % (a.name, n)
            d = os.path.join(ROOT, ".screen", "jumps", a.name, n)
            shutil.rmtree(d, ignore_errors=True)
            cmd = [sys.executable, os.path.join(ROOT, "Tools", "jump_screen.py"), sub, "--keep", "--scenes", n]
            if a.calm:
                cmd.append("--calm")
            subprocess.run(cmd, capture_output=True, text=True)
            rows = []
            one = os.path.join(d, "jumps.tsv")
            if os.path.exists(one):
                rows = [l for l in io.open(one, encoding="utf-8") if l.strip()]
            if not rows:
                rows = ["%s\t-1\t0\t0\t-1\t\t0\t0\n" % n]  # not on screen (a lab, an unknown name): marked, not retried
            with io.open(tsv, "a", encoding="utf-8") as o:
                o.write("".join(rows))
            r = rows[0].rstrip("\n").split("\t")
            hit = int(r[1]) > 0 or int((r + ["0"] * 8)[7] or 0) >= 3
            if not hit:
                shutil.rmtree(d, ignore_errors=True)   # nothing to read: the video goes
            print("%-34s jumps %s  worst %s  steps %s  flick %s" % (n, r[1], r[2], (r + [""] * 8)[6], (r + [""] * 8)[7]),
                  flush=True)
    rows = [l.rstrip("\n").split("\t") for l in io.open(tsv, encoding="utf-8") if l.strip()]
    rows = [r + [""] * (8 - len(r)) for r in rows]
    bad = [r for r in rows if int(r[1]) > 0]
    flick = [r for r in rows if int(r[7] or 0) >= 3]
    print("%d scenes measured for 78 s each: %d with a jump, %d flickering (3 frames or more)" % (
        len(rows), len(bad), len(flick)))
    for r in sorted(bad, key=lambda r: -float(r[2])):
        print("  jump   %-34s %3s x %5s  at %s" % (r[0], r[1], r[2], r[5]))
    for r in sorted(flick, key=lambda r: -int(r[7])):
        print("  flick  %-34s %3s frames" % (r[0], r[7]))


if __name__ == "__main__":
    main()
