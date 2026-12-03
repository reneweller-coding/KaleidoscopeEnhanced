# -*- coding: utf-8 -*-
r"""What the continuity watch found while the show ran: per scene the jumps, flat frames and flicker a minute.

    python Tools/watch_report.py                      # the live installation's count
    python Tools/watch_report.py path\to\kaleidoscope_watch.tsv
    python Tools/watch_report.py --preset Ambient --since 2026-12-04 --min-secs 60 --top 40

The app (Source/ContinuityWatch.h, RenderPipeline::updateWatch) appends one line per showing of a scene to
kaleidoscope_watch.tsv beside its settings file: when, the preset, the scene, the seconds judged and what was found
in them by the review bench's rules.  The bench (Tools/jump_screen.py) shows a scene for twenty seconds at one place
of one piece of music; this is every showing, with the user's music, for as long as the app has run -- so a scene
that leaps only at a drop, a stop or a change of photo collects its count here.

A scene is listed when it was judged for --min-secs in all (default 120: a single showing says little).  Sorted by
findings a minute.  The count is switched with the ini key continuityWatch (default on) or KALEIDO_WATCH=0|1|log.
"""
import argparse
import collections
import io
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT = os.path.join(ROOT, "dist", "KaleidoscopeVisualizer", "kaleidoscope_watch.tsv")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("file", nargs="?", default=DEFAULT)
    ap.add_argument("--preset", default="", help="only this preset's showings")
    ap.add_argument("--since", default="", help="only showings from this date on (2026-12-04 or 2026-12-04T20:00)")
    ap.add_argument("--min-secs", type=float, default=120.0, help="seconds judged in all before a scene is listed")
    ap.add_argument("--top", type=int, default=50)
    a = ap.parse_args()
    if not os.path.exists(a.file):
        print("no count yet: %s" % a.file)
        return 0
    rows = collections.defaultdict(lambda: [0, 0.0, 0, 0, 0, 0.0])    # showings, secs, jumps, flat, flicker, worst
    total = 0.0
    for line in io.open(a.file, encoding="utf-8"):
        c = line.rstrip("\n").split("\t")
        if len(c) < 8 or c[0].startswith("#") or c[0] == "when":
            continue
        if (a.preset and c[1] != a.preset) or (a.since and c[0] < a.since):
            continue
        try:
            secs, jumps, flat, flick, worst = float(c[3]), int(c[4]), int(c[5]), int(c[6]), float(c[7])
        except ValueError:
            continue
        r = rows[c[2]]
        r[0] += 1
        r[1] += secs
        r[2] += jumps
        r[3] += flat
        r[4] += flick
        r[5] = max(r[5], worst)
        total += secs
    listed = [(n, r) for n, r in rows.items() if r[1] >= a.min_secs]
    listed.sort(key=lambda x: -(x[1][2] + x[1][3] + x[1][4]) / x[1][1])
    print("%-38s %5s %7s %6s %6s %6s %7s %8s" % ("scene", "shown", "minutes", "jumps", "flat", "flick", "worst x",
                                                  "a minute"))
    shown = 0
    for n, r in listed[:a.top]:
        found = r[2] + r[3] + r[4]
        if found == 0:
            break
        print("%-38s %5d %7.1f %6d %6d %6d %7.1f %8.2f" % (n, r[0], r[1] / 60, r[2], r[3], r[4], r[5],
                                                          60.0 * found / r[1]))
        shown += 1
    clean = sum(1 for n, r in listed if r[2] + r[3] + r[4] == 0)
    print("%d scenes seen, %.1f hours judged; %d judged for %.0f s or more: %d with a finding, %d without"
          % (len(rows), total / 3600, len(listed), a.min_secs, len(listed) - clean, clean))
    return 0


if __name__ == "__main__":
    sys.exit(main())
