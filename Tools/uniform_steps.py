# -*- coding: utf-8 -*-
r"""The audio uniforms' steps from frame to frame, from the app's KALEIDO_UNIFORM_LOG.

A picture that jumps has either an input that jumped or a formula that turns a smooth input into a jump.  The jump
bench (Tools/jump_screen.py) sees the picture; this reads the inputs: the app writes every scalar audio uniform it
uploads, one CSV line a frame (EffectShader::flushUniformLog), when KALEIDO_UNIFORM_LOG names a file -- the bench
does so per chunk with --uniforms (<run>/TestJumpNN.uniforms.csv).

    python Tools/uniform_steps.py LOG.csv                 # per uniform: its range and its largest steps
    python Tools/uniform_steps.py LOG.csv --at 341.33     # what every uniform did in the frames around a moment
    python Tools/uniform_steps.py LOG.csv --loop 18.75    # the places of the large steps in a loop of the music

A step counts as large from a quarter of the uniform's range (the 1st to the 99th percentile of the run) in one
frame.  The musical clocks (a name with Phase or Pos in it) run from 0 to 1 and start over: their step is taken the
short way round.  A uniform that only grows (audioAdvance, audioPhase, audioHarmAdvance) is judged by its speed --
the step against the run's median step -- since it has no range.
"""
import argparse
import csv
import sys

import numpy as np

GROWING = ("audioAdvance", "audioPhase", "audioHarmAdvance", "audioRotPhase", "audioMelAdvance")


def load(path):
    """(names, times, values[frame, uniform]) of a uniform log; empty fields are NaN."""
    with open(path, newline="") as f:
        rows = list(csv.reader(f))
    names = rows[0][1:]
    data = np.array([[float(x) if x else np.nan for x in r[:len(names) + 1]] + [np.nan] * (len(names) + 1 - len(r))
                     for r in rows[1:] if r], dtype=np.float64)
    return names, data[:, 0], data[:, 1:]


def steps_of(name, v):
    """The per-frame steps of one uniform, and what a large one is measured against."""
    d = np.diff(v)
    if "Phase" in name and name not in GROWING or "Pos" in name:
        d = d - np.round(d)                      # a clock from 0 to 1: the short way round
        return d, 1.0
    if name in GROWING:
        med = np.nanmedian(np.abs(d))
        return d, max(4.0 * 20.0 * med, 1e-9)    # "large" = 20 times the usual step (as a quarter of 80 of them)
    ok = v[~np.isnan(v)]
    if len(ok) < 3:
        return d, np.nan
    lo, hi = np.percentile(ok, [1, 99])
    return d, max(hi - lo, 1e-9)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("log")
    ap.add_argument("--at", type=float, default=-1.0, help="seconds: the uniforms in the frames around this moment")
    ap.add_argument("--half", type=int, default=3, help="--at: frames before and after")
    ap.add_argument("--loop", type=float, default=0.0, help="the music's loop in seconds: where in it the large steps fall")
    ap.add_argument("--share", type=float, default=0.25, help="a large step: this share of the range in one frame")
    a = ap.parse_args()
    names, t, v = load(a.log)
    if a.at >= 0.0:
        i = int(np.argmin(np.abs(t - a.at)))
        lo, hi = max(1, i - a.half), min(len(t) - 1, i + a.half)
        print("frames %s" % " ".join("%.2f" % x for x in t[lo:hi + 1]))
        out = []
        for k, name in enumerate(names):
            d, rng = steps_of(name, v[:, k])
            if np.isnan(rng):
                continue
            seg = d[lo - 1:hi]
            worst = float(np.nanmax(np.abs(seg))) / rng if len(seg) else 0.0
            out.append((worst, name, v[lo:hi + 1, k]))
        for worst, name, vals in sorted(out, key=lambda x: -x[0])[:24]:
            print("%-20s %5.0f %%   %s" % (name, 100 * worst, " ".join("%.3f" % x for x in vals)))
        return 0
    print("%-20s %9s %9s  %7s  %5s  %s" % ("uniform", "low", "high", "largest", "large", "where (seconds)"))
    rows = []
    for k, name in enumerate(names):
        d, rng = steps_of(name, v[:, k])
        if np.isnan(rng):
            continue
        rel = np.abs(d) / rng
        rel[np.isnan(rel)] = 0.0
        big = np.where(rel > a.share)[0]
        ok = v[:, k][~np.isnan(v[:, k])]
        where = t[big + 1]
        if a.loop > 0.0:
            where = np.sort(where % a.loop)
        rows.append((float(rel.max()) if len(rel) else 0.0, name, float(ok.min()), float(ok.max()), len(big), where))
    for worst, name, lo, hi, n, where in sorted(rows, key=lambda x: -x[0]):
        print("%-20s %9.3f %9.3f  %5.0f %%  %5d  %s" % (name, lo, hi, 100 * worst, n,
                                                    " ".join("%.2f" % x for x in where[:10])))
    return 0


if __name__ == "__main__":
    sys.exit(main())
