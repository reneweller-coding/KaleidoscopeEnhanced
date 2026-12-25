#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""A music box as large as a house, in two pieces: the barrel with its pins, and the works round it.

The barrel turns about the X axis, which is the origin; its pins come up in front (-Z) and lift the comb's teeth.  In
the works' file the comb's teeth lie in a storey of their own, COMB over their place, and the pinion in the storey
PINION, so that a scene can bend the one and turn the other.
"""
import numpy as np

from bench import curve, move, rect, ring, turn
from heavens import brass, engraved, windows
from stuff import fbm, metal, mix, paint, rgb, step, wood

TEETH, STEPS = 48, 96                                            # the comb's teeth; steps of the tune round the barrel
R = 10.0                                                         # the barrel's radius
PIN = 0.62                                                       # how far a pin stands out
COMB, PINION = 60.0, 100.0                                       # the storeys of the teeth and of the pinion
WHEEL, SMALL = 96, 20                                            # teeth of the barrel's wheel and of the pinion


def tooth_x(j):
    """Where a tooth stands along the barrel: the bass on the left, once the file is written mirrored."""
    return (TEETH - 1) / 2 - j


def score():
    """The tune: a set of (tooth, step).  Broken chords over a slow bass, a melody on top; the same every time."""
    g = np.random.default_rng(1225)
    S = set()
    chords = [(0, 4, 7), (-3, 0, 4), (-7, -3, 0), (-5, -1, 2), (0, 4, 7), (-8, -5, 0), (-7, -3, 0), (-5, -1, 5)]
    top = 33
    for b, c in enumerate(chords):
        s = 12 * b
        for k, d in ((0, 0), (4, 7), (6, 0), (9, 5)):            # the bass
            S.add((9 + c[0] + d if 9 + c[0] >= 0 else c[0] + 21, s + k))
        for i in range(12):                                      # two hands of broken chords, one in twos, one in threes
            S.add((18 + c[(i * 2 + b) % 3] + (5 if i % 2 else 0), s + i))
            S.add((30 + c[(i + 2 * b) % 3] + (0 if i % 3 else 7), s + i))
            if i % 3 == 0:
                S.add((24 + c[(i // 3 + b) % 3], s + i))
        for i in ((0, 3, 4, 6, 8, 10, 11) if b % 2 else (0, 2, 3, 6, 9)):               # the melody, often in two voices
            top = int(np.clip(top + g.integers(-4, 5), 29, 47))
            S.add((top, s + i))
            if g.random() < 0.6:
                S.add((max(top - int(g.choice([3, 4, 5])), 24), s + i))
    return sorted((int(np.clip(t, 0, TEETH - 1)), s % STEPS) for t, s in S)


def toothed(r, n, m=5):
    """The outline of a wheel with n rounded teeth."""
    p, P = 2 * np.pi / n, []
    for i in range(n):
        for d, q in ((-0.32, r - 0.36), (-0.24, r - 0.05), (-0.10, r + 0.30), (0.10, r + 0.30), (0.24, r - 0.05), (0.32, r - 0.36)):
            P.append((q * np.cos((i + d) * p), q * np.sin((i + d) * p)))
    return np.array(P)


def barrel(b):
    """The barrel: a brass drum with a fine ring at every tooth's track, its pins, caps, the great wheel, the arbor."""
    L = TEETH / 2 + 1.6
    drum, cap, steel = brass(1.6, "c49a4c", 0.26), brass(1.2, "b88a40", 0.22), metal("b8bdc4", 0.16, 0.5, grime=0.3)

    def tracks(p):
        a = np.abs(np.modf(p.p[:, 0] + 0.5 + 100.0)[0] - 0.5)
        u = np.arctan2(p.p[:, 1], p.p[:, 2]) / (2 * np.pi) * STEPS + 100.5
        t = np.abs(np.modf(u)[0] - 0.5) / STEPS * 2 * np.pi * R
        return 0.26 * step(0.022, 0.010, a) + 0.10 * step(0.016, 0.006, t) * (np.abs(p.p[:, 0]) < L - 1.0)
    with b.at(turn("z", -90)):
        b.lathe([(R, y) for y in np.linspace(-L, L, 9)], engraved(drum, tracks, "2a1a08", 0.012), 160)
        for s in (-1, 1):
            P = [(R, L), (R + 0.22, L + 0.05), (R + 0.22, L + 0.55), (R - 0.10, L + 0.75), (R - 0.9, L + 0.78), (R - 1.1, L + 0.55), (3.0, L + 0.50), (2.7, L + 0.8), (1.5, L + 0.9), (1.4, L + 2.2), (0.9, L + 2.3), (0.9, L + 5.6), (0, L + 5.6)]
            if s > 0:
                b.lathe(P, cap, 120)
            else:
                b.lathe([(r, -y) for r, y in P][::-1], cap, 120)
            for i in range(8):
                a = np.radians(45 * i + 10)
                q = np.array([6.0 * np.cos(a), s * (L + 0.52), 6.0 * np.sin(a)])
                b.lathe([(0.42, 0), (0.42, 0.12), (0.30, 0.22), (0, 0.22)] if s > 0 else [(0, -0.22), (0.30, -0.22), (0.42, -0.12), (0.42, 0)], steel, 16, warp=lambda G, q=q: G + q)
    with b.at(move(L + 1.9, 0, 0), turn("y", 90)):               # the great wheel
        b.plate(toothed(R + 1.6, WHEEL), 0.9, cap, windows(2.4, R - 0.4, 6, 1.0), 0.05)
    for j, s in score():
        a = 2 * np.pi * s / STEPS
        d = np.array([0.0, np.sin(a), np.cos(a)])
        o = np.array([tooth_x(j), 0, 0])
        b.tube(o + d * (R - 0.05), o + d * (R + PIN), 0.16, steel, 0.10, n=8)


