#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""The rooms nobody shows to visitors: the ways behind a station's walls, the bar at the dock, a hall of people asleep in
the cold, a dock that has been shut with people in it, a hold full of cans and frost, and a prospector's cabin.

All of them flat (Craft.inside is None), metres, y up, z along the room.
"""
import numpy as np

from core import move, turn, size, ngon, slab
import atlas
import interiors
import rooms
from parts import around
from stations import UP
from ways import hoop


# ---- people -----------------------------------------------------------------------------------------------------------
def crouched(c, x, y, z, yaw, suit=None):
    """Someone sitting on the ground, knees drawn up, looking along +z before the turn."""
    g = c.rng
    suit, skin = int(g.integers(6)) if suit is None else suit, int(g.choice(rooms.SKINS))
    with c.at(move(x, y, z), turn("y", yaw), size(g.uniform(0.94, 1.04))):
        with c.at(move(0, 0.10, -0.05), turn("x", -90 + g.uniform(2, 16)), turn("z", 180 + g.uniform(-14, 14))):
            rooms.body(c, suit, skin)
        for s in (-1, 1):
            k = 0.11 * s
            rooms.limbs(c, [(k, 0.12, 0.02), (k * 1.3, 0.50, 0.36), (k * 1.2, 0.07, 0.56)], (0.092, 0.070, 0.050), suit)
            rooms.limbs(c, [(k * 1.2, 0.045, 0.54), (k * 1.3, 0.035, 0.70)], (0.050, 0.042), rooms.HAIR)
            rooms.limbs(c, [(0.20 * s, 0.56, 0.02), (0.28 * s, 0.36, 0.20), (0.07 * s, 0.42, 0.46)], (0.058, 0.048, 0.036), suit)


def folk(c, coat=None):
    """Someone standing far off, at the origin: legs, a coat, arms, a head (interiors.person, on a flat floor)."""
    g = c.rng
    coat = str(g.choice(["accent", "dark", "plate", "pipe"])) if coat is None else coat
    with c.at(size(g.uniform(0.92, 1.08)), turn("x", -90)):
        for q in (-1, 1):
            c.loft([(0, ngon(5, 0.09, 45) + (q * 0.10, 0)), (0.84, ngon(5, 0.12, 45) + (q * 0.09, 0))], "dark", caps=(None, None))
            c.loft([(0.80 + g.uniform(0, 0.25), ngon(5, 0.055, 45) + (q * 0.30, g.uniform(-0.12, 0.12))), (1.42, ngon(5, 0.07, 45) + (q * 0.24, 0))], coat, caps=(None, None))
        c.loft([(0.70, ngon(8, 0.21, 0, 1, 0.72)), (1.20, ngon(8, 0.20, 0, 1, 0.72)), (1.46, ngon(8, 0.24, 0, 1, 0.66)), (1.54, ngon(8, 0.08))], coat, caps=(None, None))
        c.lathe([(1.50, 0.05), (1.58, 0.09), (1.66, 0.108), (1.74, 0.09), (1.80, 0.02)], 10, "pipe", smooth=True)


def sag(c, p, q, deep, r, reg="dark", n=9):
    """A cable from p to q that hangs through."""
    t = np.linspace(0, 1, n)[:, None]
    x = np.asarray(p, float) + (np.asarray(q, float) - p) * t
    x[:, 1] -= 4 * deep * (t * (1 - t))[:, 0]
    c.struts(x[:-1], x[1:], r, reg)


def bundle(c, k):
    """Somebody's things tied up: a bag, a case, a rolled blanket."""
    g = c.rng
    q = g.random()
    if q < 0.45:
        with c.at(UP):
            rooms.wrap(c, [(0.0, 0.02, 0.02), (0.01, 0.34 * k, 0.20 * k), (0.10 * k, 0.40 * k, 0.24 * k), (0.22 * k, 0.33 * k, 0.19 * k, 0.03), (0.30 * k, 0.16 * k, 0.09 * k, 0.05), (0.32 * k, 0.01, 0.01, 0.05)], int(g.integers(6)), 11)
        c.struts([(-0.16 * k, 0.24 * k, 0), (0, 0.42 * k, 0)], [(0, 0.42 * k, 0), (0.18 * k, 0.26 * k, 0)], 0.014, "dark")
    elif q < 0.75:
        c.box((0, 0.24 * k, 0), (0.72 * k, 0.48 * k, 0.30 * k), str(g.choice(["accent", "dark", "plate"])), bevel=0.04), c.box((0, 0.51 * k, 0), (0.2, 0.05, 0.05), "truss")
    else:
        with c.at(move(0, 0.15 * k, 0), turn("y", 90)):
            rooms.wrap(c, [(-0.42 * k, 0.02, 0.02), (-0.41 * k, 0.15 * k, 0.15 * k), (0.41 * k, 0.15 * k, 0.15 * k), (0.42 * k, 0.02, 0.02)], int(g.integers(6)), 12)


# ---- the way behind the walls ------------------------------------------------------------------------------------------
SEG = 96.0                                                    # metres of it in one file; the scene lays pieces end to end and bends them


