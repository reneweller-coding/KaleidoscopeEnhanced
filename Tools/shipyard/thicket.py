#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Thicket: the second half of what tangle.py began, places that grew, crept, crystallised or were found.

    scrap_train   a kit (kits.py) of eight wagons, no two of one kind, nose +Z; coupled PITCH metres apart they make a train
    kelp_town     sixteen stalks from one rock, blades like flags, houses in the bladders; the scene lets all of it sway
    snail_town    a kit: a snail a mile long that carries its town on its shell, and a length of the beam it creeps on
    mud_spires    a rock with towers of mud on all sides, built by something small, holes in them that are lit
    dig_site      something smooth and very old, stuck in a rock, and round it scaffolds, sheds and people with questions
    chime_yard    half a hoop, hulls hung up on lines under it like the pipes of a wind chime
    salt_crust    an old frame on which cubes of salt have grown, some of them larger than a house, some of them houses
    abacus        a kit: a frame with twelve wires, and seven houses that slide on them

All of them are civil and carry no weapons.
"""
import numpy as np
from scipy import ndimage

import atlas
import kits
import parts
import stations
from core import basis, move, turn, size, slab
from grown import limb, patch, smooth
from nights import waves
from patina import LIGHTS, axes, cabin, garland, grime, hulk, jetty, lean, pile, plain, skin, sphere, standing
from stations import UP
from tangle import boulder, seat, stone, unit
from ways import hoop

WAGON, KELP, SNAIL, MUD, FIND, CHIME, SALT, ABACUS = 290.0, 2700.0, 2240.0, 1960.0, 2300.0, 2400.0, 1760.0, 2620.0
BEAM = 1800.0                                                  # the beam's length: its ends fit to each other


# ---- a train of scrap -----------------------------------------------------------------------------------------------------------
@lean(1.5)
def scrap_train(c):
    """Wagons on a common frame 230 m long: 0 pulls, 1 ore, 2 tanks, 3 cans, 4 a village, 5 a piece of a hull, 6 a greenhouse,
    7 a net full of plates."""
    g = c.rng

    def frame(c):
        for x in (-24, 24):
            c.truss((x, -34, -116), (x, -34, 116), 13)
        for z in np.linspace(-104, 104, 7):
            c.struts([(-24, -34, z)], [(24, -34, z)], 2.4)
        for e in (-1, 1):
            c.tube((0, -34, e * 112), (0, -34, e * 141), 6, "pipe", 10), c.box((0, -34, e * 122), (30, 18, 12), "hazard")
        for z in (-84, 84):
            for x in (-31, 31):
                c.lamp((x, -44, z), 5, "amber")

    def engine(c):
        frame(c)
        c.box((0, 2, -92), (70, 66, 34), {"": "dark", "z": "dock"}, bevel=6)
        c.box((0, 6, -20), (92, 80, 110), {"": "plate", "x": "deck", "y": "dark"}, bevel=9)
        parts.bow(c, 36, 84, 72, 74, "blunt")
        for x in (-60, 60):
            c.tube((x, 14, -90), (x, 14, 20), 17, "accent", 20, caps="dark"), c.tube((x, 14, -112), (x, 14, -92), 11, "glow", 14, caps="glow")
        with c.at(move(0, 46, -16)):
            pile(c, 40, 4, sign=0.9)
        for x in (-28, 28):
            c.lamp((x, 6, 112), 10, "white")

    def ore(c):
        frame(c)
        for z in (-70, 0, 70):
            c.loft([(z - 32, slab(62, 22, 5)), (z + 32, slab(62, 22, 5))], "plate")
            P = [np.array([(x, y, z + q) for x, y in ((-31, -14), (-50, 40))]) for q in (-33, 33)]
            for s in (-1, 1):
                a, b = (np.array([(s * abs(p[0]), p[1], p[2]) for p in q]) for q in P)
                q = [a[0], b[0], b[1], a[1]]
                c.face(*(q if s > 0 else q[::-1]), "accent"), c.face(*(q[::-1] if s > 0 else q), "dark")
            for q in (-33, 33):
                f = [(-31, -14, z + q), (31, -14, z + q), (50, 40, z + q), (-50, 40, z + q)]
                c.face(*f, "hazard"), c.face(*f[::-1], "dark")
            for _ in range(7):
                with c.at(move(g.uniform(-26, 26), g.uniform(26, 40), z + g.uniform(-18, 18))):
                    boulder(c, g.uniform(10, 18), (1, 0.8, 1), 12, 8, reg="rock", rough=1.4)

    def tanks(c):
        frame(c)
        for x, y, r in ((-33, 0, 29), (33, 0, 29), (0, 50, 29)):
            c.tube((x, y, -104), (x, y, 104), r, "accent" if y else "plate", 28, caps="dark")
            for z in (-80, -28, 28, 80):
                with c.at(move(x, y, z)):
                    hoop(c, r + 1, 7, 4, "hazard" if z == 28 else "truss", 28)

    def cans(c):
        frame(c)
        for i in range(4):
            for j in range(3):
                for k in range(3):
                    if g.random() < 0.86:
                        with c.at(move((j - 1) * 33 + g.normal(0, 1), -10 + 32 * k, -80 + 53 * i + g.normal(0, 1.5)), turn("y", g.normal(0, 1.4))):
                            c.box((0, 0, 0), (31, 30, 50), "can", fit=int(g.integers(9)))

    def village(c):
        frame(c)
        c.box((0, -22, 0), (118, 8, 214), {"+y": "plate", "-y": "dark", "": "truss"})
        for z in np.arange(-88, 95, 34):
            for x in (-34, 34):
                with c.at(move(x + g.uniform(-5, 5), -18, z + g.uniform(-5, 5)), turn("y", g.uniform(-10, 10))):
                    pile(c, g.uniform(24, 36), int(g.integers(1, 5)), sign=0.6)
            c.lamp((0, -6, z), 5, "warm")
        for i in range(5):
            garland(c, (-52, 40, -90 + 40 * i), (52, 36, -70 + 40 * i), 16, 7, 5)

    def piece(c):
        frame(c)
        with c.at(move(0, 30, 0), turn("z", 7)):
            kits.shard(c, 104, 92, 206, gone=0.4)

    def green(c):
        frame(c)
        with c.at(move(0, -20, 0)):
            c.lathe([(-100, 48), (100, 48)], 32, "solar", arc=(0, 180), ppm=c.ppm * 1.4)
            for e in (-1, 1):
                c.lathe([(e * 100, 48), (e * 100, 1e-3)][::e], 32, "dark", arc=(0, 180))
            for z in np.linspace(-100, 100, 9):
                hoop(c, 49, 4, 3, "truss", 24, z=z, arc=(0, 180))
        c.box((0, -23, 0), (110, 8, 212), "accent")

    def scrap(c):
        frame(c)
        with c.at(move(0, 26, 0), size(1, 0.72, 1.35)):
            for _ in range(150):
                d = unit(g.normal(0, 1, 3)) * 66 * g.random() ** 0.4
                with c.at(move(*d), turn("x", g.uniform(0, 360)), turn("y", g.uniform(0, 360))):
                    c.box((0, 0, 0), (g.uniform(10, 40), 2, g.uniform(10, 46)), str(g.choice(["plate", "accent", "dark", "can", "deck", "hazard"])))
            from ships import net
            net(c, 72)
    kits.kit(c, 2, WAGON, [engine, ore, tanks, cans, village, piece, green, scrap])


# ---- under water without water --------------------------------------------------------------------------------------------------------
@lean()
def kelp_town(c):
    """The rock at the foot, the stalks upwards from it; blades and bladders in turns round every stalk."""
    g = c.rng
    c.frame = (np.zeros(3), KELP)
    foot = -1130.0
    with c.at(move(0, foot - 70, 0)):
        R = boulder(c, 300, (1.3, 0.55, 1.2), 168, 84)
        for _ in range(34):
            d = unit(g.normal(0, 1, 3) + (0, 0.5, 0))
            o, up = seat(R, d)
            with c.at(standing(unit(up + d), o - d * 7, g.uniform(0, 360))):
                pile(c, g.uniform(28, 46), int(g.integers(1, 5)))
    for i in range(16):
        a = 2.4 * i
        r = 76 * np.sqrt(i + 0.6)
        L = g.uniform(1500, 2380) * (1 - 0.012 * i)
        out = np.array([np.cos(a), 0, np.sin(a)])
        k = 64
        t = np.linspace(0, 1, k)
        ph = g.uniform(0, 6.283, 2)
        line = out * (r + 300 * t ** 1.3 * (0.4 + 0.16 * np.sqrt(i)))[:, None] + np.array([0, 1, 0]) * (foot + L * t)[:, None]
        line = line + np.stack([46 * np.sin(5 * t + ph[0]) * t, 0 * t, 46 * np.sin(4.3 * t + ph[1]) * t], 1)
        near_ = np.hypot(R[..., 0] - out[0] * r, R[..., 2] - out[2] * r) + 999 * (R[..., 1] < 0)
        line[:, 1] += (R.reshape(-1, 3)[np.argmin(near_), 1] - 95) * (1 - t) ** 6     # its foot stands in the rock
        limb(c, line, np.interp(t, [0, 0.04, 0.6, 1], [26, 15, 11, 4]), "pipe", 10, 1, 12)
        for j in range(4):                                        # its roots on the rock
            b = a + 1.57 * j + 0.4
            p = line[1]
            limb(c, smooth([p, p + (50 * np.cos(b), -40, 50 * np.sin(b)), p + (110 * np.cos(b), -110, 90 * np.sin(b))], 8), np.linspace(16, 5, 8), "pipe", 7, 1, 2)
        T = unit(np.gradient(line, axis=0))
        for j in range(4, k - 1):
            if j % 4 == 0:
                continue
            s, u = basis(T[j])
            b = 2.39996 * j + i
            e = s * np.cos(b) + u * np.sin(b)
            big = np.sin(np.pi * (0.12 + 0.80 * t[j])) ** 0.7
            m = 17                                                 # a blade: a strip that ripples along its edges
            lb, wb = big * g.uniform(170, 330), big * g.uniform(34, 62)
            q = np.linspace(0, 1, m)
            d = unit(e + 0.55 * T[j])
            x = unit(np.cross(d, T[j]))
            way = line[j] + d * (lb * q)[:, None] + T[j] * (0.22 * lb * np.sin(2.2 * q))[:, None]
            f = wb * np.sin(np.pi * np.clip(0.06 + 0.94 * q, 0, 1)) ** 0.55
            rip = 0.24 * wb * np.sin(np.arange(m) * 0.85 + ph[0]) * (0.3 + 0.7 * q)
            nn = np.cross(d, x)
            G = np.stack([way - x * (0.5 * f)[:, None] + nn * rip[:, None], way + nn * (0.10 * wb), way + x * (0.5 * f)[:, None] - nn * rip[:, None]], 1)
            reg = "can" if (i + j) % 3 else "accent"
            patch(c, G, reg, 0.33, 1.0, flip=False), patch(c, G, reg, 0.33, 1.0, flip=True)
            if j % 3 == 1:                                        # a bladder: a house with a view all round
                rb = big * g.uniform(17, 40)
                o = line[j] + e * (rb + 9)
                with c.at(axes(T[j], e, o)):
                    c.ball((0, 0, 0), rb, "solar" if g.random() < 0.6 else "deck", 20, squash=1.0)
                    hoop(c, rb * 1.01, 4, 3, "truss", 24)
                    c.lamp((0, rb + 6, 0), 7, ("green", "blue", "amber", "warm")[int(g.integers(4))])
            if j % 9 == 5:
                with c.at(standing(-e, line[j] - e * 8, g.uniform(0, 360)), turn("z", 180)):
                    pile(c, g.uniform(22, 36), int(g.integers(1, 4)))
        for j in range(6, k - 1, 4):
            c.lamp(line[j] + T[j] * 9, 5.5, "warm")
    for i in range(3):                                            # a wharf for guests at three heights
        a, y = 2.1 * i + 0.5, (-820, -560, -900)[i]
        d = np.array([np.cos(a), 0.05, np.sin(a)])
        with c.at(axes(d, (0, 1, 0), d * 130 + (0, y, 0))):
            jetty(c, 300, 15, 0.7)


def kelpwork(out, spec, rng):
    """grime(), blades in two colours with a midrib and spots of light, bladders one looks into."""
    grime(out, spec, rng), stone(out, spec, rng)
    noise, rgb = atlas.noise, atlas.rgb
    yy, xx = np.mgrid[0:768, 0:768]
    for key, t in (("can", spec["blade"]), ("accent", spec["blade2"])):
        t = rgb(t)
        n, f = noise(rng, 768, 768, 120, 4), noise(rng, 768, 768, 8, 3)
        x = np.abs((xx / 768.0 * 3) % 1.0 - 0.5) * 2               # 0 in the middle of a blade
        side = 0.5 + 0.5 * np.sin((yy * 0.10 + 40 * x) + 4 * n)
        c = atlas.Canvas(768, 768, t, 0.4, 0.0)
        c.a = c.a * (0.50 + 0.5 * n + 0.30 * side * f)[..., None]
        spot = np.clip((noise(rng, 768, 768, 15, 2) - 0.66) * 9, 0, 1) * np.clip((n - 0.40) * 4, 0, 1)
        c.a = c.a * (1 - spot[..., None]) + rgb(spec.get("bloom", "8affd0")) * spot[..., None]
        c.e = 0.9 * spot
        c.z = 5 * side + 7 * n
        out[key] = c
    c = atlas.Canvas(768, 512, rgb(spec["blade2"]) * 0.5, 0.2, 0.0)
    n = noise(rng, 512, 768, 46, 3)
    for _ in range(150):                                          # rooms behind a skin
        a, b = int(rng.integers(12, 60)), int(rng.integers(8, 22))
        x, y = int(rng.integers(768 - a)), int(rng.integers(512 - b))
        c.rect(x, y, a, b, col=rgb(("ffd890", "ffe9c0", "a8ffd8", "ffb870")[int(rng.integers(4))]) * rng.uniform(0.4, 1.0), emis=rng.uniform(0.3, 0.9))
    c.a = ndimage.gaussian_filter(c.a, (2.2, 2.2, 0)) * (0.6 + 0.8 * n)[..., None]
    c.e = ndimage.gaussian_filter(c.e, 2.2)
    out["solar"] = c


# ---- a snail -----------------------------------------------------------------------------------------------------------------------------
TURNS, GROW = 3.4, 2.35                                        # the shell's turns, and how much wider every turn is
MID = np.array([0.0, 300.0, -150.0])                            # the shell's middle


def whorl(u, v):
    """The shell at the angle u (0 its mouth, running inwards) and v round its tube."""
    k = GROW ** (-u / (2 * np.pi))
    r, q = 340.0 * k, 252.0 * k
    b = u + 0.9                                                  # where it opens: before and below; then back, up, over
    e = np.stack([0 * b, np.sin(-b), np.cos(-b)], -1)
    x = 150.0 * (1 - k)                                          # its tip stands out to one side
    rib = 1 + 0.018 * np.cos(46 * u / 1.0)
    return MID + e * (r + q * np.cos(v) * rib)[..., None] + np.array([1.0, 0, 0]) * (x + q * 0.92 * np.sin(v) * rib)[..., None]


@lean()
def snail_town(c):
    """Cells: 0 the snail, nose +Z, its foot at y = -300; 1 a length of the beam, its upper side at y = -300."""
    g = c.rng

    def snail(c):
        n, m = 300, 40
        u, v = np.linspace(0, 2 * np.pi * TURNS, n + 1), np.linspace(0, 2 * np.pi, m + 1)
        V, U = np.meshgrid(v, u)
        S = whorl(U, V)
        mid = whorl(U, 0 * V).mean(1) * 0.5 + whorl(U, 0 * V + np.pi).mean(1) * 0.5
        for i in range(0, n, 30):                                 # in pieces, so that its picture does not run thin
            q = slice(i, i + 31)
            skin(c, S[q], "accent", mid[q], whole=False, v0=0.0)
        for i in range(5):                                        # its lip
            k = 1 + 0.05 * i
            limb(c, (S[0] - mid[0]) * k + mid[0] + (0, -5 * i, 0), 12 - 2 * i, "rock", 7, 1, 8)
        skin(c, np.stack([mid[0] + (S[0] - mid[0]) * f for f in (0.98, 0.5, 0.04)]), "dark", mid[0] - (0, 0, 900))
        for _ in range(330):                                      # the town: on the outer turns, thickest on top
            uu, vv = 2 * np.pi * (0.12 + 1.35 * g.random() ** 1.3), g.normal(0, 0.95)
            p = whorl(np.array(uu), np.array(vv))
            o = whorl(np.array(uu), np.array(vv + np.pi))
            d = unit(p - o)
            if d[1] < -0.35 or p[1] < 40:
                continue
            with c.at(standing(unit(d + (0, 0.45, 0)), p - d * 5, g.uniform(0, 360))):
                pile(c, g.uniform(22, 40), int(g.integers(1, 3) + (d[1] > 0.5) * g.integers(0, 6)), sign=0.3)
        for i in range(30):                                       # stairs with lamps along the seam
            uu = 0.7 + 0.34 * i
            p, q = whorl(np.array(uu), np.array(1.15)), whorl(np.array(uu + 0.34), np.array(1.15))
            c.lamp(p + (6, 10, 0), 7, "warm"), garland(c, p + (6, 26, 0), q + (6, 26, 0), 8, 5, 5)
        # the animal
        z = np.linspace(-1000, 920, 97)
        s = (z + 1000) / 1920
        wide = 172 * np.interp(s, [0, 0.12, 0.35, 0.62, 0.80, 0.93, 1], [0.04, 0.42, 0.95, 1.0, 0.80, 0.62, 0.10])
        high = np.interp(s, [0, 0.12, 0.35, 0.62, 0.78, 0.90, 0.97, 1], [6, 40, 130, 200, 215, 200, 130, 30])
        wide, high = ndimage.gaussian_filter1d(wide, 2), ndimage.gaussian_filter1d(high, 2)
        a = np.linspace(-0.08 * np.pi, 1.08 * np.pi, 41)
        Z, A = np.meshgrid(z, a, indexing="ij")
        w = waves(g, 24, 5.0, 24, 30)
        B = np.stack([(wide[:, None] + w(A, s[:, None])) * np.cos(A), -300 + np.maximum((high[:, None] + w(A + 2, s[:, None])) * np.sin(A), 0) + 4, Z], -1)
        skin(c, B, "can", np.stack([0 * z, 0 * z - 300, z], 1))
        for e in (-1, 1):                                         # the hem of its foot
            q = np.stack([np.stack([e * (wide + k), -300 + h + 4 * np.sin(z / 24.0) * (k > 9), z], 1) for k, h in ((0, 26), (26, 14), (34, 1))])
            skin(c, q, "solar", np.stack([0 * q[:, 0, 0], q[:, 0, 1] - 500, 0 * q[:, 0, 0]], 1))
        for e, up, L, r in ((-1, 1.0, 330, 17), (1, 1.0, 330, 17), (-1, -0.12, 150, 11), (1, -0.12, 150, 11)):     # feelers, a house at every tip
            p = np.array([e * 62.0, -130.0 if up > 0 else -190, 830.0 if up > 0 else 890])
            d = unit(np.array([e * 0.42, up, 0.55 if up > 0 else 1.0]))
            line = smooth([p - d * 40, p + d * 0.4 * L, p + d * L + (e * 26, 0, 30)], 20)
            limb(c, line, np.linspace(1.5 * r, 0.8 * r, 20), "can", 12, 1, 3)
            c.ball(line[-1], 2.1 * r, "glow" if up > 0 else "solar", 20)
            with c.at(move(*line[-1]), UP):
                hoop(c, 2.15 * r, 5, 4, "truss", 24)
            c.lamp(line[-1] + (0, 2.5 * r, 0), 9, "red")
        for i in range(16):                                       # straps and lines that hold what they carry
            zz = -430 + 62 * i
            k = np.interp(zz, z, wide)
            for e in (-1, 1):
                c.struts([(e * k * 0.98, -262, zz)], [(e * 90, 60 + 40 * np.sin(i), zz * 0.7 - 60)], 1.8, "pipe")
                c.lamp((e * (k + 30), -270, zz), 6.5, "amber")

    def beam(c):
        H = BEAM / 2
        for x in (-150, 150):
            for y in (-332, -560):
                c.truss((x, y, -H), (x, y, H), 40, bays=36)
        n = 12
        for i in range(n):
            z = -H + BEAM * (i + 0.5) / n
            for y in (-332, -560):
                c.truss((-150, y, z), (150, y, z), 26, up=(0, 0, 1))
            for x in (-150, 150):
                c.truss((x, -350, z), (x, -540, z), 26, up=(0, 0, 1))
            c.struts([(-150, -350, z), (150, -540, z)], [(150, -540, z), (-150, -350, z)], 4.0)
            if g.random() < 0.8:
                c.box((0, -304, z), (262, 7, BEAM / n - 14), {"+y": "plate", "-y": "dark", "": "hazard" if i % 3 == 0 else "truss"})
            for x in (-176, 176):
                c.lamp((x, -318, z), 9, "warm" if i % 2 else "white")
            if g.random() < 0.55:                                 # who lives under it
                with c.at(move(g.uniform(-90, 90), -575, z), turn("z", 180)):
                    pile(c, g.uniform(40, 64), int(g.integers(2, 6)))
        for x, y in ((-70, -345), (60, -350), (0, -560)):
            c.tube((x, y, -H), (x, y, H), 15, "pipe", 12)
    kits.kit(c, 2, SNAIL, [snail, beam] + [lambda c: c.box((0, 0, 0), (1, 1, 1), "dark")] * 6)


def snailwork(out, spec, rng):
    """grime(); the shell in bands of growth with windows cut into it, the animal's skin with its net of furrows."""
    grime(out, spec, rng)
    noise, rgb = atlas.noise, atlas.rgb
    tone = np.array([rgb(t) for t in spec.get("shell", ("c89a5a", "7a4a2a", "e8d0a0", "9a5c30", "d8b070"))])
    yy = np.arange(768)[:, None] / 768.0
    n, f = noise(rng, 768, 768, 150, 4), noise(rng, 768, 768, 6, 3)
    v = (yy * 13 + 1.5 * n) % len(tone)
    i = v.astype(int)
    q = np.clip((v - i - 0.86) / 0.14, 0, 1)[..., None]
    c = atlas.Canvas(768, 768, tone[0], 0.38, 0.0)
    c.a = (tone[i % 5] * (1 - q) + tone[(i + 1) % 5] * q) * (0.70 + 0.35 * f + 0.25 * n)[..., None]
    line = np.exp(-(((yy * 60 + 5 * n) % 1.0 - 0.5) / 0.12) ** 2)
    c.a = c.a * (1 - 0.35 * line)[..., None]
    c.z = 6 * line + 3 * f
    for _ in range(130):                                          # rows of little windows
        x, y, k = int(rng.integers(700)), int(rng.integers(6, 750)), int(rng.integers(2, 9))
        for j in range(k):
            if x + 11 * j < 755:
                c.rect(x + 11 * j, y, 5, 7, col=rgb(("ffd890", "ffc060", "fff0c8")[int(rng.integers(3))]), emis=0.9, dz=-3)
    out["accent"] = c
    k = np.abs(noise(rng, 768, 768, 20, 2) - 0.5) + 0.5 * np.abs(noise(rng, 768, 768, 11, 2) - 0.5)
    fur = np.clip(k * 9, 0, 1)
    c = atlas.Canvas(768, 768, rgb(spec["skin"]), 0.30, 0.0)
    c.a = c.a * (0.35 + 0.75 * fur)[..., None] * (0.7 + 0.6 * n)[..., None]
    c.z = 9 * fur
    out["can"] = c
    c = atlas.Canvas(768, 512, rgb(spec.get("hem", "d88a5a")), 0.3, 0.0)
    w = 0.5 + 0.5 * np.sin(np.arange(768)[None] * 0.16 + 6 * n[:512])
    c.a = c.a * (0.5 + 0.7 * w)[..., None]
    c.e = 0.16 * w
    c.z = 6 * w
    out["solar"] = c


