#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""A great wheel over the water at night: two of its thirty-two spokes together with the frame it turns in, and two cabins.

The wheel's axis is Z, its middle the origin, Y is up; the two spokes stand left and right of +Y, half a step off it.  A
scene draws the pair sixteen times, turned about Z, and hangs a pair of cabins into each.  The hub is hollow: a ring of
bearings, wide enough to fly through.  Lengths are metres.
"""
import numpy as np

from bench import curve, move, rect, turn, unit
from machines import fins, grating, ladder, railing, weather
from stuff import fbm, metal, mix, over, paint, rgb, step

SPOKES = 32
HALF = np.pi / SPOKES                                            # half the angle between two spokes
HUB_R, INNER, OUTER = 9.6, 54.0, 60.0                            # the spokes' foot, the rim's two chords
PIVOT = 61.6                                                     # the cabins hang from here
DEEP = 68.0                                                      # the water lies this far under the axis
FRAME = 120.0                                                    # the frame's place in the sector's file: so far before it
LAMPS = (200.0, 210.0)                                           # the lamps': before the wheel's front, behind its back


def polar(r, a, z=0.0):
    """A place at radius r and angle a off +Y, clockwise."""
    return np.array([r * np.sin(a), r * np.cos(a), z])


def width(r):
    """How far a spoke's plane lies off the wheel's middle plane at a radius."""
    return np.interp(r, [HUB_R, INNER, OUTER], [2.1, 3.2, 3.2])


def steelwork(col="c9ccc8", s=1.4, chips=0.12):
    """The white paint of a wheel that stands at the sea: rust where it is chipped, runs of dirt."""
    return weather(paint(col, 0.40, s, chips, "6b3f28", dirt=0.55), "4a3c30", 0.50, lines=0.0)


def bulb(b, at, side):
    """A lamp: an eight-sided disc a millimetre wide whose corners' normals say where they belong; the scene opens it."""
    a = np.arange(9) * 2 * np.pi / 8
    d = np.stack([np.cos(a), np.sin(a), 0 * a], 1)
    c = np.asarray(at, float) + (0, 0, LAMPS[0 if side > 0 else 1])
    P = np.stack([np.broadcast_to(c, (8, 3)), c + d[:-1] * 2e-3, c + d[1:] * 2e-3], 1)
    N = np.stack([np.broadcast_to((0.0, 0.0, 1.0), (8, 3)), d[:-1], d[1:]], 1)
    b.add(P, N, P[..., :2] - c[:2], PLAIN, shift=False)


def PLAIN(p):
    """What nobody sees of a lamp's sheet."""
    n = len(p.q)
    return dict(col=np.ones((n, 3), np.float32), rough=np.full(n, 0.5))


def spoke(b, s, white, rod):
    """A lattice girder from the hub's ring to the rim, in the plane at side s."""
    R = np.linspace(HUB_R - 0.4, OUTER - 0.2, 27)
    w = np.interp(R, [HUB_R, INNER, OUTER], [0.38, 0.62, 0.62])
    z = s * width(R)
    for k in (-1, 1):
        b.pipe(np.stack([k * w, R, z], 1), 0.13, white, 8, caps=False)
    for i in range(len(R) - 1):
        k = 1 if i % 2 else -1
        b.tube((-k * w[i], R[i], z[i]), (k * w[i + 1], R[i + 1], z[i + 1]), 0.050, white, n=5, caps=False)
        if i % 2 == 0:
            b.tube((-w[i], R[i], z[i]), (w[i], R[i], z[i]), 0.045, white, n=5, caps=False)
    b.box((0, HUB_R + 0.9, s * (width(HUB_R) + 0.02)), (1.05, 2.0, 0.10), white, 0.02)
    b.box((0, INNER, s * 3.2), (1.9, 1.7, 0.12), white, 0.02)
    b.box((0, OUTER - 0.1, s * 3.2), (1.7, 1.3, 0.12), white, 0.02)
    # the lamps' rail, before the girder
    b.box((0, 0.5 * (HUB_R + INNER) + 0.6, s * 2.86), (0.16, INNER - HUB_R - 2.4, 0.09), rod, 0.0)


