#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Great works: the ladder from a world's ground into its sky, the ships that sail on light, a comet being mined."""
import numpy as np

from core import move, turn, ngon, slab
import atlas
import kits
import parts
from kits import kit
from ships import rock
from stations import UP


# ---- the ladder -------------------------------------------------------------------------------------------------------
LENGTH, RAIL = 400.0, 22.0                                   # one section of the tower; how far its rails stand out


def section(c):
    """One section of the tower: four ribbons, a trunk of lines, frames every fifty metres, a rail on each side.
    Sections joined end to end make the whole."""
    H = LENGTH / 2
    with c.at(UP):
        for x in (-1, 1):
            for y in (-1, 1):                                # the ribbons that carry it all
                with c.at(move(13 * x, 13 * y, 0), turn("z", 45 * x * y)):
                    c.box((0, 0, 0), (7.0, 0.7, 2 * H), {"y": "vane", "": "truss"}, skip="+z-z")
        c.lathe([(-H, 4.4), (H, 4.4)], 18, "pipe", swap=True)
        for z in np.arange(-H + 25, H, 50.0):
            c.lathe([(z - 1.6, 4.4), (z - 1.6, 6.2), (z + 1.6, 6.2), (z + 1.6, 4.4)], 18, ["dark", "accent", "dark"])
            p = np.c_[ngon(8, 18.5, 22.5), np.full(8, z)]
            c.struts(p, np.roll(p, -1, 0), 0.62)
            c.struts(p * (0.30, 0.30, 1), p, 0.38)
            q = p + (0, 0, 50.0)
            if z + 50 < H + 26:
                c.struts(p, np.roll(q, -1, 0), 0.26)
                c.struts(np.roll(p, -1, 0), q, 0.26)
            for i, a in enumerate((0, 90, 180, 270)):
                with c.at(turn("z", a)):
                    c.box((RAIL - 3.4, 0, z), (4.6, 5.6, 2.2), "hazard" if i % 2 == 0 else "accent")
                    for s in (-1, 1):
                        c.lamp((RAIL - 1.0, s * 3.4, z), 0.9, "amber" if i % 2 else "white")
        for a in (0, 90, 180, 270):                          # the rails, their racks between two flanges
            with c.at(turn("z", a)):
                for s in (-1, 1):
                    c.box((RAIL, s * 1.3, 0), (1.7, 0.5, 2 * H), "truss", skip="+z-z")
                c.box((RAIL - 0.5, 0, 0), (0.5, 2.2, 2 * H), "dark", skip="+z-z")
                z = np.arange(-H + 2.5, H, 5.0)              # no closer: a car's pace must not make them stand still
                c.boxes(np.c_[np.full(len(z), RAIL + 0.1), 0 * z, z], np.tile((0.45, 1.05, 1.0), (len(z), 1)), "truss")
        for z, a in ((-H + 100, 45), (H - 100, 225)):        # a watchman's room between two ribbons
            with c.at(move(z=z), turn("z", a)):
                c.box((15, 0, 0), (9, 12, 16), {"+x": "deck", "y": "deck", "": "plate"}, bevel=1.0)
                c.box((15, 0, 10), (6, 8, 4), "dark")
                c.lamp((20.6, 0, 9), 1.4, "red")


