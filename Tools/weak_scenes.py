# -*- coding: utf-8 -*-
r"""The scenes that show little: dark, empty or standing -- from the measures a bench run kept.

    python Tools/weak_scenes.py Full2 Full2a                 # the lists on the screen
    python Tools/weak_scenes.py Full2 Full2a --md docs\weak-scenes.md --top 60

Tools/jump_screen.py keeps every chunk's per-frame measures (stats_<scene>.npz: the frame's mean colour, its spatial
deviation and its change from the frame before).  They were kept to read a finding again without rendering; they
also say, for every scene of the catalogue and at no further cost, how much there is to see:

    dark     the median light of its window (R + G + B of 765): a scene under DARK of full light shows next to nothing
    empty    the median spatial deviation of the grey frame (8 bit): under EMPTY the frame is one even field
    still    the median change from frame to frame (normalised pictures): under STILL nothing moves

A scene on one of the lists is not broken -- a night sky is dark, a mandala may stand -- but it is where a round of
looking at the pictures (and of "Aufmoebeln") starts.  A scene shown twice counts with its weaker showing.  The
measure is the bench's: some twenty seconds at one place of the music.
"""
import argparse
import glob
import io
import os
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DARK, EMPTY, STILL = 0.05, 6.0, 0.010


def load(runs):
    """{scene: (light share, deviation, motion, seconds)} over the runs' kept measures (the weaker showing)."""
    out = {}
    for run in runs:
        for f in sorted(glob.glob(os.path.join(ROOT, ".screen", "jumps", run, "stats_*.npz"))):
            z = np.load(f)
            fps = float(z["fps"])
            light = z["m"].sum(axis=1) / 765.0
            for name, a, b in zip(z["names"], z["a"], z["b"]):
                i0, i1 = int(a * fps), min(int(b * fps), len(z["d"]))
                if i1 - i0 < 3 * fps:
                    continue
                row = (float(np.median(light[i0:i1])), float(np.median(z["sd"][i0:i1])),
                       float(np.median(z["d"][i0:i1])), (i1 - i0) / fps)
                name = str(name)
                old = out.get(name)
                if old is None or (row[0] + row[1] / 60.0) < (old[0] + old[1] / 60.0):
                    out[name] = row
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("runs", nargs="+", help="bench runs under .screen/jumps (their stats_*.npz)")
    ap.add_argument("--top", type=int, default=40)
    ap.add_argument("--md", default="", help="write the lists as a Markdown file")
    a = ap.parse_args()
    s = load(a.runs)
    if not s:
        print("no kept measures in", ", ".join(a.runs))
        return 1
    lists = [
        ("Dark", "median light under %.0f %% of full" % (100 * DARK), sorted((v[0], n) for n, v in s.items() if v[0] < DARK)),
        ("Empty", "median spatial deviation under %.0f of 255, and not dark" % EMPTY,
         sorted((v[1], n) for n, v in s.items() if v[1] < EMPTY and v[0] >= DARK)),
        ("Still", "median frame change under %.3f, neither dark nor empty" % STILL,
         sorted((v[2], n) for n, v in s.items() if v[2] < STILL and v[0] >= DARK and v[1] >= EMPTY)),
    ]
    lines = []
    for title, rule, rows in lists:
        lines.append("## %s -- %s: %d of %d scenes" % (title, rule, len(rows), len(s)))
        lines.append("")
        lines.append("| scene | light | deviation | motion |")
        lines.append("|---|---:|---:|---:|")
        for _, n in rows[:a.top]:
            v = s[n]
            lines.append("| %s | %.1f %% | %.1f | %.4f |" % (n, 100 * v[0], v[1], v[2]))
        if len(rows) > a.top:
            lines.append("| ... %d more | | | |" % (len(rows) - a.top))
        lines.append("")
    med = np.median(np.array(list(s.values())), axis=0)
    head = ["# The scenes that show little",
            "",
            "From the per-frame measures the review bench kept (`Tools/weak_scenes.py %s`): %d scenes; the catalogue's"
            % (" ".join(a.runs), len(s)),
            "medians are %.1f %% of full light, a spatial deviation of %.1f and a frame change of %.4f."
            % (100 * med[0], med[1], med[2]),
            "A scene on a list is not broken; it is where looking at the pictures starts.  Each scene was measured for",
            "some twenty seconds at one place of the music.",
            ""]
    text = "\n".join(head + lines)
    if a.md:
        io.open(a.md, "w", encoding="utf-8", newline="\n").write(text)
        print("%s: %s" % (a.md, ", ".join("%s %d" % (t, len(r)) for t, _, r in lists)))
    else:
        sys.stdout.write(text + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