def step_(b, white, rod, dark):
    """One spoke along +Y with its share of everything that turns."""
    A = np.linspace(-HALF, HALF, 5)
    arcs = lambda r, z: np.stack([r * np.sin(A), r * np.cos(A), np.full(5, z)], 1)
    for s in (-1, 1):
        spoke(b, s, white, rod)
        z = s * 3.2
        for r, q in ((INNER, 0.17), (OUTER, 0.20)):
            b.pipe(arcs(r, z), q, white, 9, caps=False)
        for r, q in ((24.0, 0.095), (39.0, 0.11)):
            b.pipe(arcs(r, s * width(r)), q, white, 7, caps=False)
        b.tube(polar(INNER, HALF, z), polar(OUTER, HALF, z), 0.10, white, n=7, caps=False)
        for a0, a1 in ((-HALF, 0.0), (0.0, HALF)):               # the rim's lattice
            i, o = (a0, a1) if a0 < 0 else (a1, a0)
            b.tube(polar(INNER, i, z), polar(OUTER, o, z), 0.075, white, n=6, caps=False)
        for a in (-HALF, HALF):                                  # ties from ring to ring
            b.tube(polar(39.0, 0, s * width(39.0)), polar(INNER, a, z), 0.032, rod, n=4, caps=False)
            b.tube(polar(24.0, 0, s * width(24.0)), polar(39.0, a, s * width(39.0)), 0.028, rod, n=4, caps=False)
            b.tube(polar(HUB_R, a, s * 2.1), polar(24.0, 0, s * width(24.0)), 0.026, rod, n=4, caps=False)
        # the cabin's bearing, on a bracket beyond the rim
        with b.at(move(0, 0, z)):
            b.plate(np.array([(-0.95, OUTER - 0.1), (0.95, OUTER - 0.1), (0.30, PIVOT + 0.30), (-0.30, PIVOT + 0.30)]), 0.10, white, bevel=0.02)
            with b.at(move(0, PIVOT, 0), turn("x", 90)):
                b.lathe([(0, -0.22), (0.27, -0.22), (0.27, 0.22), (0, 0.22)], dark, 14)
        # lamps: along the spoke, round the rim and the rings, on the hub
        for i in range(43):
            r = 11.0 + i
            bulb(b, (0, r, s * (width(r) + 0.42)), s)
        for r, n in ((OUTER + 0.05, 12), (INNER, 10), (39.0, 8), (24.0, 5), (8.4, 2)):
            for i in range(n):
                a = (i + 0.5) / n * 2 * HALF - HALF
                bulb(b, polar(r, a, s * (width(max(r, HUB_R)) + (0.36 if r > 9 else 0.85))), s)
    # what holds the two planes together
    for r, q in ((INNER, 0.13), (39.0, 0.075), (24.0, 0.070)):
        b.tube(polar(r, 0, -width(r)), polar(r, 0, width(r)), q, white, n=7, caps=False)
    for r0, r1 in ((HUB_R + 1.5, 24.0), (39.0, 24.0), (39.0, INNER)):
        b.tube(polar(r0, 0, -width(r0)), polar(r1, 0, width(r1)), 0.045, white, n=5, caps=False)
    b.tube(polar(PIVOT, 0, -3.35), polar(PIVOT, 0, 3.35), 0.12, dark, n=10)
    b.tube(polar(INNER, HALF, -3.2), polar(INNER, HALF, 3.2), 0.09, white, n=7, caps=False)
    # the hub: a hollow ring that turns in the frame's bearings
    deg = np.degrees(HALF)
    with b.at(turn("x", 90)):
        b.lathe([(7.55, -2.45), (9.2, -2.45), (9.35, -2.3), (9.35, -2.0), (8.95, -1.9), (8.95, 1.9), (9.35, 2.0), (9.35, 2.3), (9.2, 2.45), (7.55, 2.45)], white, 3, arc=(180 - deg, 180 + deg))
        b.lathe([(7.4, 2.45), (7.4, -2.45)], dark, 3, arc=(180 - deg, 180 + deg))
    for z in (-1.3, 0.0, 1.3):                                   # panes of light in the hub's inner side
        b.box((0, 7.35, z), (0.95, 0.10, 0.80), rod, 0.0)
        b.box((0, 7.33, z), (0.80, 0.10, 0.62), pane, 0.0)
    for a in (-HALF, 0.0):
        with b.at(turn("z", -np.degrees(a))):
            b.box((0, 9.15, 0), (0.14, 0.55, 3.9), white, 0.02)


