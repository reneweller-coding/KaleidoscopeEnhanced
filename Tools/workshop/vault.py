#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""An observatory by night, in two pieces: the hall with its dome, and the telescope.

The hall's axis is Y, its floor y = 0, the dome's slit looks along +Z.  What moves lies in a storey of its own, over
its place: in the hall's file the dome at DOME and its two doors at DOORS; in the telescope's file the fork stands at 0,
the tube lies along +Z about its level axle, which is the origin of the storey TUBE.  The mirror's sixty-one hexagons
are the only things of that file that shine by themselves (a mark for the shader, no light).
"""
import numpy as np

from bench import curve, move, rect, ring, turn, unit
from machines import lamp, railing, weather
from stuff import fbm, metal, mix, paint, rgb, step

R, WALL = 20.0, 8.0                                              # the dome's inner radius, the height it begins at
SLIT, LOW, HIGH = 4.4, 14.0, 112.0                               # half the slit's width; where it begins and ends, degrees
DOME, DOORS, TUBE = 100.0, 200.0, 100.0                          # the storeys
AXLE = 9.2                                                       # height of the telescope's axle over the floor
HEX = 0.86                                                       # a mirror hexagon's width over its flats


def on(a, b, r=R):
    """A point of the dome: a the angle out of the slit's plane, b the angle from the front over the top."""
    a, b = np.radians(a), np.radians(b)
    return np.stack(np.broadcast_arrays(r * np.sin(a), WALL + r * np.cos(a) * np.sin(b), r * np.cos(a) * np.cos(b)), -1)


def panels(col, seed=0.0, inside=True):
    """Sheets of insulated aluminium riveted side by side, or the dome's painted outside."""
    base = paint(col, 0.55 if inside else 0.35, 3.0, dirt=0.7)

    def f(p):
        q = p.p - (0, WALL + DOME, 0)
        r = np.linalg.norm(q, axis=1)
        a = np.degrees(np.arcsin(np.clip(q[:, 0] / r, -1, 1)))
        b = np.degrees(np.arctan2(q[:, 1], q[:, 2]))
        u, v = a / 3.45 + 50.5, b / 5.0
        d = np.minimum(np.abs(np.modf(u)[0] - 0.5) * 1.2, np.abs(np.modf(v + 0.5)[0] - 0.5) * 1.75)
        e = base(p)
        h = np.modf(np.abs(np.sin(np.floor(u) * 12.99 + np.floor(v + 0.5) * 78.2 + seed)) * 43758.5)[0]
        seam = step(0.035, 0.015, d)
        k = (0.86 + 0.24 * h) * (1 - 0.6 * seam)
        e["col"] = e["col"] * k[:, None]
        e["z"] = e.get("z", 0) - 0.02 * seam
        return e
    return f


def slab(b, a0, a1, b0, b1, na, nb, mat, r, flip):
    """A piece of the dome's skin seen from inside (flip) or from outside."""
    A, B = np.meshgrid(np.linspace(a0, a1, na + 1), np.linspace(b0, b1, nb + 1))
    b.grid(on(A, B, r), mat, flip=not flip, shift=False)


# ---- the hall -------------------------------------------------------------------------------------------------------
def floor(p):
    """The floor: dark resin with inlaid rings and a compass's rays, worn where one walks."""
    r, a = np.hypot(p.p[:, 0], p.p[:, 2]), np.arctan2(p.p[:, 0], p.p[:, 2])
    n = len(r)
    w, f = fbm(p.p * 0.35, 4), fbm(p.p * 3.0, 3)
    c = np.broadcast_to(rgb("23272c"), (n, 3)) * (1 + 0.25 * w + 0.10 * f)[:, None]
    g = np.zeros(n)
    for o in (8.2, 8.5, 13.4):
        g = np.maximum(g, step(0.045, 0.025, np.abs(r - o)))
    t = np.abs(np.modf(a / (2 * np.pi) * 72 + 100.5)[0] - 0.5) / 72 * 2 * np.pi * r
    g = np.maximum(g, step(0.03, 0.015, t) * (r > 8.5) * (r < 8.95))
    c = mix(c, rgb("a9b4bb"), 0.75 * g)
    y = step(0.10, 0.06, np.abs(r - 17.2)) * (np.modf(a * 17.2 / 1.2 + 200)[0] > 0.5)
    c = mix(c, rgb("c49a28"), 0.8 * y * step(-0.5, 0.1, f + 0.3))
    return dict(col=c, rough=np.clip(0.16 + 0.10 * w + 0.10 * f + 0.1 * g, 0.05, 1), metal=0.7 * g)


