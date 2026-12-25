#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""A great orrery in brass, in two pieces: its eight wheels with their planets, and the frame that carries them.

Everything turns about the Y axis, the sun's lamp is the origin.  In the wheels' file every wheel has a storey of its
own, STOREY high, so that a scene can tell them apart and turn each by itself: storey k holds what belongs to planet k,
SHIFT over its place.  In the frame's file the hoops lie in the storey HOOPS, and the pinions stand in a row along x,
PITCH apart, from PINIONS on.
"""
import numpy as np

from bench import arc, curve, move, rect, ring, turn
from machines import lamp
from stuff import fbm, metal, mix, noise, over, paint, rgb, ridge, step

STOREY, SHIFT = 10.0, 8.0
ORBIT = [2.3, 3.3, 4.5, 5.9, 7.9, 10.1, 12.2, 14.0]              # the planets' distances
BALL = [0.24, 0.36, 0.40, 0.31, 1.00, 0.80, 0.58, 0.54]          # their radii
MODULE = 0.10                                                    # a wheel's diameter over its teeth
TEETH = [132, 120, 108, 96, 84, 72, 60, 48]                      # the wheels' teeth, the lowest wheel first
HOOPS, PINIONS, PITCH = 40.0, 30.0, 4.0
PIN = 14                                                         # a pinion's teeth


def wheel_y(k):
    return -6.75 + 0.42 * k


def arm_y(k):
    return -1.15 - 0.24 * k


# ---- metals ---------------------------------------------------------------------------------------------------------
def brass(s=1.0, col="c79a48", rough=0.24):
    return metal(col, rough, s, "2c1a08", 0.55, 0.35, metal_=1.0)


def engraved(base, fn, col="1a1208", deep=0.02):
    """A line drawing cut into metal and filled with dark wax: fn(point) is 1 on a line."""
    c = rgb(col)

    def f(p):
        r = base(p)
        k = np.clip(fn(p), 0, 1)
        r["col"] = mix(r["col"], c, 0.88 * k)
        r["metal"] = r["metal"] * (1 - 0.8 * k)
        r["rough"] = np.clip(r["rough"] + 0.3 * k, 0, 1)
        r["z"] = r.get("z", 0) - deep * k
        return r
    return f


def scale(r0, r1, n, every=5, far=10):
    """Graduations round a ring between two radii: n of them, every so many longer."""
    def f(p):
        a = np.arctan2(p.p[:, 0], p.p[:, 2]) / (2 * np.pi) * n + 1000.5
        r = np.hypot(p.p[:, 0], p.p[:, 2])
        k = np.floor(a).astype(int)
        w = np.abs(a - k - 0.5) * 2 * np.pi * r / n
        l = np.where(k % far == 0, 0.95, np.where(k % every == 0, 0.65, 0.38))
        t = (r - r0) / (r1 - r0)
        line = step(0.026, 0.012, w) * (t > 0.04) * (t < l)
        edge = np.maximum(step(0.03, 0.012, np.abs(r - r0)), step(0.03, 0.012, np.abs(r - r1)))
        return np.maximum(line, edge) * (np.abs(p.n[:, 1]) > 0.5)
    return f


def enamel(paintfn, rough=0.12):
    """Fired enamel or polished stone: colour from a function of the place on the ball (unit vector), a deep gloss."""
    def f(p):
        q = p.q
        return dict(col=np.clip(paintfn(q), 0, 1).astype(np.float32), rough=np.full(len(q), rough), metal=np.zeros(len(q)))
    return f


def _bands(c, k, warp=0.25):
    """Colours in bands along the axis, torn by the wind; c the colours from pole to pole."""
    C = np.stack([rgb(x) for x in c])

    def f(q):
        u = q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-6)
        w = fbm(u * (1.5, 6.0, 1.5) * k, 4)
        t = np.clip((u[:, 1] + warp * 0.35 * w + 1) / 2, 0, 0.9999) * (len(C) - 1)
        i = np.floor(t).astype(int)
        s = step(0.2, 0.8, t - i)
        return mix(C[i], C[np.minimum(i + 1, len(C) - 1)], s) * (1 + 0.12 * fbm(u * (3, 22, 3), 3))[:, None]
    return f


def _land(sea, land, high, ice, s, level, seed):
    """Land and sea, or high plains and low ones, with ice at the poles."""
    a, b_, c, d = (rgb(x) for x in (sea, land, high, ice))

    def f(q):
        u = q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-6)
        h, g = fbm(u * s + seed, 5), fbm(u * s * 3.1 + seed, 4)
        k = step(level - 0.03, level + 0.03, h)
        col = mix(np.broadcast_to(a, q.shape) * (1 + 0.3 * g)[:, None], mix(np.broadcast_to(b_, q.shape), c, np.clip(0.5 + 1.2 * g, 0, 1)), k)
        return mix(col, d, step(0.86, 0.92, np.abs(u[:, 1]) + 0.10 * g))
    return f


PLANETS = [_land("6b6259", "8f867b", "b8ad9f", "8f867b", 3.2, 0.0, 3.0), _bands(["b98a4a", "e6cf9c", "d2a869", "f0dfb8", "c79a5a"], 1.0, 0.9),
           _land("0d3f86", "3f6a2c", "a58a55", "eef4f8", 1.7, 0.08, 11.0), _land("8a3a1c", "a8522a", "6a2a16", "efe6dc", 2.1, 0.05, 23.0),
           _bands(["8a6a50", "d9b98c", "a8623c", "f0dcb8", "b9825a", "e8cfa4", "9a5a3a", "dcc09a", "80624c"], 1.4, 0.55),
           _bands(["a98c5c", "e4cd98", "cdb079", "efe0b6", "d6bb84", "b89a66"], 1.0, 0.25),
           _bands(["3f8f96", "8fd0cf", "66b4b8", "a6dcd6", "4f9fa6"], 0.8, 0.3), _bands(["12307c", "2f62c0", "1d469c", "4c8ae0", "173a8c"], 1.2, 0.7)]


# ---- wheels ---------------------------------------------------------------------------------------------------------
def gear(R, n, k=1.0):
    """The outline of a wheel with n teeth, counter-clockwise."""
    p = 2 * np.pi / n
    a = np.arange(n) * p
    P = []
    for d, r in ((-0.30, R - 1.05 * MODULE * k), (-0.25, R - 0.2 * MODULE), (-0.11, R + 0.95 * MODULE * k), (0.11, R + 0.95 * MODULE * k), (0.25, R - 0.2 * MODULE), (0.30, R - 1.05 * MODULE * k)):
        P.append(np.stack([r * np.cos(a + d * p), r * np.sin(a + d * p)], 1))
    return np.stack(P, 1).reshape(-1, 2)


def windows(r0, r1, n, bar, m=9):
    """The openings between n spokes from radius r0 to r1."""
    W = []
    for i in range(n):
        a0, a1 = 2 * np.pi * i / n, 2 * np.pi * (i + 1) / n
        o, q = bar / 2 / r1, bar / 2 / r0
        s, t = np.linspace(a0 + o, a1 - o, m), np.linspace(a1 - q, a0 + q, 5)
        W.append(np.concatenate([np.stack([r1 * np.cos(s), r1 * np.sin(s)], 1), np.stack([r0 * np.cos(t), r0 * np.sin(t)], 1)]))
    return W


def wheels(b):
    """The eight wheels, each with its sleeve, its arm, the counterweight and the planet on its post."""
    b.eyes = {}
    blue = metal("4470c8", 0.20, 0.4, grime=0.25)
    for k in range(8):
        n, R, y = TEETH[k], TEETH[k] * MODULE / 2, wheel_y(k)
        sleeve = 0.34 + 0.075 * k
        up = arm_y(k)
        with b.part(group=k), b.at(move(0, STOREY * k + SHIFT, 0)):
            col = ["c79a48", "b98640", "d0a656", "c08c3e", "ca9a50", "b88a48", "cfa75c", "bf9044"][k]
            base = brass(1.0, col, 0.22 + 0.02 * (k % 3))
            with b.at(move(0, y, 0), turn("x", -90)):
                ra = R - 0.34
                b.plate(gear(R, n), 0.20, base, windows(sleeve + 0.42, ra, 5 + k % 3, 0.20), 0.012)
                b.plate(ring(48, ra + 0.17), 0.24, engraved(base, lambda p, ra=ra: step(0.02, 0.008, np.abs(np.hypot(p.p[:, 0], p.p[:, 2]) - ra - 0.08))), (ring(48, ra + 0.02),), 0.01)
            b.lathe([(sleeve + 0.32, y - 0.17), (sleeve + 0.36, y - 0.13), (sleeve + 0.36, y + 0.13), (sleeve + 0.32, y + 0.17), (sleeve + 0.10, y + 0.20), (sleeve + 0.03, y + 0.30), (sleeve, y + 0.42), (sleeve, up - 0.30),
                     (sleeve + 0.08, up - 0.16), (sleeve + 0.16, up - 0.11), (sleeve + 0.16, up + 0.09), (sleeve + 0.10, up + 0.12), (sleeve - 0.05, up + 0.12)], base, 40)
            for i in range(6):                                   # screws in the hub
                a = np.radians(60 * i + 15 * k)
                b.lathe([(0.05, 0), (0.05, 0.03), (0.035, 0.045), (0, 0.045)], blue, 10, warp=lambda G, a=a, y=y, s=sleeve: G + ((s + 0.22) * np.cos(a), y + 0.17, (s + 0.22) * np.sin(a)))
            # the arm: a tapering bar with an edge, a counterweight behind, a post with the planet at its end
            A, r = ORBIT[k], BALL[k]
            z = np.linspace(sleeve + 0.05, A, 9)
            w = np.linspace(0.105, 0.055, 9) * (1 + 0.05 * k)
            b.sweep(np.stack([0 * z, 0 * z + up, z], 1), rect(2.0, 1.1, 0.35, 2), base, np.stack([w, w], 1), up=(0, 1, 0))
            tail = 0.9 + 0.17 * A
            b.sweep([(0, up, -sleeve), (0, up, -tail)], rect(0.15, 0.09, 0.02, 2), base, up=(0, 1, 0))
            with b.at(move(0, up, -tail), turn("x", 90)):
                b.lathe([(0, -0.22), (0.16, -0.20), (0.24 + 0.012 * A, -0.08), (0.24 + 0.012 * A, 0.08), (0.16, 0.20), (0.06, 0.24), (0, 0.24)], base, 28)
            top = -r * 0.98
            b.lathe([(0.10, up - 0.10), (0.12, up - 0.06), (0.12, up + 0.08), (0.07, up + 0.12), (0.045, up + 0.2), (0.035, 0.5 * (up + top)), (0.045, top - 0.16), (0.09, top - 0.12), (0.05, top - 0.07), (0.04, top + 0.02)], base, 16, warp=lambda G, A=A: G + (0, 0, A))
            with b.part(fine=2.4 if r < 0.5 else 1.7), b.at(move(0, 0, A), turn("z", (4, 12, 23, 25, 3, 26, 60, 28)[k])):
                t = np.linspace(-np.pi / 2, np.pi / 2, 25)
                m = enamel(PLANETS[k], 0.16 if k in (0, 3) else 0.09)
                G = np.stack([np.stack([r * np.cos(t) * np.sin(u), r * np.sin(t), r * np.cos(t) * np.cos(u)], 1) for u in np.linspace(0, 2 * np.pi, 49)], 1)
                b.grid(G, m, N=G / r, shift=False)
                if k == 5:                                       # Saturn's rings: three hoops of brass, engraved
                    for r0, r1 in ((1.02, 1.24), (1.27, 1.52), (1.56, 1.66)):
                        with b.at(turn("x", -90)):
                            b.plate(ring(64, r1), 0.018, engraved(brass(0.6, "d9bd80", 0.2), lambda p: 0.8 * step(0.55, 0.9, np.sin(170 * np.hypot(p.q[:, 0], p.q[:, 1])))), (ring(64, r0),))
                    for a in (0, 90, 180, 270):
                        with b.at(turn("y", a)):
                            b.tube((0, 0, 0.78), (0, 0, 1.6), 0.012, base, n=5, caps=False)
                if k in (2, 4):                                  # moons on a small ring
                    b.pipe(np.stack([(r + 0.30) * np.sin(np.linspace(0, 2 * np.pi, 41)[:-1]), 0 * np.arange(40.0), (r + 0.30) * np.cos(np.linspace(0, 2 * np.pi, 41)[:-1])], 1), 0.012, base, 6, closed=True)
                    for i in range(1 if k == 2 else 4):
                        a = 1.1 + 1.57 * i + 0.4 * (i % 2)
                        b.ball(((r + 0.30) * np.sin(a), 0, (r + 0.30) * np.cos(a)), 0.085 + 0.02 * (i % 2), enamel(_land("8c8a86", "b9b5ac", "d8d4c8", "b9b5ac", 3.0, 0.0, 40.0 + i)), 16)
        g = np.arange(12) + 0.5
        c, ph = 1 - 2 * g / 12, g * np.pi * (3 - np.sqrt(5))
        b.eyes[k] = np.stack([0.4 * np.sqrt(1 - c * c) * np.cos(ph), 0.4 * c + STOREY * k + SHIFT, 0.4 * np.sqrt(1 - c * c) * np.sin(ph)], 1)


# ---- the frame ------------------------------------------------------------------------------------------------------
def hoop(b, r0, r1, h, mat, c=0.03):
    """A ring about Y between two radii, h high, its edges broken.  Turned, not sawn: a sawn one wastes the sheet."""
    b.lathe([(r1 - c, -h / 2), (r1, c - h / 2), (r1, h / 2 - c), (r1 - c, h / 2), (r0 + c, h / 2), (r0, h / 2 - c), (r0, c - h / 2), (r0 + c, -h / 2), (r1 - c, -h / 2)], mat, 160)


FLOOR, RIM = -8.0, 15.6                                          # the table's top, its edge


def table(p):
    """The table: midnight-blue enamel with gold inlay -- the planets' paths, twelve rays, small stars -- in brass."""
    x, z = p.p[:, 0], p.p[:, 2]
    r, a = np.hypot(x, z), np.arctan2(x, z)
    n = len(r)
    c = mix(np.broadcast_to(rgb("142a63"), (n, 3)), rgb("0a1436"), np.clip(0.5 + 0.6 * fbm(p.p * 0.5, 4), 0, 1))
    g = np.zeros(n)
    for o in ORBIT:
        g = np.maximum(g, step(0.045, 0.025, np.abs(r - o)))
        t = np.abs(np.modf(a / (2 * np.pi) * 72 + 1000)[0] - 0.5) / 72 * 2 * np.pi * r
        g = np.maximum(g, step(0.03, 0.015, t) * step(0.17, 0.15, np.abs(r - o)))
    s = np.abs(np.modf(a / (2 * np.pi) * 12 + 1000.5)[0] - 0.5) / 12 * 2 * np.pi * r
    g = np.maximum(g, step(0.035, 0.02, s) * (r > 2.6))
    w = np.floor(np.stack([x, z], 1) / 0.62)
    h = np.modf(np.abs(np.sin(w @ np.array([[12.9898, 78.233], [39.346, 11.135]]).T)) * 43758.5453)[0]
    q = np.stack([x, z], 1) / 0.62 - w - 0.25 - 0.5 * h
    e = np.hypot(q[:, 0], q[:, 1]) * (1 + 0.55 * np.cos(4 * np.arctan2(q[:, 1], q[:, 0])) ** 2)
    g = np.maximum(g, step(0.15, 0.10, e) * (h[:, 0] > 0.45) * (g < 0.1))
    gold = rgb("d8ad5a")
    return dict(col=mix(c, gold, g), rough=0.10 + 0.14 * g, metal=1.0 * g, z=0.006 * g)