def pair(b):
    """Two spokes of the wheel with their piece of rim, hub and rings, their lamps; and, 120 m before them, the frame."""
    white, rod, dark = steelwork(), metal("8d9396", 0.42, 1.0, grime=0.5, metal_=0.8), paint("23272b", 0.5, 1.0)
    for k in (-1, 1):
        with b.at(turn("z", -np.degrees(k * HALF))):
            step_(b, white, rod, dark)
    with b.at(move(0, 0, FRAME)), b.part(0.30, 1):
        frame(b, white, dark, rod)
    b.near = {0: [(0, turn("z", d)) for d in (-4 * np.degrees(HALF), 4 * np.degrees(HALF))]}
    # the floodlights on the pier that shine up the legs, the lanterns on its deck
    L = []
    for x in (-1, 1):
        for z in (-1, 1):
            L += [((x * 25.0, -DEEP + 5.4, FRAME + z * 26.0), unit((x * 0.10, 0.80, -z * 0.55)), 900.0, 8.0),
                  ((x * 41.0, -DEEP + 5.4, FRAME + z * 17.0), unit((-x * 0.55, 0.80, -z * 0.05)), 700.0, 8.0)]
    for x in np.linspace(-44, 44, 9):
        for z in (-21.5, 21.5):
            L.append(((x, -DEEP + 9.0, FRAME + z), None, 14.0, 0.6))
    b.lamps = {1: L}


def girder(b, a, c, w0, w1, mat, rib, n=5):
    """A tapering box girder with plates between its ribs."""
    a, c = np.asarray(a, float), np.asarray(c, float)
    t = np.linspace(0, 1, n)
    line = a + (c - a) * t[:, None]
    b.sweep(line, rect(1, 1, 0.10, 1), mat, w0 + (w1 - w0) * t, up=(0, 0, 1))
    for q in np.linspace(0, 1, 9)[1:-1]:
        p, d, w = a + (c - a) * q, unit(c - a), w0 + (w1 - w0) * q
        b.sweep([p - d * 0.09, p + d * 0.09], rect(1, 1), rib, w * 1.09, up=(0, 0, 1))