def hall(b):
    """Floor, wall with its gallery, the rail the dome turns on, the dome's shell and ribs, the two doors."""
    grey, dark, steel = paint("59626b", 0.5, 2.0, dirt=0.8), paint("2a2f36", 0.42, 2.0, dirt=0.6), metal("8d949b", 0.34, 1.5, grime=0.6)
    white, red = lamp("ffe9d0"), lamp("ff4a30")
    wall = weather(paint("6b747c", 0.6, 3.0, dirt=0.6), amount=0.5, seams=((1, 2.0, 0.0),))
    lamps = []
    with b.part(group=0):
        b.lathe([(R + 0.2, 0), (0.0, 0)], floor, 96)
        b.lathe([(R + 0.2, WALL), (R + 0.2, 0.0)], wall, 72)
        b.lathe([(R + 0.2, 0.0), (R + 0.2, 0.35), (R + 0.05, 0.35), (R + 0.05, 0.0)][::-1], dark, 72)
        for i in range(24):                                      # pilasters, brackets, lamps
            a = 15.0 * i + 7.5
            with b.at(turn("y", a)):
                b.box((0, 3.0, R - 0.02), (0.55, 6.0, 0.5), grey, 0.06)
                b.box((0, 5.80, R - 1.9), (0.62, 0.12, 0.30), dark, 0.03)
                b.box((0, 5.72, R - 1.9), (0.52, 0.06, 0.20), red)
            with b.at(turn("y", a + 7.5)):                       # the brackets stand between the lamps, not in their light
                b.sweep([(0, 4.6, R - 0.1), (0, 5.95, R - 2.35)], rect(0.12, 0.26), steel, up=(0, 1, 0))
                b.box((0, 6.02, R - 1.25), (0.16, 0.24, 2.5), steel, 0.0)
            c, s = np.cos(np.radians(a)), np.sin(np.radians(a))
            lamps.append(((s * (R - 1.9), 5.55, c * (R - 1.9)), (0.0, -1.0, 0.0), 30.0, 1.0))
        b.lathe([(R - 2.5, 6.12), (R - 2.5, 6.30), (R + 0.2, 6.30)][::-1], dark, 96)
        b.lathe([(R + 0.2, 6.12), (R - 2.5, 6.12)], dark, 96)
        t = np.radians(np.arange(96) * 3.75)
        L = np.stack([(R - 2.42) * np.sin(t), 0 * t + 6.30, (R - 2.42) * np.cos(t)], 1)
        railing(b, L, steel, 1.1, 0.030, 1.6, closed=True)
        b.lathe([(R - 0.35, WALL - 0.55), (R + 0.2, WALL - 0.55)][::-1], steel, 96)
        b.lathe([(R - 0.35, WALL - 0.55), (R - 0.35, WALL - 0.20), (R - 0.10, WALL - 0.20), (R - 0.10, WALL - 0.02)][::-1], steel, 96)
        for i in range(6):                                       # cabinets and desks along the wall, their screens dim
            with b.at(turn("y", 60 * i + 22.0), move(0, 0, R - 1.0)):
                for k in range(4):
                    b.box((1.15 * (k - 1.5), 1.15, 0.35), (1.05, 2.3, 0.8), dark, 0.03)
                    for j in range(5):
                        b.box((1.15 * (k - 1.5), 0.5 + 0.34 * j, -0.06), (0.86, 0.26, 0.03), grey, 0.0)
                    b.box((1.15 * (k - 1.5) + 0.3, 2.05, -0.065), (0.06, 0.04, 0.03), white)
        n = 34                                                   # the stair along the wall
        for i in range(n):
            a = 184.0 + 34.0 * i / n
            with b.at(turn("y", a), move(0, 0.185 * (i + 1), R - 1.0)):
                b.box((0, -0.03, 0), (0.42, 0.05, 1.3), steel)
                if i % 3 == 0:
                    b.tube((0, 0, -0.62), (0, 1.0, -0.62), 0.022, steel, n=6)
        a = np.radians(184.0 + 34.0 * np.arange(n + 1) / n)
        for r_, h, w in ((R - 1.66, -0.10, 0.24), (R - 0.36, -0.10, 0.24)):
            b.sweep(np.stack([r_ * np.sin(a), 0.185 * (np.arange(n + 1) + 0.5) + h, r_ * np.cos(a)], 1), rect(0.07, w), dark, up=(0, 1, 0))
        b.pipe(np.stack([(R - 1.62) * np.sin(a), 0.185 * (np.arange(n + 1) + 1) + 1.0, (R - 1.62) * np.cos(a)], 1), 0.026, steel, 6)
        for k, y in enumerate((6.75, 7.0, 7.2)):                 # pipes round the wall
            t = np.radians(np.arange(72) * 5.0)
            b.pipe(np.stack([(R - 0.12 * k) * np.sin(t), 0 * t + y, (R - 0.12 * k) * np.cos(t)], 1), (0.09, 0.06, 0.045)[k], (steel, dark, steel)[k], 7, closed=True)
    inner, outer = panels("4a535d"), panels("b9c0c6", 3.0, False)
    a0 = np.degrees(np.arcsin(SLIT / R))
    with b.part(group=1), b.at(move(0, DOME, 0)):
        for s in (-1, 1):
            slab(b, s * a0, s * 89.0, 0, 180, 20, 48, inner, R, s > 0)
            slab(b, s * a0, s * 89.0, 0, 180, 14, 36, outer, R + 0.35, s < 0)
        for lo, hi in ((0, LOW), (HIGH, 180)):
            m = 3 if lo == 0 else 18
            slab(b, -a0, a0, lo, hi, 4, m, inner, R, True)
            slab(b, -a0, a0, lo, hi, 4, m, outer, R + 0.35, False)
        t = np.linspace(0, 180, 73)
        for s in (-1, 1):
            up = on(s * a0, t, 1.0) - (0, WALL, 0)
            b.sweep(on(s * (a0 + 0.8), t, R - 0.45), rect(0.45, 0.95), dark, up=up)       # the girders beside the slit
            b.sweep(on(s * (a0 + 0.1), t, R - 0.94), rect(0.75, 0.08), steel, up=up)
            for a in (26.0, 40.0, 54.0, 68.0, 80.0):
                up = on(s * a, t, 1.0) - (0, WALL, 0)
                b.sweep(on(s * a, t[::2], R - 0.22), rect(0.10, 0.42), grey, up=up[::2])
                b.sweep(on(s * a, t[::2], R - 0.43), rect(0.28, 0.05), grey, up=up[::2])
            for c in np.arange(0, 181, 12.0):
                u = np.linspace(a0, 84, 13)
                P = on(s * u, c, R - 0.14)
                b.sweep(P, rect(0.08, 0.26), grey, up=P - (0, WALL, 0))
        for c in (LOW, HIGH, 130.0, 150.0, 168.0):               # beams across the slit's plane, where it is shut
            u = np.linspace(-a0, a0, 7)
            P = on(u, c, R - 0.4)
            b.sweep(P, rect(0.35, 0.8), dark, up=P - (0, WALL, 0))
        b.lathe([(R + 0.36, WALL), (R + 0.36, WALL + 0.35), (R - 0.45, WALL + 0.35), (R - 0.45, WALL)][::-1], dark, 96)
        for i in range(36):                                      # the trolleys on the rail
            with b.at(turn("y", 10.0 * i), move(0, WALL + 0.05, R - 0.55)):
                b.box((0, 0.10, 0), (0.9, 0.30, 0.22), dark, 0.03)
                for x in (-0.25, 0.25):
                    b.lathe([(0.17, -0.08), (0.17, 0.08), (0.05, 0.09), (0, 0.09)], steel, 14, warp=lambda G, x=x: G[..., [0, 2, 1]] * (1, 1, -1) + (x, -0.05, -0.12))
    with b.part(group=2), b.at(move(0, DOORS, 0)):               # the doors: bent in one direction only, so they can slide
        t = np.radians(np.linspace(LOW - 1.5, HIGH + 1.5, 37))
        for s in (-1, 1):
            x = np.array([0.02, 1.5, 3.0, SLIT + 0.35]) * s
            for r_, m, inside in ((R + 0.55, inner, True), (R + 0.80, outer, False)):
                G = np.stack([np.stack([np.full(len(t), v), WALL + r_ * np.sin(t), r_ * np.cos(t)], 1) for v in x], 1)
                b.grid(G, grey if inside else dark, flip=(s > 0) == (not inside), shift=False)
            for c in t[::4]:
                o = np.array([0, np.sin(c), np.cos(c)])
                b.sweep([o * (R + 0.47) + (s * 0.05, WALL, 0), o * (R + 0.47) + (s * (SLIT + 0.3), WALL, 0)], rect(0.10, 0.22), grey, up=o)
            for v in (0.12, SLIT + 0.25):
                P = np.stack([np.full(len(t), s * v), WALL + (R + 0.45) * np.sin(t), (R + 0.45) * np.cos(t)], 1)
                b.sweep(P, rect(0.16, 0.30), dark, up=P - (s * v, WALL, 0))
    b.lamps = {0: lamps}
    b.bounce = 40
    b.near = {0: [(1, move(0, -DOME, 0))], 1: [(0, move(0, DOME, 0)), (2, move(0, DOME - DOORS, 0))], 2: [(1, move(0, DOORS - DOME, 0))]}