def collar(c):
    """A station the tower runs through: a wide ring of decks round it, berths on its rim, wings for the sun."""
    g = c.rng
    with c.at(UP):
        c.lathe([(-34, 136), (-26, 132), (30, 132), (38, 138), (38, 184), (20, 202), (-16, 202), (-34, 184)][::-1], 96,
                ["plate", "deck", "deck", "plate", "dark", "plate", "dark", "dark"], closed=True)
        for i, a in enumerate(parts.around(8, 22.5)):
            with c.at(turn("z", a)):
                c.truss((26, 0, 0), (134, 0, 0), 9)
                c.box((207, 0, 2), (18, 44, 24), {"+x": "deck", "y": "plate", "": "plate"}, bevel=2)
                c.lamp((218, 0, 12), 2.4, "amber")
                c.box((160, 0, 46), (26, 30, 14), {"z": "dark", "": "deck"}, bevel=1.5)
                c.greeble((141, -22, 38), (40, 0, 0), (0, 44, 0), 24, 6)
        for a in (0, 90, 180, 270):
            with c.at(turn("z", a)):
                c.box((206, 0, 0), (10, 30, 30), {"+x": "dock", "": "hazard"}, fit=2)
                c.truss((136, 0, 28), (136, 0, 92), 7)
                c.box((136, 0, 96), (12, 12, 8), {"z": "plate", "": "deck"})
        for s in (-1, 1):
            with c.at(turn("z", 45)):
                c.truss((s * 200, 0, 6), (s * 278, 0, 6), 6)
                for i in range(2):
                    c.box((s * (227 + 34 * i), 0, 6), (30, 100, 0.8), {"z": "solar", "": "truss"})
        c.dish((148, 62, 66), (0.3, 0.2, 1), 17)
        c.dish((-146, -70, 64), (-0.5, -0.2, 0.7), 13)
        for a in g.uniform(0, 360, 12):
            with c.at(turn("z", a)):
                c.lamp((203.5, 0, -14), 1.8, "blue")


def clamp(c, h):
    """What holds a car on its rail (which runs along y through the origin)."""
    for y in (-0.38 * h, 0.38 * h):
        for s in (-1, 1):
            c.box((0.4, y, s * 3.2), (5.4, 5.0, 2.6), {"": "accent"}, bevel=0.4)
            c.tube((-1.6, y - 1.5, s * 1.9), (-1.6, y + 1.5, s * 1.9), 1.0, "dark", 12, caps="truss")
        c.box((4.6, y, 0), (4.0, 3.4, 9.0), "truss")


def coach(c):
    """The passenger car: six decks of windows round a stair, a glass roof, works under its floor."""
    H = 42.0
    clamp(c, H)
    with c.at(move(15.5, 0, 0)):
        sec = lambda k: slab(18 * k, 24 * k, 4.4 * k)
        with c.at(UP):
            c.loft([(-25.5, sec(0.55)), (-21, sec(0.92)), (-19, sec(1))], "dark", caps=("dark", None))
            c.loft([(-19, sec(1)), (-17.4, sec(1.03)), (-16.6, sec(1.03))], "accent", caps=(None, None))
            for i in range(6):
                z0 = -16.6 + 5.6 * i
                p = sec(1.0)
                for j in range(8):                           # one window bay to each side of the hull, two on the broad ones
                    a, b = np.r_[p[j], 0], np.r_[p[(j + 1) % 8], 0]
                    k = 2 if np.linalg.norm(b - a) > 9 else 1
                    for q in range(k):
                        u, v = a + (b - a) * q / k, a + (b - a) * (q + 1) / k
                        c.face(u + (0, 0, z0 + 0.5), v + (0, 0, z0 + 0.5), v + (0, 0, z0 + 5.1), u + (0, 0, z0 + 5.1), "dock", fit=int(c.rng.integers(4)))
                c.loft([(z0 - 0.02, sec(1.02)), (z0 + 0.5, sec(1.02))], "truss")
                c.loft([(z0 + 5.1, sec(1.02)), (z0 + 5.62, sec(1.02))], "truss")
            c.loft([(17, sec(1.02)), (18.6, sec(1.0)), (22.0, sec(0.62))], ["plate"], caps=(None, "dark"))
            c.lathe([(22.0, 4.2), (24.5, 3.9), (26.4, 2.6), (27.2, 0.05)], 24, "glow", smooth=True)
            for a in (45, 135, 225, 315):
                t = np.radians(a)
                c.lamp((9.4 * np.cos(t), 11.0 * np.sin(t), 18.9), 1.0, "white")
                c.lamp((8.6 * np.cos(t), 10.0 * np.sin(t), -20.6), 1.2, "red")
            c.greeble((-6, -8, -25.5), (0, 16, 0), (12, 0, 0), 22, 3)