def frame(b, white, dark, rod):
    """The bearings on both sides of the wheel, four legs, the pier they stand on."""
    panel = weather(paint("bfc4c4", 0.38, 2.5, 0.05, "6b3f28", dirt=0.5), "43382e", 0.45, seams=((1, 3.0, 0.4),), lines=0.05)
    deck, grate = weather(paint("6f6a62", 0.75, 3.0), "35302a", 0.5, seams=((0, 2.4, 0.0), (2, 2.4, 0.0)), lines=0.05), grating()
    concrete = weather(paint("8a8781", 0.80, 5.0, dirt=0.6), "3a362f", 0.7)
    for s in (-1, 1):
        with b.at(turn("x", 90 * s)):                            # the housing: the wheel's ring runs in it
            b.lathe([(7.6, 2.75), (10.9, 2.75), (11.1, 2.95), (11.1, 5.0), (10.8, 5.3), (8.0, 5.3), (7.6, 4.9), (7.6, 2.75)], panel, 64)
            b.lathe([(8.3, 5.3), (8.4, 5.5), (9.0, 5.5), (9.1, 5.3)], dark, 48)
            b.lathe([(9.7, 5.3), (9.8, 5.5), (10.4, 5.5), (10.5, 5.3)], dark, 48)
        for i in range(16):
            a = 2 * np.pi * (i + 0.5) / 16
            with b.at(turn("z", np.degrees(a))):
                b.box((0, 11.12, s * 3.95), (0.28, 0.22, 2.2), panel, 0.0)
                b.box((0, 9.4, s * 5.33), (0.55, 0.42, 0.10), rod, 0.0)
        for i in range(48):                                      # a ring of small lamps on it
            with b.at(turn("z", 7.5 * i)):
                b.box((0, 9.4, s * 5.42), (0.20, 0.20, 0.10), globe, 0.0)
        for x in (-1, 1):
            foot = np.array([x * 36.0, -DEEP + 4.4, s * 17.0])
            top = np.array([x * 6.2, -7.6, s * 4.4])
            girder(b, top, foot, 1.9, 3.0, panel, white)
            d = unit(foot - top)
            b.box(foot + (0, 0.2, 0), (5.2, 1.6, 5.2), concrete, 0.1)
            for k in (0.45, 0.75):                               # a walkway round the leg where the braces meet
                p = top + (foot - top) * k
                b.box(p, (4.6, 0.12, 4.6), grate, 0.0, "x")
                railing(b, [(p[0] + i, p[1] + 0.06, p[2] + j) for i, j in ((-2.3, -2.3), (2.3, -2.3), (2.3, 2.3), (-2.3, 2.3))], white, 1.1, 0.05, 4.6, True)
            q = top + (foot - top) * 0.02
            ladder(b, foot + (-x * 1.9, 1.0, 0), q + (-x * 1.25, 0, 0), (-x, 0.4, 0), rod, 0.6, 1.5, 0.05)
        L = lambda k, x: np.array([x * 6.2, -7.6, s * 4.4]) + k * np.array([x * 29.8, -DEEP + 12.0, s * 12.6])
        for k, w in ((0.45, 1.0), (0.75, 1.2)):
            girder(b, L(k, -1), L(k, 1), w, w, panel, white, 3)
        for k0, k1 in ((0.45, 0.75),):
            for x in (-1, 1):
                b.tube(L(k0, x), (0, L(k1, x)[1], L(k1, x)[2]), 0.30, white, n=10, caps=False)
    for x in (-1, 1):                                            # across, from one side to the other, under the wheel
        a, c = (np.array([x * 36.0, -DEEP + 4.6, s * 17.0]) for s in (-1, 1))
        b.tube(a, c, 0.45, white, n=12, caps=False)
    # the pier
    b.box((0, -DEEP + 2.9, 0), (96.0, 1.4, 48.0), concrete, 0.15, "x")
    b.box((0, -DEEP + 3.62, 0), (95.0, 0.08, 47.0), deck, 0.0, "x")
    for x in np.linspace(-45, 45, 11):
        for z in (-22.0, 0.0, 22.0):
            b.tube((x, -DEEP - 1.5, z), (x, -DEEP + 2.4, z), 0.65, concrete, n=8, caps=False)
    line = [(-47.6, -DEEP + 3.6, -23.6), (47.6, -DEEP + 3.6, -23.6), (47.6, -DEEP + 3.6, 23.6), (-47.6, -DEEP + 3.6, 23.6)]
    railing(b, line, white, 1.15, 0.05, 4.0, True, mid=(0.55,))
    for x in np.linspace(-44, 44, 9):                            # lanterns along both edges
        for z in (-22.6, 22.6):
            b.tube((x, -DEEP + 3.6, z), (x, -DEEP + 8.6, z), 0.09, dark, n=5, caps=False)
            b.ball((x, -DEEP + 9.0, z), 0.34, globe, 8)
    for x in (-1, 1):                                            # floodlights
        for z in (-1, 1):
            for q in ((x * 25.0, z * 21.0), (x * 43.5, z * 17.0)):
                b.box((q[0], -DEEP + 4.4, q[1]), (1.3, 0.9, 1.0), dark, 0.1)
                b.box((q[0], -DEEP + 4.88, q[1]), (1.05, 0.06, 0.75), globe, 0.0)
    # the way on board: a stair to a platform under the wheel, a small ticket hall with a lit window band
    b.box((0, -DEEP + 4.2, 0), (14.0, 1.2, 9.0), concrete, 0.1, "x")
    railing(b, [(-7, -DEEP + 4.8, -4.4), (7, -DEEP + 4.8, -4.4)], white, 1.1, 0.05, 3.5)
    railing(b, [(-7, -DEEP + 4.8, 4.4), (7, -DEEP + 4.8, 4.4)], white, 1.1, 0.05, 3.5)
    for i in range(5):
        for x in (-1, 1):
            b.box((x * (7.2 + 0.35 * i), -DEEP + 4.65 - 0.22 * i, 0), (0.36, 0.22, 7.0), deck, 0.0, "z")
    for x in (-22.0, 22.0):
        b.box((x, -DEEP + 5.4, 0), (12.0, 3.6, 7.0), panel, 0.0)
        b.box((x, -DEEP + 7.4, 0), (13.4, 0.35, 8.6), dark, 0.0)
        for z in (-1, 1):
            b.box((x, -DEEP + 5.7, z * 3.52), (10.4, 1.7, 0.10), globe, 0.0)
            for i in range(7):
                b.box((x - 5.2 + 10.4 * i / 6, -DEEP + 5.7, z * 3.58), (0.14, 1.8, 0.12), dark, 0.0)


