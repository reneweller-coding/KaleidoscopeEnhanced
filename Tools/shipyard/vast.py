#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Vast: five more of the largest smooth ships (glide.py, grand.py).

    tree_ship      a round land, and on it one single tree eleven kilometres high; its roots hold the hull
    nest_hulls     a kit (kits.py) of four hulls, open at the bow, each of a size to lie in the one before it
    sea_between    two hulls side by side and a sea between them, held at its ends by nothing one can see
    land_lantern   eight long lands like the slices of an orange round a small sun; the light falls out between them
    nine_falls     a stair of nine lakes, and the water goes down it from the uppermost to the last
"""
import numpy as np

import glide
import kits
from core import basis, move, turn
from glide import closed, inside, lake, lamps, land, outline, ring, sheet, spires, tier, town, wall
from grand import bowl
from grown import limb, patch, smooth
from nights import waves
from patina import axes, skin, standing
from stations import UP
from tangle import unit
from ways import hoop

TREE, NEST, STRAIT, LANTERN, FALLS = 15600.0, 12600.0, 14200.0, 9400.0, 10600.0


# ---- one tree --------------------------------------------------------------------------------------------------------------
def crown(c, p, r, k):
    """A cloud of leaves: a lumpy ball, flat below; the region's picture is woodland seen from above."""
    g = c.rng
    n, m = 25, 13
    a, b = np.meshgrid(np.linspace(0, 2 * np.pi, n), np.linspace(-np.pi / 2, np.pi / 2, m))
    f = waves(g, 9, 0.17, 6, 3)
    q = r * (1 + f(a, b / np.pi + 0.5) * np.cos(b))
    y = np.sin(b) * np.where(b < 0, 0.40, 0.74)
    P = np.stack([q * np.cos(b) * np.cos(a), q * y, q * np.cos(b) * np.sin(a)], -1) + p
    patch(c, P[::-1], "name", max(round(r / 500), 1), max(round(r / 420), 1))