def lift(c):
    """The cargo car: a cage of cans on a winch frame."""
    H = 46.0
    clamp(c, H)
    with c.at(move(17, 0, 0)):
        for y in (-23, 23):
            c.box((0, y, 0), (22, 3.4, 26), {"y": "dark", "": "hazard"}, bevel=0.5)
        for x in (-10, 10):
            for z in (-12, 12):
                c.truss((x, -21, z), (x, 21, z), 1.8)
        for j in range(4):
            for z in (-6.2, 6.2):
                if c.rng.random() < 0.92:
                    c.box((0, -16.2 + 10.6 * j, z), (17, 9.6, 11.4), "can", fit=int(c.rng.integers(9)))
        c.box((-2, 27, 0), (12, 5, 14), {"x": "deck", "": "plate"}, bevel=0.6)
        for s in (-1, 1):
            c.lamp((10.6, 25.4, s * 12), 1.3, "amber")
            c.lamp((10.6, -25.4, s * 12), 1.3, "red")


def ladder(c):
    """The tower's kit: its section, a station's collar, the two cars; four empty cells."""
    kit(c, 2, 480.0, [section, collar, coach, lift])


def cabins(out, spec, rng):
    """The cars' window bays, for the berths of a station: lit rooms with people in them."""
    rgb = atlas.rgb
    c = atlas.Canvas(768, 768, rgb(spec["hull"]) * 0.9, 0.5, 0.4)
    warm = [rgb(q) for q in ("ffd7a0", "ffc27a", "e6efff", "ffe6c4")]
    for i in range(4):
        x, y, w = (i % 2) * 384, (i // 2) * 384, warm[i]
        c.rect(x + 16, y + 44, 352, 268, col=w * 0.55, emis=0.75, dz=-8, metal=0.0, rough=0.15)
        for k in range(268):                                  # the light falls from the ceiling
            c.a[y + 44 + k, x + 16:x + 368] *= 1.25 - 0.9 * k / 268
        c.rect(x + 40, y + 56, 304, 9, col=(1, 1, 1), emis=1.0)
        c.rect(x + 16, y + 262, 352, 50, col=w * 0.10, emis=0.1)
        for _ in range(int(rng.integers(3, 7))):              # who sits and stands there
            px, h = x + int(rng.integers(30, 330)), int(rng.integers(80, 124))
            c.disc(px + 11, y + 276 - h, 10, col=(0.03, 0.03, 0.04), emis=0.0)
            c.rect(px, y + 288 - h, 23, h - 10, col=(0.03, 0.03, 0.04), emis=0.0)
        for k in (x + 128, x + 246):
            c.rect(k, y + 44, 9, 268, col=(0.16, 0.17, 0.19), emis=0.0, dz=8)
        c.frame(x + 8, y + 36, 368, 284, 9, col=rgb(spec["accent"]), emis=0.0, dz=5)
    atlas.wear(c, rng, 0.6)
    out["dock"] = c


# ---- the light sailers ------------------------------------------------------------------------------------------------
def sail_ship(c):
    """A light sailer: four gores of foil between four booms, eight hundred metres over the corners, a small hull hung
    ahead of them on its shrouds.  It flies along +Z, the foil's bright side astern, where the sun is."""
    g = c.rng
    B, n = 400.0, 18
    for q in range(4):
        with c.at(turn("z", 90 * q)):
            c.truss((14, 0, 0), (0.55 * B, 0, 0), 7, r=0.34)
            c.truss((0.55 * B, 0, 0), (B, 0, 0), 4.4, r=0.26)
            c.lamp((B + 3, 0, 0), 5, "red" if q == 0 else "green" if q == 2 else "white")
            with c.at(move(B - 6, 0, -7), turn("x", 0)):     # a trim flap at the boom's end
                c.box((0, 0, 0), (22, 44, 0.5), {"-z": "solar", "+z": "rad", "": "truss"})
            # a gore: its corners at the hub and two booms, its outer edge hollowed, the light's push in its belly
            e0, e1 = np.array([1.0, 0, 0]), np.array([0, 1.0, 0])
            u, v = np.linspace(0, 1, n + 1), np.linspace(0, 1, n + 1)
            U, V = np.meshgrid(u, v)
            r = 24 + (B - 34) * V * (1 - 0.26 * 4 * U * (1 - U) * V)
            d = (1 - U)[..., None] * e0 + U[..., None] * e1
            d = d * (0.975 + 0.02 * V)[..., None] + 0.006 * (e0 + e1)
            P = d * r[..., None]
            belly = 46 * np.sin(np.pi * U) * np.sin(np.pi * np.clip(V, 0, 1) * 0.86) + 1.6 * np.cos(U * np.pi * 14) * V * np.sin(np.pi * U)
            P[..., 2] = belly
            for sg, reg in ((1, "rad"), (-1, "solar")):
                x, y, w, h = c.window(reg)
                T = np.stack([x + 4 + U * (w - 8), y + 4 + (1 - V) * (h - 8)], -1)
                Q = P + (0, 0, 0.9 * sg)
                N = np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1)) * sg
                N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-9)
                c.grid(Q if sg < 0 else Q[:, ::-1], T if sg < 0 else T[:, ::-1], N if sg < 0 else N[:, ::-1])
            for f in (0.25, 0.5, 0.75):                      # battens
                i = int(round(f * n))
                p = P[:, i] + (0, 0, 1.0)
                c.struts(p[:-1], p[1:], 0.55)
    a = np.radians(np.arange(8) * 45)
    A = np.stack([np.cos(a), np.sin(a), 0 * a], 1) * np.where(np.arange(8) % 2 == 0, B * 0.97, B * 0.42)[:, None]
    c.struts(A, np.tile((0, 0, 176.0), (8, 1)) + np.stack([np.cos(a), np.sin(a), 0 * a], 1) * 9, 0.42, "pipe")
    A = np.stack([np.cos(a[::2]), np.sin(a[::2]), 0 * a[::2]], 1) * B * 0.55
    c.struts(A, np.tile((0, 0, 118.0), (4, 1)), 0.36, "pipe")
    c.lathe([(-12, 0.05), (-12, 15), (8, 15), (12, 9), (12, 0.05)][::-1], 24, ["dark", "accent", "plate", "dark"])
    c.truss((0, 0, 10), (0, 0, 172), 9, r=0.5)               # the mast the hull rides on
    c.tube((0, 0, 10), (0, 0, 172), 1.6, "pipe", 8)
    with c.at(move(z=196)):                                   # the hull: a drum to live in, a bow with windows, tanks
        parts.drum(c, -20, 14, 19, bands=2)
        c.lathe([(14, 17), (26, 15), (36, 7), (38, 0.05)][::-1], 32, ["dark", "deck", "plate"])
        for q in parts.around(6, 15):
            with c.at(turn("z", q)):
                c.ball((25, 0, -14), 6.4, "pipe", 16)
        c.dish((0, 28, 4), (0, 0.5, 1), 9)
        c.lamp((0, 0, 40), 2.6, "white")
        c.lamp((20, 0, 6), 2.2, "red"), c.lamp((-20, 0, 6), 2.2, "green")
    for i in range(3):                                        # its cargo, along the mast
        with c.at(move(z=60 + 34 * i)):
            for q in parts.around(4, 45):
                with c.at(turn("z", q)):
                    c.box((10, 0, 0), (9, 9, 26), "can", fit=int(g.integers(9)))