def pane(p):
    """White glass that a scene lights in any colour."""
    n = len(p.q)
    return dict(col=np.full((n, 3), 0.85, np.float32), rough=np.full(n, 0.35), emis=np.ones(n))


def globe(p):
    """Lit milk glass, warm."""
    n = len(p.q)
    return dict(col=np.broadcast_to(np.float32([1.0, 0.80, 0.52]), (n, 3)).copy(), rough=np.full(n, 0.3), emis=np.ones(n))


# ---- the cabin ------------------------------------------------------------------------------------------------------
def prism(b, prof, n, mat, start=0.0, only=None):
    """A body with n flat sides round Y: a profile (r, y) walked with the outside on the right hand; r is the distance of
    the sides' edges."""
    a = np.radians(start) + np.arange(n + 1) * 2 * np.pi / n
    prof = np.asarray(prof, float)
    for i in range(n):
        if only is not None and i not in only:
            continue
        G = np.stack([np.stack([prof[:, 0] * np.sin(q), prof[:, 1], prof[:, 0] * np.cos(q)], 1) for q in (a[i], a[i + 1])], 1)
        for k in range(len(prof) - 1):
            b.grid(G[k:k + 2], mat)


CAB = 1.75                                                       # an edge of its body from its axis
WIN = (-3.10, -1.55)                                             # its windows, from the pivot


def cabins(b):
    """Two cabins, six metres apart, the one red, the other dark green."""
    for x, col in ((-3.0, "a3231c"), (3.0, "1c5a4a")):
        with b.at(move(x, 0, 0)):
            cabin(b, col)