def works(b):
    """The comb on its bed, the bedplate, the bearings, the pinion with its fly, the case's floor."""
    steel = metal("aeb6c2", 0.20, 0.8, grime=0.45, brushed=0.5, axis=2)
    bed, dark, blue = brass(2.0, "b98e46", 0.30), metal("4a4e55", 0.36, 1.2, grime=0.6), metal("22345e", 0.18, 0.6, grime=0.3)
    root = -27.0
    with b.part(group=1), b.at(move(0, COMB, 0)):                # the teeth: a tooth tapers to its tip, the bass ones are long
        for j in range(TEETH):
            x, k = tooth_x(j), 1 - j / (TEETH - 1)
            back = -19.5 - 6.0 * k
            z = np.array([back, back * 0.72 + 0.28 * -11.6, -13.4, -11.6, -10.75, -10.30])
            h = np.array([0.80, 0.66, 0.52, 0.46, 0.38, 0.16]) * (0.75 + 0.25 * k)
            w = np.array([0.43, 0.43, 0.42, 0.40, 0.24, 0.13])
            b.sweep(np.stack([np.full(6, x), 0.10 - h / 2, z], 1), rect(2.0, 1.0, 0.0), steel, np.stack([w, h], 1), up=(0, 1, 0))
            if k > 0.35:                                         # lead under the bass teeth
                b.box((x, -0.85 - 0.5 * k, -13.3), (0.72, 0.9 + 0.8 * k, 2.2), dark, 0.05)
    with b.part(group=0):
        H = TEETH / 2
        b.box((0, -0.15, (root - 25.6) / 2 - 0.35), (2 * H, 0.9, 2.6), steel, 0.08, "x")
        for j in range(0, TEETH, 1):                             # each tooth's root on the comb's plate
            k = 1 - j / (TEETH - 1)
            back = -19.5 - 6.0 * k
            b.box((tooth_x(j), -0.22, (back + root) / 2 + 0.2), (0.98, 0.80, back - root + 0.9), steel, 0.0, "z")
        b.box((0, -1.6, -26.6), (2 * H + 1.0, 2.2, 4.6), bed, 0.12, "x")
        for i in range(9):                                       # the comb's screws, blued, with slots
            q = np.array([(i - 4) * 5.4, 0.30, -26.6])
            b.lathe([(1.15, 0), (1.15, 0.08), (0.95, 0.16)], bed, 32, warp=lambda G, q=q: G + q)
            b.lathe([(0.86, 0.05), (0.86, 0.46), (0.74, 0.62), (0, 0.68)], blue, 32, warp=lambda G, q=q: G + q)
            with b.at(move(*(q + (0, 0.67, 0))), turn("y", 37 * i)):
                b.box((0, 0, 0), (1.5, 0.05, 0.17), dark)
        # the bedplate, its feet, the bearings
        b.box((0, -13.0, -8.0), (72.0, 1.4, 48.0), bed, 0.25, "x")
        for z in (-23.0,):
            for x in (-18.0, 0.0, 18.0):
                b.box((x, -7.6, z - 3.6), (3.0, 9.8, 3.4), bed, 0.3)
                b.box((x, -11.9, z - 3.6), (5.0, 1.0, 6.0), bed, 0.2)
        for s in (-1, 1):
            x = s * (H + 6.6)
            o = np.array([(-6.5, -12.3), (6.5, -12.3), (5.2, -9.5), (3.1, -2.5), (2.9, 0.4), (2.1, 2.1), (0, 2.9), (-2.1, 2.1), (-2.9, 0.4), (-3.1, -2.5), (-5.2, -9.5)])
            with b.at(move(x, 0, 0), turn("y", 90)):
                b.plate(o, 1.8, bed, (np.stack([1.02 * np.cos(np.linspace(0, 2 * np.pi, 25)[:-1]), 1.02 * np.sin(np.linspace(0, 2 * np.pi, 25)[:-1])], 1), ring(20, 1.6) + (0, -7.6)), 0.12)
            for z in (-4.8, 4.8):
                b.lathe([(0.8, 0), (0.8, 0.35), (0.65, 0.5), (0, 0.55)], blue, 24, warp=lambda G, x=x, z=z: G + (x + 0.0, -12.28 + 0.0, z * 1.0))
        for x in (-33.0, 33.0):
            for z in (-28.5, 12.5):
                b.lathe([(1.5, 0), (1.5, 0.3), (1.25, 0.45), (1.25, 0.5)], bed, 36, warp=lambda G, x=x, z=z: G + (x, -12.35, z))
                b.lathe([(1.1, 0.3), (1.1, 0.8), (0.9, 1.0), (0, 1.1)], blue, 36, warp=lambda G, x=x, z=z: G + (x, -12.35, z))
        b.box((0, -15.4, -8.0), (110.0, 2.0, 86.0), wood("walnut", 7.0, 0.28, 0.7, 0.2), 0.3, "x")
        # the post of the pinion's bearing
        b.box((H + 9.6, -7.0, 13.0), (1.4, 11.6, 3.4), bed, 0.2)
        b.lathe([(1.5, -0.8), (1.5, 0.8), (1.1, 0.95), (0, 0.95)], bed, 36, warp=lambda G: G[..., [1, 0, 2]] * (1, 1, -1) + (H + 9.6, -0.6, 13.0))
    with b.part(group=2), b.at(move(0, PINION, 0)):              # the pinion, a wheel and a fly on one arbor
        with b.at(move(0, 0, 0), turn("y", 90)):
            b.plate(toothed((R + 1.6) * SMALL / WHEEL, SMALL), 1.5, dark, bevel=0.06)
            b.tube((0, 0, -9.0), (0, 0, 5.2), 0.55, blue, n=20)
            with b.at(move(0, 0, -3.4)):
                b.plate(toothed(5.2, 60), 0.5, bed, windows(1.3, 4.3, 5, 0.6), 0.04)
            for a in (0, 90, 180, 270):
                with b.at(move(0, 0, -7.6), turn("z", a), move(0, 2.6, 0), turn("y", 24)):
                    b.plate(rect(2.6, 3.6, 0.5), 0.10, bed, bevel=0.03)
    b.near = {0: [(1, move(0, -COMB, 0))], 1: [(0, move(0, COMB, 0))]}


THINGS = {"MusicBoxBarrel": (barrel, 3072), "MusicBoxWorks": (works, 4096)}