# ---- towers of mud --------------------------------------------------------------------------------------------------------------------------
@lean()
def mud_spires(c):
    """Buttressed towers in clumps, on every side of the rock; the largest clump makes the station's top."""
    g = c.rng
    c.frame = (np.zeros(3), MUD)
    R = np.array([330.0, 250.0, 300.0])
    ground = boulder(c, 1.0, R, 192, 96)

    def spire(H, r):
        """One tower along +Y from the origin: buttresses run up it and end one by one, its top is a finger."""
        m, n = max(int(H / 16), 12), 37
        s = np.linspace(0, 1, m)
        a = np.linspace(0, 2 * np.pi, n)
        k = int(g.integers(5, 10))
        ph, tw = g.uniform(0, 6.283), g.uniform(-0.9, 0.9)
        f = waves(g, 12, 0.13, 5, 5)
        prof = r * (1.35 * (1 - s) ** 1.7 + 0.42 * (1 - s) ** 0.45)
        S, A = np.meshgrid(s, a, indexing="ij")
        fin = np.abs(np.cos(0.5 * k * A + ph + tw * S)) ** 3 * np.clip(1.15 - 1.25 * S, 0, 1)
        q = prof[:, None] * (0.80 + 0.62 * fin + f(A, S))
        bend = np.stack([0.10 * H * np.sin(2.1 * s + ph) * s ** 1.5, H * s, 0.10 * H * np.cos(1.7 * s + ph) * s ** 1.5], 1)
        P = bend[:, None] + np.stack([q * np.cos(A), 0 * A, q * np.sin(A)], -1)
        patch(c, P[::-1], "plate", 2 * max(int(round(r / 110)), 1), max(round(H / 420), 1))
        i = g.integers(1, m - 2, int(H * r / 520))                 # the holes: some lit, some with a porch
        j = g.integers(0, n - 1, len(i))
        o = 0.25 * (P[i, j] + P[i + 1, j] + P[i, j + 1] + P[i + 1, j + 1])
        N = unit(np.cross(P[i + 1, j] - P[i, j], P[i, j + 1] - P[i, j]))
        N *= np.sign((N * (o - bend[i])).sum(1))[:, None]
        z = g.uniform(3.0, 7.5, len(i))
        u = unit(np.cross((0, 1, 0), N))
        v = np.cross(N, u)
        w = np.array([c.window("solar", int(q_)) for q_ in g.integers(0, 6, len(i))])
        Q = np.stack([o + N * 1.2 + (-u * su + v * sv * 1.3) * z[:, None] for su, sv in ((1, -1), (-1, -1), (-1, 1), (1, 1))], 1)
        T = np.stack([np.stack([w[:, 0] + w[:, 2] * e, w[:, 1] + w[:, 3] * h], 1) for e, h in ((0, 1), (1, 1), (1, 0), (0, 0))], 1)
        c.quads(Q, T)
        return bend, prof
    clumps = [((0, 1, 0), 15, 820, 92), ((0.75, -0.25, 0.6), 8, 420, 62), ((-0.85, 0.15, 0.4), 8, 480, 66), ((-0.2, -0.9, -0.3), 11, 620, 78), ((0.45, 0.2, -0.85), 8, 400, 60),
              ((-0.62, 0.25, -0.75), 7, 380, 58), ((0.05, -0.05, 1), 6, 320, 54), ((0.95, 0.3, -0.15), 7, 400, 58), ((0.5, -0.75, 0.3), 6, 420, 58),
              ((-0.08, 0.0, -1), 8, 430, 62), ((0.2, -0.6, -0.8), 6, 360, 54), ((-0.55, -0.5, 0.65), 6, 360, 54)]
    for d, n, H, r in clumps:
        d = unit(np.array(d, float))
        s, u = basis(d)
        for i in range(n):
            q = 0.36 * np.sqrt(i / n) if n > 10 else 0.32 * np.sqrt(i / n)
            b = 2.39996 * i + g.uniform(-0.3, 0.3)
            e = unit(d + 1.9 * q * (s * np.cos(b) + u * np.sin(b)))
            h = H * (1 - 1.35 * q) * g.uniform(0.72, 1.06)
            p = e * R * 0.93
            up = unit(d + 0.45 * (e - d))
            with c.at(standing(up, p, g.uniform(0, 360))):
                line, prof = spire(h, r * g.uniform(0.7, 1.15) * (1 - 0.5 * q))
                if i % 2 == 0:                                    # a ledge of ours on it
                    k = int(len(line) * g.uniform(0.25, 0.5))
                    with c.at(move(*line[k])):
                        w = prof[k] * 1.5 + 12
                        with c.at(UP):
                            c.lathe([(-4, 0.5 * w), (-4, w), (0, w), (0, 0.5 * w)], 20, ["dark", "hazard", "truss", None], closed=True)
                        for j in range(3):
                            t = g.uniform(0, 6.283)
                            with c.at(move(0.86 * w * np.cos(t), 0, 0.86 * w * np.sin(t))):
                                pile(c, g.uniform(17, 26), int(g.integers(1, 4)))
    for i, d in enumerate(sphere(9)):                             # our jetties, between their towers
        if abs(d[1]) < 0.75:
            o, _ = seat(ground, d)
            with c.at(axes(d, (0, 1, 0), o - d * 8)):
                jetty(c, g.uniform(170, 330), 14, 0.65)
                for _ in range(3):
                    with c.at(standing((0, 0, 1), (g.uniform(-40, 40), g.uniform(-40, 40), -6))):
                        pile(c, g.uniform(24, 38), int(g.integers(1, 4)))