def frame(b):
    """The table on its feet, the column, the horizon's ring on six pillars, the hoops of the sphere, eight pinions."""
    m, dark = brass(1.4), brass(1.2, "7d5a2a", 0.34)
    blue, wood = metal("4470c8", 0.20, 0.6, grime=0.25), paint("1d120b", 0.22, 2.0)
    glass = lamp("ffe0a8")
    with b.part(group=0):
        b.lathe([(0, FLOOR), (0.8, FLOOR), (RIM - 0.7, FLOOR)][::-1], table, 120)
        b.lathe([(RIM - 0.4, FLOOR - 1.5), (RIM + 0.10, FLOOR - 1.42), (RIM + 0.28, FLOOR - 1.2), (RIM + 0.12, FLOOR - 1.0), (RIM + 0.04, FLOOR - 0.6), (RIM + 0.10, FLOOR - 0.2), (RIM + 0.26, FLOOR + 0.02), (RIM + 0.20, FLOOR + 0.17),
                 (RIM - 0.02, FLOOR + 0.20)], m, 120)
        b.lathe([(RIM - 0.02, FLOOR + 0.20), (RIM - 0.66, FLOOR + 0.20), (RIM - 0.70, FLOOR + 0.16), (RIM - 0.70, FLOOR)], engraved(m, scale(RIM - 0.62, RIM - 0.10, 360)), 120)
        b.lathe([(4.0, FLOOR - 4.6), (4.2, FLOOR - 4.4), (3.6, FLOOR - 4.0), (2.4, FLOOR - 3.4), (2.0, FLOOR - 2.6), (2.6, FLOOR - 1.9), (5.0, FLOOR - 1.6), (RIM - 0.4, FLOOR - 1.5)], wood, 72)
        for i in range(64):                                      # lamps along the rim: the spectrum
            a = 2 * np.pi * (i + 0.5) / 64
            q = np.array([(RIM - 0.86) * np.sin(a), FLOOR, (RIM - 0.86) * np.cos(a)])
            b.lathe([(0.13, 0), (0.13, 0.07), (0.095, 0.10)], m, 14, warp=lambda G, q=q: G + q)
            b.lathe([(0.095, 0.08), (0.09, 0.15), (0.05, 0.19), (0, 0.20)], glass, 10, soft=True, warp=lambda G, q=q: G + q)
        # the column that carries the arbor, the sun's cup on top of it
        b.lathe([(1.7, FLOOR), (1.7, FLOOR + 0.12), (1.45, FLOOR + 0.20), (1.05, FLOOR + 0.30), (0.82, FLOOR + 0.55), (0.78, wheel_y(0) - 0.25), (0.28, wheel_y(0) - 0.24)], m, 56)
        b.lathe([(0.27, wheel_y(0) - 0.3), (0.27, -0.95), (0.36, -0.90), (0.36, -0.84), (0.20, -0.78), (0.16, -0.66), (0.30, -0.56), (0.42, -0.42), (0.47, -0.27), (0.44, -0.25), (0.36, -0.40)], m, 40)
        # the horizon: a broad ring round the planets' plane, on six pillars
        hoop(b, 16.3, 17.4, 0.16, engraved(m, scale(16.45, 17.25, 360)))
        for i in range(6):
            with b.at(turn("y", 60 * i + 30)):
                b.lathe([(0.50, FLOOR - 1.3), (0.50, FLOOR - 1.0), (0.30, FLOOR - 0.8), (0.20, FLOOR - 0.5), (0.26, FLOOR + 0.4), (0.30, FLOOR + 1.6), (0.24, FLOOR + 3.2), (0.15, FLOOR + 5.2), (0.13, -0.95), (0.24, -0.85), (0.24, -0.70),
                         (0.14, -0.60), (0.18, -0.30), (0.34, -0.12), (0.34, -0.06)], m, 20, warp=lambda G: G + (0, 0, 16.85))
                b.sweep(curve([(0, FLOOR - 1.15, 15.4), (0, FLOOR - 1.15, 16.4)], 3), rect(0.22, 0.24), dark, up=(0, 1, 0))
                b.lathe([(0.10, 0.06), (0.18, 0.12), (0.20, 0.26), (0.10, 0.42), (0.03, 0.58), (0, 0.60)], m, 16, warp=lambda G: G + (0, 0, 16.85))
    with b.part(group=1), b.at(move(0, HOOPS, 0)):               # the hoops: two upright circles, the ecliptic between them
        for a, r in ((0, 18.6), (90, 18.25)):
            with b.at(turn("y", a), turn("x", 90)):
                hoop(b, r - 0.24, r, 0.42, m)
        with b.at(turn("x", 23.4)):
            hoop(b, 17.72, 17.95, 0.9, engraved(m, lambda p: 0.9 * step(0.06, 0.03, np.abs(np.modf(np.arctan2(p.q[:, 0], p.q[:, 2]) / (2 * np.pi) * 72 + 1000.5)[0] - 0.5)) * (np.hypot(p.q[:, 0], p.q[:, 2]) > 17.9)))
        for s in (-1, 1):
            b.lathe([(0.0, -0.45), (0.22, -0.42), (0.34, -0.2), (0.34, 0.2), (0.20, 0.42), (0.10, 0.62), (0, 0.66)], m, 24, warp=lambda G, s=s: G * (1, s, 1) + (0, s * 18.5, 0) if s > 0 else G * (1, 1, 1) + (0, -18.5, 0))
    with b.part(group=2):                                        # the pinions on their arbors, each at its wheel's height
        for k in range(8):
            y = wheel_y(k)
            with b.at(move(PINIONS + PITCH * (k + 0.5), 0, 0)):
                with b.at(move(0, y, 0), turn("x", -90)):
                    b.plate(gear(PIN * MODULE / 2, PIN), 0.34, blue, bevel=0.012)
                b.lathe([(0.10, FLOOR), (0.10, y - 0.3), (0.2, y - 0.24), (0.2, y + 0.24), (0.10, y + 0.3), (0.10, y + 0.5), (0.06, y + 0.62), (0, y + 0.64)], blue, 14)
                b.lathe([(0.42, FLOOR), (0.42, FLOOR + 0.10), (0.30, FLOOR + 0.18), (0.16, FLOOR + 0.34)], m, 20)
    g = np.arange(12) + 0.5
    c, ph = 1 - 2 * g / 12, g * np.pi * (3 - np.sqrt(5))
    E = 0.4 * np.stack([np.sqrt(1 - c * c) * np.cos(ph), c, np.sqrt(1 - c * c) * np.sin(ph)], 1)
    b.eyes = {0: E + (0, 0.55, 0), 1: E + (0, HOOPS, 0)}


THINGS = {"OrreryWheels": (wheels, 4096), "OrreryFrame": (frame, 4096)}
