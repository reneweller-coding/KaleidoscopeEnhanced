#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Work and night: what the merchants' people see when the docks are quiet.

    mine_shaft   SHAFT metres of a shaft through an asteroid, up is +Y: rough rock, ledges, galleries, guide rails
    lift_cages   what runs in it, a kit of eight: cages, buckets of ore, weights, a platform, a pump, a cluster of lamps
    fog_hall     FOG metres of the hall of those who breathe methane, along Z: ribs, cords, hanging nests
    fog_folk     they themselves, a kit of eight: a folded leaf with ribbons behind it, nose +Z
    hull_piece   PIECE metres of a ship's skin seen from close by, +Y out: plates, an open patch, scaffolds, hatches
"""
import numpy as np
from scipy import ndimage

import atlas
import kits
from core import move, turn
from glide import lamps, land, outline, sheet, wall
from grown import limb, smooth

SHAFT, FOG, PIECE, HULL = 480.0, 300.0, 260.0, 140.0


def waves(g, n, high, turns=9, lengths=5):
    """A rough surface that closes round the circle and repeats along the length: f(angle, share of the length)."""
    k, m = g.integers(1, turns + 1, n), g.integers(-lengths, lengths + 1, n)
    p, a = g.random(n) * 6.283, high / np.sqrt(k + np.abs(m))
    return lambda u, s: sum(a[i] * np.sin(k[i] * u + 6.283 * m[i] * s + p[i]) for i in range(n)) / np.sqrt(n / 6)


# ---- down in the rock --------------------------------------------------------------------------------------------------------
def mine_shaft(c):
    """Four ledges, the galleries that go off from them, six rails for the lifts, pipes; the ends fit to each other."""
    g = c.rng
    c.frame = (np.zeros(3), 1300.0)
    rough = waves(g, 26, 13.0, 21, 14)
    a, s = np.linspace(0, 2 * np.pi, 241), np.linspace(0, 1, 97)
    A, S = np.meshgrid(a, s)
    r = 268 + rough(A, S) + 0.45 * np.abs(waves(g, 18, 16.0, 40, 24)(A, S))
    P = np.stack([r * np.sin(A), (S - 0.5) * SHAFT, r * np.cos(A)], -1)
    sheet(c, P[:, ::-1], "rock", fine=0.5)
    circle = lambda q: outline(q, q, 2, 96)
    for i in range(4):
        y, e = -SHAFT / 2 + 60 + 120 * i, (222, 214, 226, 218)[i]
        q = circle(e)
        land(c, circle(286), y, "dark", q, rows=4)
        land(c, circle(286), y - 6, "dark", q, rows=4, down=True)
        wall(c, q[::-1], y - 6, y, "hazard", whole=False)
        rail = np.stack([q[:, 0] * 1.004, np.full(96, y + 4.0), q[:, 1] * 1.004], 1)
        c.struts(rail, np.roll(rail, -1, 0), 0.45, "accent")
        c.struts(rail[::2] - (0, 4, 0), rail[::2], 0.4, "accent")
        for u in np.linspace(0, 360, 24, endpoint=False):       # brackets under the ledge
            with c.at(turn("y", u + 7)):
                c.struts([(0, y - 6, e + 3)], [(0, y - 44, 262)], 2.2, "truss")
        for u in g.permutation(12)[:7] * 30.0 + 11:             # the galleries
            with c.at(turn("y", u), move(0, y + 13, 262)):
                w = g.uniform(11, 16)
                for x in (-1, 1):
                    c.box((x * (w + 3), 0, -4), (6, 30, 14), {"-z": "hazard", "": "truss"}, bevel=0.8)
                c.box((0, 17, -4), (2 * w + 12, 6, 14), {"-z": "accent", "": "truss"}, bevel=0.8)
                c.box((0, -1, 9), (2 * w, 28, 6), {"-z": "deck", "": "dark"})
                c.lamp((0, 13.0, -13), 3.4, "warm"), c.lamp((w + 3, 9, -12), 2.2, ("amber", "green", "white")[int(g.integers(3))])
        for _ in range(26):                                     # what stands about on it
            u, d, k = g.uniform(0, 360), g.uniform(e + 12, 250), g.uniform(3, 8)
            with c.at(turn("y", u), move(0, y, d), turn("y", g.uniform(-20, 20))):
                if g.random() < 0.3:
                    c.tube((0, 0, 0), (0, 2.2 * k, 0), 0.8 * k, "pipe", 14, caps="dark")
                else:
                    c.box((0, 0.5 * k, 0), (g.uniform(1, 2.4) * k, k, g.uniform(1, 1.6) * k), ("can", "plate", "dark", "accent")[int(g.integers(4))], bevel=0.2)
        lamps(c, circle(e + 2), y + 7, 18, 2.6, "white")
    for u in range(6):                                          # the rails, and the pipes behind them
        with c.at(turn("y", 60 * u + 20)):
            c.truss((0, -SHAFT / 2, 188), (0, SHAFT / 2, 188), 9, bays=48, up=(1, 0, 0))
            for y in np.arange(-SHAFT / 2 + 60, SHAFT / 2, 120):
                c.struts([(-7, y - 3, 220), (7, y - 3, 220)], [(-3, y - 3, 192), (3, y - 3, 192)], 1.4, "truss")
        with c.at(turn("y", 60 * u + 47)):
            for k, w in enumerate((5.0, 3.2, 3.2)):
                c.tube((11 * k, -SHAFT / 2, 233), (11 * k, SHAFT / 2, 233), w, ("pipe", "accent", "pipe")[k], 12)


def lift_cages(c):
    """Eight pieces, one to a cell of ninety metres; each hangs on its rope from the cell's upper face."""
    g = c.rng

    def rope(y):
        c.struts([(0, y, 0)], [(0, 44.5, 0)], 0.5, "truss")

    def cage(h):
        for y in np.linspace(-h / 2, h / 2, int(h // 14) + 1):
            c.box((0, y, 0), (30, 2, 26), {"y": "dark", "": "hazard"}, bevel=0.3)
        for x in (-1, 1):
            for z in (-1, 1):
                c.struts([(14 * x, -h / 2, 12 * z)], [(14 * x, h / 2, 12 * z)], 0.9, "truss")
            c.box((14.4 * x, 0, 0), (0.6, h, 14), "vane")
        c.box((0, 0, 0), (14, h - 3, 12), {"z": "deck", "": "plate"})
        c.struts([(-13, h / 2, 0), (13, h / 2, 0)], [(0, h / 2 + 9, 0)] * 2, 0.8, "truss")
        for x in (-1, 1):
            c.lamp((13 * x, h / 2 + 2.5, 11), 2.4, "white"), c.lamp((13 * x, -h / 2 - 2.0, -11), 2.0, "amber")
        rope(h / 2 + 9)

    def bucket(full):
        S = [(z, [(w * np.cos(t), w * np.sin(t)) for t in np.linspace(0, 6.283, 12, endpoint=False)]) for z, w in ((-20, 10), (-16, 15), (14, 18), (17, 19))]
        with c.at(turn("x", -90)):
            c.loft(S, "plate", caps=("dark", "dark"))
        for t in np.linspace(0, 6.283, 6, endpoint=False):
            c.struts([(18 * np.cos(t), 17, 18 * np.sin(t))], [(0, 36, 0)], 0.7, "truss")
        if full:
            for _ in range(22):
                with c.at(move(g.uniform(-11, 11), g.uniform(15, 20), g.uniform(-11, 11))):
                    kits.stone(c, g.uniform(3, 6.5), 1)
        c.lamp((0, 37, 0), 2.2, "red")
        rope(36)

    def weight():
        c.box((0, -4, 0), (16, 56, 10), {"y": "dark", "": "hazard"}, bevel=1.0)
        for y in (-26, -4, 18):
            c.box((0, y, 0), (18, 4, 12), "dark", bevel=0.5)
        rope(24)

    def platform():
        c.box((0, -12, 0), (70, 3, 34), {"y": "dark", "": "hazard"}, bevel=0.4)
        for x in (-33, -11, 11, 33):
            for z in (-16, 16):
                c.struts([(x, -11, z)], [(x, -5, z)], 0.35, "accent")
        for z in (-16, 16):
            c.struts([(-33, -5, z)], [(33, -5, z)], 0.35, "accent")
        for x in (-22, 4, 20):
            c.box((x, -6, 0), (12, 9, 14), ("can", "plate", "dark")[x % 3], bevel=0.4)
        for x in (-34, 34):
            c.struts([(x, -10, 0)], [(0, 26, 0)], 0.6, "truss"), c.lamp((x, -3, 14), 3.0, "white"), c.lamp((x, -3, -14), 3.0, "white")
        rope(26)

    def pump():
        c.tube((0, -24, 0), (0, 16, 0), 13, "pipe", 20, caps="dark")
        for y in (-18, -4, 10):
            c.tube((0, y, 0), (0, y + 2.4, 0), 14, "accent", 20, caps="accent")
        for t in range(4):
            with c.at(turn("y", 90 * t)):
                c.tube((17, -26, 0), (17, 14, 0), 2.0, "plate", 10, caps="dark")
        c.lamp((0, 20, 0), 2.6, "green")
        rope(18)

    def cluster():
        c.ball((0, 0, 0), 5, "dark", 20)
        for t in range(8):
            with c.at(turn("y", 45 * t)):
                c.struts([(4, 0, 0)], [(20, -5, 0)], 0.7, "truss")
                c.box((21, -6, 0), (7, 4, 9), "dark", bevel=0.4), c.lamp((22, -9.0, 0), 5.0, "white")
        rope(4)
    kits.kit(c, 2, 90.0, [lambda _: cage(30), lambda _: cage(58), lambda _: bucket(0), lambda _: bucket(1), lambda _: weight(), lambda _: platform(), lambda _: pump(), lambda _: cluster()])


# ---- the other side of the station ---------------------------------------------------------------------------------------------
def fog_hall(c):
    """Nothing in it is straight.  Ribs that grew, cords from wall to wall, nests like lanterns on them, no floor."""
    g = c.rng
    c.frame = (np.zeros(3), 1000.0)
    rough = waves(g, 16, 7.0, 6, 4)
    a, s = np.linspace(0, 2 * np.pi, 145), np.linspace(0, 1, 91)
    A, S = np.meshgrid(a, s)

    def skin(u, t):
        rib = np.abs(np.cos(np.pi * 5 * t)) ** 5
        k = 1 + 0.13 * np.sin(3 * u + 1.2) + 0.06 * np.sin(5 * u + 6.283 * t)
        return 118 * k + rough(u, t) - 13 * rib, 92 * k + rough(u, t) - 13 * rib
    x, y = skin(A, S)
    P = np.stack([x * np.cos(A), y * np.sin(A), (S - 0.5) * FOG], -1)
    sheet(c, P[:, ::-1], "can", fine=0.6)
    at = lambda u, t, k=1.0: np.array([skin(u, t)[0] * np.cos(u) * k, skin(u, t)[1] * np.sin(u) * k, (t - 0.5) * FOG])
    for i in range(5):                                          # the ribs' inner edge, like a root laid round
        t = (i + 1) / 5 - 0.1 + 0.1
        q = np.array([at(u, t % 1.0, 0.985) for u in np.linspace(0, 2 * np.pi, 61)])
        q[:, 2] = (t - 0.5) * FOG
        limb(c, q, 3.6 + 1.6 * np.sin(np.linspace(0, 6.283 * 4, 61)), "rock", 9, 1, 8)
    paths = np.array([(-4.0, 6.0), (56.0, 5.0), (-40.0, -52.0)])  # where the scene's cameras go (its x runs the other way)
    for i in range(60):                                         # cords, and what hangs on them
        u, t = g.uniform(0, 6.283), g.uniform(0.06, 0.94)
        p, q = at(u, t, 0.99), at(u + g.uniform(1.4, 3.4), min(max(t + g.uniform(-0.16, 0.16), 0.05), 0.95), 0.99)
        k = np.linspace(0, 1, 25)[:, None]
        line = p * (1 - k) + q * k - np.array([0, 1, 0]) * (4 * k * (1 - k)) * g.uniform(6, 26)
        if min(np.hypot(line[:, 0] - x0, line[:, 1] - y0).min() for x0, y0 in paths) < 17:
            continue
        limb(c, line, g.uniform(0.28, 0.80) * (1 + 0.8 * np.abs(2 * k[:, 0] - 1) ** 3), "rock", 6, 1, 6)
        for j in g.integers(4, 21, int(g.integers(0, 4))):
            r, h = g.uniform(2.6, 8.0), g.uniform(3, 18)
            o = line[j]
            if min(np.hypot(o[0] - x0, max(abs(o[1] - 0.5 * h - r - y0) - 0.5 * h - 1.3 * r, 0)) for x0, y0 in paths) < 15 + r:
                continue
            limb(c, [o, o - (0, 0.5 * h, 0), o - (0, h, 0)], [0.4, 0.3, 0.5], "rock", 5, 1, 2)
            z = np.linspace(0, 1, 15)
            limb(c, np.stack([np.full(15, o[0]), o[1] - h - 2.6 * r * z, np.full(15, o[2])], 1), r * np.sin(np.pi * np.clip(z * 0.94 + 0.03, 0, 1)) ** 0.7 * (1 - 0.35 * z), "solar", 14, 1, 1)
            c.lamp(o - (0, h + 2.6 * r + 0.8, 0), 1.6, ("blue", "green", "white")[int(g.integers(3))])


def fog_folk(c):
    """A leaf folded along its middle, three to five lobes, a row of bright spots, and ribbons twice as long as it."""
    g = c.rng

    def one(k):
        L, wide, lobes = g.uniform(8.0, 10.0), g.uniform(4.4, 6.2), 3 + k % 3
        s, a = np.linspace(0, 1, 23), np.linspace(0, 2 * np.pi, 49)
        S, A = np.meshgrid(s, a, indexing="ij")
        body = np.sin(np.pi * np.clip(S, 0.004, 0.996)) ** 0.75 * (0.65 + 0.35 * np.cos(2.2 * S))
        r = body * (0.36 + 0.64 * np.abs(np.cos(0.5 * lobes * A)) ** 1.8)
        P = np.stack([wide * r * np.cos(A), wide * r * np.sin(A), 10 + L * (0.5 - S)], -1)
        sheet(c, P[:, ::-1] if np.cross(P[11, 1] - P[11, 0], P[12, 0] - P[11, 0]) @ (P[11, 0] * (1, 1, 0)) < 0 else P, "solar", fine=1.0)
        for i in range(lobes):                                  # ribbons from the lobes' ends, thin and very long
            u = 6.283 * i / lobes
            for j in (-0.22, 0.22):
                d = np.array([np.cos(u + j), np.sin(u + j), 0])
                z = np.linspace(0, 1, 33)
                way = d * (0.42 * wide * (1 + 0.9 * np.sin(2.6 * z)))[:, None] + np.stack([0.5 * np.sin(7 * z + i), 0.5 * np.cos(6 * z + j), 8 - g.uniform(22, 26) * z], 1)
                limb(c, way, 0.26 * (1 - 0.8 * z) * (1 + 0.5 * np.sin(24 * z) ** 2), "rock", 5, 1, 6)
        for i in range(lobes):
            u = 6.283 * (i + 0.5) / lobes
            for z in (13.0, 11.9, 10.8):
                c.lamp((0.44 * wide * np.cos(u), 0.44 * wide * np.sin(u), z), 0.34, ("green", "blue", "white")[k % 3])
    kits.kit(c, 2, 42.0, [lambda _, k=k: one(k) for k in range(8)])


def fogwork(out, spec, rng):
    """Skin that lets some light through: cells with bright middles (can), the same finer (solar), roots (rock)."""
    n = lambda w, h, s: atlas.noise(rng, h, w, s, 3)
    for key, w, h, s in (("can", 768, 768, 74), ("solar", 768, 512, 38)):
        a, b = n(w, h, s), n(w, h, 4 * s)
        k = np.clip(1 - np.abs(a - 0.5) * 9, 0, 1) ** 1.5           # veins, where the noise crosses its middle
        c = atlas.Canvas(w, h, atlas.rgb(spec["hull"]), 0.42, 0.0)
        c.a = c.a * (0.45 + 0.8 * b)[..., None] * (1 - 0.55 * k)[..., None]
        lit = np.clip(np.abs(a - 0.5) * 3.2 - 0.18, 0, 1) ** 1.4
        c.a = c.a * (1 - 0.8 * lit)[..., None] + atlas.rgb(spec["accent"]) * (0.8 * lit)[..., None]
        c.e = lit * (0.12 if key == "can" else 0.80)
        c.z = 3.5 * k + 3 * b
        out[key] = c
    f, big = n(768, 128, 7), n(768, 128, 44)
    c = atlas.Canvas(768, 128, atlas.rgb(spec["rock"]), 0.6, 0.0)
    c.a = c.a * (0.5 + 0.6 * f + 0.5 * big)[..., None]
    c.z = 4 * ndimage.gaussian_filter(f, 1.0)
    out["rock"] = c


# ---- a hull from close by --------------------------------------------------------------------------------------------------------
def hull_piece(c):
    """A strip of a crew drum's skin, a hundred and forty metres its radius.  Z runs along the ship."""
    g = c.rng
    c.frame = (np.zeros(3), PIECE)
    at = lambda u, z, h=0.0: np.array([(HULL + h) * np.sin(u), (HULL + h) * np.cos(u) - HULL, z])
    wide, half_ = 0.62, PIECE / 2
    hole = (0.02, 0.27, -46.0, 22.0)                              # the open patch: angles, z

    def strip(u0, u1, z0, z1, reg, h=0.0, n=14, **k):
        u, z = np.linspace(u0, u1, n), np.linspace(z0, z1, 9)
        sheet(c, np.array([[at(x, y, h) for x in u[::-1]] for y in z]), reg, **k)
    strip(-wide, hole[0], -half_, half_, "plate", n=24), strip(hole[1], wide, -half_, half_, "plate", n=16)
    strip(hole[0], hole[1], -half_, hole[2], "plate"), strip(hole[0], hole[1], hole[3], half_, "plate")
    u, z = np.linspace(-0.40, -0.08, 20), np.linspace(-78, 42, 9)   # her name along the ship, as high as a house
    x, y, w, h = atlas.REGIONS["name"]
    U, V = np.meshgrid(np.linspace(0.004, 0.996, 9), np.linspace(0.01, 0.99, 20))
    N = np.array([[(np.sin(a), np.cos(a), 0.0) for _ in z] for a in u])
    c.grid(np.array([[at(a, b, 0.30) for b in z] for a in u]), np.stack([x + U * w, y + (1 - V) * h], -1), N)

    def put(u, z, h=0.0):
        return c.at(move(*at(u, z, h)), turn("z", -np.degrees(u)))
    clear = lambda u, z, m=3.0: not (hole[0] - 0.03 < u < hole[1] + 0.03 and hole[2] - m < z < hole[3] + m) and not (-0.42 < u < -0.06 and -80 < z < 44)
    for _ in range(520):                                          # plates laid over plates, boxes, vents
        u, z = g.uniform(-wide + 0.03, wide - 0.03), g.uniform(-half_ + 6, half_ - 6)
        if not clear(u, z, 9):
            continue
        with put(u, z):
            if g.random() < 0.72:
                c.box((0, 0.10, 0), (g.uniform(3, 9), g.uniform(0.3, 0.7), g.uniform(4, 12)), ("plate", "plate", "accent", "dark")[int(g.integers(4))], bevel=0.08)
            else:
                w = g.uniform(0.8, 3.0)
                c.box((0, 0.4 * w, 0), (w, w, g.uniform(1, 2.5) * w), "dark", bevel=0.1)
    # The patch: the drum's ribs, stringers, lagged pipes, and behind them the rooms, lit.
    strip(hole[0], hole[1], hole[2], hole[3], "deck", -7.0, fine=0.6)
    for z in np.linspace(hole[2], hole[3], 9):
        q = np.array([at(u, z, -1.2) for u in np.linspace(hole[0], hole[1], 12)])
        c.struts(q[:-1], q[1:], 0.55, "truss")
        q = np.array([at(u, z, -5.4) for u in np.linspace(hole[0], hole[1], 12)])
        c.struts(q[:-1], q[1:], 0.35, "truss")
        c.struts([at(u, z, -1.2) for u in np.linspace(hole[0], hole[1], 12)], [at(u + 0.012, z, -5.4) for u in np.linspace(hole[0], hole[1], 12)], 0.25, "truss")
    for i, u in enumerate(np.linspace(hole[0] + 0.02, hole[1] - 0.02, 10)):
        c.tube(at(u, hole[2], -3.0 - i % 3), at(u, hole[3], -3.0 - i % 3), (0.5, 0.9, 0.35)[i % 3], ("pipe", "accent", "dark")[i % 3], 10)
    for u, s in ((hole[0], -1), (hole[1], 1)):
        c.struts([at(u, hole[2], 0.3)], [at(u, hole[3], 0.3)], 0.5, "hazard")
    for z in (hole[2], hole[3]):
        q = np.array([at(u, z, 0.3) for u in np.linspace(hole[0], hole[1], 12)])
        c.struts(q[:-1], q[1:], 0.5, "hazard")
    for k in range(3):                                            # new plates, waiting on their racks
        with put(hole[1] + 0.07 + 0.075 * k, -30 + 22 * k, 1.4):
            for j in range(5):
                c.box((0, 0.5 * j, 0.2 * j), (7, 0.25, 10), "plate", bevel=0.05)
            c.box((0, -0.8, 0), (8, 0.6, 11), "hazard")
    for u in (hole[0] - 0.012, hole[1] + 0.012):                  # scaffolds along the patch
        for z in np.arange(hole[2], hole[3] + 1, 11.33):
            for d in (-0.012, 0.012):
                c.struts([at(u + d, z)], [at(u + d, z, 13)], 0.16, "truss")
            for h in (4, 8.5, 13):
                c.struts([at(u - 0.012, z, h)], [at(u + 0.012, z, h)], 0.12, "truss")
        for h in (4, 8.5, 13):
            for d in (-0.012, 0.012):
                c.struts([at(u + d, hole[2], h)], [at(u + d, hole[3], h)], 0.14, "truss")
            strip(u - 0.011, u + 0.011, hole[2], hole[3], "dark", h + 0.1, n=3)
        for z in np.linspace(hole[2], hole[3], 4):
            c.lamp(at(u, z, 14.2), 0.8, "white")
    for u, z in ((-0.50, 62.0), (0.44, 74.0), (-0.22, 84.0), (0.36, -92.0), (-0.52, -96.0)):      # hatches
        with put(u, z), c.at(turn("x", -90)):
            c.tube((0, 0, -1), (0, 0, 1.0), 4.4, "dark", 28, caps="hazard"), c.tube((0, 0, 0.9), (0, 0, 1.5), 3.1, "plate", 28, caps="accent")
            for t in np.linspace(0, 6.283, 6, endpoint=False):
                c.lamp((4.9 * np.cos(t), 4.9 * np.sin(t), 0.9), 0.5, "amber")
    for u in (-0.55, -0.46, 0.40, 0.56):                          # hand rails along the ship
        c.struts([at(u, -half_, 1.1)], [at(u, half_, 1.1)], 0.09, "accent")
        z = np.arange(-half_ + 2, half_, 6.5)
        c.struts([at(u, y) for y in z], [at(u, y, 1.1) for y in z], 0.07, "accent")
    for u, z, h in ((-0.30, 58.0, 34.0), (0.50, 20.0, 26.0), (0.20, -72.0, 40.0)):                 # masts with floodlights, aerials
        p, q = at(u, z), at(u, z, h)
        c.truss(p, q, 1.6, up=(0, 0, 1))
        for t in (-1.6, 0, 1.6):
            c.lamp(q + (t, 0.8, 0), 1.3, "white")
    with put(-0.13, 60):
        c.dish((0, 9, 0), (0.3, 1, 0.4), 8.5), c.struts([(0, 0, 0)], [(0, 9, 0)], 0.6, "truss")
    k = [at(0.33, 44), at(0.33, 44, 22), at(0.20, 14, 27), at(0.15, -4, 17)]                     # the arm that sets the plates
    for p, q, w in zip(k[:-1], k[1:], (2.6, 2.2, 1.6)):
        c.truss(p, q, w)
    for p in k[1:]:
        c.ball(p, 1.7, "hazard", 16)
    with c.at(move(*k[-1]), turn("z", -9)):
        c.box((0, -2.4, 0), (8, 0.3, 11), "plate", bevel=0.05), c.struts([(-3, -2.2, -4), (3, -2.2, 4), (3, -2.2, -4), (-3, -2.2, 4)], [(0, 0, 0)] * 4, 0.12, "truss")


CLASSES = {f.__name__: f for f in (mine_shaft, lift_cages, fog_hall, fog_folk, hull_piece)}
LENGTHS = dict(mine_shaft=1300.0, lift_cages=180.0, fog_hall=1000.0, fog_folk=84.0, hull_piece=PIECE)
TEXELS = dict(mine_shaft=6800.0, lift_cages=3000.0, fog_hall=5600.0, fog_folk=3200.0, hull_piece=6400.0)
PICTURES = dict(fog_hall=fogwork, fog_folk=fogwork)
SHADES = dict(lift_cages=kits.shade, fog_folk=kits.shade)