def mudwork(out, spec, rng):
    """grime(), and mud: laid on by the mouthful, in rows, dried at different times; six pictures of a lit hole."""
    grime(out, spec, rng), stone(out, spec, rng)
    noise, rgb = atlas.noise, atlas.rgb
    n, f = noise(rng, 1536, 1536, 190, 5), noise(rng, 1536, 1536, 6, 3)
    y, x = np.mgrid[0:1536, 0:1536]
    row = (y / 11.0 + 5 * n)
    lump = np.sin(np.pi * (row % 1.0)) * (0.55 + 0.45 * np.sin(x / 5.0 + 12.0 * np.floor(row) + 5 * f))
    damp = np.clip((noise(rng, 1536, 1536, 240, 3) - 0.50) * 5, 0, 1)
    c = atlas.Canvas(1536, 1536, rgb(spec["mud"]), 0.92, 0.0)
    c.a = c.a * (0.55 + 0.50 * n + 0.28 * (lump - 0.4) + 0.2 * (f - 0.5))[..., None] * (1 - 0.42 * damp)[..., None]
    c.a = c.a + rgb(spec.get("mud2", "c8a878")) * (0.18 * np.clip(n - 0.55, 0, 1) * 4)[..., None]
    c.r = 0.92 - 0.4 * damp
    c.z = 5 * lump + 10 * n
    out["plate"] = c
    c = atlas.Canvas(768, 512, rgb("0c0806"), 0.8, 0.0)
    yy, xx = np.mgrid[0:256, 0:256]
    for i in range(6):
        s = (slice((i // 3) * 256, (i // 3) * 256 + 256), slice((i % 3) * 256, (i % 3) * 256 + 256))
        d = np.hypot((xx - 127.5) / 118, (yy - 127.5) / 118) + 0.12 * (noise(rng, 256, 256, 50, 3) - 0.5)
        lip, hole = np.clip(1 - np.abs(d - 0.86) / 0.16, 0, 1), np.clip((0.74 - d) * 9, 0, 1)
        glow_ = hole * np.clip(1.0 - 0.5 * d - 0.7 * (yy < 90) * 0, 0, 1) * (0.55 + 0.7 * noise(rng, 256, 256, 60, 2))
        c.a[s] = rgb(spec["mud"]) * (0.7 + 0.6 * lip)[..., None] * (1 - hole)[..., None] + rgb(("ffb050", "ff9038", "ffd080", "ff7a30", "e8ff90", "ffc060")[i]) * glow_[..., None]
        c.e[s] = np.clip(glow_, 0, 1)
        c.z[s] = 9 * lip
    out["solar"] = c


# ---- what they found -------------------------------------------------------------------------------------------------------------------------------
SEED = np.array([250.0, 930.0, 250.0])                          # the old thing's half axes
LEAN = 34.0                                                     # how far it lies over, degrees about X


@lean()
def dig_site(c):
    """The thing is a body of eight flat sides without a seam; the rock is broken away round it, and it stands out at both ends."""
    g = c.rng
    c.frame = (np.zeros(3), FIND)
    T = turn("x", LEAN)[:3, :3]

    def body(s, a, k=1.0):
        """The thing at the height s (-1..1) and the angle a: eight-sided in the middle, round at the tips."""
        q = np.cos((a % (np.pi / 4)) - np.pi / 8)
        r = np.clip(1 - np.abs(s) ** 2.2, 0, 1) ** 0.62
        f = (np.cos(np.pi / 8) / q) * (1 - 0.5 * np.abs(s)) + 0.5 * np.abs(s)
        return np.stack([SEED[0] * r * f * np.cos(a) * k, SEED[1] * s * (1 + 0.03 * (k - 1)), SEED[2] * r * f * np.sin(a) * k], -1)
    s = np.sin(np.linspace(-np.pi / 2, np.pi / 2, 73))
    a = np.linspace(0, 2 * np.pi, 97)
    S, A = np.meshgrid(s, a, indexing="ij")
    with c.at(turn("x", LEAN)):
        P = body(S, A)
        for i in range(0, 72, 24):
            skin(c, P[i:i + 25], "accent", np.stack([0 * s, SEED[1] * s, 0 * s], 1)[i:i + 25])
        for i, y in enumerate((-0.62, -0.30, 0.02, 0.34, 0.66)):  # rings that float round it; nobody has found out on what
            k = (1 - abs(y) ** 2.2) ** 0.62
            with c.at(move(0, SEED[1] * y, 0), UP):
                c.lathe([(-9, SEED[0] * k + 46), (-9, SEED[0] * k + 66), (9, SEED[0] * k + 66), (9, SEED[0] * k + 46)], 96, ["solar", "accent", "solar", "accent"], closed=True)

    def hollow(P):
        """The rock keeps clear of the thing."""
        q = P @ T
        y = q[..., 1] / SEED[1]
        r = np.hypot(q[..., 0], q[..., 2])
        want = 1.0 * SEED[0] * np.clip(1 - np.abs(y) ** 2.2, 0, 1) ** 0.62 + 92 + 26 * np.sin(5 * np.arctan2(q[..., 2], q[..., 0]) + 6 * y)
        k = np.where((r < want) & (np.abs(y) < 1), want / np.maximum(r, 1), 1.0)
        return (q * np.stack([k, 1 + 0 * k, k], -1)) @ T.T
    ground = boulder(c, 640, (1.12, 0.52, 0.98), 336, 168, carve=hollow, rough=1.15)
    skel = turn("x", LEAN)
    for y in np.arange(-760, 800, 118):                           # scaffolds along it
        k = SEED[0] * (1 - min(abs(y) / SEED[1], 0.99) ** 2.2) ** 0.62 + 84
        for i in range(8):
            t0, t1 = 2 * np.pi * i / 8 + 0.39, 2 * np.pi * (i + 1) / 8 + 0.39
            if g.random() < 0.34:
                continue
            p, q = np.array([k * np.cos(t0), y, k * np.sin(t0)]), np.array([k * np.cos(t1), y, k * np.sin(t1)])
            with c.at(skel):
                c.truss(p, q, 11), c.box((p + q) / 2 + (0, 7, 0), (8, 2, 8), "plate")
                c.struts([p], [p + (0, 118, 0)], 2.0), c.struts([p], [q + (0, 118, 0)], 1.2)
                if g.random() < 0.55:
                    c.lamp((p + q) / 2 + (0, 14, 0), 8, "white" if g.random() < 0.6 else "warm")
                if g.random() < 0.40:
                    m = (p + q) / 2
                    with c.at(move(*(m * (1.09, 1, 1.09))), turn("y", -np.degrees(np.arctan2(m[2], m[0])))):
                        c.box((0, 2, 0), (62, 6, 62), {"+y": "plate", "-y": "dark", "": "hazard"})
                        with c.at(move(0, 5, 0)):
                            pile(c, g.uniform(26, 40), int(g.integers(1, 5)), sign=0.4)
    done = 0
    while done < 90:                                              # the camp on the rock
        d = unit(g.normal(0, 1, 3) * (1, 0.6, 1) + (0, 0.25, 0))
        p, up = seat(ground, d)
        q = p @ T
        if np.hypot(q[0], q[2]) < 390 or up @ d < 0.2:
            continue
        with c.at(standing(unit(up + 0.6 * d), p - up * 8, g.uniform(0, 360))):
            pile(c, g.uniform(26, 50), int(g.integers(1, 5)), sign=0.3)
        done += 1
    for i in range(16):                                           # cranes and lamps on masts that look at it
        t, e = 2 * np.pi * i / 16, 1 if i % 2 else -1
        p, _ = seat(ground, T @ np.array([np.cos(t), 0.55 * e, np.sin(t)]))
        q = T @ (T.T @ p * (0.92, 1, 0.92) + (0, e * 230, 0))
        c.truss(p, q, 12), c.lamp(q + T @ np.array([0, e * 9.0, 0]), 17, "white")
    for a_, y in ((0.2, -60), (2.5, 40), (4.4, -90)):
        d = unit(np.array([np.cos(a_), 0.05, np.sin(a_)]))
        o, _ = seat(ground, d + (0, y / 640, 0))
        with c.at(axes(d, (0, 1, 0), o - d * 12)):
            jetty(c, 290, 16, 0.85)


def relicwork(out, spec, rng):
    """grime() for the camp; the old thing is black, smooth, without a scratch, with lines in it that carry light."""
    grime(out, spec, rng), stone(out, spec, rng)
    c = atlas.Canvas(768, 768, atlas.rgb(spec["old"]), 0.10, 0.65)
    c.a *= (0.85 + 0.3 * atlas.noise(rng, 768, 768, 200, 3))[..., None]
    glow = atlas.rgb(spec.get("bloom", "ffb45a"))
    used = np.zeros((32, 32), bool)
    for _ in range(46):                                           # lines that turn at right angles and end in a round
        x, y = int(rng.integers(1, 31)), int(rng.integers(1, 31))
        for _ in range(int(rng.integers(3, 9))):
            d, L = int(rng.integers(4)), int(rng.integers(2, 8))
            dx, dy = ((1, 0), (0, 1), (-1, 0), (0, -1))[d]
            x1, y1 = int(np.clip(x + dx * L, 1, 30)), int(np.clip(y + dy * L, 1, 30))
            cells = [(a, b) for a in range(min(x, x1), max(x, x1) + 1) for b in range(min(y, y1), max(y, y1) + 1)][1:]
            if any(used[b, a] for a, b in cells):
                continue
            for a, b in cells:
                used[b, a] = True
            c.rect(min(x, x1) * 24, min(y, y1) * 24, abs(x1 - x) * 24 + 3, abs(y1 - y) * 24 + 3, col=glow, emis=0.9)
            x, y = x1, y1
        yy, xx = np.mgrid[0:768, 0:768]
        r = np.hypot(xx - x * 24 - 1, yy - y * 24 - 1)
        k = np.exp(-((r - 8) / 1.6) ** 2)
        c.mask(k, glow), c.e.__iadd__(0.9 * k)
    c.e = np.clip(c.e, 0, 1)
    out["accent"] = c
    c = atlas.Canvas(768, 512, glow, 0.3, 0.0)
    c.e[:] = 0.85
    out["solar"] = c


# ---- a wind chime where there is no wind --------------------------------------------------------------------------------------------------------------
ARCH, TOP = 1050.0, 420.0                                        # the half hoop's radius, the height of its middle line's top


@lean()
def chime_yard(c):
    """The hulls hang from the hoop on two lines each, noses down, the longest in the middle; the scene swings them about the hoop."""
    g = c.rng
    c.frame = (np.zeros(3), CHIME)
    bow = lambda x: TOP - 0.42 * (ARCH - np.sqrt(np.maximum(ARCH ** 2 - x ** 2, 0)))
    x = np.linspace(-ARCH * 0.985, ARCH * 0.985, 41)
    p = np.stack([x, bow(x), 0 * x], 1)
    for i in range(40):
        c.truss(p[i], p[i + 1], 44, bays=1, up=(0, 0, 1)), c.tube(p[i] + (0, 34, 0), p[i + 1] + (0, 34, 0), 8, "pipe", 10)
        m = (p[i] + p[i + 1]) / 2
        c.lamp(m + (0, 0, 30), 9, "warm"), c.lamp(m + (0, 0, -30), 9, "amber")
        if g.random() < 0.75:                                     # houses on the hoop's back
            with c.at(standing(unit(np.array([-(p[i + 1] - p[i])[1], (p[i + 1] - p[i])[0], 0])), m + (0, 22, 0), g.uniform(-8, 8))):
                pile(c, g.uniform(34, 56), int(g.integers(1, 6)), sign=0.4)
    for e in (-1, 1):
        with c.at(move(e * ARCH * 0.99, bow(ARCH * 0.985) - 20, 0), UP):
            stations.core(c, -120, 90, 84, steps=5), stations.pole(c, 90, 70, 1, 1, 0.5), stations.pole(c, -120, 70, -1, 0)
    q = np.linspace(-0.88, 0.88, 21) * ARCH
    for i, x0 in enumerate(q):
        L = 130 + 470 * (1 - (x0 / ARCH) ** 2) * (0.72 + 0.28 * (i % 2)) + g.uniform(-30, 30)
        y, k = bow(x0) - 24, g.uniform(0.52, 0.70) * (0.92 + 0.5 * (i % 3 == 0))
        for s in (-1, 1):
            c.struts([(x0 + 10 * s, y, 0)], [(x0 + 17 * s, y - L, 0)], 1.6, "pipe")
        for t in np.arange(40, L - 20, 58):
            c.lamp((x0, y - t, 0), 5.5, LIGHTS[(1, 4, 1, 0, 5, 1)[i % 6]])
        c.box((x0, y - L, 0), (46, 14, 24), "hazard", bevel=2)
        kind = i % 7
        with c.at(move(x0, y - L - 10, 0), turn("y", g.uniform(0, 360))):
            if kind in (0, 3):                                    # a real pipe: long, open below, lit inside
                r, h = g.uniform(24, 34), g.uniform(330, 520)
                with c.at(turn("x", 90)):
                    c.lathe([(0, 1e-3), (0, r), (h, r), (h, 0.86 * r), (h - 50, 0.84 * r)], 28, ["dark", "accent", "truss", "dark"])
                    c.lathe([(h - 50, 0.84 * r), (h - 50, 1e-3)][::1], 28, "glow")
                    for z in np.arange(40, h, 70):
                        hoop(c, r + 1, 9, 4, "hazard" if z > h - 80 else "truss", 28, z=z)
            else:
                with c.at(turn("x", 90), move(z=195 * k), size(k)):
                    hulk(c, int(g.integers(8)))
    for i in range(12):                                           # lines of lamps from hull to hull
        a, b = q[i + 3], q[i + 5]
        garland(c, (a, bow(a) - 190 - 9 * i, 0), (b, bow(b) - 190 - 9 * i, 0), 36, 9, 6)


# ---- salt -----------------------------------------------------------------------------------------------------------------------------------------------
@lean()
def salt_crust(c):
    """A crossing of three old frames, and the salt on it: clusters, each grown its own way, cubes in cubes in cubes."""
    g = c.rng
    c.frame = (np.zeros(3), SALT)
    R = turn("y", 24) @ turn("z", 17)
    with c.at(R):
        for a, L, w in (((1, 0, 0), 800, 60), ((0, 1, 0), 700, 54), ((0, 0, 1), 640, 50)):
            a = np.array(a, float)
            for s in (-1, 1):
                o = np.roll(a, 1) * s * 60
                c.truss(-a * L + o, a * L + o, w), c.tube(-a * L + o * 0.3, a * L + o * 0.3, 11, "pipe", 10)
            for t in np.arange(-L, L + 1, 100):
                c.lamp(a * t + np.roll(a, 2) * 66, 9, "amber")
            for e in (-1, 1):
                with c.at(axes(a * e, np.roll(a, 1), a * e * L)):
                    c.lathe([(-60, 76), (20, 84), (40, 84), (56, 40)], 32, ["deck", "hazard", "accent"]), jetty(c, 150, 15, 0.7)
        spots = [(np.array(a, float), t) for a, t in (((1, 0, 0), 470), ((1, 0, 0), -520), ((1, 0, 0), 150), ((1, 0, 0), -200), ((0, 1, 0), 420), ((0, 1, 0), -430), ((0, 1, 0), 120),
                                                      ((0, 0, 1), 400), ((0, 0, 1), -380), ((0, 0, 1), -110), ((1, 0, 0), 330), ((0, 1, 0), -190))]
        for i, (a, t) in enumerate(spots):
            big = g.uniform(74, 150) * (1.35 if i in (0, 4) else 1)
            o = a * t + g.normal(0, 26, 3)
            Q = turn("x", g.uniform(0, 90)) @ turn("y", g.uniform(0, 90)) @ turn("z", g.uniform(0, 90))
            with c.at(move(*o), Q):
                cube = [(np.zeros(3), big)]
                for _ in range(44):                               # each on a side, an edge or a corner of an earlier one
                    p, s = cube[int(len(cube) * g.random() ** 1.6)]
                    k = s * g.uniform(0.28, 0.72)
                    d = np.sign(g.normal(0, 1, 3)) * (g.random(3) < (0.55, 0.55, 0.55))
                    if not d.any():
                        d[int(g.integers(3))] = 1
                    cube.append((p + d * (s * 0.5 + k * g.uniform(0.05, 0.42)) + g.uniform(-0.3, 0.3, 3) * s * (d == 0), k))
                for j, (p, s) in enumerate(cube):
                    if s < 9:
                        continue
                    reg = "solar" if g.random() < 0.72 else "can"
                    c.box(p, (s, s, s), reg, bevel=0.05 * s)
                    if s > 46:                                    # as salt does: a stair into the middle of its sides
                        for ax in range(3):
                            for sg in (-1, 1):
                                n = np.zeros(3)
                                n[ax] = sg
                                for f, h in ((0.74, 0.03), (0.50, 0.055)):
                                    e = np.full(3, f * s)
                                    e[ax] = 0.05 * s
                                    c.box(p + n * s * (0.5 + h - 0.02), e, reg)
                    if s > 60 and g.random() < 0.6:
                        with c.at(move(*(p + (0, 0.5 * s, 0)))):
                            pile(c, 0.30 * s, int(g.integers(1, 4)), sign=0.4)
        for i in range(46):
            a, t = spots[int(g.integers(len(spots)))]
            o = a * (t + g.uniform(-150, 150)) + np.roll(a, 1) * 70
            with c.at(standing(np.roll(a, 1), o, g.uniform(0, 360))):
                pile(c, g.uniform(26, 44), int(g.integers(1, 4)))


def saltwork(out, spec, rng):
    """grime() for the frame; salt: clear, clouded, with planes in it and a warm light far inside."""
    grime(out, spec, rng)
    noise, rgb = atlas.noise, atlas.rgb
    for key, w, h, t in (("solar", 768, 512, spec["salt"]), ("can", 768, 768, spec["salt2"])):
        n, m = noise(rng, h, w, 90, 4), noise(rng, h, w, 200, 3)
        c = atlas.Canvas(w, h, rgb(t), 0.09, 0.0)
        c.a = c.a * (0.42 + 0.75 * n)[..., None]
        for _ in range(70):                                       # growth planes: thin, parallel to the sides
            x, y = int(rng.integers(w - 60)), int(rng.integers(h - 60))
            a, b = int(rng.integers(20, 180)), int(rng.integers(20, 180))
            c.frame(x, y, min(a, w - x), min(b, h - y), 1, mul=1.35, dz=1.5)
        k = np.clip((m - 0.52) * 3.2, 0, 1)
        c.a = c.a * (1 - 0.6 * k)[..., None] + rgb(spec.get("bloom", "ffb87a")) * (0.6 * k)[..., None]
        c.e = 0.55 * k
        c.z += 3 * n
        out[key] = c


# ---- houses on wires ------------------------------------------------------------------------------------------------------------------------------------------
WIRES = 12                                                       # 150 m from wire to wire, along Y; they run along X


@lean()
def abacus(c):
    """Cells: 0 the frame, its wires at y = (i - 5.5) * 150, 1 to 7 the houses, the wire through their middle."""
    g = c.rng

    def frame(c):
        X, Y = 1060.0, 960.0
        for s in (-1, 1):
            for z in (-46, 46):
                c.truss((s * X, -Y, z), (s * X, Y, z), 38), c.truss((-X, s * Y, z), (X, s * Y, z), 38)
            for y in np.arange(-Y, Y + 1, 120):
                c.truss((s * X, y, -46), (s * X, y, 46), 16), c.lamp((s * (X + 26), y, 0), 9, "warm")
            for x in np.arange(-X, X + 1, 132):
                c.truss((x, s * Y, -46), (x, s * Y, 46), 16), c.lamp((x, s * (Y + 26), 0), 9, "amber")
            for i in range(11):
                with c.at(standing((s, 0, 0), (s * (X + 20), -Y + 90 + 172 * i, g.uniform(-30, 30)), g.uniform(-9, 9))):
                    pile(c, g.uniform(40, 60), int(g.integers(1, 6)), sign=0.4)
                with c.at(standing((0, s, 0), (-X + 110 + 184 * i, s * (Y + 20), g.uniform(-30, 30)), g.uniform(-9, 9))):
                    pile(c, g.uniform(40, 60), int(g.integers(1, 6)), sign=0.4)
            for e in (-1, 1):
                c.box((s * X, e * Y, 0), (120, 120, 190), "accent", bevel=14), c.lamp((s * X, e * (Y + 80), 0), 15, "red")
        for i in range(WIRES):
            y = (i - (WIRES - 1) / 2) * 150.0
            for z in (-7, 7):
                c.tube((-X, y, z), (X, y, z), 2.6, "pipe", 8)
            for s in (-1, 1):
                c.box((s * (X - 26), y, 0), (30, 46, 60), "hazard", bevel=4)

    def bead(k):
        def f(c):
            w = 58.0
            with c.at(turn("y", 90)):                              # the wire along Z here
                c.lathe([(-w, 14), (-w, 26), (w, 26), (w, 14)], 20, ["truss", "dark", "truss"])
                if k == 0:                                        # a barrel
                    c.lathe([(-46, 26), (-40, 48), (0, 62), (40, 48), (46, 26)], 28, ["accent", "deck", "deck", "accent"], smooth=False)
                elif k == 1:                                      # two wheels and a house
                    for z in (-34, 34):
                        hoop(c, 60, 16, 14, ["deck", "plate", "deck", "plate"], 36, z=z)
                        for a in range(0, 180, 45):
                            t = np.radians(a)
                            c.struts([(-56 * np.cos(t), -56 * np.sin(t), z)], [(56 * np.cos(t), 56 * np.sin(t), z)], 2.4)
                elif k == 2:                                      # a die with windows
                    with c.at(turn("z", 45)):
                        c.box((0, 0, 0), (92, 92, 80), {"": "deck", "z": "accent"}, bevel=10)
                elif k == 3:                                      # a lantern
                    c.lathe([(-42, 26), (-30, 54), (30, 54), (42, 26)], 8, ["accent", "solar", "accent"])
                    for a in range(8):
                        t = np.pi * a / 4
                        c.tube((55 * np.cos(t), 55 * np.sin(t), -31), (55 * np.cos(t), 55 * np.sin(t), 31), 3, "truss", 6)
                elif k == 4:                                      # cans round the wire
                    for a in range(6):
                        with c.at(turn("z", 60 * a)):
                            if g.random() < 0.9:
                                c.box((0, 42, 0), (38, 28, 88), "can", fit=int(g.integers(9)))
                elif k == 5:                                      # a flower of vanes
                    c.lathe([(-20, 26), (0, 40), (20, 26)], 24, ["plate", "deck"])
                    for a in range(9):
                        with c.at(turn("z", 40 * a), turn("y", 24)):
                            c.box((0, 48, 0), (24, 48, 3), "accent" if a % 2 else "plate")
                else:                                             # an old ball
                    c.ball((0, 0, 0), 60, "plate", 32)
                    for z in (-30, 0, 30):
                        hoop(c, np.sqrt(3600 - z * z) + 1, 7, 5, "hazard" if z == 0 else "truss", 36, z=z)
            for y, s in ((62, 1), (-62, -1)):
                with c.at(move(0, y - s * 6, 0), turn("z", 0 if s > 0 else 180)):
                    if s > 0 or k % 2:
                        pile(c, 28 if s > 0 else 20, 1 if s < 0 else 2, mast=0.0, sign=0.0)
            c.lamp((0, 0, 72), 8, LIGHTS[k % 6]), c.lamp((0, 0, -72), 8, LIGHTS[(k + 2) % 6])
        return f
    kits.kit(c, 2, ABACUS, [frame] + [bead(k) for k in range(7)])


CLASSES = {f.__name__: f for f in (scrap_train, kelp_town, snail_town, mud_spires, dig_site, chime_yard, salt_crust, abacus)}
LENGTHS = dict(scrap_train=2 * WAGON, kelp_town=KELP, snail_town=2 * SNAIL, mud_spires=MUD, dig_site=FIND, chime_yard=CHIME, salt_crust=SALT, abacus=2 * ABACUS)
TEXELS = dict(scrap_train=2 * WAGON * 6.0, kelp_town=KELP * 3.0, snail_town=2 * SNAIL * 2.7, mud_spires=MUD * 3.0, dig_site=FIND * 2.8, chime_yard=CHIME * 3.0, salt_crust=SALT * 3.2, abacus=2 * ABACUS * 2.6)
PICTURES = dict(scrap_train=grime, kelp_town=kelpwork, snail_town=snailwork, mud_spires=mudwork, dig_site=relicwork, chime_yard=grime, salt_crust=saltwork, abacus=grime)
SHADES = dict(scrap_train=kits.shade, snail_town=kits.shade, abacus=kits.shade)