def foil(out, spec, rng):
    """The sail's two sides, in place of cells and radiators: bright foil in gores, the seams and a few mends."""
    for k, (w, h), v in (("solar", (768, 512), 0.86), ("rad", (768, 384), 0.70)):
        c = atlas.Canvas(w, h, (v, v, v), 0.22, 0.85)
        n, f = atlas.noise(rng, h, w, 60, 4), atlas.noise(rng, h, w, 9, 2)
        c.z = 5 * n + 0.9 * f
        c.a *= (0.86 + 0.24 * n)[..., None]
        for x in range(0, w, 48):
            c.rect(x, 0, 2, h, mul=0.62, dz=1.5)
        for y in range(0, h, 64):
            c.rect(0, y, w, 2, mul=0.62, dz=1.5)
        for _ in range(26):
            c.rect(int(rng.integers(w)), int(rng.integers(h)), int(rng.integers(8, 40)), int(rng.integers(6, 26)), mul=rng.uniform(0.72, 1.12))
        out[k] = c


# ---- the comet --------------------------------------------------------------------------------------------------------
def comet(c):
    """A comet's nucleus, three kilometres of black ice in two lobes, with the rigs that cut and melt it."""
    g = c.rng
    c.frame = (np.zeros(3), 3200.0)
    c.cell = 30.0
    for at, r, q in (((-400, 20, 0), 800, (1.0, 0.86, 0.90)), ((640, -40, 60), 610, (1.0, 0.94, 0.90)), ((160, 0, 30), 640, (1.1, 0.82, 0.86))):
        with c.at(move(*at), turn("y", 30)):
            rock(c, r, squash=q, n=192, m=96, craters=16)
    P = np.concatenate([p for p in c.P]).reshape(-1, 4, 3)
    N = np.concatenate([p for p in c.N]).reshape(-1, 4, 3)[:, 0]
    M = P.mean(1)
    up = np.nonzero((N[:, 1] > 0.80) & (M[:, 1] > 250) & (M[:, 2] < 420))[0]
    out = []
    for i in g.permutation(up):                              # rigs on ground that is level, not too near each other
        if all(np.linalg.norm(M[i] - M[j]) > 260 for j in out):
            out.append(i)
        if len(out) == 9:
            break
    for k, i in enumerate(out):
        p = M[i]
        with c.at(move(*(p - (0, 10, 0))), turn("y", g.uniform(0, 360))):
            H = g.uniform(110, 170)
            for s in (-1, 1):
                for t in (-1, 1):
                    c.truss((34 * s, -26, 34 * t), (10 * s, 0.7 * H, 10 * t), 7)
            c.truss((0, 0, 0), (0, H, 0), 16)
            c.box((0, 0.42 * H, 0), (62, 10, 62), {"y": "dark", "": "deck"}, bevel=2)
            c.box((0, 0.72 * H, 0), (34, 14, 34), {"y": "plate", "": "deck"}, bevel=2)
            c.box((24, 0.42 * H + 12, 0), (16, 14, 26), {"y": "plate", "": "accent"}, bevel=1)
            c.tube((0, -30, 0), (0, 0.4 * H, 0), 4.5, "pipe", 12)
            for q in range(3):
                c.ball((60 + 34 * q, 14, 26), 14, "plate", 20)
            for t in (-1, 1):
                c.lamp((20 * t, 0.72 * H + 10, 18), 5, "white")
                c.lamp((32 * t, 0.42 * H, 32), 4, "amber")
            c.lamp((0, H + 6, 0), 6, "red")
    for a, b in zip(out[:-1], out[1:]):                      # the lines between them
        p, q = M[a], M[b]
        if np.linalg.norm(p - q) < 900:
            t = np.linspace(0, 1, 14)[:, None]
            L = p + (q - p) * t + (0, 1, 0) * (26 + 0 * t)
            j = [np.argmin(np.linalg.norm(M[up][:, (0, 2)] - x[[0, 2]], axis=1)) for x in L]
            L[:, 1] = np.maximum(M[up][j, 1] + 16, L[:, 1] * 0)
            for u, v in zip(L[:-1], L[1:]):
                c.tube(u, v, 3.4, "pipe", 8)


CLASSES = {f.__name__: f for f in (ladder, sail_ship, comet)}
LENGTHS = {"ladder": 960.0, "sail_ship": 900.0, "comet": 3200.0}
TEXELS = {"ladder": 960.0 * 7.0, "comet": 3200.0 * 3.0}
PICTURES = {"ladder": cabins, "sail_ship": foil}
SHADES = {"ladder": lambda c, draft: kits.shade(c, draft, 72, 420, 500000)}