# ---- the telescope --------------------------------------------------------------------------------------------------
def bowl(x, y, f=17.0):
    """Depth of the mirror's bowl."""
    return -3.35 + (x * x + y * y) / (4 * f)


def scope(b):
    """The fork on its turntable, the open tube of struts, the mirror of sixty-one hexagons, the small mirror's cage."""
    blue, white = paint("2d5fa8", 0.32, 2.0, dirt=0.35), paint("c9ced2", 0.34, 2.0, dirt=0.4)
    dark, steel, gold = paint("23272d", 0.4, 2.0), metal("9aa1a8", 0.26, 1.2, grime=0.5), metal("c79a48", 0.26, 1.0, grime=0.4)
    glass = lambda p: dict(col=np.broadcast_to(rgb("e9edf2"), p.p.shape).copy(), rough=np.full(len(p.p), 0.05), metal=np.ones(len(p.p)), emis=np.ones(len(p.p)))
    with b.part(group=0):
        b.lathe([(6.9, 0.0), (6.9, 0.35), (6.6, 0.45), (6.6, 0.70)], steel, 72)
        b.lathe([(6.6, 0.70), (6.5, 0.72), (6.5, 1.25), (6.35, 1.35), (0, 1.35)], blue, 72)
        for i in range(36):
            with b.at(turn("y", 10 * i)):
                b.box((0, 0.98, 6.5), (0.5, 0.34, 0.10), dark, 0.03)
        O = np.array([(-4.4, 0), (4.4, 0), (3.7, 2.0), (2.1, 6.2), (1.9, 8.1), (1.2, 9.2), (0, 9.6), (-1.2, 9.2), (-1.9, 8.1), (-2.1, 6.2), (-3.7, 2.0)])
        H = [np.array([(-2.6, 1.0), (2.6, 1.0), (2.2, 2.4), (-2.2, 2.4)]), np.array([(-1.9, 3.1), (1.9, 3.1), (1.35, 5.4), (-1.35, 5.4)])]
        for s in (-1, 1):
            with b.at(move(s * 5.15, 1.30, 0), turn("y", 90)):
                b.plate(O, 1.0, white, H, 0.10)
            with b.at(move(s * 5.15, AXLE, 0), turn("z", -90 * s)):   # the bearing's housing
                b.lathe([(1.35, -0.75), (1.35, 0.55), (1.25, 0.72), (0.85, 0.74), (0.80, 1.10), (0.70, 1.20), (0, 1.20)], dark, 40)
                for i in range(12):
                    a = np.radians(30 * i)
                    b.lathe([(0.07, 0), (0.07, 0.08), (0, 0.09)], steel, 8, warp=lambda G, a=a: G + (1.05 * np.cos(a), 0.72, 1.05 * np.sin(a)))
            for z in (-3.2, 3.2):
                b.sweep([(s * 5.7, 1.4, z), (s * 5.7, 5.9, 0.56 * z)], rect(0.16, 0.30), blue, up=(0, 0, 1))
            b.pipe(curve([(s * 5.75, 1.4, 1.2), (s * 5.80, 4.0, 1.1), (s * 5.80, 7.0, 0.9), (s * 5.9, 8.6, 0.8)], 16), 0.10, dark, 8)
            b.pipe(curve([(s * 5.75, 1.4, 1.5), (s * 5.80, 4.0, 1.35), (s * 5.80, 7.0, 1.1), (s * 5.9, 8.5, 1.0)], 16), 0.06, gold, 7)
        b.sweep([(-4.6, 2.0, -3.6), (4.6, 2.0, -3.6)], rect(0.7, 1.0), blue, up=(0, 1, 0))
        b.sweep([(-4.6, 2.0, 3.6), (4.6, 2.0, 3.6)], rect(0.5, 0.7), blue, up=(0, 1, 0))
        with b.at(move(0, 1.35, 0)):
            b.lathe([(1.6, 0), (1.6, 0.5), (1.3, 0.7), (0, 0.7)], dark, 32)
    with b.part(group=1), b.at(move(0, TUBE, 0)):
        # the middle: a ring of boxes about the axle, the two toothed arcs, the level bearings
        q = [(4.25 * np.cos(a), 4.25 * np.sin(a)) for a in np.radians(22.5 + 45 * np.arange(8))]
        b.plate(np.array(q) * 1.04, 1.3, blue, (np.array(q) * 0.91,), 0.06)
        for i in range(8):
            a = np.radians(45 * i)
            b.box((4.12 * np.cos(a), 4.12 * np.sin(a), 0.70), (0.7, 0.7, 0.12), dark, 0.03)
        for s in (-1, 1):
            with b.at(turn("z", -90 * s)):
                b.lathe([(0.95, 3.9), (0.95, 4.65), (0, 4.65)], steel, 32)
            A = np.radians(np.linspace(-165, 15, 60))
            r = 3.5 + 0.07 * np.sign(np.sin(np.arange(60) * np.pi / 1.0 + 0.5))
            arc = np.stack([np.cos(A), np.sin(A)], 1) * r[:, None]
            hole = [ring(20, 0.62) + (2.25 * np.cos(w), 2.25 * np.sin(w)) for w in np.radians((-140, -108, -75, -42, -10))]
            with b.at(move(s * 3.98, 0, 0), turn("y", 90)):
                b.plate(arc, 0.22, gold, hole, 0.03)
        # the struts: eight up to the small mirror's ring, eight down to the bowl
        top, low = 8.6, -3.7
        for i in range(4):
            a = np.radians(45 + 90 * i)
            o = np.array([4.05 * np.cos(a), 4.05 * np.sin(a), 0.65])
            for d in (-45, 45):
                w = a + np.radians(d)
                e = np.array([3.95 * np.cos(w), 3.95 * np.sin(w), top])
                b.tube(o, e, 0.13, white, n=14, caps=False)
                b.ball(e, 0.22, dark, 12)
                b.tube(o * (1, 1, -1), (3.75 * np.cos(w), 3.75 * np.sin(w), low), 0.11, white, n=10, caps=False)
            b.ball(o, 0.24, dark, 12)
        b.lathe([(4.15, top - 0.28), (4.15, top + 0.28), (3.80, top + 0.28), (3.80, top - 0.28), (4.15, top - 0.28)], blue, 64, warp=lambda G: G[..., [0, 2, 1]] * (1, -1, 1))
        for i in range(4):                                       # the spider that holds the small mirror
            a = np.radians(45 + 90 * i)
            d = np.array([np.cos(a), np.sin(a), 0])
            for z0, z1 in ((0.2, 0.5), (-0.2, -0.45)):
                b.sweep([d * 3.85 + (0, 0, top + z0), d * 0.62 + (0, 0, top + z1)], rect(0.03, 0.16), dark, up=(0, 0, 1))
        b.lathe([(0.0, top - 0.95), (0.55, top - 0.90), (0.62, top - 0.80), (0.62, top + 0.75), (0.45, top + 1.0), (0, top + 1.0)], dark, 32, warp=lambda G: G[..., [0, 2, 1]] * (1, -1, 1))
        # the bowl behind the mirror: rings and rays of tubes, and the hexagons, each a little tilted towards the middle
        for r_, m in ((1.4, 6), (2.7, 12), (3.9, 18)):
            w = 2 * np.pi * np.arange(m) / m
            P = np.stack([r_ * np.cos(w), r_ * np.sin(w), 0 * w - 4.15], 1)
            for i in range(m):
                b.tube(P[i], P[(i + 1) % m], 0.07, white, n=8, caps=False)
                b.tube(P[i], P[i] * (1, 1, 0) + (0, 0, bowl(*P[i, :2]) - 0.2), 0.05, steel, n=6, caps=False)
                if r_ > 2:
                    b.tube(P[i], P[i] * (0.52, 0.52, 1), 0.06, white, n=8, caps=False)
        h = np.radians(30 + 60 * np.arange(6))
        for i in range(-4, 5):
            for j in range(-4, 5):
                if abs(i + j) > 4 or (i == 0 and j == 0):
                    continue
                x, y = HEX * (i + 0.5 * j), HEX * np.sqrt(0.75) * j
                M = np.eye(4)
                M[:3, 2] = unit(np.array([-x / 34.0, -y / 34.0, 1.0]))
                M[:3, 0] = unit(np.array([1.0, 0, 0]) - M[0, 2] * M[:3, 2])
                M[:3, 1] = np.cross(M[:3, 2], M[:3, 0])
                with b.at(move(x, y, bowl(x, y)), M):
                    b.plate(np.stack([np.cos(h), np.sin(h)], 1) * (HEX / np.sqrt(3) - 0.012), 0.07, glass, bevel=0.012)
        b.lathe([(0.40, -3.5), (0.40, -2.2), (0.36, -2.1), (0.34, -2.2), (0.34, -3.5)], dark, 24, warp=lambda G: G[..., [0, 2, 1]] * (1, -1, 1))
    b.near = {0: [(1, move(0, AXLE - TUBE, 0) @ turn("x", -55))]}


THINGS = {"OpenDomeHall": (hall, 4096), "HexEyeTelescope": (scope, 4096)}