def crawlway(c):
    """The service way behind a station's walls: a grating over pipes, mains on one side, cables and boxes on the other,
    caged lamps, valves; and in one place somebody lives."""
    g = c.rng
    c.frame = (np.zeros(3), SEG)
    c.cell = 1.0
    c.inside = None
    W, H, S = 2.1, 3.2, 4.0
    for z in np.arange(-SEG / 2, SEG / 2, S):
        m = z + S / 2
        nest, shaft = abs(m + 18) < 4, abs(m - 18) < 2
        for i in range(2):                                    # the grating in panes, one of them lifted
            c.box((g.normal(0, 0.01), -0.04 + g.normal(0, 0.006), z + 1 + 2 * i), (2.46, 0.07, 1.97), {"y": "name", "": "truss"})
        for s in (-1, 1):
            c.box((s * 1.29, -0.02, m), (0.09, 0.16, S), "accent"), c.box((s * 1.70, -0.72, m), (0.85, 0.10, S), "dark")
        c.box((0, -0.86, m), (2.6, 0.10, S), "dark")
        for s in (-1, 1):                                     # walls
            if nest and s > 0:
                continue
            c.box((s * (W + 0.1), 0.85, m), (0.2, 3.3, S), {"x": "plate" if g.random() < 0.6 else "dark", "": "plate"})
        for s in (-1, 1):
            with c.at(move(s * (W - 0.38), H - 0.42, m), turn("z", -45 * s)):
                c.box((s * 0.02, 0.10, 0), (1.25, 0.12, S), {"-y": "dark", "": "plate"})
        if shaft:                                             # a well goes up from here, a ladder in it
            for s in (-1, 1):
                c.box((s * 1.35, H + 6, m), (0.2, 12, S), {"x": "plate", "": "dark"})
                c.box((0, H + 6, m + s * (S / 2)), (2.6, 12, 0.2), {"z": "dark", "": "dark"})
                c.struts([(s * 0.26 - 0.7, 0, m + 1.7)], [(s * 0.26 - 0.7, H + 12, m + 1.7)], 0.03, "accent")
            y = np.arange(0.3, H + 12, 0.32)
            c.struts(np.c_[0 * y - 0.96, y, 0 * y + m + 1.7], np.c_[0 * y - 0.44, y, 0 * y + m + 1.7], 0.018, "truss")
            for h in (H + 2.5, H + 5.5, H + 8.5):
                c.box((1.22, h, m), (0.06, 0.12, 2.2), {"-x": "light", "": "dark"}, fit=0)
        else:
            c.box((0, H + 0.1, m), (2.9, 0.2, S), {"-y": "plate", "": "dark"})
        rib = [(-W + 0.05, -0.8, z), (-W + 0.05, 2.36, z), (-1.27, H - 0.06, z), (1.27, H - 0.06, z), (W - 0.05, 2.36, z), (W - 0.05, -0.8, z)]
        c.struts(rib[:-1], rib[1:], 0.09, "accent")
        c.struts(np.array(rib[:-1]) * (0.955, 0.975, 1) + (0, 0, 0.16), np.array(rib[1:]) * (0.955, 0.975, 1) + (0, 0, 0.16), 0.035, "truss")
        # the mains, piece by piece so that they can bend, flanges between the pieces
        for y, x, r, reg in ((-0.50, -1.62, 0.15, "pipe"), (0.24, -1.88, 0.16, "pipe"), (0.60, -1.94, 0.09, "plate"), (0.98, -1.82, 0.22, "accent"), (1.36, -1.96, 0.07, "pipe"),
                             (1.54, -1.96, 0.07, "pipe"), (1.98, -1.88, 0.14, "plate"), (-0.52, 1.62, 0.18, "pipe"), (2.78, 1.05, 0.10, "pipe"), (2.80, 0.80, 0.07, "accent"), (2.74, -1.0, 0.16, "plate")):
            if shaft and y > 2.6:
                continue
            c.tube((x, y, z), (x, y, z + S), r, reg, 12 if r > 0.1 else 8)
            c.tube((x, y, z - 0.05), (x, y, z + 0.05), r + 0.045, "truss", 12, caps="dark")
            if g.random() < 0.3 and r > 0.12:
                zz = z + g.uniform(0.8, 3.2)
                c.tube((x, y, zz - 0.13), (x, y, zz + 0.13), r + 0.06, "dark", 12, caps="dark")
                if 0 < y < 2:
                    c.struts([(x + r, y, zz)], [(x + r + 0.14, y, zz)], 0.02)
                    with c.at(move(x + r + 0.14, y, zz), turn("y", 90)):
                        hoop(c, 0.13, 0.022, 0.03, "hazard", 20)
                        c.struts([(-0.12, 0, -0.01), (0, -0.12, -0.01)], [(0.12, 0, -0.01), (0, 0.12, -0.01)], 0.010, "hazard")
        for i, y in enumerate((2.12, 1.86)):                  # trays with cables on the other side
            if nest:
                y, x = 2.32 - 0.12 * i, 1.75
            else:
                x = 1.86
            c.box((x, y, m), (0.34, 0.03, S), "truss")
            for q in np.linspace(-0.13, 0.13, 7):
                c.struts([(x + q, y + 0.04 + g.uniform(0, 0.03), z)], [(x + q, y + 0.04 + g.uniform(0, 0.03), z + S)], g.uniform(0.012, 0.024), str(g.choice(["dark", "dark", "accent", "pipe", "hazard"])))
        if not nest:                                          # boxes with dials, grilles, notices
            zz = z + 0.35
            while zz < z + S - 0.7:
                w, h = g.uniform(0.4, 0.95), g.uniform(0.45, 1.1)
                y = g.uniform(0.55, 1.15)
                if g.random() < 0.72:
                    c.box((1.98, y, zz + w / 2), (g.uniform(0.18, 0.4), h, w), {"-x": "dark", "": str(g.choice(["plate", "accent", "plate"]))}, bevel=0.02)
                    x = 1.76
                    k = g.random()
                    if k < 0.35:
                        rooms.screen(c, (x, y + 0.1, zz + w / 2), w * 0.7, w * 0.27, 0, 90, int(g.integers(4, 12)))
                    elif k < 0.55:
                        rooms.screen(c, (x, y + 0.05, zz + w / 2), w * 0.55, w * 0.55, 0, 90, int(g.integers(6)), "solar")
                    for j in range(int(g.integers(0, 4))):
                        c.lamp((x, y - 0.3 * h, zz + 0.1 + 0.09 * j), 0.035, str(g.choice(["green", "amber", "red", "green"])))
                    c.struts([(1.96, y + h / 2, zz + w * 0.4)], [(1.96, 1.86, zz + w * 0.4)], 0.018, "dark")
                zz += w + g.uniform(0.15, 0.9)
        if int(round((z + SEG / 2) / S)) % 2 == 0 and not shaft:      # a lamp in its cage
            c.box((-0.25, H - 0.09, m), (0.30, 0.10, 1.3), "truss", bevel=0.02), c.box((-0.25, H - 0.16, m), (0.20, 0.06, 1.15), {"y": "light", "x": "light", "": "dark"}, fit=1)
            for q in np.linspace(-0.5, 0.5, 5):
                p = [(-0.41, H - 0.10, m + q), (-0.38, H - 0.26, m + q), (-0.12, H - 0.26, m + q), (-0.09, H - 0.10, m + q)]
                c.struts(p[:-1], p[1:], 0.008)
        if g.random() < 0.7 and not shaft:                    # cables somebody has hung across
            x0, x1 = g.uniform(-1.4, 0), g.uniform(0, 1.4)
            sag(c, (x0, H - 0.05, z + g.uniform(0, 1)), (x1, H - 0.05, z + g.uniform(2, 4)), g.uniform(0.12, 0.5), g.uniform(0.010, 0.02), str(g.choice(["dark", "hazard", "pipe"])))
    for z in (-14, -37.8, 7.4, 34.8):                         # where it leaks: a flange with a clamp (the scene lets the steam out)
        c.tube((-1.82, 0.98, z - 0.10), (-1.82, 0.98, z + 0.10), 0.29, "hazard", 14, caps="dark")
    # a recess where somebody lives
    z = -18.0
    c.box((3.1, -0.05, z), (2.0, 0.1, 7.8), {"+y": "plate", "": "dark"}), c.box((4.2, 1.1, z), (0.2, 2.6, 8), {"-x": "plate", "": "dark"}), c.box((3.1, 2.4, z), (2.2, 0.2, 8), {"-y": "dark", "": "plate"})
    for s in (-1, 1):
        c.box((3.1, 1.1, z + s * 4.0), (2.2, 2.6, 0.2), {"z": "dark", "": "plate"})
    c.box((3.4, 0.12, z + 1.6), (1.2, 0.20, 2.3), "accent", bevel=0.07)
    with c.at(move(3.45, 0.24, z + 1.3), UP):
        rooms.wrap(c, [(0, 0.02, 0.02), (0.01, 0.52, 0.80), (0.10, 0.55, 0.84), (0.17, 0.40, 0.66), (0.18, 0.02, 0.02)], 3, 14)
    crouched(c, 3.15, 0.02, z - 0.6, -84, 1)
    for k, (x, y, w, h, q) in enumerate(((3.75, 0.24, 0.6, 0.5, "can"), (3.8, 0.70, 0.5, 0.4, "plate"), (3.7, 0.22, 0.7, 0.45, "accent"), (3.9, 0.62, 0.4, 0.36, "dark"))):
        c.box((x, y, z - 2.6 + 0.75 * (k // 2)), (w, h, 0.62), q if q != "can" else "plate", bevel=0.03)
    c.box((3.95, 1.25, z - 0.6), (0.34, 0.03, 2.4), "truss"), c.box((3.95, 1.62, z + 1.6), (0.34, 0.03, 2.0), "truss")
    for i in range(16):
        c.tube((3.92, 1.27 if i < 9 else 1.64, z - 1.6 + 0.25 * i + (0.0 if i < 9 else 0.2)), (3.92, (1.27 if i < 9 else 1.64) + g.uniform(0.09, 0.26), z - 1.6 + 0.25 * i + (0.0 if i < 9 else 0.2)), g.uniform(0.03, 0.07), str(g.choice(["pipe", "accent", "hazard", "plate"])), 9, caps="dark")
    t = np.linspace(0, 1, 15)
    for i, q in enumerate(t):                                 # its string of lamps
        c.lamp((2.22 + 1.7 * q, 2.18 - 0.75 * q * (1 - q), z - 3.6 + 7.2 * q), 0.055, "warm")
    sag(c, (2.22, 2.20, z - 3.6), (3.92, 2.20, z + 3.6), 0.19, 0.006)
    for s in (-1, 1):                                         # the curtain, drawn aside
        x = np.linspace(0, 0.8, 9)
        p = np.stack([2.12 + 0.05 * np.cos(9 * x * np.pi), 0 * x + 2.3, z + s * (3.9 - x)], 1)
        for a, b in zip(p[:-1], p[1:]):
            lo = np.array([0, -2.25, 0])
            q = (a + lo, b + lo, b, a)
            c.face(*q, "accent"), c.face(*q[::-1], "accent")
    rooms.screen(c, (4.08, 1.0, z + 3.0), 0.5, 0.42, 0, 90, 2, "solar")
    with c.at(move(-0.92, 0, 31.0), turn("y", 160)):          # one who mends
        rooms.standing(c, 4), c.lamp((0.14, 1.62, 0.12), 0.05, "white")
    c.box((-1.0, 0.16, 32.1), (0.3, 0.3, 0.5), "accent", bevel=0.03)
    for z in (-SEG / 2, 0.0):                                 # the bulkheads: frames one has to duck through
        for s in (-1, 1):
            c.box((s * 1.62, 1.2, z), (0.95, 4.2, 0.36), {"z": "plate", "": "hazard"}, bevel=0.05)
        c.box((0, 2.78, z), (2.4, 0.95, 0.36), {"z": "plate", "": "hazard"}, bevel=0.05)
        c.box((0, 2.36, z - 0.20), (1.0, 0.16, 0.06), {"-z": "light", "": "dark"}, fit=2), c.box((0, 2.36, z + 0.20), (1.0, 0.16, 0.06), {"+z": "light", "": "dark"}, fit=2)
    with c.at(move(-2.0, 1.05, 26.0), turn("y", 90)):         # a door that leads out among people
        c.box((0, 0, 0.02), (1.1, 2.0, 0.12), {"+z": "dock", "": "hazard"}, fit=0, bevel=0.05), c.box((0, 1.15, 0.06), (0.8, 0.12, 0.08), {"+z": "light", "": "dark"}, fit=3)


def grate():
    """A steel grating one sees black through."""
    c = atlas.Canvas(1536, 512, (0.012, 0.013, 0.015), 0.6, 0.6)
    for y in range(0, 512, 16):
        c.rect(0, y, 1536, 4, col=atlas.rgb("6a6c6c"), z=4, rough=0.45, metal=0.8)
    for x in range(0, 1536, 48):
        c.rect(x, 0, 5, 512, col=atlas.rgb("7a7b78"), z=6, rough=0.4, metal=0.8)
    return c


def under(out, spec, rng):
    """Displays (rooms.boards), people's cloth, a grating for the floor."""
    rooms.boards(out, spec, rng)
    out["name"] = grate()
    atlas.wear(out["name"], rng, 1.8)
    rooms.cloths(out, dict(spec, clothes=("8a4a22", "4a4f45", "3a3f48", "7a6a52", "a87a2a", "2f3a3a", "c99a7a", "7a5240", "1d1712")), rng)


# ---- the bar at the dock ------------------------------------------------------------------------------------------------
BAR = 26.0
NEON = ((-3.30, 2.70, 0.0, 90, 2.9, 0), (3.30, 2.45, -5.6, -90, 1.9, 2), (3.30, 2.45, 0.4, -90, 1.7, 9), (3.30, 2.45, 5.6, -90, 1.9, 11), (0.0, 2.62, -10.80, 0, 2.2, 1))    # x, y, z, yaw, width, picture: the scene lights the room with them
FANS = ((0.5, 2.86, -4.2), (0.5, 2.86, 4.2))


def bar_room(c):
    """A bar in a slot between two docks: one long counter, five boxes, signs, smoke, a door on the cold light of the dock."""
    g = c.rng
    c.frame = (np.zeros(3), BAR)
    c.cell = 0.5
    c.inside = None
    X, Z, H = 3.6, 11.0, 3.3
    c.box((0, -0.1, 1.5), (2 * X, 0.2, 2 * Z + 3), {"+y": "name", "": "dark"})
    c.box((0, H + 0.1, 0), (2 * X, 0.2, 2 * Z), {"-y": "dark", "": "plate"})
    for s in (-1, 1):
        c.box((s * (X + 0.1), H / 2, 0), (0.2, H, 2 * Z), {"x": "plate", "": "dark"})
        c.box((s * (X - 0.02), 0.5, 0), (0.06, 1.0, 2 * Z), "dark"), c.box((s * (X - 0.04), 1.04, 0), (0.10, 0.07, 2 * Z), "accent")
        for z in np.arange(-Z, Z + 0.1, 2.75):
            c.box((s * (X - 0.10), H / 2, z), (0.22, H, 0.20), "truss", bevel=0.03)
            if s < 0:
                c.box((0, H - 0.12, z), (2 * X, 0.22, 0.14), "truss")
    c.box((0, H / 2, -Z - 0.1), (2 * X, H, 0.2), {"+z": "plate", "": "dark"})
    # the wall to the dock: a wide door, open, and behind it cold light, cans, somebody passing
    for s in (-1, 1):
        c.box((s * 2.45, H / 2, Z + 0.1), (2.3, H, 0.25), {"z": "plate", "": "hazard"}), c.box((s * 1.36, 1.25, Z + 0.02), (0.14, 2.5, 0.42), "hazard")
    c.box((0, 2.95, Z + 0.1), (2.7, 0.9, 0.25), {"z": "plate", "": "hazard"}), c.box((0, 2.44, Z - 0.05), (1.6, 0.10, 0.10), {"-z": "light", "": "dark"}, fit=3)
    c.box((0, -0.1, Z + 8), (16, 0.2, 12), {"+y": "name", "": "dark"}), c.box((0, 4, Z + 14), (16, 8, 0.3), {"-z": "deck", "": "dark"})
    for x, y, z in ((-3.6, 1.3, 7), (-3.6, 3.9, 7), (3.4, 1.3, 9), (0.6, 1.3, 11.5), (3.4, 3.9, 9)):
        c.box((x, y, Z + z), (2.6, 2.5, 2.6), "plate", bevel=0.06)
    for x, z, w in ((-0.7, 2.2, 200), (0.5, 3.6, 30), (1.3, 5.2, 140), (-1.4, 6.0, 90)):
        with c.at(move(x, 0, Z + z), turn("y", w)):
            rooms.standing(c)
    # the counter
    c.box((-1.62, 0.54, 0), (0.55, 1.08, 13.0), {"+x": "accent", "": "dark"}, bevel=0.02), c.box((-1.52, 1.11, 0), (0.86, 0.06, 13.3), "dark", bevel=0.02)
    c.box((-1.10, 1.055, 0), (0.03, 0.03, 13.0), {"x": "light", "-y": "light", "": "dark"}, fit=5)
    for z in np.arange(-6.4, 6.5, 1.0):
        c.box((-1.33, 0.52, z), (0.05, 1.0, 0.08), "truss")
    c.tube((-1.08, 0.20, -6.5), (-1.08, 0.20, 6.5), 0.03, "pipe", 10)
    for z in (-3.6, 0.2, 3.9):                                # taps
        c.tube((-1.72, 1.13, z), (-1.72, 1.52, z), 0.035, "pipe", 12), c.tube((-1.72, 1.50, z - 0.26), (-1.72, 1.50, z + 0.26), 0.045, "pipe", 12, caps="pipe")
        for q in (-0.18, 0.0, 0.18):
            c.struts([(-1.72, 1.50, z + q)], [(-1.60, 1.42, z + q)], 0.014, "pipe"), c.box((-1.72, 1.62, z + q), (0.05, 0.18, 0.05), "accent", bevel=0.015)
    # the back of the bar: cupboards, three shelves with a strip of light under each, bottles
    c.box((-3.30, 0.48, 0), (0.55, 0.96, 12.6), {"+x": "plate", "": "dark"}), c.box((-3.28, 0.98, 0), (0.62, 0.05, 12.8), "dark"), c.box((-3.53, 1.75, 0), (0.05, 1.5, 12.4), "dark")
    for y in (1.32, 1.76, 2.20):
        c.box((-3.36, y, 0), (0.30, 0.03, 12.4), "truss"), c.box((-3.44, y + 0.025, 0), (0.05, 0.02, 12.2), {"+y": "light", "+x": "light", "": "dark"}, fit=1)
        z = -6.1
        while z < 6.1:
            if g.random() < 0.88:
                r, h, x = g.uniform(0.030, 0.050), g.uniform(0.17, 0.27), -3.33 + g.uniform(-0.03, 0.06)
                c.tube((x, y + 0.016, z), (x, y + h, z), r, "glow", 10), c.tube((x, y + h, z), (x, y + h + 0.03, z), r, "glow", 10, r1=0.013), c.tube((x, y + h + 0.03, z), (x, y + h + 0.10, z), 0.013, str(g.choice(["accent", "dark", "pipe"])), 8, caps="dark")
            z += g.uniform(0.085, 0.13)
    for z in np.arange(-5.8, 6.0, 1.16):                      # stools and those who sit on them
        c.tube((-0.62, 0, z), (-0.62, 0.74, z), 0.035, "pipe", 10), c.tube((-0.62, 0.0, z), (-0.62, 0.03, z), 0.20, "truss", 18, caps="truss"), c.tube((-0.62, 0.72, z), (-0.62, 0.79, z), 0.19, "accent", 18, caps="accent")
        if g.random() < 0.72:
            rooms.seated(c, -0.62, 0.20, z, -90 + g.uniform(-22, 22), int(g.integers(6)), back=False)
        for _ in range(int(g.integers(0, 3))):
            x, q = -1.30 + g.uniform(-0.08, 0.08), z + g.uniform(-0.3, 0.3)
            c.tube((x, 1.14, q), (x, 1.27, q), 0.030, "glow", 10, r1=0.036)
    for z, w in ((-1.6, 80), (3.1, 110)):
        with c.at(move(-2.55, 0, z), turn("y", w)):
            rooms.standing(c, 4)
    # five boxes along the other wall
    for i, z in enumerate(np.linspace(-8.0, 8.0, 5)):
        for s in (-1, 1):
            c.box((2.62, 0.23, z + s * 0.98), (1.75, 0.46, 0.55), "accent", bevel=0.05), c.box((2.62, 0.72, z + s * 1.33), (1.78, 1.36, 0.13), {"y": "truss", "": "accent"}, bevel=0.03)
        c.box((2.72, 0.73, z), (1.5, 0.05, 0.78), "dark", bevel=0.015), c.box((2.72, 0.36, z), (0.10, 0.72, 0.10), "pipe")
        c.struts([(2.72, H, z)], [(2.72, 2.02, z)], 0.010, "dark")
        with c.at(move(2.72, 0, z), UP):
            c.lathe([(1.86, 0.24), (2.02, 0.05)], 24, "accent"), c.lathe([(2.02, 0.045), (1.86, 0.235)][::-1], 24, "plate", swap=False)
        c.lamp((2.72, 1.90, z), 0.11, "warm")
        for s in (-1, 1):
            for x in (2.25, 2.95):
                if g.random() < (0.35 if i == 2 else 0.68):
                    rooms.seated(c, x + g.uniform(-0.08, 0.08), -0.08, z + s * 0.92, 90 + 90 * s + g.uniform(-16, 16), int(g.integers(6)), back=False)
        for _ in range(int(g.integers(2, 6))):
            x, q = g.uniform(2.1, 3.3), z + g.uniform(-0.28, 0.28)
            c.tube((x, 0.76, q), (x, 0.89, q), 0.034, "glow", 10)
    for x, y, z, yaw, w, k in NEON:                           # the signs
        with c.at(move(x, y, z), turn("y", yaw)):
            c.box((0, 0, -0.03), (w + 0.05, w * 0.375 + 0.05, 0.06), "dark"), c.face((-w / 2, -w * 0.1875, 0.02), (w / 2, -w * 0.1875, 0.02), (w / 2, w * 0.1875, 0.02), (-w / 2, w * 0.1875, 0.02), "vane", fit=k)
    for s in (-1, 1):                                         # the board with the ships, both sides of the door
        with c.at(move(s * 2.45, 1.95, Z - 0.05), turn("y", 180)):
            c.box((0, 0, -0.03), (1.75, 0.92, 0.06), "truss", bevel=0.02), c.face((-0.82, -0.41, 0.02), (0.82, -0.41, 0.02), (0.82, 0.41, 0.02), (-0.82, 0.41, 0.02), "rad", fit=1 if s > 0 else 2)
    with c.at(move(2.3, 0, -10.2), turn("y", -30)):           # a box that plays
        c.box((0, 0.75, 0), (0.95, 1.5, 0.55), {"+z": "solar", "": "accent"}, fit=1, bevel=0.08), c.box((0, 1.56, 0.05), (0.8, 0.06, 0.4), "light", fit=2)
    for x, r, q in ((-2.6, 0.13, "pipe"), (-2.25, 0.08, "accent"), (2.0, 0.17, "plate"), (3.3, 0.10, "pipe"), (-0.6, 0.05, "pipe")):
        c.tube((x, H - 0.34, -Z), (x, H - 0.34, Z), r, q, 14)
    for x, y, z in FANS:                                      # the fans' stems; their blades turn in the scene
        c.struts([(x, H, z)], [(x, y - 0.02, z)], 0.02, "pipe")
        with c.at(move(x, y, z)):
            c.tube((0, -0.07, 0), (0, 0.05, 0), 0.10, "pipe", 16, caps="pipe")
            for w in around(4):
                with c.at(turn("y", w), turn("x", 9)):
                    c.box((0.62, 0, 0), (1.05, 0.012, 0.19), "accent"), c.box((0.13, 0, 0), (0.14, 0.02, 0.05), "pipe")
    for x, z, w in ((1.30, -5.0, 40), (1.52, -4.3, 220), (0.8, 7.6, 170), (0.2, 9.3, 10)):
        with c.at(move(x, 0, z), turn("y", w)):
            rooms.standing(c)
    for _ in range(9):                                        # cables under the ceiling
        z = g.uniform(-10, 8)
        sag(c, (g.uniform(-3, 3), H - 0.02, z), (g.uniform(-3, 3), H - 0.02, z + g.uniform(1, 3)), g.uniform(0.05, 0.25), 0.012)


def tavern(out, spec, rng):
    """Signs, ships' boards and a shelf (interiors.pictures), worn tiles, plain glass, people's cloth."""
    interiors.pictures(out, dict(spec, floor="3c3a38"), rng, "promenade")
    c = atlas.Canvas(1536, 512, atlas.rgb("34302c"), 0.34, 0.0)
    for y in range(0, 512, 32):
        for x in range(0, 1536, 32):
            c.rect(x, y, 32, 32, col=atlas.rgb("4a443c" if (x // 32 + y // 32) % 2 else "231f1d") * rng.uniform(0.75, 1.2)), c.frame(x, y, 32, 32, 1, mul=0.4, dz=-1)
    atlas.wear(c, rng, 2.2)
    out["name"] = c
    g = atlas.Canvas(384, 384, (0.9, 0.9, 0.9), 0.12, 0.0)
    g.e[:] = 1.0
    out["glow"] = g
    rooms.cloths(out, dict(spec, clothes=("4a4238", "6a2a22", "2a3a4a", "7a7468", "26282c", "3f5246", "c99a7a", "7a5240", "17120e")), rng)


# ---- the hall of those who sleep -----------------------------------------------------------------------------------------
LONG = 128.0
STOREY = 3.0


def sleeper_hall(c):
    """The hold of a ship that will be under way for a long time: people in cans of glass and cold, four storeys of them on
    both sides of an aisle, walks before them, and one who has the watch."""
    g = c.rng
    c.frame = (np.zeros(3), LONG)
    c.cell = 1.2
    c.inside = None
    Z, H = LONG / 2 - 2, 4 * STOREY + 1.2
    c.box((0, -0.1, 0), (6.8, 0.2, 2 * Z), {"+y": "name", "": "dark"}), c.box((0, H + 0.1, 0), (14, 0.2, 2 * Z), {"-y": "dark", "": "plate"})
    c.greeble((-3.2, H, Z), (0, 0, -2 * Z), (6.4, 0, 0), 150, 0.5, lo=0.02, hi=0.09, pipes=9)
    for s in (-1, 1):
        c.box((s * 7.0, H / 2, 0), (0.3, H, 2 * Z), {"x": "dark", "": "plate"})
        for y in range(4):
            c.box((s * 4.9, STOREY * y - 0.05, 0), (4.2, 0.10, 2 * Z), {"+y": "dark", "-y": "plate", "": "accent"})
            if y:
                c.box((s * 2.96, STOREY * y - 0.10, 0), (0.06, 0.24, 2 * Z), "accent")
                z = np.arange(-Z + 0.5, Z, 1.5)
                c.struts(np.c_[0 * z + s * 2.98, 0 * z + STOREY * y, z], np.c_[0 * z + s * 2.98, 0 * z + STOREY * y + 1.05, z], 0.022)
                for h in (0.55, 1.05):
                    c.struts([(s * 2.98, STOREY * y + h, -Z)], [(s * 2.98, STOREY * y + h, Z)], 0.024, "truss")
        for q, r in ((6.6, 0.16), (6.2, 0.10)):
            for y in range(4):
                c.tube((s * q, STOREY * y + 2.72, -Z), (s * q, STOREY * y + 2.72, Z), r, "pipe", 10)
    n = 0
    for iz, z in enumerate(np.arange(-Z + 1.0, Z, 1.5)):
        for s in (-1, 1):
            if iz % 8 == 0:                                   # an upright, and by it the works that keep them cold
                c.box((s * 3.25, H / 2, z), (0.34, H, 0.46), "accent", bevel=0.05)
                for y in range(4):
                    with c.at(move(s * 4.4, STOREY * y, z)):
                        c.box((s * 0.5, 1.3, 0), (1.5, 2.5, 1.1), {"-x" if s > 0 else "+x": "dark", "": "plate"}, bevel=0.06)
                        for q in (-0.32, 0.0, 0.32):
                            c.tube((-s * 0.33, 0.2, q), (-s * 0.33, 2.4, q), 0.10, "pipe", 10, caps="dark")
                        c.lamp((-s * 0.48, 1.75, 0.0), 0.10, "blue")
                continue
            for y in range(4):
                n += 1
                out = g.random() < 0.03                       # one that stands open and empty
                with c.at(move(s * 3.92, STOREY * y + 0.06, z), turn("y", -90 * s), turn("x", -9)):
                    c.loft([(-0.95, slab(1.02, 2.10, 0.30) + (0, 1.22)), (-0.55, slab(1.22, 2.34, 0.34) + (0, 1.22)), (-0.06, slab(1.22, 2.34, 0.34) + (0, 1.22)), (0.02, slab(1.06, 2.18, 0.28) + (0, 1.22))], ["plate", "plate", "accent"], caps=("dark", "dark"))
                    if not out:
                        c.face((-0.43, 0.30, 0.035), (0.43, 0.30, 0.035), (0.43, 2.18, 0.035), (-0.43, 2.18, 0.035), "solar", fit=int(g.integers(6)))
                    c.box((0, 0.10, 0.05), (0.70, 0.16, 0.05), {"+z": "vane", "": "truss"}, fit=int(g.integers(4, 12)))
                    c.lamp((0.46, 2.27, 0.02), 0.07, "red" if out else "amber" if g.random() < 0.06 else "green")
                    if y == 0 or g.random() < 0.4:
                        sag(c, (0.3, 2.2, -0.5), (0.5, 2.62, -1.9), 0.12, 0.035, "pipe", 6)
    for z in np.arange(-Z + 6, Z, 12.0):                      # the aisle's lamps, far apart
        c.box((0, H - 1.0, z), (0.5, 0.14, 3.4), {"-y": "light", "": "dark"}, fit=5), c.struts([(-0.2, H, z), (0.2, H, z)], [(-0.2, H - 0.95, z), (0.2, H - 0.95, z)], 0.02)
        for s in (-1, 1):
            c.box((s * 3.1, 0.03, z), (0.10, 0.05, 2.4), {"+y": "light", "": "dark"}, fit=1)
    c.box((0, H - 0.42, 20), (5.6, 0.5, 1.0), "accent", bevel=0.06)      # the crane, one of them on its hook
    c.struts([(-0.5, H - 0.7, 20), (0.5, H - 0.7, 20)], [(-0.5, 9.0, 20), (0.5, 9.0, 20)], 0.025, "dark")
    with c.at(move(0, 6.6, 20.4), turn("y", 180), turn("x", -8)):
        c.loft([(-0.95, slab(1.02, 2.10, 0.30) + (0, 1.22)), (-0.55, slab(1.22, 2.34, 0.34) + (0, 1.22)), (-0.06, slab(1.22, 2.34, 0.34) + (0, 1.22)), (0.02, slab(1.06, 2.18, 0.28) + (0, 1.22))], ["plate", "plate", "accent"])
        c.face((-0.43, 0.30, 0.035), (0.43, 0.30, 0.035), (0.43, 2.18, 0.035), (-0.43, 2.18, 0.035), "solar", fit=3)
    for s in (-1, 1):                                         # the ends: a great door
        with c.at(move(0, 0, s * (Z + 0.1)), turn("y", 90 + 90 * s)):
            c.box((0, H / 2, -0.2), (14, H, 0.3), {"+z": "plate", "": "dark"}), c.box((0, 2.6, 0.02), (5.4, 5.2, 0.3), {"+z": "dock", "": "hazard"}, fit=2, bevel=0.08)
            c.lamp((-2.2, 5.7, 0.2), 0.22, "amber"), c.lamp((2.2, 5.7, 0.2), 0.22, "amber")
    with c.at(move(-1.3, 0, -12.0), turn("y", 160)):          # the watch, with a trolley
        rooms.standing(c, 0), c.lamp((0.30, 0.95, 0.25), 0.09, "white")
    with c.at(move(-2.2, 0, -11.2), turn("y", 10)):
        c.box((0, 0.55, 0), (0.6, 0.5, 1.0), "plate", bevel=0.04), c.box((0, 0.86, 0), (0.5, 0.02, 0.5), "vane", fit=6)
        for x in (-0.24, 0.24):
            for q in (-0.4, 0.4):
                c.struts([(x, 0.05, q)], [(x, 0.32, q)], 0.02)


def frosted(out, spec, rng):
    """What one sees through the glass: somebody asleep in a suit, behind rime -- six of them; a clean floor; displays."""
    rooms.boards(out, spec, rng)
    c = atlas.Canvas(768, 512, (0, 0, 0), 0.14, 0.0)
    y, x = np.mgrid[0:256, 0:256]
    Y = (y / 255.0) * 1.88                                    # metres down from the glass's top
    for i in range(6):
        X = (x / 255.0 - 0.5) * 0.86 + 0.012 * rng.normal()
        k = rng.uniform(0.94, 1.03)
        soft = lambda d, w: np.clip(0.5 - d / w, 0, 1)
        lean = rng.uniform(-0.03, 0.03)
        head = np.hypot((X - lean) / 0.092, (Y - 0.27 * k) / 0.125) - 1
        hair = np.hypot((X - lean) / 0.105, (Y - 0.22 * k) / 0.125) - 1
        half = np.interp(Y / k, [0.42, 0.47, 0.55, 0.85, 1.0, 1.4, 1.80, 1.84], [0.06, 0.17, 0.225, 0.19, 0.18, 0.15, 0.10, 0.02])
        trunk = np.where((Y > 0.42 * k) & (Y < 1.84 * k), np.abs(X) - half, 0.2)
        arms = np.minimum(np.hypot((X + 0.05) / 0.17, (Y - 0.92 * k + 0.28 * (X + 0.05)) / 0.045) - 1, np.hypot((X - 0.06) / 0.16, (Y - 0.95 * k - 0.28 * (X - 0.06)) / 0.045) - 1)
        light = np.clip(1.05 - 0.42 * Y, 0.2, 1)[..., None]
        col = np.array([0.42, 0.66, 0.80]) * light * (0.62 + 0.3 * np.exp(-((np.abs(X) - 0.36) / 0.09) ** 2))[..., None]
        suit = atlas.rgb(("8a97a0", "a09a8c", "6f8794", "93877a", "7f8f88", "8a8794")[i])
        put = lambda a, m, q: a * (1 - m[..., None]) + np.asarray(q) * m[..., None]
        shade = (0.55 + 0.45 * np.clip(1 - np.abs(X) / np.maximum(half, 0.05), 0, 1))[..., None]
        col = put(col, soft(trunk, 0.05), suit * light * shade * 0.75)
        col = put(col, 0.30 * soft(arms, 0.9), suit * light * 0.95)
        col = put(col, soft(hair, 0.35), np.array([0.13, 0.11, 0.11]) * light)
        col = put(col, soft(head, 0.40) * (Y > 0.17 * k), atlas.rgb(("b99a8a", "8a6a58", "c4a898", "6f5344", "b08a72", "a58a7c")[i]) * light * 0.80)
        frost = atlas.noise(rng, 256, 256, 90, 5)
        edge = np.minimum(np.minimum(x, 255 - x) * 0.86 / 255, np.minimum(y, 255 - y) * 1.88 / 255)
        rime = np.clip(1.25 * np.exp(-edge / 0.10) + 1.5 * (frost - 0.42), 0.12, 0.92)
        col = put(col, rime, np.array([0.74, 0.90, 1.0]) * light * (0.55 + 0.6 * frost)[..., None])
        u, v = (i % 3) * 256, (i // 3) * 256
        c.a[v:v + 256, u:u + 256] = np.clip(col, 0, 1)
        c.e[v:v + 256, u:u + 256] = 0.75
        c.z[v:v + 256, u:u + 256] = 5 * frost * rime
    out["solar"] = c
    f, _ = atlas.plating(rng, 1536, 512, atlas.rgb("4a5057"), [atlas.rgb("ffffff")], lo=96, patch=0.05, detail=0.1, win=0.0)
    for y0 in (40, 464):
        f.rect(0, y0, 1536, 6, col=atlas.rgb("9fb6c2"))
    atlas.wear(f, rng, 0.8)
    out["name"] = f


# ---- the dock that has been shut -------------------------------------------------------------------------------------------
SHUT = 136.0
HEATERS = ((-5.6, -34), (6.4, -27), (-10.5, -14), (5.5, -9), (12.5, 3), (-5.0, 8), (6.0, 21), (-11.5, 27), (-5.0, 40), (10.5, 41))    # x, z; the scene has them in a table, x mirrored
WANTED = (("SECTION 9 SEALED", "ff3b28"), ("WAIT FOR NOTICE", "ffb03a"), ("WATER", "6ad0ff"), ("MEDICAL", "7dff9a"), ("NO EXIT", "ff3b28"), ("REGISTER HERE", "ffb03a"),
          ("LOOKING FOR", "e8f0ff"), ("BERTH 91", "e8f0ff"), ("BERTH 92", "e8f0ff"), ("AIR 3 DAYS", "ff8a2a"), ("QUIET HOURS", "8fa8ff"), ("STAY WITH KIN", "ffe2a0"))


def signs(table):
    """Twelve signs in the cells of the vanes."""
    c = atlas.Canvas(768, 384, (0.03, 0.03, 0.035), 0.4, 0.2)
    for i, (t, col) in enumerate(table):
        x, y = (i % 3) * 256, (i // 3) * 96
        px = 52
        while atlas.font(px).getlength(t) > 222:
            px -= 2
        c.frame(x + 8, y + 8, 240, 80, 4, col=atlas.rgb(col), emis=1.0)
        c.mask(atlas.text_mask(768, 384, [(t, x + 128, y + 48, px, "mm")]), atlas.rgb(col), emis=1.0)
    return c


def sealed_dock(c):
    """A dock whose section doors have been shut: some hundreds of people from the ships and the berths, with what they
    carried, round the heaters; blankets on ropes for walls, a queue at the water, a wall with notes to those they look for."""
    g = c.rng
    c.frame = (np.zeros(3), SHUT)
    c.cell = 2.0
    c.inside = None
    X, Z, H = 18.0, 62.0, 14.5
    c.box((0, -0.1, 0), (2 * X, 0.2, 2 * Z), {"+y": "name", "": "dark"}), c.box((0, H + 0.1, 0), (2 * X, 0.2, 2 * Z), {"-y": "dark", "": "plate"})
    for s in (-1, 1):
        c.box((s * (X + 0.2), H / 2, 0), (0.4, H, 2 * Z), {"x": "plate", "": "dark"})
        for i, z in enumerate(np.arange(-Z + 4, Z, 12.0)):
            c.box((s * (X - 0.6), H / 2, z), (1.2, H, 1.4), "truss", bevel=0.1)
            c.box((s * (X - 1.25), 4.6, z), (0.10, 0.34, 1.0), {"x": "light", "": "dark"}, fit=2)
            if i % 2 == 0:
                c.box((s * (X - 0.5), 4.0, z + 6), (1.2, 8.0, 10.2), {"-x" if s > 0 else "+x": "dock", "": "hazard"}, fit=(1, 3, 0, 2, 1, 3)[i % 6])
            else:
                c.box((s * (X - 0.4), 10.2, z + 6), (1.2, 4.6, 10.4), {"-x" if s > 0 else "+x": "deck", "": "plate"})
                c.greeble((s * (X - 0.02), 1.0, z + (10.4 if s > 0 else 1.6)), (0, 0, -8.8 * s), (0, 7.0, 0), 40, 1.2, pipes=5)
    for i, z in enumerate(np.arange(-Z + 4, Z, 12.0)):
        c.truss((-X, H - 1.8, z), (X, H - 1.8, z), 2.2, r=0.12, bays=20)
        for x in (-15, -5, 5, 15):
            c.box((x, H - 3.2, z), (3.4, 0.4, 1.4), {"-y": "light" if (i * 3 + int(x)) % 7 == 0 else "dark", "": "dark"}, fit=0)
    for x, r in ((-15.6, 0.6), (-13.8, 0.35), (13.6, 0.7), (15.9, 0.45)):
        c.tube((x, H - 4.2, -Z), (x, H - 4.2, Z), r, "pipe", 14)
    # the section door at the far end, shut, and what has been put over it; the other end full of cans
    c.box((0, H / 2, Z + 0.3), (2 * X, H, 0.6), {"-z": "plate", "": "dark"})
    for s in (-1, 1):
        c.box((s * 7.0, 5.2, Z - 0.5), (13.7, 10.4, 1.2), {"-z": "dock", "": "hazard"}, fit=1 if s > 0 else 0, bevel=0.15), c.box((s * 14.9, 6.0, Z - 0.9), (2.2, 12.0, 2.2), {"-z": "hazard", "x": "hazard", "": "plate"}, bevel=0.2)
        c.lamp((s * 14.9, 9.6, Z - 2.2), 0.9, "red"), c.lamp((s * 14.9, 5.0, Z - 2.2), 0.6, "red")
    c.box((0, 11.2, Z - 0.9), (32, 1.8, 2.2), {"-z": "hazard", "": "plate"}, bevel=0.2)
    board = lambda x, y, z, yaw, w, k: rooms.screen(c, (x, y, z), w, w * 0.375, 0, yaw, k)
    board(0, 9.6, Z - 2.4, 0, 9.0, 0), board(-8.2, 5.2, Z - 1.4, 0, 5.0, 1), board(8.2, 5.2, Z - 1.4, 0, 5.0, 9)
    board(X - 1.4, 6.6, -22, 90, 4.4, 2), board(-X + 1.4, 6.6, 2, -90, 4.4, 3), board(X - 1.4, 6.6, 26, 90, 4.4, 5), board(-X + 1.4, 5.8, 26, -90, 5.0, 6), board(-X + 1.4, 6.6, -30, -90, 4.4, 11)
    for i in range(4):                                        # the wall of notes
        with c.at(move(-X + 1.3, 2.6, 19.5 + 3.9 * i), turn("y", 90)):
            c.box((0, 0, -0.1), (3.8, 2.6, 0.12), "truss"), c.face((-1.8, -1.2, 0), (1.8, -1.2, 0), (1.8, 1.2, 0), (-1.8, 1.2, 0), "rad", fit=i)
    c.box((0, H / 2, -Z - 0.3), (2 * X, H, 0.6), {"+z": "plate", "": "dark"})
    for x in np.arange(-15.6, 16, 3.9):
        for k in range(2):
            for q in range(int(g.integers(1, 5 - k))):
                c.box((x, 1.55 + 3.1 * q, -Z + 4 + 7.2 * k), (3.0, 3.0, 6.8), "plate" if g.random() < 0.25 else "deck" if g.random() < 0.2 else "accent", bevel=0.10)
    c.box((-15.0, 2.2, -22), (3.0, 4.4, 9), {"x": "plate", "": "accent"}, bevel=0.2)
    with c.at(move(15.0, 0, -22), UP):                        # the water
        c.lathe([(0.4, 2.0), (4.8, 2.0), (5.5, 1.2), (5.6, 0.05)], 28, ["plate", "accent", "dark"])
    for z in (-23.2, -22.0, -20.8):
        c.struts([(13.1, 1.1, z)], [(12.7, 1.0, z)], 0.05, "pipe")
    for i in range(15):                                       # those who wait for it
        x, z = 12.0 - 0.85 * min(i, 9) - 0.1 * max(i - 9, 0), -22 + 1.05 * max(i - 9, 0) + g.uniform(-.2, .2)
        with c.at(move(x, 0, z), turn("y", 90 + g.uniform(-30, 30) + (40 if i > 9 else 0))):
            rooms.standing(c)
        if g.random() < 0.6:
            c.tube((x - 0.3, 0.0, z + 0.4), (x - 0.3, 0.36, z + 0.4), 0.14, "pipe", 12, caps="dark")
    # heaters, and people round them
    for i, (x, z) in enumerate(HEATERS):
        with c.at(move(x, 0, z)):
            with c.at(UP):
                c.lathe([(0.10, 0.34), (0.16, 0.30)], 20, "dark"), c.lathe([(0.16, 0.26), (0.62, 0.26)], 20, "glow"), c.lathe([(0.62, 0.32), (0.70, 0.32), (0.74, 0.05)], 20, ["truss", "dark"])
            for w in around(8):
                a = np.radians(w)
                c.struts([(0.31 * np.cos(a), 0.0, 0.31 * np.sin(a))], [(0.31 * np.cos(a), 0.66, 0.31 * np.sin(a))], 0.016)
            n = int(g.integers(6, 10))
            for j, w in enumerate(around(n, g.uniform(0, 60))):
                a = np.radians(w + g.uniform(-9, 9))
                r = g.uniform(1.35, 2.1)
                p = (r * np.cos(a), 0, r * np.sin(a))
                yaw = -np.degrees(a) - 90 + g.uniform(-15, 15)
                if g.random() < 0.72:
                    c.box((p[0], 0.02, p[2]), (0.9, 0.04, 0.9), str(g.choice(["accent", "dark", "plate"]))), crouched(c, p[0], 0.04, p[2], yaw)
                else:
                    with c.at(move(*p), turn("y", yaw)):
                        rooms.standing(c)
    near = lambda x, z, d: any((x - a) ** 2 + (z - b) ** 2 < d * d for a, b in HEATERS)
    n = 0
    while n < 78:                                             # groups on their blankets, their things beside them
        x, z = float(g.choice([-1, 1])) * g.uniform(2.7, 15.6), g.uniform(-44, 54)
        if near(x, z, 3.4) or (x > 2 and abs(z + 19) < 4.4):
            continue
        n += 1
        with c.at(move(x, 0, z), turn("y", g.uniform(0, 360))):
            c.box((0, 0.02, 0), (g.uniform(1.6, 2.6), 0.04, g.uniform(1.4, 2.2)), str(g.choice(["accent", "dark", "plate", "pipe"])))
            for _ in range(int(g.integers(1, 5))):
                p = g.uniform(-1.1, 1.1, 2)
                q = g.random()
                if (z > 34 or abs(x) > 11) and q > 0.45:
                    with c.at(move(p[0], 0, p[1]), turn("y", g.uniform(0, 360))):
                        folk(c)
                elif q < 0.55:
                    crouched(c, p[0], 0.04, p[1], g.uniform(0, 360))
                elif q < 0.72:                                # asleep under a blanket
                    with c.at(move(p[0], 0.03, p[1]), turn("y", g.uniform(0, 360))):
                        rooms.wrap(c, [(-0.95, 0.02, 0.02), (-0.92, 0.12, 0.10, 0, 0.10), (-0.4, 0.24, 0.17, 0, 0.14), (0.25, 0.28, 0.20, 0, 0.16), (0.52, 0.14, 0.12, 0, 0.12), (0.56, 0.02, 0.02, 0, 0.12)], int(g.integers(6)), 12)
                        rooms.wrap(c, [(0.52, 0.02, 0.02, 0, 0.13), (0.55, 0.085, 0.09, 0, 0.13), (0.70, 0.095, 0.10, 0, 0.13), (0.77, 0.02, 0.02, 0, 0.13)], rooms.HAIR, 10)
                else:
                    with c.at(move(p[0], 0, p[1]), turn("y", g.uniform(0, 360))):
                        rooms.standing(c)
            for _ in range(int(g.integers(2, 6))):
                p = g.uniform(-1.5, 1.5, 2)
                with c.at(move(p[0], 0.03, p[1]), turn("y", g.uniform(0, 360))):
                    bundle(c, g.uniform(0.8, 1.25))
    for _ in range(14):                                       # blankets over ropes: somebody's room
        for _ in range(60):
            x, z = float(g.choice([-1, 1])) * g.uniform(6.4, 14.5), g.uniform(-42, 50)
            if not near(x, z, 4.2) and not (x > 2 and abs(z + 20) < 6):
                break
        with c.at(move(x, 0, z), turn("y", g.uniform(-25, 25) + 90 * int(g.integers(2)))):
            L, h = g.uniform(2.6, 4.2), g.uniform(1.6, 2.1)
            c.struts([(0, 0, -L / 2 - 0.3), (0, 0, L / 2 + 0.3)], [(0, h, -L / 2 - 0.3), (0, h, L / 2 + 0.3)], 0.03, "pipe"), c.struts([(0, h, -L / 2 - 0.3)], [(0, h, L / 2 + 0.3)], 0.014, "dark")
            reg = str(g.choice(["accent", "plate", "dark", "pipe"]))
            t = np.linspace(-L / 2, L / 2, 15)
            for s in (-1, 1):
                foot = np.stack([s * (1.15 + 0.07 * np.sin(7 * t)), 0 * t + 0.05, t], 1)
                top = np.stack([0 * t, h - 0.03 + 0.02 * np.sin(5 * t), t], 1)
                mid = 0.5 * (foot + top) - np.array([s * 0.10, 0.06, 0])
                for a, b in ((foot, mid), (mid, top)):
                    for i in range(14):
                        q = (a[i], a[i + 1], b[i + 1], b[i])
                        c.face(*q, reg), c.face(*q[::-1], reg)
            c.lamp((0, h - 0.35, 0), 0.10, "warm"), crouched(c, 0.1, 0.03, 0, 20 + 180 * int(g.integers(2)))
    for x, z in ((3.4, -40), (-3.8, 15), (4.2, 33), (-9, -40), (13, -38)):
        c.box((x, 0.8, z), (1.8, 1.6, 1.6), "plate", bevel=0.08), c.box((x + 0.3, 1.95, z), (1.0, 0.7, 1.1), "accent", bevel=0.06)
    for x, z, w in ((-1.6, 52, 180), (0.4, 53.2, 180), (1.9, 52.4, 170), (-3.4, 54, 200), (4.4, 54.5, 165), (-0.6, 55.6, 180), (2.9, 56.2, 185), (-5.4, 55.6, 190), (6.6, 55, 170), (-7.6, 53.2, 200)):
        with c.at(move(x, 0, z), turn("y", w + 180)):
            rooms.standing(c)


def notes(out, spec, rng):
    """The shut dock's pictures: its floor (interiors.pictures), its signs, the wall of notes, fire, people's cloth."""
    interiors.pictures(out, dict(spec, floor="4c4a48"), rng, "dock")
    out["vane"] = signs(WANTED)
    c = atlas.Canvas(768, 384, atlas.rgb("2a2622"), 0.9, 0.0)
    for i in range(520):
        w, h = int(rng.integers(14, 40)), int(rng.integers(16, 46))
        x, y = int(rng.integers(4, 764 - w)), int(rng.integers(4, 380 - h))
        c.rect(x, y, w, h, col=atlas.rgb(str(rng.choice(["d8cfb8", "c9c2ae", "e4dccb", "b8c4c8", "d9b98a", "c8a8a0"]))) * rng.uniform(0.6, 1.0), dz=1.5, emis=0.0)
        if rng.random() < 0.35:
            c.rect(x + 3, y + 3, w - 6, h // 2, col=atlas.rgb("4a4440") * rng.uniform(0.5, 1.4)), c.disc(x + w // 2, y + 4 + h // 5, max(h // 8, 2), col=atlas.rgb("b08a72"))
        for k in range(y + h // 2 + 3 if rng.random() < 0.5 else y + 4, y + h - 3, 5):
            c.rect(x + 3, k, int((w - 6) * rng.uniform(0.4, 1.0)), 1, col=(0.12, 0.11, 0.12))
    out["rad"] = c
    g = atlas.Canvas(384, 384, (1.0, 0.42, 0.12), 0.6, 0.0)
    for y in range(0, 384, 16):
        g.rect(0, y, 384, 5, col=(0.25, 0.05, 0.02))
    g.e[:] = 1.0
    out["glow"] = g
    rooms.cloths(out, dict(spec, clothes=("5a5a52", "7a3a2a", "34485a", "9a8f7a", "3a3438", "4a5a48", "c99a7a", "7a5240", "1d1712")), rng)


# ---- the cold hold -------------------------------------------------------------------------------------------------------
HOLD = 240.0
LANES = ((-4.4, 9.5), (4.6, 2.5), (-4.2, -5.0), (4.4, -12.0))    # x, y of the rails; the scene has them too, x mirrored
ASIDE, PACE = 400.0, 60.0                                     # the cans that travel are kept aside: lane i at x = ASIDE + 20 i, one to each PACE of z


def cold_hold(c):
    """A freighter's hold, open to the cold between the stars: cans in racks as high as a house, rails between them, frost
    on everything, and somewhere in it somebody with a lamp."""
    g = c.rng
    c.frame = (np.zeros(3), HOLD)
    c.cell = 5.0
    c.inside = None
    Z, X, Y = 100.0, 23.0, 19.0
    c.box((0, -Y - 0.3, 0), (2 * X, 0.6, 2 * Z), {"+y": "dark", "": "plate"}), c.box((0, Y + 0.3, 0), (2 * X, 0.6, 2 * Z), {"-y": "dark", "": "plate"})
    for s in (-1, 1):
        c.box((s * (X + 0.3), 0, 0), (0.6, 2 * Y, 2 * Z), {"x": "dark", "": "plate"})
        c.greeble((s * 8, -Y, Z if s > 0 else -Z), (0, 0, -2 * Z * s), (-14 * s / 2, 0, 0), 60, 0.8, lo=0.02, hi=0.10, pipes=4)
    for iz, z in enumerate(np.arange(-Z, Z + 1, 14.0)):
        for s in (-1, 1):
            for x in (9.4, 21.8):
                c.box((s * x, 0, z), (0.7, 2 * Y, 0.9), "truss" if x > 10 else "accent", bevel=0.08)
            c.box((s * 9.0, 0, z), (0.10, 2 * Y - 4, 0.20), {"-x" if s > 0 else "+x": "light", "": "dark"}, fit=0)
            for y in (-19, -11.6, -4.2, 3.2, 10.6):
                c.struts([(s * 9.4, y, z)], [(s * 21.8, y + 7.4, z)], 0.10)
            for i in range(26):                               # frost that hangs
                y = float(g.choice([-11.9, -4.5, 2.9, 10.3, 17.6]))
                L = g.uniform(0.25, 1.9) * g.uniform(0.4, 1)
                p = np.array([s * g.uniform(8.9, 10.2), y - 0.2, z + g.uniform(0, 14)])
                if p[2] < Z:
                    c.tube(p, p - (0, L, 0), 0.05 + 0.05 * L, "rock", 6, r1=0.006)
        c.box((0, Y - 0.5, z), (2 * X, 1.0, 0.8), "truss"), c.box((0, -Y + 0.4, z), (2 * X, 0.8, 0.8), "truss")
        for i, (x, y) in enumerate(LANES):                    # what carries the rails
            s = np.sign(x)
            c.struts([(s * 9.3, y - 2.3, z), (s * 9.3, y - 4.6, z)], [(x - s * 2.0, y - 2.3, z), (x + s * 1.4, y - 2.3, z)], 0.14, "accent")
    for y in (-19, -11.6, -4.2, 3.2, 10.6, 18.0):
        for s in (-1, 1):
            for x in (9.4, 15.6, 21.8):
                c.box((s * x, y, 0), (0.5, 0.45, 2 * Z), "truss" if x > 10 else "accent")
            for _ in range(70):                               # rime along the edge
                q = g.uniform(0.15, 0.55)
                c.ball((s * (9.2 + g.uniform(-0.15, 0.2)), y + 0.22, g.uniform(-Z, Z)), q, "rock", 7, 0.45)
    for iz, z in enumerate(np.arange(-Z + 7, Z, 14.0)):
        for y in (-19, -11.6, -4.2, 3.2, 10.6):
            for s in (-1, 1):
                for x in (12.6, 18.7):
                    if g.random() < (0.90 if x > 14 else 0.80):
                        k = int(g.integers(9))
                        c.box((s * (x + g.normal(0, 0.12)), y + 3.1, z + g.normal(0, 0.15)), (5.4, 5.6, 12.4), "can", fit=k, bevel=0.0)
                        if x < 14:
                            for q in (-5.9, 5.9):
                                c.box((s * 9.86, y + 3.1, z + q), (0.16, 5.7, 0.4), "truss")
                            if g.random() < 0.35:
                                c.lamp((s * 9.70, y + 5.6, z + g.uniform(-5, 5)), 0.22, str(g.choice(["green", "amber", "blue", "red"])))
    for x, y in LANES:                                        # the rails
        for q in (-1.25, 1.25):
            c.box((x + q, y - 2.0, 0), (0.24, 0.40, 2 * Z), "accent"), c.box((x + q, y - 1.78, 0), (0.10, 0.06, 2 * Z), "pipe")
    for i in range(4):                                        # and what travels on them
        for z in np.arange(-HOLD / 2 + PACE / 2, HOLD / 2, PACE):
            with c.at(move(ASIDE + 20 * i, 0, z)):
                k = int(g.integers(9))
                c.box((0, 0.35, 0), (3.4, 3.5, 9.6), "can", fit=k), c.box((0, -1.55, 0), (3.0, 0.34, 9.0), "truss", bevel=0.05)
                for q in (-3.4, 3.4):
                    c.box((0, -1.60, q), (3.1, 0.42, 1.2), "dark", bevel=0.05)
                    for s in (-1, 1):
                        c.lamp((s * 1.35, 2.25, 1.38 * q), 0.26, "amber"), c.lamp((s * 1.1, -1.3, 1.42 * q), 0.20, "white" if q > 0 else "red")
                for s in (-1, 1):
                    c.box((s * 1.45, 2.14, 0), (0.35, 0.12, 9.4), "rock")
    for s in (-1, 1):                                         # the ends: black mouths the rails go into
        with c.at(move(0, 0, s * Z), turn("y", 90 + 90 * s)):
            c.box((0, 0, -0.4), (2 * X, 2 * Y, 0.6), {"+z": "plate", "": "dark"})
            for x, y in LANES:
                x = x if s < 0 else -x
                c.box((x, y, 0), (5.2, 5.8, 0.5), "hazard", bevel=0.1), c.box((x, y, 0.27), (4.4, 5.0, 0.06), "dark"), c.lamp((x + 2.9, y + 3.2, 0.5), 0.4, "red")
            for q in (-1, 1):
                c.box((q * 9.0, 0, 0.2), (0.8, 2 * Y, 0.8), "accent", bevel=0.1)
    c.box((7.0, 3.1, -30), (3.4, 0.16, 5.0), {"y": "plate", "": "hazard"})    # the one who counts, on a hoist
    for x in (5.4, 8.6):
        for z in (-32.4, -27.6):
            c.struts([(x, 3.1, z)], [(x, 4.3, z)], 0.04)
    for h in (3.7, 4.3):
        c.struts([(5.4, h, -32.4), (5.4, h, -32.4)], [(5.4, h, -27.6), (8.6, h, -32.4)], 0.035, "accent")
    c.struts([(7.0, 3.2, -32.3)], [(7.0, Y, -32.3)], 0.06, "dark")
    for x, z, w in ((6.6, -29.4, 70), (7.6, -31.2, 130)):
        with c.at(move(x, 3.2, z), turn("y", w)):
            folk(c, "accent"), c.lamp((0.2, 1.2, 0.3), 0.13, "white")


# ---- a prospector's cabin ----------------------------------------------------------------------------------------------------
CABIN = 8.0


def cabin(c):
    """All the room there is for months: two seats, a window with three panes, a bunk, nets full of things, patches."""
    g = c.rng
    c.frame = (np.zeros(3), CABIN)
    c.cell = 0.35
    c.inside = None
    X, LO, HI, BACK_ = 1.45, -1.12, 1.18, -2.3
    c.box((0, LO - 0.06, -0.3), (2 * X, 0.12, 4.4), {"+y": "name", "": "dark"}), c.box((0, HI + 0.06, -0.55), (2 * X, 0.12, 3.6), {"-y": "plate", "": "dark"})
    c.box((0, (LO + HI) / 2, BACK_ - 0.06), (2 * X, HI - LO, 0.12), {"+z": "plate", "": "dark"})
    for s in (-1, 1):                                         # the walls, in plates of what was at hand; a port in the right one
        for i, z in enumerate(np.arange(BACK_ + 0.35, 1.2, 0.70)):
            if s > 0 and i == 3:
                for y, h in (((LO - 0.15) / 2, -0.15 - LO), ((HI + 0.55) / 2, HI - 0.55)):
                    c.box((s * (X + 0.05), y, z), (0.10, h, 0.69), {"x": "plate", "": "dark"})
                for q in (-0.31, 0.31):
                    c.box((s * (X + 0.05), 0.20, z + q), (0.12, 0.72, 0.08), "accent", bevel=0.01)
                for y in (-0.15, 0.55):
                    c.box((s * (X + 0.05), y, z), (0.14, 0.07, 0.62), "accent", bevel=0.01)
                continue
            c.box((s * (X + 0.05), (LO + HI) / 2, z), (0.10, HI - LO, 0.69), {"x": str(g.choice(["plate", "accent", "plate", "dark", "truss"])), "": "dark"})
            c.box((s * (X - 0.02), (LO + HI) / 2, z + 0.35), (0.07, HI - LO, 0.05), "truss", bevel=0.01)
            for _ in range(5):                                # rivets and small things
                c.box((s * (X - 0.01), g.uniform(LO, HI), z + g.uniform(-0.3, 0.3)), (0.03, 0.05, 0.05), "truss", bevel=0.01)
    for i, (y, x) in enumerate(((HI, -0.75), (HI, 0.0), (HI, 0.75))):
        c.box((x, y - 0.03, -0.55), (0.05, 0.06, 3.6), "truss")
    # the window: posts, sill, header
    P = [(-X, 1.15), (-0.62, 1.92), (0.62, 1.92), (X, 1.15)]
    for a, b in zip(P[:-1], P[1:]):
        u = np.array([b[0] - a[0], b[1] - a[1]])
        L, yaw = np.linalg.norm(u), -np.degrees(np.arctan2(u[1], u[0]))
        m = (np.array(a) + b) / 2
        with c.at(move(m[0], 0, m[1]), turn("y", yaw)):
            c.box((0, (LO - 0.28) / 2, 0), (L + 0.04, -0.28 - LO, 0.08), {"-z": "dark", "": "plate"}), c.box((0, -0.27, -0.03), (L + 0.06, 0.07, 0.16), "accent", bevel=0.015)
            c.box((0, 0.80, -0.03), (L + 0.06, 0.09, 0.16), "accent", bevel=0.015), c.box((0, 1.02, 0), (L + 0.04, 0.42, 0.08), {"-z": "plate", "": "dark"})
            for k in np.linspace(-L / 2 + 0.12, L / 2 - 0.12, int(L / 0.16)):
                c.box((k, 0.93, -0.06), (0.05, 0.07, 0.03), str(g.choice(["accent", "hazard", "pipe", "dark"])), bevel=0.008)
    c.box((0, HI + 0.05, 1.2), (2 * X, 0.10, 1.6), {"-y": "plate", "": "dark"})
    for i, (x, z) in enumerate(P):
        c.struts([(x, LO, z)], [(x, HI, z)], 0.055, "truss"), c.struts([(x * 0.97, LO, z - 0.05)], [(x * 0.97, HI, z - 0.05)], 0.02, "accent")
    # the board before the seats
    c.face((-1.15, -0.62, 0.95), (1.15, -0.62, 0.95), (1.15, -0.36, 1.62), (-1.15, -0.36, 1.62), "rad", fit=1), c.box((0, -0.72, 1.30), (2.3, 0.14, 0.72), "dark")
    c.box((0, -0.88, 1.35), (2.0, 0.40, 0.55), "plate", bevel=0.03)
    for x, w, k, reg, yaw in ((-0.98, 0.46, 0, "solar", -26), (0.0, 0.44, 6, "vane", 0), (0.98, 0.46, 1, "solar", 26)):
        rooms.screen(c, (x, -0.17 if reg == "solar" else -0.22, 1.60 - 0.34 * abs(x)), w, w * 0.8 if reg == "solar" else w * 0.375, 8, yaw, k, reg)
    for s in (-1, 1):
        c.box((s * 1.28, -0.55, 0.45), (0.28, 0.06, 0.9), "accent", bevel=0.02), c.struts([(s * 1.22, -0.50, 0.62)], [(s * 1.20, -0.32, 0.66)], 0.018, "pipe"), c.ball((s * 1.20, -0.30, 0.66), 0.035, "dark", 12)
    # who lives here, and the other seat with a bag in it
    rooms.seated(c, -0.62, LO, 0.42, 4, 3)
    with c.at(move(0.62, LO, 0.42), turn("y", -8)):
        c.tube((0, 0, 0), (0, 0.42, 0), 0.07, "truss", 8), c.box((0, 0.47, 0.02), (0.56, 0.12, 0.54), "dark", bevel=0.04)
        with c.at(move(0, 0.55, -0.27), turn("x", -9)):
            c.box((0, 0.34, 0), (0.52, 0.66, 0.11), "dark", bevel=0.05), c.box((0, 0.76, 0.01), (0.28, 0.16, 0.09), "dark", bevel=0.04), c.box((0, 0.42, -0.08), (0.44, 0.52, 0.05), "accent", bevel=0.02)
        with c.at(move(0, 0.54, 0.0)):
            bundle(c, 0.9)
    # the bunk on the left, a shelf of lockers on the right
    c.box((-1.08, -0.62, -1.40), (0.72, 0.10, 1.75), "truss", bevel=0.02), c.box((-1.08, -0.52, -1.40), (0.68, 0.14, 1.70), "accent", bevel=0.05), c.box((-1.08, -0.88, -1.40), (0.70, 0.40, 1.72), {"+x": "plate", "": "dark"}, bevel=0.02)
    with c.at(move(-1.06, -0.46, -1.22), UP):
        rooms.wrap(c, [(0, 0.02, 0.02), (0.01, 0.34, 0.62), (0.07, 0.36, 0.64), (0.12, 0.24, 0.48), (0.13, 0.02, 0.02)], 1, 16)
    with c.at(move(-1.08, -0.40, -2.05), turn("y", 90)):
        rooms.wrap(c, [(-0.24, 0.02, 0.02), (-0.22, 0.12, 0.06), (0.22, 0.12, 0.06), (0.24, 0.02, 0.02)], 0, 14)
    for i, y in enumerate((-0.86, -0.36, 0.14)):
        for j, z in enumerate((-2.0, -1.48)):
            c.box((1.20, y, z), (0.46, 0.47, 0.49), {"-x": "dark" if (i + j) % 3 == 0 else "accent" if (i + j) % 3 == 1 else "plate", "": "dark"}, bevel=0.02), c.box((0.955, y + 0.14, z), (0.03, 0.03, 0.16), "pipe", bevel=0.008)
    for z in (-1.95, -1.70, -1.40):
        c.tube((1.15, 0.38, z), (1.15, 0.38 + g.uniform(0.12, 0.26), z), g.uniform(0.04, 0.07), str(g.choice(["pipe", "accent", "hazard"])), 12, caps="dark")
    with c.at(move(0.05, 0, BACK_ + 0.02)):                   # the hatch
        c.box((0, -0.12, 0.03), (0.86, 1.75, 0.08), {"+z": "dock", "": "hazard"}, fit=0, bevel=0.05), c.lamp((0, 0.92, 0.06), 0.06, "green")
    for s, z0, z1 in ((-1, -2.1, -0.5), (1, -1.2, 0.4)):      # nets under the ceiling with what does not fit elsewhere
        for i in range(5):
            with c.at(move(s * (0.95 + g.uniform(-0.12, 0.16)), 0.72 + g.uniform(0, 0.08), z0 + (z1 - z0) * (i + 0.5) / 5), turn("y", g.uniform(0, 180)), size(0.62)):
                bundle(c, g.uniform(0.7, 1.0))
        t = np.linspace(0, 1, 11)
        for u in np.linspace(0, 1, 9):
            z = z0 + (z1 - z0) * u
            q = np.stack([s * (X - 0.02 - 0.92 * t), 0.86 - 0.22 * np.sin(np.pi * t) + 0.28 * t, 0 * t + z], 1)
            c.struts(q[:-1], q[1:], 0.004, "hazard")
        for v in np.linspace(0, 1, 8):
            c.struts([(s * (X - 0.02 - 0.92 * v), 0.86 - 0.22 * np.sin(np.pi * v) + 0.28 * v, z0)], [(s * (X - 0.02 - 0.92 * v), 0.86 - 0.22 * np.sin(np.pi * v) + 0.28 * v, z1)], 0.004, "hazard")
    a, b = np.array([-1.35, 0.72, 1.0]), np.array([1.35, 0.98, -1.9])
    for q in np.linspace(0, 1, 17):                           # a string of small lamps right through
        p = a + (b - a) * q - (0, 0.55 * q * (1 - q), 0)
        c.lamp(p + (0, 0.10, 0), 0.030, "warm")
    sag(c, a + (0, 0.12, 0), b + (0, 0.12, 0), 0.1375, 0.004, "dark", 18)
    with c.at(move(1.16, -0.24, 1.18)):                       # its garden, in a tin
        c.tube((0, 0, 0), (0, 0.11, 0), 0.06, "accent", 14, caps="dark")
        with c.at(move(0, 0.10, 0)):
            rooms.shrub(c, 0.115)
    c.struts([(-0.30, 1.1, 1.55)], [(-0.30, 0.66, 1.55)], 0.004, "dark"), c.ball((-0.30, 0.60, 1.55), 0.05, "hazard", 14)
    c.tube((0.33, -0.36, 1.44), (0.33, -0.25, 1.44), 0.036, "accent", 14, caps="dark")
    rooms.screen(c, (-1.40, 0.22, -0.95), 0.36, 0.28, 0, -90, 3, "solar"), rooms.screen(c, (-1.40, 0.24, -1.45), 0.44, 0.165, 0, -90, 9)
    for i in range(7):                                        # pictures over the bunk
        with c.at(move(-1.39, g.uniform(-0.18, 0.02), -2.05 + 0.17 * i), turn("y", 90), turn("z", g.uniform(-9, 9))):
            c.box((0, 0, 0), (0.12, 0.15, 0.006), str(g.choice(["pipe", "plate", "accent"])))
    for x, y, r in ((-1.30, 1.05, 0.05), (1.28, 1.02, 0.07), (1.12, 1.08, 0.035), (-1.12, 1.09, 0.03)):
        c.tube((x, y, BACK_), (x, y, 1.1), r, str(g.choice(["pipe", "accent"])), 10)
    c.box((0, 1.10, -1.1), (0.34, 0.06, 0.12), {"-y": "light", "": "truss"}, fit=1)


def own(out, spec, rng):
    """Displays, a mat, leaves, cloth."""
    rooms.boards(out, spec, rng)
    spare = dict(out)
    interiors.pictures(spare, spec, rng, "promenade")
    out["rock"], out["name"] = spare["rock"], grate()
    rooms.cloths(out, dict(spec, clothes=("c2b8a2", "7a2f2c", "2f4a63", "8a5a2a", "3d3f45", "4f6b58", "c99a7a", "7a5240", "1d1712")), rng)


CLASSES = {f.__name__: f for f in (crawlway, bar_room, sleeper_hall, sealed_dock, cold_hold, cabin)}
LENGTHS = {"crawlway": SEG, "bar_room": BAR, "sleeper_hall": LONG, "sealed_dock": SHUT, "cold_hold": HOLD, "cabin": CABIN}
TEXELS = {"crawlway": SEG * 90.0, "bar_room": BAR * 110.0, "sleeper_hall": LONG * 64.0, "sealed_dock": SHUT * 44.0, "cold_hold": HOLD * 26.0, "cabin": CABIN * 220.0}
PICTURES = {"crawlway": under, "bar_room": tavern, "sleeper_hall": frosted, "sealed_dock": notes, "cabin": own}


def aside(c, draft):
    """The cold hold's shade; what is kept aside (the cans that travel) gets the shade of a thing that hangs free."""
    P = c.arrays()[0]
    s = interiors.shade(c, 20 if draft else 48, 0.8, 15.0)
    s[P[:, :, 0].mean(1) > 0.5 * ASIDE] = np.maximum(s[P[:, :, 0].mean(1) > 0.5 * ASIDE], 0.45)
    return s


SHADES = {k: (lambda c, draft, a=a, b=b: interiors.shade(c, 20 if draft else 48, a, b))
          for k, a, b in (("crawlway", 0.12, 2.6), ("bar_room", 0.11, 3.0), ("sleeper_hall", 0.30, 6.5), ("sealed_dock", 0.36, 8.0), ("cabin", 0.05, 1.3))}
SHADES["cold_hold"] = aside