def cabin(b, col):
    """An eight-sided lantern that hangs from its axle: windows all round, a painted lower half, a roof of copper."""
    red = weather(paint(col, 0.28, 0.6, 0.06, "8a8378", dirt=0.6), "2a1c16", 0.4, lines=0.0)
    cream = weather(paint("d8cdb4", 0.34, 0.6, 0.05, "8a8378", dirt=0.6), "4a3c2c", 0.35, lines=0.0)
    copper, brass = metal("9a6a3c", 0.34, 0.6, grime=0.8), metal("c79a4c", 0.24, 0.4, grime=0.8)
    dark, steel = paint("1f2225", 0.45, 0.6), metal("9a9fa3", 0.35, 0.5, metal_=0.85)
    side = CAB * np.cos(np.pi / 8)                               # a side's middle from the axis
    # hanger
    with b.at(turn("x", 90)):
        b.lathe([(0.13, -0.55), (0.24, -0.55), (0.26, -0.5), (0.26, 0.5), (0.24, 0.55), (0.13, 0.55)], steel, 20)
    for z in (-0.42, 0.42):
        with b.at(move(0, 0, z)):
            b.plate(np.array([(-0.34, -1.02), (0.34, -1.02), (0.20, 0.10), (-0.20, 0.10)]), 0.07, steel, bevel=0.01)
    # roof, in two steps, with a rim of lamps
    prism(b, [(CAB + 0.24, -1.42), (CAB + 0.24, -1.33), (1.16, -1.06), (0.42, -0.93), (0.0, -0.90)], 8, copper, 22.5)
    prism(b, [(CAB - 0.05, -1.42), (CAB + 0.24, -1.42)], 8, dark, 22.5)
    for i in range(8):
        with b.at(turn("y", 45 * i)):
            w = 2 * (CAB + 0.24) * np.sin(np.pi / 8)
            for k in range(4):
                b.box(((k - 1.5) * w / 4.1, -1.45, (CAB + 0.20) * np.cos(np.pi / 8)), (0.075, 0.075, 0.075), bead, 0.0)
            # posts, sills, the window
            w = 2 * CAB * np.sin(np.pi / 8)
            b.box((0, 0.5 * (WIN[0] + WIN[1]), side - 0.075), (w - 0.10, WIN[1] - WIN[0], 0.03), milk, 0.0)
            b.box((0, WIN[1] + 0.055, side - 0.02), (w, 0.13, 0.13), cream, 0.0, "x")
            b.box((0, WIN[0] - 0.045, side - 0.01), (w + 0.02, 0.10, 0.17), brass, 0.0, "x")
            if i % 4 == 1:                                       # a door: a post down its middle, handles
                b.box((0, 0.5 * (WIN[0] + WIN[1]) - 0.4, side + 0.0), (0.06, WIN[1] - WIN[0] + 0.9, 0.09), cream, 0.01)
                for x in (-0.11, 0.11):
                    b.tube((x, -3.55, side + 0.07), (x, -3.05, side + 0.07), 0.016, brass, n=6)
            b.box((0, -3.62, side + 0.012), (w - 0.26, 0.52, 0.03), cream, 0.0)
            b.box((0, -3.62, side + 0.030), (w - 0.40, 0.38, 0.02), red, 0.0)
        with b.at(turn("y", 45 * i + 22.5)):
            b.box((0, 0.5 * (WIN[0] + WIN[1]), CAB - 0.055), (0.115, WIN[1] - WIN[0] + 0.1, 0.115), cream, 0.0)
            b.tube((0, -4.06, CAB - 0.02), (0, -1.40, CAB - 0.02), 0.030, brass, n=5, caps=False)
    prism(b, [(0.0, -4.42), (0.55, -4.40), (1.30, -4.22), (CAB - 0.03, -4.06), (CAB, -3.98), (CAB, -3.14)], 8, red, 22.5)
    prism(b, [(CAB + 0.045, -4.06), (CAB + 0.045, -3.94), (CAB, -3.94)], 8, brass, 22.5)
    b.ball((0, -4.47, 0), 0.13, bead, 14)                        # the lamp under its floor
    with b.at(move(0, -0.95, 0)):
        b.box((0, 0.10, 0), (0.55, 0.30, 0.70), dark, 0.03)
        for x in (-0.62, 0.62):                                  # its little fan and heater
            b.box((x, 0.02, 0), (0.40, 0.18, 0.55), fins("7e848a", "101113", 0.05, 2), 0.0)


def milk(p):
    """A window: the scene paints the photo on it."""
    n = len(p.q)
    return dict(col=np.full((n, 3), 0.8, np.float32), rough=np.full(n, 0.12), emis=np.ones(n))


def bead(p):
    """A small warm lamp."""
    n = len(p.q)
    return dict(col=np.broadcast_to(np.float32([1.0, 0.78, 0.45]), (n, 3)).copy(), rough=np.full(n, 0.3), emis=np.full(n, 0.55))


THINGS = {"WheelSpokes": (pair, 3072), "WheelCabins": (cabins, 2048)}
