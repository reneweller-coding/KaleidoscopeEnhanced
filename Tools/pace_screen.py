# -*- coding: utf-8 -*-
r"""How fast the pictures of a jump screening really move: screen heights a second, for the whole frame and for its corners.

jump_screen.py finds what jumps, flickers and blinks.  A picture that merely races is none of these: every frame follows
from the one before, only too fast to look at.  Twice in the labs (docs/engine-internals.md (111), (112)) such a race
was seen only as a few tiles "blinking in place" -- a lever: a slow turn about the middle of the screen, of a wall that
lies nine screen heights away from it.

The pace is the change from frame to frame over the picture's own slope, |dI/dt| / |grad I|, on frames blurred so far
that the motion stays inside the filter.  A cross-fade counts as motion too, so read the second beside the film.  Every
showing of a scene is measured on its own (up to 24 s of it), second by second:

    median   the pace of the whole frame in the middle second
    p95      ... in its fastest seconds (a change of acts, a flight that sets in)
    corner   the fastest second of any of the 6 x 4 fields of the frame: a corner that races while the middle stands

    python Tools/jump_screen.py MyRun --labs --keep --scenes StripLab,GlassLab      # --keep: this needs the films
    python Tools/pace_screen.py MyRun                         # every showing, the fastest corners first
    python Tools/pace_screen.py MyRun --only '^StripLab' --seconds    # second by second, with the music's events
    python Tools/pace_screen.py 'Lab26i*'                     # several runs at once

For comparison: the labs' median is 0.06 screen heights a second; from about 0.5 on a finely drawn picture is hard to
follow, and at 1.0 a thing crosses the frame in a second.  The table goes to .screen/jumps/<run>/pace.tsv.
"""
import argparse
import glob
import os
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "Tools"))
import jump_screen as js  # noqa: E402

W, H, BLUR, FPS = 160, 90, 5, js.FPS
ACROSS, DOWN = 6, 4                # the fields of the frame that are measured on their own
LONGEST = 24.0                     # seconds of a showing that are read
FLAT, FLAT_FIELD = 0.2, 0.4        # the slope (8 bit a pixel) below which a picture, a field counts as flat


def box(f, k):
    """The frames (n x H x W) averaged over k x k pixels."""
    for ax in (1, 2):
        c = np.cumsum(np.concatenate([np.zeros_like(np.take(f, [0], ax)), f], ax), ax)
        n = f.shape[ax]
        f = (np.take(c, range(k, n + 1), ax) - np.take(c, range(0, n + 1 - k), ax)) / k
    return f


def read(film, a, b):
    """The film from second a to b as small grey frames, blurred."""
    raw = subprocess.run(["ffmpeg", "-v", "error", "-threads", "1", "-ss", "%.2f" % a, "-i", film, "-t", "%.2f" % (b - a),
                          "-vf", "scale=%d:%d:flags=area,format=gray" % (W, H), "-f", "rawvideo", "-"],
                         capture_output=True).stdout
    f = np.frombuffer(raw, np.uint8)
    return box(f[:len(f) // (W * H) * W * H].reshape(-1, H, W).astype(np.float32), BLUR)


def pace(change, slope, flat):
    """The mean pace of every whole second, in screen heights a second."""
    v = change.mean((1, 2)) / np.maximum(slope.mean((1, 2)), flat) / H * FPS
    k = len(v) // FPS
    return v[:k * FPS].reshape(k, FPS).mean(1)


def measure(job):
    """(scene, start, the frame's pace second by second, the fastest second of the fastest field) of one showing."""
    name, film, a, b = job
    f = read(film, a, b)
    if len(f) < FPS + 2:
        return None
    slope = np.hypot(np.diff(f, axis=2)[:, :-1], np.diff(f, axis=1)[:, :, :-1])[:-1]
    change = np.abs(np.diff(f, axis=0))[:, :-1, :-1]
    h, w = slope.shape[1] // DOWN, slope.shape[2] // ACROSS
    corner = 0.0
    for y in range(DOWN):
        for x in range(ACROSS):
            cut = (slice(None), slice(y * h, (y + 1) * h), slice(x * w, (x + 1) * w))
            corner = max(corner, float(pace(change[cut], slope[cut], FLAT_FIELD).max()))
    return name, a, pace(change, slope, FLAT), corner


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("run", help="the run's name (jump_screen.py ... --keep), or a pattern")
    ap.add_argument("--only", default="", help="scenes whose name matches this expression")
    ap.add_argument("--seconds", action="store_true", help="print the pace second by second, with the music's events")
    ap.add_argument("--top", type=int, default=30, help="how many showings to print")
    a = ap.parse_args()
    jobs, events = [], {}
    for log in sorted(glob.glob(os.path.join(ROOT, ".screen", "jumps", a.run, "TestJump*.log"))):
        film = log[:-4] + ".mp4"
        if not os.path.exists(film):
            continue
        with open(log, encoding="utf-8", errors="replace") as fh:
            text = fh.read()
        events[film] = [(e[:3], float(t)) for e, t in
                        re.findall(r"^(SECTION change|DROP|BREAK: stop).*?t=([0-9.]+)s", text, re.M)]
        for name, t0, t1 in js.windows(text, 1e9):
            if not a.only or re.search(a.only, name):
                jobs.append((name, film, t0, min(t1, t0 + LONGEST)))
    if not jobs:
        sys.exit("no film of %s under .screen/jumps (jump_screen.py --keep)" % a.run)
    with ThreadPoolExecutor(3) as pool:
        got = [(j, r) for j, r in zip(jobs, pool.map(measure, jobs)) if r]
    got.sort(key=lambda jr: -jr[1][3])
    tables = {}
    for (name, film, _, _), (_, t0, sec, corner) in got:
        tables.setdefault(os.path.dirname(film), []).append(
            "%s\t%.1f\t%.2f\t%.2f\t%.2f" % (name, t0, np.median(sec), np.percentile(sec, 95), corner))
    if not a.only:
        for folder, lines in tables.items():
            with open(os.path.join(folder, "pace.tsv"), "w", encoding="utf-8", newline="\n") as fh:
                fh.write("scene\tstart\tmedian\tp95\tcorner\n" + "\n".join(lines) + "\n")
    print("%-28s %7s %7s %7s %7s" % ("scene", "start", "median", "p95", "corner"))
    for (name, film, _, _), (_, t0, sec, corner) in got[:a.top]:
        print("%-28s %7.1f %7.2f %7.2f %7.2f" % (name, t0, np.median(sec), np.percentile(sec, 95), corner))
        if a.seconds:
            print("    " + " ".join("%.2f" % x for x in sec) + "   "
                  + " ".join("%s@%.0f" % (e, t - t0) for e, t in events[film] if t0 - 5.0 < t < t0 + len(sec)))
    med = [float(np.median(r[2])) for _, r in got]
    print("%d showings, the median pace %.2f; %d over 0.5 in their fastest seconds, %d with a corner over 1.0" % (
        len(got), np.median(med), sum(np.percentile(r[2], 95) > 0.5 for _, r in got), sum(r[3] > 1.0 for _, r in got)))


if __name__ == "__main__":
    main()