def tree_ship(c):
    """The tree stands on a hill amidships; bridges and towers hang in its lower branches."""
    g = c.rng
    c.frame = (np.array([0.0, 4300.0, 0.0]), TREE)
    a, b = 3500.0, 4600.0
    out = lambda f: outline(a * f, b * f, 2.4, 200)
    s = np.sin(np.linspace(0, np.pi / 2, 8))
    y = -1500 + 1180 * (1 - np.cos(np.linspace(0, np.pi / 2, 8)))
    bowl(c, [out(0.30 + 0.70 * f) for f in s], y)
    land(c, out(0.30), y[0], "vane", down=True, rows=4)
    wall(c, out(1.0), -320, -262, "vane", whole=True), wall(c, out(0.99), -262, -60, "deck", rows=3)
    wall(c, out(1.0), -60, 60, "plate"), land(c, out(1.0), 60, "plate", out(0.985), rows=2), wall(c, out(0.985)[::-1], -20, 60, "plate")
    hill = lambda x, z: 620 * np.exp(-(x * x + z * z) / 1250.0 ** 2) + 46 * np.sin(x / 260) * np.cos(z / 330) * np.clip((1 - np.hypot(x / a, z / b)) * 5, 0, 1)
    land(c, out(0.985), -20, "name", rows=34, rise=hill)
    lamps(c, out(1.0), 84, 80, 30, "warm")
    for x, z, k in ((2100, 1900, 1.0), (-1900, -2600, 0.8), (-2200, 1500, 0.7), (1700, -2300, 0.9)):
        p = outline(620 * k, 760 * k, 3, 64, x, z)
        tier(c, -20, 120, p, side="deck", top="name", rail=12), town(c, p, 120, int(150 * k), 640 * k, 52, 0.9), spires(c, p, 120, 4, 1050 * k, 32, 0.6)
    for x, z in ((900, 2900), (-900, 3300), (2500, -300), (-2600, -500), (500, -3300)):
        lake(c, x, z, -4, g.uniform(240, 420), g.uniform(300, 520))
    base = np.array([0.0, 540.0, 0.0])
    for i in range(15):                                           # roots: down the hill, over the edge, round the hull
        t = 2 * np.pi * (i + 0.4 * g.uniform(-1, 1)) / 15
        e = np.array([np.cos(t), 0, np.sin(t)])
        k = 1 / np.sqrt((e[0] / a) ** 2 + (e[2] / b) ** 2)
        far_ = i % 3 != 2
        way = [base + (0, 420, 0) + e * 120, base + e * 620 + (0, 60, 0), e * 0.45 * k + (0, 90, 0), e * 0.80 * k + (0, 60, 0)]
        way += [e * 1.03 * k + (0, 40, 0), e * 1.045 * k + (0, -330, 0), e * 0.93 * k + (0, -900, 0), e * 0.66 * k + (0, -1330, 0)] if far_ else [e * 0.93 * k + (0, -40, 0)]
        n = 46 if far_ else 24
        line = smooth(way, n) + g.normal(0, 1, (n, 3)) * 14
        limb(c, line, np.interp(np.linspace(0, 1, n), [0, 0.15, 0.5, 1], [330, 190, 120, 46]) * g.uniform(0.8, 1.15), "rock", 12, 2, max(n // 5, 4), 0.03)
    tips, trunk = [], []

    def grow(p, d, L, r, level):
        """A bough: bends upwards again as it goes, divides at its end."""
        line = [p]
        for _ in range(9):
            d = unit(d + g.normal(0, 0.10, 3) + np.array([0.0, 0.055 if level else 0.0, 0.0]))
            line.append(line[-1] + d * L / 9)
        k = 26 if level < 2 else 12
        line = smooth(line, k)
        r1 = r * (0.60 if level < 4 else 0.35)
        if level == 0:
            trunk.append(line)
        limb(c, line, np.linspace(r, r1, k) * (1 + 0.04 * np.sin(np.arange(k) * 2.1)), "rock", (22, 14, 10, 7, 5)[level], 2, max(int(L / 420), 2), 0.03)
        if level >= 2:
            for q in (0.55, 1.0):
                tips.append((line[int(q * (k - 1))], level, L))
        if level == 4:
            return
        s, u = basis(d)
        w0, n = g.uniform(0, 6.283), (6, 4, 3, 2)[level]
        for i in range(n):
            w, sp = w0 + 2 * np.pi * i / n + g.uniform(-0.3, 0.3), (0.86, 0.72, 0.66, 0.60)[level] * g.uniform(0.8, 1.2)
            q = line[-1] if i % 2 == 0 or level > 2 else line[int(k * g.uniform(0.62, 0.86))]
            grow(q, d * np.cos(sp) + (s * np.cos(w) + u * np.sin(w)) * np.sin(sp), L * (0.62, 0.72, 0.72, 0.70)[level] * g.uniform(0.86, 1.1), r1 * (0.62 if n > 3 else 0.74), level + 1)
    grow(base + (0, 100, 0), np.array([0.02, 1.0, 0.01]), 4700.0, 430.0, 0)
    for p, level, L in tips:
        crown(c, p + g.normal(0, 60, 3), g.uniform(300, 520) * (1.15 if level == 3 else 0.95), level)
    P = np.array([q[0] for q in tips])
    for i in range(120):                                          # who lives in it: houses under the leaves, lamps along the boughs
        p = P[int(g.integers(len(P)))]
        L = g.uniform(120, 620)
        c.lamp(p - (g.uniform(-160, 160), L + 160, g.uniform(-160, 160)), g.uniform(24, 46), "warm" if i % 4 else "amber")
        if i % 3 == 0:
            with c.at(move(*(p - (0, 330 + L, 0))), UP):
                k = g.uniform(0.7, 1.4)
                c.lathe([(-90 * k, 20 * k), (-40 * k, 74 * k), (40 * k, 74 * k), (100 * k, 16 * k)], 20, ["deck", "deck", "plate"])
                c.tube((0, 0, 90 * k), (0, 0, 330 + L), 7, "rock", 6)
    for i in range(11):                                           # galleries round the trunk
        q = 0.12 + 0.072 * i
        o = trunk[0][int(25 * q)]
        d = trunk[0][int(25 * q) + 1] - o
        r = 430 * (1 - 0.40 * q)
        with c.at(axes(d, (0, 0, 1), o)):
            c.lathe([(-26, r * 0.9), (-26, r + 92), (12, r + 92), (12, r * 0.9)], 60, ["plate", "deck", "name", None], closed=True)
            for t in np.arange(0, 6.28, 0.42):
                c.lamp(((r + 92) * np.cos(t), (r + 92) * np.sin(t), 26), 17, "warm")


# ---- one in another -----------------------------------------------------------------------------------------------------------
def nest_hulls(c):
    """Every hull lies along Z, its bow open like a sleeve, its stern round; cells 0 to 3, the largest first.  The next one has
    0.60 of the width of the one before, so that it finds room in it."""
    g = c.rng

    def hull(k):
        def f(c):
            q = 0.60 ** k
            W, H, L = 2550.0 * q, 1750.0 * q, (5950.0, 5000.0, 3900.0, 2700.0)[k]
            n = 160
            sect = lambda e: outline(W * e, H * e, 2.7, n)
            z = np.r_[-L + L * 0.36 * (1 - np.cos(np.linspace(0, np.pi / 2, 14))), np.linspace(-0.60 * L, 0.86 * L, 16), np.linspace(0.90, 1.0, 4) * L]
            e = np.r_[np.sin(np.linspace(0.02, np.pi / 2, 14)) ** 0.8, np.ones(16), (1.012, 1.03, 1.03, 1.0)]
            P = np.stack([np.stack([closed(sect(w))[:, 0], closed(sect(w))[:, 1], np.full(n + 1, h)], 1) for w, h in zip(e, z)])
            mid = np.stack([0 * z, 0 * z, z], 1)
            skin(c, P, "plate", mid)
            t = 0.90 if k < 3 else 0.80
            I = np.stack([np.stack([closed(sect(t))[:, 0], closed(sect(t))[:, 1], np.full(n + 1, h)], 1) for h in np.linspace(-0.30, 1.0, 14) * L])
            skin(c, I, "dark", np.stack([0 * I[:, 0, 0], 0 * I[:, 0, 0], I[:, 0, 2]], 1), inward=True)       # the berth inside
            skin(c, np.stack([P[-1], I[-1]]), "vane", (0, 0, -9 * L), whole=True)                          # the lip shines
            skin(c, np.stack([I[0], I[0] * (0.02, 0.02, 1)]), "dark", (0, 0, -9 * L))
            for h in np.linspace(-0.18, 0.90, 9) * L:                # hoops of light in the berth
                r = closed(sect(t * 0.985))
                R = np.stack([np.stack([r[:, 0] * m, r[:, 1] * m, np.full(n + 1, h + d)], 1) for m, d in ((1, -26 * q), (0.985, -26 * q), (0.985, 26 * q), (1, 26 * q))])
                skin(c, R, "vane", (0, 0, h), inward=True, whole=True)
            for h, w in ((-0.42, 90), (-0.14, 60), (0.16, 60), (0.46, 90), (0.72, 60)):                    # bands of windows round it
                w *= max(q, 0.45)
                r = closed(sect(1.006))
                B = np.stack([np.stack([r[:, 0] * m, r[:, 1] * m, np.full(n + 1, h * L + d)], 1) for m, d in ((0.99, -w), (1, -w), (1, w), (0.99, w))])
                skin(c, B, "deck" if w > 60 * max(q, 0.45) else "vane", (0, 0, h * L), whole=w <= 60 * max(q, 0.45))
            back = outline(0.70 * W, 0.80 * L, 5, 120, 0, 0.02 * L)   # the land on its back, a stair of two terraces
            y0 = 0.905 * H
            for i in range(3):
                p = back * (1 - 0.13 * i)
                tier(c, y0 - (60 * q if i == 0 else 0), y0 + 78 * q, p, side="deck", top="name", inner=None if i == 2 else back * (1 - 0.13 * (i + 1)), rail=9 * q)
                lamps(c, p, y0 + 90 * q, 40, 17 * max(q, 0.35), "warm")
                y0 += 78 * q
            p = back * 0.70
            town(c, outline(0.30 * W, 0.24 * L, 3, 48, 0, -0.30 * L), y0, int(190 * max(q, 0.4)), 620 * q * (1 if k == 0 else 0.42), 50 * max(q, 0.35), 0.95)
            spires(c, outline(0.30 * W, 0.30 * L, 3, 48, 0, 0.16 * L), y0, 9, 760 * q * (1 if k == 0 else 0.38), 30 * max(q, 0.4), 0.8)
            for x, h in ((-0.2, 0.36), (0.22, 0.42), (0.0, -0.05)):
                lake(c, x * W, h * L, y0 - 1, 0.10 * W, 0.055 * L)
            for h in np.linspace(-0.55, 0.8, 12) * L:
                for s in (-1, 1):
                    c.lamp((s * W * 1.012, 0, h), 26 * max(q, 0.4), "white")
            if k == 3:                                               # in the last one: a light
                c.ball((0, 0, 0.72 * L), 0.42 * H, "glow", 40)
                for h in (0.62, 0.72, 0.82):
                    hoop(c, 0.62 * H, 22, 22, "plate", 80, z=h * L)
        return f
    kits.kit(c, 2, NEST, [hull(k) for k in range(4)] + [lambda c: c.box((0, 0, 0), (1, 1, 1), "dark")] * 4)


# ---- a sea between two hulls ---------------------------------------------------------------------------------------------------
SHORE, REACH, DEEP = 2700.0, 6300.0, 420.0                       # half the sea's width, half its length, how deep it is


def sea_between(c):
    """The water's top is y = 0 (region accent: the scene lets it move); arches over it from hull to hull."""
    g = c.rng
    c.frame = (np.zeros(3), STRAIT)
    for s in (-1, 1):
        x0 = s * (SHORE + 820)
        out = lambda e, d=0.0: outline(830 * e + d, 6950 * (0.5 + 0.5 * e) + d, 3.2, 260, x0, 0)
        t = np.linspace(0, np.pi / 2, 8)
        bowl(c, [out(0.16 + 0.84 * f) for f in np.sin(t)], -1150 + 730 * (1 - np.cos(t)))
        wall(c, out(1.0), -420, -372, "vane", whole=True), wall(c, out(0.99), -372, 40, "deck", rows=4)
        y0, k = 40.0, 1.0
        for i in range(5):                                       # terraces, the harbour street lowest
            p = out(k)
            tier(c, y0, y0 + (30 if i == 0 else 120), p, side="plate" if i == 0 else "deck", top="name", inner=None if i == 4 else out(k - 0.15), rail=11)
            y0 += 30 if i == 0 else 120
            lamps(c, p, y0 + 14, 90 - 12 * i, 20, "warm")
            k -= 0.15
        top = out(k + 0.15)
        for z in (-4300, -1200, 1900, 4700):
            q = outline(230, 620, 3, 48, x0, z)
            town(c, q, y0, 120, 900 if z in (-1200, 4700) else 560, 46, 0.95), spires(c, q, y0, 5, 1300 if z in (-1200, 4700) else 800, 30, 0.7)
        for z in np.arange(-5600, 5700, 700.0):                   # moles out into the water, boats' lights at their heads
            L = g.uniform(260, 620)
            c.box((s * (SHORE + 30 - L / 2), 10, z), (L, 44, 46), {"": "plate", "y": "name"})
            c.lamp((s * (SHORE + 20 - L), 60, z), 26, "green" if s > 0 else "red")
            for q in np.linspace(0.2, 0.9, 4):
                h = g.uniform(30, 110)
                c.box((s * (SHORE + 30 - L * q), 30 + h / 2, z + g.uniform(-10, 10)), (g.uniform(30, 60), h, 34), {"": "deck", "y": "can"})
    u, v = np.meshgrid(np.linspace(-SHORE, SHORE, 25), np.linspace(-REACH, REACH, 57))
    sheet(c, np.stack([u, 0 * u, v], -1)[::-1], "accent", flat=True)
    sheet(c, np.stack([u, 0 * u - DEEP, v], -1), "accent", flat=True)
    for e in (-1, 1):                                             # its ends: cut water
        x, y = np.meshgrid(np.linspace(-SHORE, SHORE, 49), np.linspace(-DEEP, 0, 5))
        skin(c, np.stack([x, y, 0 * x + e * REACH], -1), "accent", (0, 0, 0))
        for y in (-DEEP - 20, 24):
            c.tube((-SHORE - 60, y, e * REACH), (SHORE + 60, y, e * REACH), 20, "vane", 16)
    for z in np.linspace(-5200, 5200, 6):                         # arches
        a = np.linspace(0, np.pi, 41)
        r = np.stack([(SHORE + 420) * np.cos(a), 150 + 1500 * np.sin(a) ** 0.9, np.full(41, z)], 1)
        limb(c, r, 58 + 30 * np.abs(np.cos(a)), "plate", 14, 2, 16)
        for i in range(4, 37, 3):
            c.lamp(r[i] - (0, 74, 0), 26, "warm")
        for i in range(8, 33, 6):                                 # houses hung from them
            L = g.uniform(160, 420)
            c.tube(r[i], r[i] - (0, L, 0), 8, "plate", 6)
            with c.at(move(*(r[i] - (0, L + 60, 0))), UP):
                c.lathe([(-70, 16), (-30, 78), (24, 78), (70, 22)], 24, ["deck", "deck", "plate"])
    for i in range(17):                                           # islands
        x, z = g.uniform(-0.78, 0.78) * SHORE, g.uniform(-0.86, 0.86) * REACH
        A, B = g.uniform(90, 330), g.uniform(110, 420)
        q = outline(A, B, 2.3, 40, x, z)
        h = g.uniform(40, 230)
        f = waves(g, 8, 0.4, 6, 1)
        land(c, q, -6, "name", rows=10, rise=lambda X, Z: h * np.clip(1 - ((X - x) / A) ** 2 - ((Z - z) / B) ** 2, 0, 1) * (1 + f(np.arctan2(Z - z, X - x), 0)))
        town(c, q, 0.25 * h, 26, 70, 22, 0.7)
        if i % 3 == 0:
            spires(c, q, 0.6 * h, 2, 420, 20, 0.3)


# ---- slices of an orange ---------------------------------------------------------------------------------------------------------
SUN, HOLLOW = 430.0, 4000.0                                       # the small sun's radius, the lands' distance from it


def land_lantern(c):
    """Eight slices from pole to pole, 27 degrees wide of 45; land on their inside, halls and windows on the outside; the small sun in the
    middle is a plain ball (region solar) the scene paints."""
    g = c.rng
    c.frame = (np.zeros(3), LANTERN)
    th = np.linspace(-0.44 * np.pi, 0.44 * np.pi, 97)             # from pole to pole

    def at(a, t, r):
        """Longitude, latitude, radius: a slice is as wide as its share of the round at every height."""
        return np.stack([r * np.cos(t) * np.cos(a), r * np.sin(t), r * np.cos(t) * np.sin(a)], -1)
    for i in range(8):
        a0, half = np.pi / 4 * i, np.radians(13.5)
        q = np.linspace(-1, 1, 21)
        Q, T = np.meshgrid(q, th)
        f = waves(g, 16, 40.0, 5, 6)
        rise = f(3 * Q, T / np.pi + 0.5) * np.clip((1 - np.abs(Q)) * 5, 0, 1)
        A = a0 + half * Q
        G = at(A, T, HOLLOW - 26 - np.maximum(rise, -20))
        for j in range(0, 96, 16):                                # the land inside
            sheet_ = G[j:j + 17]
            skin(c, sheet_, "name", (0, 0, 0), inward=True)
        for e in (-1, 1):                                         # the walls along its edges
            E = a0 + e * half * np.ones_like(th)
            for r0, r1, reg in ((HOLLOW - 130, HOLLOW + 40, "deck"), (HOLLOW + 40, HOLLOW + 150, "vane"), (HOLLOW + 150, HOLLOW + 330, "deck")):
                w = np.stack([at(E, th, r0), at(E, th, r1)])
                skin(c, w, reg, at(np.array(a0), np.array(0.0), HOLLOW), whole=reg == "vane")
            E1 = a0 + e * half * 0.965 * np.ones_like(th)
            skin(c, np.stack([at(E, th, HOLLOW - 130), at(E1, th, HOLLOW - 130)]), "plate", (0, 0, 0), inward=True)
            skin(c, np.stack([at(E1, th, HOLLOW - 130), at(E1, th, HOLLOW - 10)]), "plate", at(np.array(a0), np.array(0.0), HOLLOW), inward=True)
            for t in th[4:-4:3]:
                c.lamp(at(np.array(a0 + e * half * 0.985), np.array(t), HOLLOW - 146), 26, "warm")
        q = np.linspace(-1, 1, 17)
        Q, T = np.meshgrid(q, th)
        O = at(a0 + half * Q, T, HOLLOW + 330 + 150 * (1 - np.abs(Q) ** 3.0))
        for j in range(0, 96, 24):
            skin(c, O[j:j + 25], "plate", (0, 0, 0))
        for t in np.linspace(-0.36, 0.36, 7) * np.pi:             # halls across its back
            w = np.linspace(-0.62, 0.62, 9)
            for z0, z1, h in ((-60, 60, 545), (-34, 34, 610)):
                P = np.stack([at(a0 + half * w, t + np.full(9, z) / HOLLOW, np.full(9, float(r))) for z, r in ((z0, 430), (z0, h), (z1, h), (z1, 430)) for r in (HOLLOW + r,)])
                skin(c, P, "deck", at(np.array(a0), np.array(t), HOLLOW + 440))
        for j in range(5):                                        # towns inside, their towers towards the sun
            t, u = g.uniform(-0.36, 0.36) * np.pi, g.uniform(-0.5, 0.5)
            p = at(np.array(a0 + half * u), np.array(t), HOLLOW - 20)
            with c.at(standing(-unit(p), p, g.uniform(0, 360))):
                town(c, outline(230, 300, 2.4, 40), -16, 80, 330, 34, 0.95), spires(c, outline(230, 300, 2.4, 40), -16, 4, 620, 22, 0.6)
        for j in range(4):                                        # lakes
            t, u = g.uniform(-0.38, 0.38) * np.pi, g.uniform(-0.5, 0.5)
            p = at(np.array(a0 + half * u), np.array(t), HOLLOW - 62)
            with c.at(standing(-unit(p), p, g.uniform(0, 360))):
                lake(c, 0, 0, 0, g.uniform(110, 210), g.uniform(160, 330))
    for e in (-1, 1):                                             # the poles: what holds the slices
        with c.at(turn("x", -90 if e > 0 else 90)):
            r = HOLLOW * np.cos(0.44 * np.pi)
            z = HOLLOW * np.sin(0.44 * np.pi)
            c.lathe([(z - 260, r * 0.30), (z - 220, r * 1.02), (z + 60, r * 1.16), (z + 330, r * 1.02), (z + 520, r * 0.62), (z + 560, r * 0.30), (z + 900, 60), (z + 1150, 8)],
                    120, ["plate", "deck", "plate", "plate", "deck", "plate", "vane"], smooth=False)
            c.lathe([(z - 260, 1e-3), (z - 260, r * 0.30)], 48, "vane")
            for k in np.arange(0, 6.28, 0.21):
                c.lamp((r * 1.17 * np.cos(k), r * 1.17 * np.sin(k), z + 74), 26, "white")
    for t in (-0.20, 0.20):                                       # two hoops that tie them
        with c.at(move(0, HOLLOW * np.sin(t * np.pi), 0), UP):
            hoop(c, (HOLLOW + 700) * np.cos(t * np.pi), 90, 60, ["vane", "plate", "vane", "plate"], 240)
            for i in range(8):
                k = np.pi / 4 * i
                r = np.array([np.cos(k), np.sin(k), 0])
                c.tube(r * (HOLLOW + 400) * np.cos(t * np.pi), r * (HOLLOW + 700) * np.cos(t * np.pi), 40, "plate", 12)
    a, b = np.meshgrid(np.linspace(0, 2 * np.pi, 65), np.linspace(-np.pi / 2, np.pi / 2, 33))
    skin(c, SUN * np.stack([np.cos(b) * np.cos(a), np.sin(b), np.cos(b) * np.sin(a)], -1), "solar")


# ---- nine lakes -------------------------------------------------------------------------------------------------------------------
def nine_falls(c):
    """The lakes lie on a stair that winds once round the ship's middle; the water between them is the region rad, its rows upright:
    the scene lets it fall."""
    g = c.rng
    c.frame = (np.array([0.0, 500.0, 0.0]), FALLS)
    a, b, n = 3500.0, 4700.0, 2.5
    out = lambda f, x=0.0, z=0.0: outline(a * f, b * f, n, 220, x, z)
    t = np.linspace(0, np.pi / 2, 9)
    bowl(c, [out(0.22 + 0.78 * f) for f in np.sin(t)], -1900 + 1480 * (1 - np.cos(t)))
    land(c, out(0.22), -1900, "vane", down=True, rows=4)
    wall(c, out(1.0), -420, -360, "vane", whole=True), wall(c, out(0.99), -360, -60, "deck", rows=4)
    y, p = -60.0, out(1.0)
    H = 285.0
    lamps(c, p, y + 40, 90, 28, "warm")
    fall = 0.4                                                    # where the water comes down, an angle that wanders
    for i in range(9):
        k = 1 - 0.098 * i
        drift = 210 * i ** 0.9                                    # the stair is steeper astern
        p = out(k, 0, -drift * 0.55)
        k1 = 1 - 0.098 * (i + 1)
        q = out(k1, 0, -210 * (i + 1) ** 0.9 * 0.55)
        last = i == 8
        tier(c, y, y + 40, p, side="plate", top=None)
        shore = 0.5 * p + 0.5 * q
        rim = p + (q - p) * 0.10
        land(c, p, y + 40, "plate", rim, rows=2), wall(c, rim[::-1], y + 22, y + 40, "plate")
        if last:
            land(c, rim, y + 22, "accent", rows=8)
            spires(c, outline(260, 260, 2, 24, 0, p[:, 1].mean()), y, 9, 1500, 44, 0.9), town(c, outline(230, 230, 2, 24, 0, p[:, 1].mean()), y, 60, 520, 44, 0.9)
            break
        r2 = p + (q - p) * 0.62                                  # lake outside, park behind it, then the next storey's wall
        land(c, rim, y + 22, "accent", r2, rows=5), wall(c, r2, y + 20, y + 44, "plate"), land(c, r2, y + 44, "name", q, rows=4)
        wall(c, q, y + 44, y + H, "deck", rows=3)
        m = p.mean(0)
        ang = np.arctan2(*(closed(q) - q.mean(0)).T)
        for j, (w, off) in enumerate(((0.20, 0.0), (0.09, 2.2), (0.12, 4.0))):       # the falls: a broad one and two narrow ones
            f0 = fall + off
            near_ = np.abs((ang - f0 + np.pi) % (2 * np.pi) - np.pi) < w
            idx = np.nonzero(near_)[0]
            if len(idx) < 3:
                continue
            idx = idx[np.argsort((ang[idx] - f0 + np.pi) % (2 * np.pi))]
            e = closed(q)[idx]
            d = unit(e - q.mean(0))
            s = np.linspace(0, 1, 7)[:, None, None]
            curve = 34 + 150 * s ** 0.55                          # it shoots out over the edge and bends down
            h = y + H + 40 + (y + 24 - y - H - 40) * s[..., 0]
            P = np.concatenate([(e[None] + d[None] * curve)[..., :1], np.broadcast_to(h[..., None], (7, len(idx), 1)), (e[None] + d[None] * curve)[..., 1:]], -1)
            skin(c, P, "rad", (q.mean(0)[0], y + H / 2, q.mean(0)[1])), skin(c, P, "rad", (q.mean(0)[0], y + H / 2, q.mean(0)[1]), inward=True)
            top = np.stack([np.stack([v[:, 0], np.full(len(e), y + H + 41.0), v[:, 1]], 1) for v in (e - d * 60, e + d * 36)])
            skin(c, top, "rad", (0, -1e6, 0))
        fall += 0.62
        lamps(c, p, y + 56, max(80 - 7 * i, 20), 24, "warm")
        for _ in range(5):                                        # houses in the park, a boat house at the water
            j = int(g.integers(len(q)))
            o = 0.5 * (r2[j] + q[j])
            town(c, outline(130, 130, 2, 20, *o), y + 44, 14, 150, 30, 0.9)
        if i % 2 == 0:
            j = int(g.integers(len(q)))
            spires(c, outline(70, 70, 2, 20, *(0.6 * r2[j] + 0.4 * q[j])), y + 44, 2, 720, 26, 0.8)
        y += H
    for i in range(14):                                           # islands in the lowest lake
        j = int(g.integers(220))
        o = (p0 := out(1.0))[j] * 0.93
        land(c, outline(g.uniform(40, 90), g.uniform(40, 90), 2.3, 22, *o), -40, "name", rows=5, rise=lambda X, Z, o=o: 34 * np.exp(-((X - o[0]) ** 2 + (Z - o[1]) ** 2) / 2600))


CLASSES = {f.__name__: f for f in (tree_ship, nest_hulls, sea_between, land_lantern, nine_falls)}
LENGTHS = dict(tree_ship=TREE, nest_hulls=2 * NEST, sea_between=STRAIT, land_lantern=LANTERN, nine_falls=FALLS)
TEXELS = dict(tree_ship=7000.0, nest_hulls=9000.0, sea_between=7500.0, land_lantern=7000.0, nine_falls=7000.0)


def pictures(out, spec, rng):
    """glide.pictures(), and bark on the strip of rock."""
    import atlas
    glide.pictures(out, spec, rng)
    c = atlas.Canvas(768, 128, atlas.rgb(spec.get("bark", "6a5140")), 0.85, 0.0)
    n, f = atlas.noise(rng, 128, 768, 40, 4), atlas.noise(rng, 128, 768, 6, 3)
    x = np.arange(768)[None]
    rib = 0.5 + 0.5 * np.sin(x * 0.42 + 9 * n)
    moss = np.clip((n - 0.55) * 6, 0, 1)
    c.a = c.a * (0.45 + 0.55 * rib + 0.4 * (f - 0.5))[..., None]
    c.a = c.a * (1 - 0.6 * moss[..., None]) + atlas.rgb("5f7a3c") * 0.6 * moss[..., None]
    c.z = 10 * rib + 4 * f
    out["rock"] = c


PICTURES = {k: pictures for k in CLASSES}
SHADES = dict(nest_hulls=kits.shade)
