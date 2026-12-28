#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Grand: three more of the smooth ships (glide.py), the largest of them.

    moon_bearer   a hull sixteen kilometres long with a round opening amidships, and in the opening a small moon that is all sea.
                  The moon is a plain ball of radius MOON round the origin: the scene paints sea and clouds on it
    ribbon_hull   a band closed to a loop with three half turns in it: one side only, all of it park, a wall along its one edge
    pearl_string  a kit (kits.py) of eight beads: round lands of different climates, each under a skin of force the scene
                  draws (radius BEAD), an axle along Z to the next one
"""
import numpy as np

import glide
import kits
from core import move, turn
from glide import closed, lake, lamps, land, outline, ring, sheet, spires, tier, town, wall
from patina import skin, standing
from ways import hoop

MOON, BEAD, PITCH = 2150.0, 800.0, 2200.0
BEARER, RIBBON = 16400.0, 9200.0


def bowl(c, p, y):
    """A hull that rounds in: outlines p at the heights y, one surface, so that no band shows in the light on it."""
    sheet(c, np.stack([ring(q, h) for q, h in zip(p, y)]), "plate")


# ---- the moon and its bearer ---------------------------------------------------------------------------------------------
def moon_bearer(c):
    """Seen from above an eye: hull round it, land and terraces on the hull, a town before the opening and one behind it."""
    g = c.rng
    c.frame = (np.zeros(3), BEARER)
    a, b, n, k = 3900.0, 8000.0, 2.6, 400
    out = lambda f, e=None: outline(a * f, b * (0.25 + 0.75 * f if e is None else e), n, k)
    eye = lambda f: outline(MOON * 1.17 * f, MOON * 1.23 * f, 2, k)
    s = np.sin(np.linspace(0, np.pi / 2, 7))
    y = -1000 + 740 * (1 - np.cos(np.linspace(0, np.pi / 2, 7)))
    bowl(c, [out(0.84 + 0.16 * f) for f in s], y)                 # the body rounds in below, outside and in the eye
    bowl(c, [eye(1.20 - 0.20 * f)[::-1] for f in s], y)
    land(c, out(0.84), y[0], "plate", eye(1.20), rows=7, down=True)
    wall(c, out(1.0), -260, -205, "vane", whole=True), wall(c, eye(1.0)[::-1], -260, -205, "vane", whole=True)
    wall(c, out(0.985), -205, 50, "deck", rows=3), wall(c, eye(1.012)[::-1], -205, 50, "deck", rows=3)
    land(c, out(1.0), -205, "plate", out(0.985), rows=2), land(c, eye(1.012), -205, "plate", eye(1.0), rows=2)
    tier(c, 50, 92, out(1.004), side="plate", top=None, rail=14)
    land(c, out(1.004), 50, "plate", out(0.985), rows=2, down=True)
    wall(c, eye(0.995)[::-1], 50, 106, "plate"), land(c, eye(1.012), 50, "plate", eye(0.995), rows=2, down=True)
    land(c, out(1.004), 92, "name", eye(0.995), rows=10)
    wall(c, out(0.90), 92, 215, "deck", out(0.895)), wall(c, eye(1.15)[::-1], 92, 215, "deck", eye(1.155)[::-1])
    land(c, out(0.895), 215, "name", eye(1.155), rows=9)
    wall(c, out(0.895), 215, 228, "plate"), wall(c, eye(1.155)[::-1], 215, 228, "plate")
    lamps(c, out(1.006), 118, 90, 30, "warm"), lamps(c, eye(0.992), 118, 48, 26, "white")
    for e, tall, nn in ((-1, 1150, 420), (1, 620, 240)):          # aft the town, forward the gardens
        z0, y0, k0 = e * 4950.0, 215.0, 1.0
        for i in range(5 if e < 0 else 4):
            p = outline(1560 * k0, 1500 * k0, 3.0, 96, 0, z0)
            q = outline(1560 * (k0 - 0.17), 1500 * (k0 - 0.17), 3.0, 96, 0, z0)
            last = i == (4 if e < 0 else 3)
            tier(c, y0, y0 + 115, p, side="deck", top="name", inner=None if last else q, rail=11)
            lamps(c, p, y0 + 128, 30, 20, "warm")
            y0, k0, top = y0 + 115, k0 - 0.17, p
        town(c, top, y0, nn, tall, 58, 0.85)
        spires(c, top, y0, 7 if e < 0 else 11, 1.45 * tall, 40, 0.7)
        for s_ in (-1, 1):
            lake(c, s_ * 1780, z0 - e * 1150, 215, 330, 560)
            lake(c, s_ * 900, z0 + e * 2050, 92 if e > 0 else 92, 260, 330)
    for e in (-1, 1):                                             # what the moon hangs in: pylons on the arms, three hoops
        for z in (-640, 0, 640):
            x = np.interp(abs(z), [0, 640], [2530, 2450])
            with c.at(move(e * x, 0, z), turn("y", -e * z / 55.0)):
                c.box((0, -20, 0), (250, 150, 210), {"": "plate", "y": "vane"}, bevel=30)
                c.box((-e * 120, 0, 0), (40, 70, 120), "vane")
    for t in (18, 90, 162):
        with c.at(turn("x", t)):
            hoop(c, MOON * 1.075, 46, 30, "vane", 160)
    for x, z in zip(g.uniform(-1, 1, 90), g.uniform(-1, 1, 90)):  # houses in the park along the arms
        t = np.pi * z
        q = np.array([a * 0.955 * np.sign(np.sin(t)) * abs(np.sin(t)) ** (2 / n), b * 0.955 * np.sign(np.cos(t)) * abs(np.cos(t)) ** (2 / n)])
        w, h = g.uniform(30, 70), g.uniform(26, 130)
        c.box((q[0] * (1 + 0.012 * x), 92 + h / 2, q[1] * (1 + 0.012 * x)), (w, h, w * g.uniform(0.7, 1.6)), {"": "deck", "y": "can"})
    P = []                                                        # the moon
    u, v = np.linspace(0, 2 * np.pi, 145), np.linspace(-np.pi / 2, np.pi / 2, 73)
    U, V = np.meshgrid(u, v)
    P = MOON * np.stack([np.cos(V) * np.cos(U), np.sin(V), np.cos(V) * np.sin(U)], -1)
    skin(c, P, "accent")


# ---- the band ------------------------------------------------------------------------------------------------------------------
HALF, THICK, RIM = 800.0, 55.0, 150.0


def band(t):
    """The band's middle at angle t, and its frame: along it, across it, out of its ground."""
    f = lambda u: np.stack([3650 * np.cos(u), 520 * np.sin(2 * u + 0.6), 3050 * np.sin(u)], -1)
    p, d = f(t), f(t + 1e-3) - f(t - 1e-3)
    d /= np.linalg.norm(d, axis=-1, keepdims=True)
    o = p * (1, 0, 1)
    o = o - d * (o * d).sum(-1, keepdims=True)
    o /= np.linalg.norm(o, axis=-1, keepdims=True)
    q = np.cross(d, o)
    w = 1.5 * np.asarray(t)[..., None] + 0.35
    return p, d, o * np.cos(w) + q * np.sin(w), q * np.cos(w) - o * np.sin(w)


def ribbon_hull(c):
    """Three half turns, so that whoever walks along the band comes back on what was its underside."""
    g = c.rng
    c.frame = (np.zeros(3), RIBBON)
    n = 432
    t = np.linspace(0, 2 * np.pi, n + 1)
    p, d, x, y = band(t)
    at = lambda u, h: p + x * u + y * h
    lie = lambda u, tt, e: 26 * np.sin(u / 190 + 9 * tt + 2 * e) * np.cos(u / 330 - 14 * tt) * np.clip((HALF - 60 - np.abs(u)) / 200, 0, 1)
    part = [slice(i, i + n // 18 + 1) for i in range(0, n, n // 18)]   # in pieces, so that the picture does not run thin
    for e in (-1, 1):
        for q in part:
            U = np.linspace(-HALF + 46, HALF - 46, 15)
            G = np.stack([at(u, 0)[q] + y[q] * (e * (THICK + lie(u, t[q], e)))[:, None] for u in U])
            skin(c, G, "name", G.mean((0, 1)) - e * y[q].mean(0) * 4000)
        for s in (-1, 1):                                         # the wall along the edge: it keeps the air in
            for q in part:
                A, B, C = at(s * (HALF - 46), e * (THICK - 8))[q], at(s * (HALF - 46), e * (THICK + RIM))[q], at(s * HALF, e * (THICK + RIM))[q]
                m = p[q].mean(0) + s * 9000 * x[q].mean(0)
                skin(c, np.stack([A, B]), "deck", m)
                skin(c, np.stack([B, C]), "plate", p[q].mean(0) - e * 9000 * y[q].mean(0))
                D, E = at(s * HALF, e * 26)[q], C
                skin(c, np.stack([D, E]), "deck" if s * e > 0 else "plate", p[q].mean(0) - s * 9000 * x[q].mean(0))
                if e > 0:
                    skin(c, np.stack([at(s * HALF, -26)[q], D]), "vane", p[q].mean(0) - s * 9000 * x[q].mean(0), whole=True)
    where = [(g.uniform(0, 2 * np.pi), g.choice([-1, 1]), g.uniform(-0.55, 0.55) * HALF) for _ in range(17)]   # towns
    for i, (t0, e, u0) in enumerate(where):
        big = 1.0 if i % 4 else 1.9
        m = int(70 * big)
        r = 260 * big * np.sqrt(g.random(m))
        a = g.uniform(0, 2 * np.pi, m)
        u, tt = np.clip(u0 + r * np.cos(a), -HALF + 90, HALF - 90), t0 + r * np.sin(a) / 3300
        pp, dd, xx, yy = band(tt)
        h = big * 210 * np.exp(-(r / (110 * big)) ** 2) * g.uniform(0.4, 1.0, m) + g.uniform(16, 60, m)
        w = g.uniform(14, 34, (m, 2))
        q, _, x0, y0 = band(np.array(t0))
        c.boxes(pp + xx * u[:, None] + yy * (e * (THICK - 10 + h / 2))[:, None], np.stack([w[:, 0], h / 2 + 10, w[:, 1]], 1), "deck",
                np.stack([x0, e * y0, np.cross(x0, e * y0)], -1), top="can", base=False)
        with c.at(standing(e * y0, q + x0 * u0 + y0 * (e * THICK))):
            if i % 4 == 0:                                        # a landmark in every fourth
                spires(c, outline(200, 200, 2, 32), 0, 5, 560, 26, 0.9)
    for i in range(0, n, 4):                                      # lights along the wall's head
        for s, e in ((-1, 1), (1, 1), (-1, -1), (1, -1)):
            if (i // 4 + s + 2 * e) % 2:
                c.lamp(at(s * (HALF - 23), e * (THICK + RIM + 12))[i], 24, "warm" if e * s > 0 else "white")
    for i in range(12):                                           # lakes
        t0, e, u0 = g.uniform(0, 2 * np.pi), g.choice([-1, 1]), g.uniform(-0.45, 0.45) * HALF
        A, S = np.meshgrid(np.linspace(0, 2 * np.pi, 41), np.linspace(1, 0.02, 6))
        rr = (1 + 0.16 * np.sin(3 * A + i)) * S
        u, tt = u0 + 190 * rr * np.cos(A), t0 + 420 * rr * np.sin(A) / 3300
        pp, dd, xx, yy = band(tt)
        G = pp + xx * u[..., None] + yy * (e * (THICK + 27.5))
        skin(c, G, "accent", G.mean((0, 1)) - e * yy.mean((0, 1)) * 4000)


# ---- the string -----------------------------------------------------------------------------------------------------------------
def pearl_string(c):
    """Eight climates.  A bead: a bowl of hull, a ring of light, the land on it, an axle fore and aft."""
    g = c.rng

    def bead(k):
        def f(c):
            r = 690.0
            C = lambda q: outline(r * q, r * q, 2, 72)
            s = np.sin(np.linspace(0, np.pi / 2, 7))
            y = -520 + 420 * (1 - np.cos(np.linspace(0, np.pi / 2, 7)))
            bowl(c, [C(0.26 + 0.74 * f) for f in s], y)
            land(c, C(0.26), y[0], "vane", down=True, rows=4)
            wall(c, C(1.0), -100, -74, "vane", whole=True), wall(c, C(1.0), -74, -36, "deck")
            wall(c, C(0.985)[::-1], -60, -36, "plate"), land(c, C(1.0), -36, "plate", C(0.985), rows=2)
            for e in (-1, 1):                                     # the axle
                c.tube((0, -86, e * 640), (0, -86, e * 1085), 26, "plate", 20)
                with c.at(move(0, -86, e * 806)):
                    hoop(c, 78, 26, 40, ["plate", "vane", "plate", "plate"], 40)
            p = C(0.985)
            hill = lambda x, z: 0 * x
            if k == 0:                                            # sea, islands
                land(c, p, -60, "accent", rows=4)
                for _ in range(9):
                    x, z = g.uniform(-420, 420, 2)
                    q = outline(g.uniform(30, 130), g.uniform(30, 150), 2.4, 28, x, z)
                    m = q.mean(0)
                    R = np.ptp(q[:, 0]) / 2
                    h = g.uniform(14, 60)
                    land(c, q, -61, "name", rows=6, rise=lambda X, Z, m=m, R=R, h=h: h * np.clip(1 - ((X - m[0]) ** 2 + (Z - m[1]) ** 2) / (2.2 * R * R), 0, 1))
                    if g.random() < 0.6:
                        town(c, q, -50 + 0.5 * h, 9, 40, 12, 0.6)
            elif k == 1:                                          # woods round a round hill
                hill = lambda x, z: 170 * np.exp(-((x - 120) ** 2 + (z + 60) ** 2) / 240.0 ** 2) + 26 * np.sin(x / 90) * np.cos(z / 120)
                land(c, p, -58, "name", rows=18, rise=hill), spires(c, outline(60, 60, 2, 24, 120, -60), 100, 3, 210, 13)
                lake(c, -300, 200, -34, 120, 190)
            elif k == 2:                                          # a town
                land(c, p, -58, "can", rows=8), town(c, p, -58, 420, 460, 24, 0.95), spires(c, C(0.5), -58, 7, 640, 17)
            elif k == 3:                                          # dry land with table hills
                hill = lambda x, z: 12 * np.sin(x / 34 + 0.02 * z) + 8 * np.sin(z / 55)
                land(c, p, -58, "name", rows=22, rise=hill)
                for _ in range(8):
                    x, z = g.uniform(-420, 420, 2)
                    q0, q1 = outline(*g.uniform(50, 130, 2), 3, 30, x, z), None
                    h = g.uniform(60, 250)
                    q1 = q0.mean(0) + (q0 - q0.mean(0)) * 0.80
                    wall(c, q0, -62, h, "plate", q1, rows=4), land(c, q1, h, "name", rows=3)
                    town(c, q1, h, 5, 34, 9, 0.7)
            elif k == 4:                                          # one mountain
                hill = lambda x, z: np.clip(560 * np.exp(-np.hypot(x + 40, z - 30) / 250.0) + 34 * np.sin(x / 44 + 2) * np.cos(z / 38) * np.exp(-np.hypot(x, z) / 420), 0, 620) * np.clip((680 - np.hypot(x, z)) / 200, 0, 1)
                land(c, p, -58, "name", rows=44, rise=hill), town(c, outline(110, 80, 2, 24, 420, 260), -45, 26, 50, 12)
            elif k == 5:                                          # terraces, a stair of fields down to a pond
                q, h = p, -60.0
                for i in range(9):
                    e = 1 - 0.095 * (i + 1)
                    q1 = outline(r * 0.985 * e, r * 0.985 * e, 2, 72, 40 * i / 9, -60 * i / 9)
                    land(c, q, h, "name", q1, rows=3), wall(c, q1, h, h + 34, "deck")
                    q, h = q1, h + 34
                land(c, q, h, "accent", rows=3), spires(c, outline(300, 300, 2, 30, 0, 0), 60, 6, 260, 12)
            elif k == 6:                                          # a garden with one tree taller than any house
                hill = lambda x, z: 46 * np.exp(-(x * x + z * z) / 260.0 ** 2)
                land(c, p, -58, "name", rows=12, rise=hill)
                from places import climb
                tips = []
                climb(c, np.array([0.0, -20.0, 0.0]), np.array([0.05, 1.0, 0.03]), 190.0, 34.0, 0, 5, tips, reg="truss")
                for q in tips:
                    q = np.asarray(q)
                    if np.linalg.norm(q) < 740:
                        c.ball(q, g.uniform(24, 46), "rock", 8, squash=0.7)
            else:                                                 # still water, lanterns on it, a ring of galleries
                land(c, p, -60, "accent", rows=4)
                for i, e in enumerate((0.92, 0.62, 0.32)):
                    q = C(e)
                    wall(c, q, -60, 30 + 46 * i, "deck", rows=2), wall(c, C(e - 0.055)[::-1], -60, 30 + 46 * i, "deck", rows=2)
                    land(c, q, 30 + 46 * i, "name", C(e - 0.055), rows=2), lamps(c, q, 42 + 46 * i, 20, 11, "warm")
                for _ in range(70):
                    a, q = g.uniform(0, 6.283), r * 0.98 * np.sqrt(g.random())
                    c.lamp((q * np.cos(a), -50, q * np.sin(a)), 9, ("warm", "amber", "red")[int(g.integers(3))])
        return f
    kits.kit(c, 2, PITCH, [bead(k) for k in range(8)])


CLASSES = {f.__name__: f for f in (moon_bearer, ribbon_hull, pearl_string)}
LENGTHS = dict(moon_bearer=BEARER, ribbon_hull=RIBBON, pearl_string=2 * PITCH)
TEXELS = dict(moon_bearer=7000.0, ribbon_hull=7000.0, pearl_string=6500.0)
PICTURES = {k: glide.pictures for k in CLASSES}
SHADES = dict(pearl_string=kits.shade)
