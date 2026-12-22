#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Places people have made for themselves: a country inside a cylinder, a town in a crater, a caravan's great crawler, the
room where the lanes are charted, a dock the plants have taken back, a fair in orbit, a forge that burns sunlight.
"""
import numpy as np

from core import basis, move, turn, size, ngon, slab
import atlas
import interiors
import kits
import parts
import rooms
from grown import limb, patch, smooth
from stations import UP
from ways import hoop

# ---- the country in the cylinder -------------------------------------------------------------------------------------
CYL_R, CYL_L = 1600.0, 9600.0                                 # the scene's shader knows these, and the river's course
LAND = np.radians(42.0)                                       # half the width of a strip of land, three of them
MIDDLES = (270.0, 30.0, 150.0)


def river(z, k):
    """How far the river of strip k runs from its middle, radians."""
    return 0.17 * np.sin(z / 900.0 + 1.7 * k) + 0.07 * np.sin(z / 370.0 + 2.9 * k)


def relief(a, z, k):
    """Height of the land over the cylinder's shell: low along the river, hills towards the windows."""
    u = np.abs(a) / LAND
    d = np.abs(a - river(z, k)) * CYL_R
    bump = 0.5 + 0.25 * np.sin(z / 260.0 + 9 * a + k) + 0.25 * np.sin(z / 143.0 - 13 * a + 2.0 * k)
    hill = np.clip((u - 0.35) / 0.65, 0, 1) ** 1.5 * (40 + 130 * bump)
    return 8 + (hill + 16 * bump) * np.clip((d - 45) / 260.0, 0, 1) * np.clip((1.0 - u) / 0.10, 0.12, 1) - 7 * np.exp(-(d / 38.0) ** 2)


def on_land(a, z, k):
    """The transform to a place on strip k: y up from the ground, z along the cylinder."""
    w = np.radians(MIDDLES[k]) + a
    r = CYL_R - float(relief(np.array(a), np.array(z), k))
    return move(r * np.cos(w), r * np.sin(w), z), turn("z", np.degrees(w) + 90)


def cottage(c, w, l, h, wall="deck", roof="hazard"):
    """The plainest of houses: four walls and a roof."""
    c.box((0, h / 2 - 1, 0), (w, h + 2, l), wall, skip="-y+y")
    k = 0.42 * w
    e = 0.7
    for s in (-1, 1):
        q = [(s * (w / 2 + e), h - 0.3, l / 2 + e), (s * (w / 2 + e), h - 0.3, -l / 2 - e), (0, h + k, -l / 2 - e), (0, h + k, l / 2 + e)]
        c.face(*(q if s > 0 else [q[1], q[0], q[3], q[2]]), roof)
        g = [(-w / 2, h, s * l / 2), (w / 2, h, s * l / 2), (0, h + k, s * l / 2), (0, h + k, s * l / 2)]
        c.face(*(g if s > 0 else [g[1], g[0], g[3], g[2]]), wall)


def cylinder(c):
    """A country on the inside of a cylinder three kilometres across: three strips of land with a river each, woods,
    fields, villages and a town, three strips of window between them, a thread of light down the middle."""
    g = c.rng
    c.frame = (np.zeros(3), CYL_L)
    c.cell = 60.0
    R, L = CYL_R, CYL_L
    z = np.linspace(-L / 2, L / 2, 161)
    for k, m in enumerate(MIDDLES):
        a = np.linspace(-LAND, LAND, 45)
        A, Z = np.meshgrid(a, z)
        r = R - relief(A, Z, k)
        w = np.radians(m) + A
        patch(c, np.stack([r * np.cos(w), r * np.sin(w), Z], -1), "rock", 1.0, 1.0, flip=True)
        # the window beside it: panes in a frame
        b = np.radians(m) + LAND + np.linspace(0, np.radians(36.0), 9)
        B, Z2 = np.meshgrid(b, np.linspace(-L / 2, L / 2, 25))
        P = np.stack([R * np.cos(B), R * np.sin(B), Z2], -1)
        patch(c, P, "glow", 1.0, 1.0, flip=True)
        for i in range(0, 9):
            c.struts([P[0, i] * (0.996, 0.996, 1)], [P[-1, i] * (0.996, 0.996, 1)], 9.0 if i in (0, 8) else 4.0, "truss")
        for j in range(25):
            q = P[j] * (0.996, 0.996, 1)
            c.struts(q[:-1], q[1:], 5.0, "truss")
    # the ends: terraces up to a hub with its harbour lights
    for s in (-1, 1):
        with c.at(turn("y", 0 if s > 0 else 180)):
            prof = [(L / 2 - 6, R + 2)]
            for i in range(9):
                r0, z0 = R * (1 - 0.095 * i) - 60, L / 2 + 70 * i ** 1.25
                prof += [(z0, r0), (z0 + 6, r0 - 118)]
            prof += [(prof[-1][0] + 60, 160), (prof[-1][0] - 90, 150), (prof[-1][0] - 90, 1)]
            c.lathe(prof[::-1], 72, ["dark", "accent", "plate"] + ["deck" if i % 2 == 0 else "accent" for i in range(18)])
            for w in parts.around(24):
                for i in (1, 3, 5, 7):
                    r0 = R * (1 - 0.095 * i) - 110
                    c.lamp((r0 * np.cos(np.radians(w)), r0 * np.sin(np.radians(w)), L / 2 + 70 * i ** 1.25 - 4), 11, "warm")
    c.tube((0, 0, -L / 2 - 500), (0, 0, L / 2 + 500), 13.0, "light", 12)
    for zc in np.arange(-L / 2 + 800, L / 2, 1600.0):          # the thread of light hangs on these
        hoop(c, 26, 14, 8, "truss", 24, z=zc)
        for m in MIDDLES:
            for q in (m + 42, m + 78):
                c.struts([(0, 0, zc)], [(R * np.cos(np.radians(q)), R * np.sin(np.radians(q)), zc)], 2.2, "truss")
    # villages, a town, farms
    town = (0, 1500.0)
    spots = [(int(g.integers(3)), g.uniform(-L / 2 + 500, L / 2 - 500)) for _ in range(30)] + [(0, q) for q in (-3900.0, -2700.0, -1500.0, -300.0, 3000.0)]
    for k, zc in spots:
        side = 1 if g.random() < 0.5 else -1
        for _ in range(int(g.integers(16, 46))):
            zz = zc + g.normal(0, 110)
            a = float(river(np.array(zz), k)) + side * (75 + abs(g.normal(0, 120))) / R
            if abs(a) > 0.9 * LAND or abs(zz) > L / 2 - 60:
                continue
            with c.at(*on_land(a, zz, k), turn("y", float(g.choice([0, 90])) + g.uniform(-14, 14))):
                cottage(c, g.uniform(9, 14), g.uniform(13, 24), g.uniform(6, 11))
                if g.random() < 0.35:
                    c.lamp((9, 5, 9), 2.4, "warm")
        with c.at(*on_land(float(river(np.array(zc), k)) + side * 0.075, zc, k)):    # its tower
            c.box((0, 14, 0), (8, 30, 8), "deck"), c.lamp((0, 27, 0), 4, "warm")
            with c.at(UP):
                c.lathe([(29, 6.2), (47, 0.2)], 4, "hazard")
    for i in range(210):                                      # the town: towers by the river
        k, zc = town
        zz = zc + g.normal(0, 330)
        d = g.normal(0, 210)
        a = float(river(np.array(zz), k)) + (d + np.sign(d) * 70) / R
        if abs(a) > 0.9 * LAND:
            continue
        near = np.exp(-((zz - zc) / 260.0) ** 2 - (d / 170.0) ** 2)
        with c.at(*on_land(a, zz, k), turn("y", float(g.choice([0, 90])))):
            h = 14 + 150 * near * g.uniform(0.35, 1.0)
            w = g.uniform(18, 32)
            c.box((0, h / 2 - 2, 0), (w, h + 4, w * g.uniform(0.8, 1.4)), {"y": "plate", "": "deck"}, skip="-y")
            if h > 70:
                c.box((0, h + 6, 0), (w * 0.6, 12, w * 0.6), {"y": "plate", "": "deck"}, skip="-y"), c.struts([(0, h + 12, 0)], [(0, h + 34, 0)], 0.6), c.lamp((0, h + 35, 0), 3, "red")
    for zc in (-3300.0, -900.0, 900.0, 1500.0, 2100.0, 3700.0):    # bridges
        for k in range(3):
            a0 = float(river(np.array(zc), k))
            with c.at(*on_land(a0, zc, k)):
                c.box((0, 17, 0), (170, 3, 12), "plate")
                for x in (-60, -20, 20, 60):
                    c.box((x, 6, 0), (5, 22, 9), "plate", skip="+y-y")
                for x in range(-80, 81, 20):
                    c.lamp((x, 21, 5.5), 1.8, "warm")
    # woods: conifers and round trees, in patches up the hills
    n = 0
    while n < 5200:
        k, zc = int(g.integers(3)), g.uniform(-L / 2 + 100, L / 2 - 100)
        ac = g.uniform(-0.9, 0.9) * LAND
        for _ in range(int(g.integers(12, 60))):
            zz, a = zc + g.normal(0, 90), ac + g.normal(0, 90) / R
            if abs(a) > 0.95 * LAND or abs(zz) > L / 2 - 20 or abs(a - float(river(np.array(zz), k))) * R < 60:
                continue
            h = g.uniform(11, 24)
            with c.at(*on_land(a, zz, k), UP):
                if n % 3:
                    c.lathe([(1.0, 0.34 * h), (h, 0.1)], 5, "can")
                else:
                    c.lathe([(0.5, 0.20 * h), (0.35 * h, 0.42 * h), (0.8 * h, 0.25 * h), (0.95 * h, 0.05)], 6, "can", smooth=True)
            n += 1
    for i in range(9):                                        # airships on their way
        w, r, zz = g.uniform(0, 6.28), g.uniform(500, 1050), g.uniform(-3800, 3800)
        with c.at(move(r * np.cos(w), r * np.sin(w), zz), turn("z", np.degrees(w) + 90), turn("y", 0 if i % 2 else 180)):
            c.lathe([(q * 62, 17 * np.sqrt(max(1 - q * q, 0.0)) + 0.05) for q in np.linspace(-1, 1, 15)], 20, "accent", smooth=True)
            c.box((0, -18, 6), (6, 5, 26), {"x": "deck", "": "plate"}), c.lamp((0, -20.5, 18), 3, "white"), c.lamp((0, 0, -63), 3, "red")
            for q in parts.around(4, 45):
                with c.at(turn("z", q)):
                    c.box((15, 0, -48), (16, 1, 16), "accent")


# ---- the town in the crater ------------------------------------------------------------------------------------------
CRATER = 1700.0
DOMES = [(0, 0, 105), (-215, 60, 66), (170, 150, 72), (120, -190, 58), (-130, -200, 48), (-40, 235, 44), (270, -60, 40), (-300, -110, 36), (-190, 210, 34), (285, 60, 30), (20, -300, 34)]
PADS = [(-330, 170, 0), (330, -230, 20), (200, 320, -30)]


def moon(x, z):
    """The crater's ground: a flat floor, a rim, small craters."""
    r = np.hypot(x, z)
    w = np.arctan2(z, x)
    rim = 640 + 40 * np.sin(3 * w + 1) + 22 * np.sin(7 * w)
    h = 118 * np.exp(-((r - rim) / np.where(r < rim, 78.0, 150.0)) ** 2) * (1 + 0.28 * np.sin(5 * w + 2) + 0.13 * np.sin(13 * w))
    rough = 0.5 * np.sin(x / 41 + 2 * np.sin(z / 67)) * np.cos(z / 37) + 0.3 * np.sin(x / 17 + z / 23)
    h = h + rough * np.clip((r - 430) / 200, 0, 1) * 9 + 0.5 * rough
    for cx, cz, s in ((-450, 300, 60), (430, 260, 42), (60, 455, 50), (-420, -300, 46), (380, -400, 60), (-60, -440, 34), (470, 20, 30)):
        d = np.hypot(x - cx, z - cz) / s
        h = h + s * 0.16 * np.where(d < 1, d * d - 1, 0) + s * 0.06 * np.exp(-((d - 1.05) / 0.22) ** 2)
    return h


def pane_dome(c, R, n=16):
    """A dome of glass on a ring of rooms.  The pane is the sheet's glow: the scene looks through it."""
    with c.at(UP):
        c.lathe([(-6, R + 7), (8, R + 7), (11, R + 2), (11, R - 1)], 64, ["deck", "accent", "plate"])
        for q in parts.around(max(int(R / 9), 4), 11):
            with c.at(turn("z", q)):
                c.box((R + 9, 0, 2.5), (7, 8, 9), {"y": "plate", "+x": "light", "+z": "plate", "": "accent"}, bevel=0.5, fit=1)
    t = np.linspace(0, np.pi / 2 * 0.985, 11)
    a = np.linspace(0, 2 * np.pi, 49)
    P = np.stack([np.cos(t)[:, None] * np.cos(a) * R, 11 + 0.82 * R * np.sin(t)[:, None] * np.ones_like(a), np.cos(t)[:, None] * np.sin(a) * R], -1)
    patch(c, P[:, ::-1], "glow", 1.0, 1.0)
    for q in range(n):
        j = P[:, int(q * 48 / n)] * 1.004
        c.struts(j[:-1], j[1:], 0.55, "truss")
    for i in (2, 4, 6, 8):
        c.struts(P[i, :-1] * 1.004, P[i, 1:] * 1.004, 0.45, "truss")
    c.lamp((0, 12 + 0.83 * R, 0), 3.0, "red")


def crater_town(c):
    """A town on an airless moon: domes with gardens and houses under them, joined by tubes; three pads, a tower, long
    greenhouses, fields of cells, lamps along the roads.  The ground goes out over the crater's rim."""
    g = c.rng
    c.frame = (np.zeros(3), CRATER)
    c.cell = 14.0
    e = np.linspace(-1, 1, 141)
    e = (0.55 * e + 0.45 * e ** 3) * CRATER / 2
    X, Z = np.meshgrid(e, e)
    patch(c, np.stack([X, moon(X, Z), Z], -1)[:, ::-1], "rock", 1.0, 1.0)
    for x, z, R in DOMES:
        with c.at(move(x, 0, z)):
            pane_dome(c, R, 24 if R > 90 else 16)
    pairs = [(0, 1), (0, 2), (0, 3), (0, 4), (1, 7), (1, 8), (2, 5), (2, 9), (3, 6), (4, 10), (3, 10), (6, 9), (5, 8), (4, 7)]
    for i, j in pairs:                                        # the tubes
        p, q = np.array([DOMES[i][0], 4.5, DOMES[i][1]], float), np.array([DOMES[j][0], 4.5, DOMES[j][1]], float)
        d = (q - p) / np.linalg.norm(q - p)
        p, q = p + d * (DOMES[i][2] + 5), q - d * (DOMES[j][2] + 5)
        c.tube(p, q, 5.2, "deck", 16)
        n = max(int(np.linalg.norm(q - p) / 16), 1)
        for t in np.linspace(0, 1, n + 1):
            with c.at(move(*(p + (q - p) * t)), turn("y", np.degrees(np.arctan2(d[0], d[2])))):
                hoop(c, 5.8, 1.4, 0.8, "truss", 16)
        m = np.cross(d, (0, 1, 0))
        for t in np.linspace(0.05, 0.95, max(n // 2, 1) + 1):
            s = p + (q - p) * t + m * 13
            c.struts([(s[0], 0, s[2])], [(s[0], 7, s[2])], 0.25), c.lamp((s[0], 7.4, s[2]), 1.6, "warm")
    for x, z, yaw in PADS:
        with c.at(move(x, 0, z), turn("y", yaw)):
            with c.at(UP):
                c.lathe([(-2, 41), (2.4, 39), (2.4, 33)], 48, ["dark", "hazard"])
                c.cap(ngon(48, 33.5), 2.3, "can", 1, fit="all")
            for w in parts.around(16):
                c.lamp((37 * np.cos(np.radians(w)), 3.0, 37 * np.sin(np.radians(w))), 1.5, "blue" if int(w) % 45 else "green")
            for w in (30, 150, 270):
                p = np.array([52 * np.cos(np.radians(w)), 0, 52 * np.sin(np.radians(w))])
                c.truss(p, p + (0, 30, 0), 2.2, r=0.2), c.box(p + (0, 32, 0), (6, 4, 6), {"y": "dark", "": "light"}, fit=0)
            c.box((58, 7, 0), (22, 14, 30), {"y": "plate", "": "deck"}, bevel=1.0), c.box((64, 17, 4), (8, 6, 10), "plate", bevel=0.6)
    with c.at(move(-95, 0, 125)):                             # the tower
        with c.at(UP):
            c.lathe([(0, 9), (8, 6), (66, 4.6), (70, 11), (80, 13), (83, 11), (88, 4)], 24, ["plate", "plate", "accent", "deck", "accent", "plate"])
        c.struts([(0, 88, 0)], [(0, 118, 0)], 0.7), c.lamp((0, 119, 0), 3, "red"), c.dish((5, 92, 4), (0.4, 0.7, 0.5), 6)
    for i in range(8):                                        # greenhouses side by side
        with c.at(move(-60 + 17.0 * i, 0, 335 + 5 * (i % 2)), turn("y", 0)):
            t = np.linspace(0, np.pi, 11)
            P = np.stack([np.stack([6.6 * np.cos(t), 1 + 6.0 * np.sin(t), 0 * t + z], 1) for z in np.linspace(-42, 42, 15)])
            patch(c, P, "glow", 1.0, 1.0)
            for q in P[::2]:
                c.struts(q[:-1] * (1.01, 1.01, 1), q[1:] * (1.01, 1.01, 1), 0.22)
            for s in (-1, 1):
                c.box((0, 3, s * 44), (13.5, 7.5, 4), {"z": "deck", "": "plate"}, bevel=0.5)
    for i in range(7):                                        # cells, tilted to the sun
        for j in range(9):
            with c.at(move(-410 + 30 * j - 6 * i, 0, -290 - 24 * i), turn("y", 24)):
                c.struts([(0, 0, 0)], [(0, 6, 0)], 0.4)
                with c.at(move(0, 7, 0), turn("x", 58)):
                    c.box((0, 0, 0), (24, 0.4, 13), {"+y": "solar", "": "truss"})
    for i in range(7):                                        # stores and tanks
        with c.at(move(235 + 22 * (i % 4), 0, -330 - 26 * (i // 4)), UP):
            c.lathe([(0, 8.4), (13, 8.4), (17, 5), (18, 0.1)], 24, ["plate", "accent", "plate"])
    for i in range(16):
        with c.at(move(*(np.array([g.uniform(-300, 300), 0, g.uniform(-360, 380)]))), turn("y", g.uniform(0, 360))):    # rovers
            c.box((0, 2.2, 0), (4.2, 2.0, 8), "accent", bevel=0.4), c.box((0, 3.9, 1.6), (3.6, 1.6, 3.4), {"+z": "light", "x": "light", "": "plate"}, bevel=0.0, fit=1)
            for s in (-1, 1):
                c.lamp((s * 1.3, 2.4, 4.1), 0.8, "white"), c.lamp((s * 1.4, 2.4, -4.1), 0.5, "red")
                for q in (-2.6, 0, 2.6):
                    with c.at(move(s * 2.3, 1.0, q), turn("y", 90)):
                        c.lathe([(-0.5, 0.2), (-0.5, 1.0), (0.5, 1.0), (0.5, 0.2)], 12, "dark")
    for _ in range(90):                                       # boulders, more of them towards the rim
        w, r = g.uniform(0, 6.28), g.uniform(400, 760)
        x, z = r * np.cos(w), r * np.sin(w)
        with c.at(move(x, float(moon(np.array(x), np.array(z))), z)):
            kits.stone(c, g.uniform(3, 15) ** 1.0, 1, squash=(1, 0.8, 1))


# ---- the crawler ------------------------------------------------------------------------------------------------------
CRAWLER = 190.0


def treads(c, L, H, W):
    """One of its feet: a belt of plates round two drums, the frame that carries it."""
    r = H / 2
    s = np.linspace(0, 1, 38, endpoint=False)
    run = 2 * (L - H) + 2 * np.pi * r
    for f in s:
        d = f * run
        a = L - H
        if d < a:
            p, w = (-a / 2 + d, 2 * r), 0.0
        elif d < a + np.pi * r:
            w = (d - a) / r
            p = (a / 2 + r * np.sin(w), r + r * np.cos(w))
        elif d < 2 * a + np.pi * r:
            p, w = (a / 2 - (d - a - np.pi * r), 0.0), np.pi
        else:
            w = np.pi + (d - 2 * a - np.pi * r) / r
            p = (-a / 2 + r * np.sin(w), r + r * np.cos(w))
        with c.at(move(0, p[1], p[0]), turn("x", np.degrees(w))):
            c.box((0, 0, 0), (W, 0.9, run / 38 * 0.86), "truss", bevel=0.15), c.box((0, 0.7, 0), (W * 0.94, 0.7, 0.6), "dark")
    c.box((0, r, 0), (W * 0.62, H * 0.62, L - H * 0.7), "dark", bevel=0.6)
    for z in (-(L - H) / 2, 0, (L - H) / 2):
        for q in (-1, 1):
            with c.at(move(q * W * 0.33, r, z), turn("y", 90)):
                c.lathe([(-0.6, 0.3), (-0.6, r * 0.72), (0.6, r * 0.72), (0.6, 0.3)], 24, ["truss", "dark", "truss"])


def crawler(c):
    """A town on tracks, a hundred and seventy metres long: decks with lit windows, a garden under glass, cranes, tanks,
    a wheelhouse up forward with its floodlights.  It goes towards +Z; the ground is y = 0."""
    g = c.rng
    c.frame = (np.zeros(3), CRAWLER)
    c.cell = 4.0
    for s in (-1, 1):
        for z in (-62, -24, 24, 62):
            with c.at(move(s * 25, 0, z)):
                treads(c, 30, 9.5, 11)
                c.box((-s * 2, 12.5, 0), (9, 8, 13), "plate", bevel=0.8)
                for q in (-4, 4):
                    c.tube((-s * 2, 9, q), (-s * 9, 20, q * 1.6), 1.1, "pipe", 10)
    c.box((0, 18.5, 0), (52, 7, 164), {"x": "deck", "+y": "plate", "": "dark"}, bevel=1.2)
    c.greeble((-20, 14.9, -78), (40, 0, 0), (0, 0, 156), 60, 2.4)
    for z in np.arange(-78, 80, 6.0):
        for s in (-1, 1):
            c.box((s * 26.4, 21.4, z), (0.8, 1.0, 1.4), "hazard"), c.struts([(s * 25.4, 22, z)], [(s * 25.4, 23.6, z)], 0.12)
    for s in (-1, 1):
        c.struts([(s * 25.4, 23.6, -80)], [(s * 25.4, 23.6, 80)], 0.14, "accent")
    for (x, z, w, l, h) in ((-8, -20, 30, 58, 13), (-9, -26, 24, 40, 24), (-10, -30, 18, 22, 35), (10, 38, 26, 26, 11), (0, 60, 36, 26, 14)):     # storeys
        c.box((x, 22 + h / 2, z), (w, h, l), {"y": "plate", "": "deck"}, bevel=0.8)
        c.greeble((x - w / 2 + 1, 22 + h, z - l / 2 + 1), (0, 0, l - 2), (w - 2, 0, 0), 26, 2.2, pipes=3)
    c.box((0, 41, 66), (40, 8, 14), "accent"), c.box((0, 41.6, 66.2), (40.4, 4.2, 14.4), {"+z": "light", "x": "light", "": "accent"}, fit=1), c.boxes([(x, 41.6, 73.5) for x in np.linspace(-20, 20, 15)] + [(s * 20.3, 41.6, z) for s in (-1, 1) for z in np.linspace(59, 73, 6)], np.broadcast_to((0.5, 4.4, 0.5), (27, 3)), "truss"), c.box((0, 46, 65), (42, 1.6, 17), "plate", bevel=0.4)          # the wheelhouse
    for x in np.linspace(-17, 17, 7):
        c.box((x, 48.0, 72), (3.4, 2.4, 1.6), {"+z": "light", "": "dark"}, fit=0)
    for x in (-18, 18):
        c.box((x, 24.4, 82), (5, 3, 1.4), {"+z": "light", "": "dark"}, fit=0)
        c.lamp((x * 1.4, 19, 82.4), 1.8, "red" if x < 0 else "green")
    with c.at(move(13, 22, -46)):                             # the garden
        t, a = np.linspace(0, np.pi / 2 * 0.98, 9), np.linspace(0, 2 * np.pi, 33)
        P = np.stack([np.cos(t)[:, None] * np.cos(a) * 12, 1.5 + 11 * np.sin(t)[:, None] * np.ones_like(a), np.cos(t)[:, None] * np.sin(a) * 20], -1)
        patch(c, P[:, ::-1], "glow", 1, 1)
        for i in range(0, 32, 4):
            c.struts(P[:-1, i] * 1.01, P[1:, i] * 1.01, 0.22)
        for i in (2, 4, 6):
            c.struts(P[i, :-1] * 1.01, P[i, 1:] * 1.01, 0.18)
    for i in range(4):                                        # tanks
        with c.at(move(16, 22, -4 + 9.5 * i), UP):
            c.lathe([(0, 4), (10, 4), (12.5, 2.4), (13, 0.1)], 20, ["pipe", "accent", "plate"])
    with c.at(move(-10, 57, -34)):                            # the mast on the highest roof
        c.truss((0, 0, 0), (0, 26, 0), 2.4, r=0.16), c.lamp((0, 27, 0), 1.6, "red"), c.dish((2.6, 10, 2), (0.6, 0.5, 0.6), 5), c.dish((-2, 17, 1), (-0.5, 0.6, 0.6), 3)
    for s, z, yaw in ((-1, -72, 200), (1, 14, 60)):            # cranes
        with c.at(move(s * 19, 22, z), turn("y", yaw)):
            with c.at(UP):
                c.lathe([(0, 3), (9, 2.4), (10, 3.6), (13, 3.6)], 20, ["hazard", "truss", "accent"])
            c.truss((0, 13, 0), (0, 36, 38), 2.6, r=0.18, up=(1, 0, 0)), c.struts([(0, 36, 38)], [(0, 22, 38)], 0.12), c.box((0, 21, 38), (4, 3, 4), "accent", bevel=0.3), c.lamp((0, 37.4, 38), 1.2, "amber")
    for i, z in enumerate((-80, -70)):                         # funnels of the reactor's cooling, fins
        with c.at(move(-14 + 9 * i, 22, -73), UP):
            c.lathe([(0, 3.2), (16, 2.6), (20, 3.4), (20, 2.6), (12, 2.0)], 20, ["plate", "accent", "truss", "dark"])
    for z in np.linspace(-70, 70, 15):
        for s in (-1, 1):
            c.lamp((s * 26.4, 16.2, z), 0.9, "warm")
    for _ in range(14):
        with c.at(move(g.uniform(-22, 22), 22.1, float(g.choice([-78, 46, 78, 12])) + g.uniform(-2, 2)), turn("y", g.uniform(0, 360))):
            rooms.standing(c)


# ---- the chart room ---------------------------------------------------------------------------------------------------
CHART = 44.0


def chart_room(c):
    """The room where the lanes are charted: round, two storeys, tall windows on the night, three rings of desks, and in
    the middle the plinth over which the chart hangs in the air (the scene draws that)."""
    g = c.rng
    c.frame = (np.zeros(3), CHART)
    c.cell = 0.8
    c.inside = None
    R = 19.0
    with c.at(UP):                                            # floor in three steps, wall, gallery, ceiling
        c.lathe([(-1.2, 0.05), (-1.2, 7.4)][::-1], 72, "name")
        c.lathe([(-1.2, 7.4), (-0.6, 7.4)][::-1], 72, "accent"), c.lathe([(-0.6, 7.4), (-0.6, 12.6)][::-1], 72, "name")
        c.lathe([(-0.6, 12.6), (0.0, 12.6)][::-1], 72, "accent"), c.lathe([(0.0, 12.6), (0.0, R)][::-1], 72, "name")
        for r0, h in ((7.4, -0.6), (12.6, 0.0)):
            hoop(c, r0 + 0.05, 0.06, 0.10, "light", 96, z=h - 0.10)
        c.lathe([(5.0, R), (5.4, R), (5.4, 15.4), (5.0, 15.4)], 72, ["dark", "name", "accent", "dark"], closed=True)
        c.lathe([(10.6, R), (13.6, 15.0), (15.2, 8.0), (15.6, 4.2), (15.0, 4.2), (15.0, 0.05)][::-1], 72, ["dark", "truss", "plate", "plate", "dark"])
        hoop(c, 8.2, 0.35, 0.5, "light", 72, z=14.9), hoop(c, 15.35, 0.16, 0.16, "light", 72, z=4.94)
    for i, w in enumerate(parts.around(16)):                  # piers between the windows, the windows, what stands below
        with c.at(turn("y", w)):
            c.box((0, 5.3, R - 0.35), (1.5, 10.6, 1.3), {"-z": "plate", "x": "accent", "": "plate"}, bevel=0.12)
            c.box((0, 5.3, R - 1.05), (0.30, 9.6, 0.10), {"-z": "light", "": "truss"}, fit=1)
            q = np.stack([np.zeros(9), np.interp(np.linspace(0, 1, 9), [0, 0.4, 1], [10.6, 13.4, 15.6]), np.linspace(R - 0.4, 4.2, 9)], 1)
            c.struts(q[:-1], q[1:], 0.24, "accent")
        with c.at(turn("y", w + 11.25)):
            half = R * np.tan(np.radians(11.25)) - 0.7
            c.face((half, 0.9, R), (-half, 0.9, R), (-half, 10.4, R), (half, 10.4, R), "glow", fit="all")
            for y in (0.9, 3.2, 7.6, 10.4):
                c.box((0, y, R - 0.12), (2 * half, 0.14, 0.2), "truss")
            c.box((0, 0.45, R - 0.2), (2 * half, 0.9, 0.5), {"-z": "dark", "": "plate"})
    for w in np.arange(0, 360, 3.0):                          # the gallery's rail
        a = np.radians(w)
        c.struts([(15.5 * np.cos(a), 5.4, 15.5 * np.sin(a))], [(15.5 * np.cos(a), 6.4, 15.5 * np.sin(a))], 0.02)
    with c.at(UP):
        hoop(c, 15.5, 0.07, 0.07, "accent", 96, z=6.4), hoop(c, 15.5, 0.03, 0.03, "truss", 96, z=5.9)
    for (r, h, n, w0, wide) in ((9.6, -0.6, 10, 18, 3.2), (15.2, 0.0, 14, 0, 3.6)):       # the desks, facing the middle
        for i, w in enumerate(parts.around(n, w0)):
            if i % 5 == 4:
                continue                                      # a way through
            a = np.radians(w)
            yaw = -w - 90                                     # its screens towards the middle, those who sit there look at them
            rooms.desk(c, r * np.cos(a), h, r * np.sin(a), wide, yaw, [int(g.integers(12)), 100 + int(g.integers(6)), int(g.integers(12))] if wide > 3.4 else [100 + int(g.integers(6)), int(g.integers(12))])
            rs = r + 1.35
            for k in ((-0.7, 0.7) if g.random() < 0.5 else (0.0,)):
                b = a + k / rs
                if g.random() < 0.85:
                    rooms.seated(c, rs * np.cos(b), h, rs * np.sin(b), yaw + g.uniform(-14, 14), suit=int(g.integers(3)))
    for _ in range(26):                                       # those on their feet, on the floor and the gallery
        a, up = g.uniform(0, 6.28), g.random() < 0.45
        r = g.uniform(16.2, 17.8) if up else float(g.choice([5.4, 6.0, 12.0, 17.4]))
        with c.at(move(r * np.cos(a), 5.4 if up else (-1.2 if r < 7 else -0.6 if r < 12.5 else 0.0), r * np.sin(a)), turn("y", -np.degrees(a) - 90 + g.uniform(-50, 50))):
            rooms.standing(c)
    with c.at(UP):                                            # the plinth and what hangs over it
        c.lathe([(-1.2, 3.6), (-0.9, 3.6), (-0.7, 3.2), (-0.5, 3.2), (-0.35, 2.7), (-0.35, 0.05)], 64, ["dark", "accent", "plate", "accent", "dark"])
        for r in (1.2, 2.0, 2.9):
            hoop(c, r, 0.05, 0.10, "light", 64, z=-0.33)
        c.lathe([(15.0, 3.6), (14.2, 3.4), (13.8, 2.4), (13.8, 0.05)][::-1], 48, ["dark", "accent", "plate"]), hoop(c, 2.4, 0.06, 0.12, "light", 48, z=13.77)
    for _ in range(8):
        a, r = g.uniform(0, 6.28), 17.8
        with c.at(move(r * np.cos(a), 0, r * np.sin(a))):
            rooms.shrub(c, 0.9)


# ---- the overgrown dock -----------------------------------------------------------------------------------------------
NAVE = 210.0
HOLES = [(-7, -84, 7.5), (6, -58, 6.0), (-4, -30, 8.5), (9, -8, 5.0), (-9, 14, 7.0), (3, 38, 9.0), (-10, 62, 6.0), (8, 82, 7.5)]    # x, z, radius: the scene's shafts of light know them


def climb(c, p, d, L, r, level, last, tips, reg="dark", up=0.05, wide=(0.42, 0.80)):
    """A tree: a limb that bends as it goes, and at its end two or three more."""
    g = c.rng
    line = [p]
    for _ in range(8):
        d = d + g.normal(0, 0.13, 3) + np.array([0.0, up, 0.0])
        d /= np.linalg.norm(d)
        line.append(line[-1] + d * L / 8)
    line = smooth(line, 14 if level < 2 else 8)
    r1 = r * (0.64 if level < last else 0.35)
    if level < 3 or not np.any((line[:, 0] > 13.6) & (line[:, 1] > 7.0) & (line[:, 1] < 15.5)):      # none across the gallery
        limb(c, line, np.linspace(r, r1, len(line)), reg, (14, 11, 8, 6, 5, 4)[min(level, 5)], 2, max(1, int(L / (r * 9))), 0.05)
    if level == last:
        tips.append(line[-1]), tips.append(line[len(line) // 2])
        return
    s, u = basis(d)
    w0 = g.uniform(0, 360)
    n = 3 if level < 2 else 2
    for i in range(n):
        w, sp = np.radians(w0 + 360.0 * i / n + g.uniform(-18, 18)), g.uniform(*wide)
        climb(c, line[-1], d * np.cos(sp) + (s * np.cos(w) + u * np.sin(w)) * np.sin(sp), L * g.uniform(0.66, 0.84), r1 * (0.9 if i == 0 else 0.72), level + 1, last, tips, reg, up, wide)


def overgrown(c):
    """A dock nobody has used for two hundred years: ribs and a broken roof, sun through the holes, trees that have
    lifted the plates, creepers down the walls, boxes with ferns on them, water on the floor."""
    g = c.rng
    c.frame = (np.zeros(3), NAVE)
    c.cell = 2.0
    c.inside = None
    W, H, L = 21.0, 27.0, NAVE
    e = np.linspace(-L / 2, L / 2, 106)
    X, Z = np.meshgrid(np.linspace(-W, W, 23), e)
    heave = 0.10 * np.sin(X * 0.4 + 0.3 * Z) + 0.9 * sum(np.exp(-((X - x) ** 2 + (Z - z) ** 2) / 14.0) for x, z in ((-7, -60), (8, -14), (-6, 30), (7, 70)))
    patch(c, np.stack([X, heave - 0.1, Z], -1)[:, ::-1], "name", 6, 12)
    n = 24                                                    # the vault: plates between ribs, some gone
    t = np.linspace(0, np.pi, n + 1)
    prof = np.stack([W * np.sign(np.cos(t)) * np.abs(np.cos(t)) ** 0.55, 9 + (H - 9) * np.sin(t) ** 0.75], 1)
    prof = np.concatenate([[(W, 0)], prof, [(-W, 0)]])
    m = 70
    zs = np.linspace(-L / 2, L / 2, m + 1)
    for j in range(m):
        for i in range(len(prof) - 1):
            a, b = prof[i], prof[i + 1]
            q = np.array([(a[0] + b[0]) / 2, (zs[j] + zs[j + 1]) / 2])
            if a[1] > 15 and any(np.hypot(q[0] - x, q[1] - z) < r * g.uniform(0.85, 1.1) for x, z, r in HOLES):
                continue
            if a[1] > 9 and g.random() < 0.015:
                continue
            c.face((a[0], a[1], zs[j]), (a[0], a[1], zs[j + 1]), (b[0], b[1], zs[j + 1]), (b[0], b[1], zs[j]), "deck" if 0 < i < 3 or len(prof) - 4 < i < len(prof) - 2 else "plate" if (i + j // 5) % 5 else "dark")
    for z in np.arange(-L / 2, L / 2 + 1, 10.5):              # ribs
        q = np.c_[prof * (0.985, 0.985), 0 * prof[:, 0] + z]
        c.struts(q[:-1], q[1:], 0.62, "truss"), c.struts(q[:-1] * (0.93, 0.95, 1), q[1:] * (0.93, 0.95, 1), 0.22, "truss")
        for s in (-1, 1):
            c.box((s * (W - 1.4), 1.5, z), (2.4, 3.0, 2.0), "hazard", bevel=0.2)
    for s in (-1, 1):                                         # a gallery on both sides, its rail broken here and there
        for i in range(20):
            z = -L / 2 + 10.5 * (i + 0.5)
            if g.random() < 0.14:
                continue
            with c.at(move(s * (W - 2.6), 8.6, z), turn("z", g.normal(0, 1.5)), turn("x", g.normal(0, 0.6))):
                c.box((0, 0, 0), (4.4, 0.35, 10.4), {"y": "plate", "": "truss"})
                if g.random() < 0.8:
                    c.struts([(-s * 2.1, 1.1, -5.2)], [(-s * 2.1, 1.1, 5.2)], 0.06, "accent"), c.struts([(-s * 2.1, 0, k) for k in (-5, -2.5, 0, 2.5, 5)], [(-s * 2.1, 1.1, k) for k in (-5, -2.5, 0, 2.5, 5)], 0.05)
        for z, k in ((-88, 0), (-44, 1), (0, 2), (44, 3), (88, 0)):    # the old berths
            with c.at(move(s * (W - 0.35), 4.6, z), turn("y", -90 * s)):
                c.lathe([(0.0, 4.4), (0.9, 4.4), (0.9, 3.5), (0.2, 3.3)], 40, ["hazard", "accent", "truss"]), c.cap(ngon(40, 3.4), 0.25, "dock", 1, fit=k)
    c.struts([(-9, 0.4, 2)], [(3, 15, 22)], 0.7, "truss"), c.truss((4, 0.6, -40), (15, 12, -26), 2.0, r=0.16), c.truss((-12, 0.8, 50), (-3, 0.8, 72), 2.0, r=0.16)       # what has come down
    for _ in range(44):                                       # boxes left behind
        s = float(g.choice([-1, 1]))
        z = g.uniform(-96, 96)
        k = g.uniform(1.4, 3.2)
        with c.at(move(s * g.uniform(8, 15.5), k / 2 - 0.1, z), turn("y", g.uniform(0, 90)), turn("x", g.normal(0, 3))):
            c.box((0, 0, 0), (k * g.uniform(1, 1.7), k, k), str(g.choice(["accent", "can", "plate", "accent"])), bevel=0.08)
            if g.random() < 0.6:
                interiors.leaves(c, (0, k / 2 + 0.2, 0), 0.7 * k, 46, 0.24)
    tips = []
    for x, z, h in ((-7, -60, 1.0), (8, -14, 1.15), (-6, 30, 1.05), (7, 70, 0.95), (12, -84, 0.6), (-13, 2, 0.55), (13, 34, 0.6)):       # the trees
        top = []
        climb(c, np.array([x, 0.3, z], float), np.array([g.uniform(-.1, .1), 1.0, g.uniform(-.1, .1)]), 6.6 * h, 0.75 * h, 0, 4, top, up=0.05)
        for i in range(7):                                    # its roots over the plates
            w = 0.9 * i + g.uniform(-.2, .2)
            q = [np.array([x, 1.6 * h, z]) + 0.4 * h * np.array([np.cos(w), 0, np.sin(w)])]
            for k in range(1, 5):
                q.append(np.array([x + np.cos(w + 0.12 * k) * k * 1.25 * h, (0.75, 0.42, 0.18, -0.25)[k - 1] * h + 0.15, z + np.sin(w + 0.12 * k) * k * 1.25 * h]))
            limb(c, smooth(q, 14), np.linspace(0.36, 0.08, 14) * h, "dark", 7, 1, 3, 0.05)
        tips += top
    free = lambda p: p[0] > 13.6 and 7.0 < p[1] < 15.5        # a walk of the scene's goes along the gallery there
    for p in tips:
        if free(p):
            continue
        interiors.leaves(c, p, g.uniform(0.9, 1.7), 34, 0.36)
    for _ in range(110):                                      # creepers from ribs and roof
        i = int(g.integers(3, len(prof) - 3))
        x, y = prof[i] * (0.95, 0.955)
        if x > 13.0:
            continue
        z = -L / 2 + 10.5 * int(g.integers(0, 21)) + g.uniform(-0.6, 0.6)
        n = int(g.integers(5, 11))
        drop = min(g.uniform(3, 15), y - 1.5)
        q = np.stack([x + np.cumsum(g.normal(0, 0.16, n)), y - np.linspace(0, drop, n), z + np.cumsum(g.normal(0, 0.16, n))], 1)
        c.struts(q[:-1], q[1:], 0.045, "dark")
        for k in q[1:]:
            interiors.leaves(c, k, 0.42, 9, 0.24)
    for _ in range(150):                                      # ferns along the walls and round the trees
        s = float(g.choice([-1, 1]))
        p = np.array([s * g.uniform(12, 19.5), 0.25, g.uniform(-100, 100)]) if g.random() < 0.7 else np.array([g.normal(0, 7), 0.2, g.uniform(-100, 100)])
        interiors.leaves(c, p, g.uniform(0.5, 1.2), 30, 0.30)
    for z, s in ((-L / 2, 1), (L / 2, -1)):                   # the ends: the great doors, ajar
        poly = np.concatenate([prof[::-1]])
        c.cap(poly[:: s], z, "plate", s)
        for q in (-1, 1):
            c.box((q * 8.2, 8, z + 0.8 * s), (12.5, 16, 0.9), {"z": "accent", "": "hazard"}, bevel=0.1)
        c.box((0, 17.5, z + 0.9 * s), (34, 2.4, 1.4), "hazard", bevel=0.2)


def greens(out, spec, rng):
    """Leaves for the rock's strip, bark for the dark works, an old floor for the name."""
    keep = dict(out)
    interiors.pictures(keep, dict(spec, floor="6a6c66"), rng, "promenade")
    out["rock"] = keep["rock"]
    rgb = atlas.rgb
    c, _ = atlas.plating(rng, 1536, 512, rgb("6d6f68"), [rgb("7f7a66"), rgb("56605a")], lo=64, patch=0.3, patch_col=[rgb("80624a"), rgb("5a665e")], detail=0.2, win=0.0)
    for x in (300, 1230):
        c.rect(x, 0, 12, 512, col=rgb("b89a3a") * 0.8)
    atlas.wear(c, rng, 3.0)
    out["name"] = c
    n, f = atlas.noise(rng, 768, 1536, 70, 5), atlas.noise(rng, 768, 1536, 9, 3)
    x = np.arange(1536)[None]
    c = atlas.Canvas(1536, 768, rgb("5e4c3a"), 0.85, 0.0)
    rib = np.abs(np.sin(x / 11.0 + 5 * n))
    c.z = 11 * rib + 4 * f
    c.a *= (0.50 + 0.6 * rib * (0.6 + 0.5 * f) + 0.25 * n)[..., None]
    out["dark"] = c


# ---- the fair ---------------------------------------------------------------------------------------------------------
FAIR = 160.0                                                  # one cell of its kit: the ground, and each ride's moving part for itself
WHEEL, SWING, MERRY = 33.0, 13.0, 9.0                         # radii the scene's shader knows


def coaster(a):
    """The coaster's track over the ground, at an angle round the fair (the scene's shader has the same line)."""
    r = 61.0 + 3.0 * np.sin(3 * a)
    return np.stack([r * np.cos(a), 15.0 + 9.0 * np.cos(a) + 5.0 * np.sin(3 * a) + 2.0 * np.sin(5 * a), r * np.sin(a)], -1)


def fair(c):
    """A fair that goes from station to station: its ground is a round deck with a hull below; on it a great wheel, a
    merry-go-round, a chair swing, a slide tower, tents and stalls.  What turns stands in cells of its own (kits.kit)."""
    g = c.rng

    def ground_(c):
        R = 72.0
        with c.at(move(0, -34, 0)):
            with c.at(UP):
                c.lathe([(-26, 0.1), (-26, 9), (-20, 17), (-12, 30), (-5, 58), (-2.4, 66)], 72, ["dark", "plate", "deck", "accent", "plate"])
                c.lathe([(-2.4, 66), (-1.6, R), (0.6, R), (0.6, R - 1.0), (0.0, R - 1.2)], 96, ["plate", "hazard", "truss", "accent"])
                c.lathe([(0.0, R - 1.2), (0.0, 0.05)], 96, "name")
                hoop(c, R + 0.2, 0.7, 0.5, "light", 96, z=-0.5)
            for w in parts.around(48):
                a = np.radians(w)
                p = np.array([70.6 * np.cos(a), 0.0, 70.6 * np.sin(a)])
                c.struts([p], [p + (0, 4.4, 0)], 0.09), c.lamp(p + (0, 4.6, 0), 0.62, "warm")
                q = np.array([70.6 * np.cos(a + 2 * np.pi / 48), 0.0, 70.6 * np.sin(a + 2 * np.pi / 48)])
                for t in (0.25, 0.5, 0.75):                   # garlands from pole to pole
                    c.lamp(p + (q - p) * t + (0, 4.4 - 3.0 * t * (1 - t), 0), 0.34, "white")
            for w in parts.around(4, 45):                     # the drives that keep it where it is
                with c.at(turn("y", w)):
                    c.box((52, -9, 0), (14, 6, 9), "plate", bevel=1.2), c.lamp((60, -8, 0), 1.6, "blue")
            # the great wheel's stand
            for s in (-1, 1):
                for q in (-1, 1):
                    c.truss((-30 + q * 19, 0, s * 6.0), (-30, 38, s * 4.4), 2.0, r=0.16)
            c.tube((-30, 38, -5.6), (-30, 38, 5.6), 1.4, "accent", 20, caps="truss")
            c.box((-30, 1.2, 0), (16, 2.4, 9), {"z": "light", "": "accent"}, bevel=0.0, fit=4)
            # the merry-go-round's floor, the swing's mast
            with c.at(move(26, 0, 27), UP):
                c.lathe([(0, 11), (0.9, 11), (0.9, 0.05)], 48, ["hazard", "accent"])
            with c.at(move(30, 0, -25), UP):
                c.lathe([(0, 5.5), (0.8, 5.5), (0.8, 1.6), (13.6, 1.1), (13.6, 0.05)], 32, ["hazard", "accent", "can", "dark"])
                for z in np.arange(2, 13, 1.4):
                    hoop(c, 1.55, 0.16, 0.14, "light", 24, z=z)
            # the slide tower: a helix round a mast
            with c.at(move(2, 0, 45)):
                with c.at(UP):
                    c.lathe([(0, 3.4), (22, 2.6), (22.6, 5.0), (25, 5.0), (31, 0.05)], 12, ["can", "accent", "light", "accent"])
                t = np.linspace(0, 1, 90)
                q = np.stack([5.2 * np.cos(t * 6 * np.pi), 21.5 * (1 - t) + 0.5, 5.2 * np.sin(t * 6 * np.pi)], 1)
                c.struts(q[:-1], q[1:], 0.75, "accent")
                for i in range(0, 90, 4):
                    c.lamp(q[i] * (1.17, 1, 1.17) + (0, 0.7, 0), 0.34, "white")
            # tents and stalls in two rings
            stalls = []
            for i in range(900):
                w, r = g.uniform(0, 360), 45 * np.sqrt(g.uniform(0.03, 1))
                p = np.array([r * np.cos(np.radians(w)), 0, r * np.sin(np.radians(w))])
                if abs(p[0] + 30) < 25 and abs(p[2]) < 11 or np.hypot(p[0] - 26, p[2] - 27) < 17 or np.hypot(p[0] - 30, p[2] + 25) < 18 or np.hypot(p[0] - 2, p[2] - 45) < 11 or np.hypot(p[0], p[2]) < 13:
                    continue
                if any(np.hypot(*(p - q)[[0, 2]]) < 12.5 for q in stalls):
                    continue
                i = len(stalls)
                stalls.append(p)
                cloth = ("can", "solar", "vane", "rad")[int(g.integers(4))]
                with c.at(move(*p), turn("y", -w + 90)):
                    if i % 3 == 0:
                        with c.at(UP):
                            c.lathe([(0, 6.5), (3.6, 6.5)], 16, cloth), c.lathe([(3.4, 7.2), (6.0, 3.2), (9.8, 0.05)], 16, cloth)
                        c.lamp((0, 10.2, 0), 0.7, "red")
                        for q in parts.around(16):
                            c.lamp((7.2 * np.cos(np.radians(q)), 3.4, 7.2 * np.sin(np.radians(q))), 0.36, "warm")
                    else:
                        c.box((0, 1.8, -0.95), (7, 3.6, 2.3), cloth), c.box((0, 3.9, 0), (8, 0.7, 5.4), cloth, bevel=0.15), c.box((0, 0.55, 1.75), (7, 1.1, 0.6), "accent", bevel=0.05)
                        c.box((0, 3.45, 0.6), (6.4, 0.16, 0.24), "light", fit=int(g.integers(6)))
                        for x in (-3.4, 3.4):
                            c.struts([(x, 0, 1.95)], [(x, 3.6, 1.95)], 0.07)
                        for y in (1.25, 2.0, 2.75):           # three shelves of prizes
                            c.box((0, y - 0.24, 0.42), (6.6, 0.06, 0.5), "truss")
                            for x in np.linspace(-3.0, 3.0, 11):
                                if g.random() < 0.8:
                                    c.box((x, y, 0.42), (g.uniform(0.28, 0.46), g.uniform(0.3, 0.5), 0.34), str(g.choice(["can", "solar", "vane", "rad", "accent"])))
                        for x in np.linspace(-3.6, 3.6, 7):
                            c.lamp((x, 3.5, 2.8), 0.34, "warm"), c.lamp((x, 3.5, -2.8), 0.34, "warm")
            with c.at(UP):                                    # a bandstand in the middle
                c.lathe([(0, 7.4), (1.0, 7.4), (1.0, 0.05)], 16, ["hazard", "accent"]), c.lathe([(6.2, 7.8), (7.4, 5.2), (11.5, 0.05)], 16, "vane"), c.lathe([(6.2, 0.05), (6.2, 7.8)], 16, "light")
            for q in parts.around(8):
                a = np.radians(q)
                c.struts([(6.8 * np.cos(a), 1, 6.8 * np.sin(a))], [(6.8 * np.cos(a), 6.2, 6.8 * np.sin(a))], 0.12, "accent")
                for t in np.linspace(0.06, 1, 13)[:-1]:       # garlands from its roof to the poles outside
                    p = np.array([np.cos(a + 0.2), 0, np.sin(a + 0.2)]) * (3 + 52 * t)
                    c.lamp(p + (0, 11.2 - 4.0 * t - 9 * t * (1 - t) + 2.4 * t, 0), 0.36, "white")
            t = np.linspace(0, 2 * np.pi, 241)                # the coaster
            q = coaster(t)
            f = np.gradient(q, axis=0)
            s = np.cross(f, (0, 1, 0))
            s /= np.linalg.norm(s, axis=1)[:, None]
            for k in (-0.8, 0.8):
                c.struts((q + s * k)[:-1], (q + s * k)[1:], 0.14, "accent")
            c.struts((q - (0, 0.8, 0))[:-1], (q - (0, 0.8, 0))[1:], 0.24, "truss")
            c.struts(q + s * 0.8, q - (0, 0.8, 0), 0.07), c.struts(q - s * 0.8, q - (0, 0.8, 0), 0.07), c.struts(q + s * 0.8, q - s * 0.8, 0.07)
            for i in range(0, 240, 6):
                foot = q[i] * (1, 0, 1)
                for k in (-1, 1):
                    c.struts([q[i] - (0, 0.8, 0)], [foot + s[i] * k * (0.8 + 0.05 * q[i][1])], 0.13)
                for k in range(3):
                    c.lamp(q[i + 2 * k] + s[i + 2 * k] * 1.05, 0.34, "warm")
            for _ in range(110):                              # those who have come
                a, r = g.uniform(0, 6.28), 68 * np.sqrt(g.uniform(0.02, 1))
                p = (r * np.cos(a), 0.02, r * np.sin(a))
                if np.hypot(p[0] - 26, p[2] - 27) < 11.5 or abs(p[0] + 30) < 9 and abs(p[2]) < 5:
                    continue
                with c.at(move(*p), turn("y", g.uniform(0, 360))):
                    rooms.standing(c)
            with c.at(move(0, 0, -52)):                       # the gate, where the boats land
                for s in (-1, 1):
                    c.box((s * 7, 5, -14), (2.4, 10, 2.4), "accent", bevel=0.2), c.lamp((s * 7, 11, -14), 1.4, "warm")
                c.box((0, 11.4, -14), (18, 2.6, 1.6), {"z": "light", "": "accent"}, fit=3)

    def wheel(c):
        """In the plane x-y, its axis through the cell's middle."""
        for s in (-1, 1):
            with c.at(move(0, 0, s * 2.4)):
                hoop(c, WHEEL, 0.6, 0.9, "accent", 72), hoop(c, WHEEL * 0.70, 0.4, 0.5, "truss", 60), hoop(c, WHEEL + 0.25, 0.35, 0.25, "light", 96, z=s * 0.4), hoop(c, 2.6, 1.0, 1.6, "accent", 32)
                for w in parts.around(16):
                    a = np.radians(w)
                    c.struts([(2 * np.cos(a), 2 * np.sin(a), 0)], [(WHEEL * np.cos(a), WHEEL * np.sin(a), 0)], 0.17)
                    for r in np.linspace(5, WHEEL - 2, 11):   # lamps along every spoke
                        c.lamp((r * np.cos(a), r * np.sin(a), s * 0.35), 0.55, "white")
                    b = np.radians(w + 11.25)
                    c.struts([(WHEEL * 0.7 * np.cos(a), WHEEL * 0.7 * np.sin(a), 0)] * 2, [(WHEEL * np.cos(b), WHEEL * np.sin(b), 0), (WHEEL * np.cos(2 * a - b), WHEEL * np.sin(2 * a - b), 0)], 0.10)
        for w in parts.around(16):
            a = np.radians(w)
            p = np.array([WHEEL * np.cos(a), WHEEL * np.sin(a), 0])
            c.struts([p - (0, 0, 2.6)], [p + (0, 0, 2.6)], 0.16)

    def cabins(c):
        """The wheel's sixteen cabins on a raster of four by four, twenty metres apart; the scene hangs them up."""
        for i in range(16):
            with c.at(move(-30 + 20 * (i % 4), 0, -30 + 20 * (i // 4))):
                with c.at(UP):
                    c.lathe([(-4.4, 0.6), (-4.0, 1.7), (-3.0, 2.0), (-2.8, 2.0)], 16, "accent"), c.lathe([(-0.9, 2.2), (-0.3, 1.6), (0.0, 0.2)], 16, "accent"), c.lathe([(-1.0, 0.05), (-0.9, 2.2)], 16, "light")
                for w in parts.around(6):
                    a = np.radians(w)
                    c.struts([(1.9 * np.cos(a), -2.8, 1.9 * np.sin(a))], [(1.9 * np.cos(a), -0.9, 1.9 * np.sin(a))], 0.07)
                c.lamp((0, -4.6, 0), 0.6, "warm")
                for s in (-1, 1):
                    with c.at(move(s * 0.9, -4.1, 0), turn("y", -90 * s)):
                        rooms.seated(c, 0, 0, 0, 0, back=False)

    def merry(c):
        """The merry-go-round: a roof with a crown of lamps, twelve animals on poles."""
        with c.at(UP):
            c.lathe([(5.6, 10.2), (6.8, 10.0), (10.6, 0.8), (12.2, 0.05)], 24, ["light", "solar", "accent"]), c.lathe([(5.6, 0.05), (5.6, 10.2)], 24, "accent"), c.lathe([(0.9, 2.2), (5.6, 2.2)], 16, "light")
        for w in parts.around(24):
            a = np.radians(w)
            c.lamp((10.35 * np.cos(a), 5.5, 10.35 * np.sin(a)), 0.5, "warm")
        for i, w in enumerate(parts.around(12)):
            a = np.radians(w)
            y = 2.6 + 0.5 * np.sin(2.1 * i)
            with c.at(move(MERRY * 0.86 * np.cos(a), y, MERRY * 0.86 * np.sin(a)), turn("y", -w)):
                c.struts([(0, -1.6, 0)], [(0, 3.2, 0)], 0.06, "accent")
                c.loft([(-1.1, slab(0.5, 0.7, 0.16)), (-0.5, slab(0.75, 0.95, 0.25)), (0.5, slab(0.7, 0.9, 0.25)), (1.0, slab(0.4, 0.6, 0.12) + (0, 0.35))], "can")
                c.tube((0, 0.4, 0.85), (0, 1.25, 1.35), 0.22, "can", 10, r1=0.16), c.ball((0, 1.35, 1.55), 0.27, "can", 10)
                for q in ((-0.22, 0.7), (0.22, 0.8), (-0.22, -0.7), (0.22, -0.8)):
                    c.struts([(q[0], -0.3, q[1])], [(q[0], -1.2, q[1] + 0.35)], 0.08, "can")
                if i % 3 != 1:
                    with c.at(move(0, 0.05, -0.1)):
                        rooms.seated(c, 0, 0, 0, 0, back=False)

    def swing(c):
        """The chair swing: a crown that turns; the chairs hang out as the turning wants it."""
        with c.at(UP):
            c.lathe([(0, 1.3), (1.6, 7.4), (2.6, 7.4), (4.4, 0.05)], 24, ["can", "light", "accent"])
        for w in parts.around(24):
            a = np.radians(w)
            c.lamp((7.6 * np.cos(a), 1.8, 7.6 * np.sin(a)), 0.42, "white")
        for ring, (r0, n) in enumerate(((7.0, 20), (4.6, 12))):
            for i, w in enumerate(parts.around(n, 4 * ring)):
                a = np.radians(w)
                o = np.array([np.cos(a), 0, np.sin(a)])
                p, q = o * r0 + (0, 1.5, 0), o * (r0 + 4.4) + (0, -5.6, 0)
                t = np.cross((0, 1, 0), o) * 0.3
                c.struts([p + t, p - t], [q + t, q - t], 0.022)
                with c.at(move(*q), turn("y", -w), turn("z", 26)):
                    c.box((0, 0.0, 0), (0.6, 0.08, 0.7), "accent"), c.box((-0.3, 0.4, 0), (0.06, 0.8, 0.7), "accent")
                    if g.random() < 0.8:
                        rooms.seated(c, 0, -0.42, 0, 0, back=False)

    def cars(c):
        """The coaster's six cars, five metres apart; the scene sets them on the track."""
        for i in range(6):
            with c.at(move(0, 0.15, 5.0 * i - 12.5)):
                c.loft([(-1.9, slab(1.5, 0.7, 0.2)), (-1.5, slab(1.9, 1.0, 0.3)), (1.3, slab(1.9, 1.0, 0.3)), (2.0, slab(1.2, 0.5, 0.2) - (0, 0.15))], "accent")
                c.box((0, 0.75, -1.7), (1.8, 1.3, 0.25), "can", bevel=0.1), c.box((0, 0.7, -0.1), (1.8, 1.0, 0.2), "can", bevel=0.08)
                for s in (-1, 1):
                    c.lamp((s * 0.98, 0.05, 0.9), 0.24, "white")
                    for z in (-1.0, 0.6):
                        rooms.seated(c, s * 0.45, 0.0, z, 0, back=False)
                if i == 5:
                    c.lamp((0, 0.1, 2.05), 0.6, "white")

    def nothing(c):
        c.box((0, 0, 0), (0.01, 0.01, 0.01), "dark")
    kits.kit(c, 2, FAIR, [ground_, wheel, cabins, merry, swing, cars, nothing, nothing])


def bright(out, spec, rng):
    """The fair's cloth: stripes in place of the cans; a floor of boards for the name."""
    rgb = atlas.rgb
    for reg, high, one, two in (("can", 768, "e9e2d2", "b3261e"), ("solar", 512, "ecd9a0", "1f6f78"), ("vane", 384, "e9e2d2", "d08a1c"), ("rad", 384, "dcd2e6", "5a3a86")):
        c = atlas.Canvas(768, high, rgb(one), 0.7, 0.0)
        for x in range(0, 768, 96):
            c.rect(x, 0, 48, high, col=rgb(two))
        c.a *= (0.8 + 0.3 * atlas.noise(rng, high, 768, 90, 4))[..., None]
        out[reg] = c
    f = atlas.Canvas(1536, 512, rgb("77604a"), 0.75, 0.0)
    for y in range(0, 512, 16):
        f.rect(0, y, 1536, 15, mul=rng.uniform(0.75, 1.15)), f.rect(0, y + 15, 1536, 1, mul=0.4, dz=-3)
    out["name"] = f


# ---- the forge --------------------------------------------------------------------------------------------------------
FORGE = 1000.0
MELT = 62.0                                                   # radius of the drop of metal in its middle
FIRES = 10                                                    # mirrors, all round


def forge(c):
    """A forge that burns sunlight: ten mirrors on a ring throw it on a drop of iron a hundred and twenty metres thick
    that hangs in the middle; six rolls draw beams out of it, white at the root and dark where they are cold.  The sun
    stands at +Z; the ring lies round Z."""
    g = c.rng
    c.frame = (np.zeros(3), FORGE)
    c.ball((0, 0, 0), MELT, "glow", 64)
    RR = 360.0
    with c.at(move(0, 0, -120)):                              # the ring the mirrors stand on
        hoop(c, RR, 16, 14, ["deck", "accent", "deck", "truss"], 160)
        for w in parts.around(FIRES * 4):
            a = np.radians(w)
            c.lamp((RR * np.cos(a) * 1.03, RR * np.sin(a) * 1.03, 9), 5, "amber" if int(round(w / 9)) % 4 else "white")
    for i, w in enumerate(parts.around(FIRES)):               # mirrors: hexagons in a dish, turned so that the sun meets the drop
        with c.at(turn("z", w), move(RR, 0, -120)):
            c.truss((0, 0, 6), (52, 0, 14), 8), c.truss((0, 0, 0), (-40, 0, -26), 6)
            back = np.array([-RR, 0, 120.0]) / np.hypot(RR, 120.0)
            n = back + (0, 0, 1)
            n /= np.linalg.norm(n)
            with c.at(move(66, 0, 16), turn("y", np.degrees(np.arctan2(n[0], n[2])))):
                for hx, hy in [(0, 0)] + [(np.cos(np.radians(60 * k + 30)), np.sin(np.radians(60 * k + 30))) for k in range(6)] + [(2 * np.cos(np.radians(60 * k + 30)), 2 * np.sin(np.radians(60 * k + 30))) for k in range(6)] + [(np.sqrt(3) * np.cos(np.radians(60 * k)), np.sqrt(3) * np.sin(np.radians(60 * k))) for k in range(6)]:
                    x, y = hx * 37, hy * 37
                    with c.at(move(x, y, (x * x + y * y) / 900.0)):
                        c.cap(ngon(6, 20.6), 0.8, "rad", 1, fit=0), c.cap(ngon(6, 20.6)[::-1], -0.8, "dark", -1), c.lathe([(-0.8, 20.6), (0.8, 20.6)], 6, "truss")
                for k in parts.around(6):
                    c.struts([(0, 0, -7)], [(68 * np.cos(np.radians(k)), 68 * np.sin(np.radians(k)), 4)], 1.1)
                c.lathe([(-14, 0.1), (-14, 9), (-6, 9), (-2, 4)], 24, ["dark", "accent", "plate"])
    for i, w in enumerate(parts.around(6, 15)):               # the rolls and their beams
        with c.at(turn("z", w), turn("y", 90)):                # now +Z leads away from the drop
            L = (250, 180, 292, 215, 262, 150)[i]
            c.box((0, 0, (MELT * 0.9 + 100 + L) / 2), (17, 3.4, 100 + L - MELT * 0.9), "vane", skip="-z")
            for s in (-1, 1):
                c.box((s * 8.4, 0, (MELT * 0.9 + 100 + L) / 2), (3.0, 15, 100 + L - MELT * 0.9), "vane", skip="-z")
            for z in (92, 126, 160):
                for s in (-1, 1):
                    with c.at(move(0, s * 12.5, z), turn("y", 90)):
                        c.lathe([(-15, 2), (-15, 4.4), (15, 4.4), (15, 2)], 24, ["truss", "pipe", "truss"])
                    c.box((s * 17, 0, z), (4, 38, 12), "accent", bevel=0.8), c.box((0, s * 20, z), (38, 4, 12), "hazard", bevel=0.8)
            for s in (-1, 1):
                c.truss((s * 21, 0, 84), (s * 21, 0, 232), 7), c.box((s * 33, 4, 128), (17, 15, 46), "deck", bevel=2), c.lamp((s * 33, 13, 150), 3, "red")
            c.box((0, -27, 126), (30, 11, 60), "dark", bevel=1.5), c.greeble((-14, -32.6, 100), (0, 0, 52), (28, 0, 0), 24, 5)
            c.truss((21, 0, 232), (21, 0, 352), 5), c.truss((-21, 0, 232), (-21, 0, 352), 5)
    for s in (-1, 1):                                         # cages round the drop: coils that hold it
        for w in (0, 60, 120):
            with c.at(turn("z", w), turn("y", 90)):
                hoop(c, 79, 5, 5, ["accent", "truss", "pipe", "truss"], 96, arc=(-66 + 180 * (s < 0), 66 + 180 * (s < 0)))
    with c.at(move(0, 0, -250)):                              # behind it the people's quarters, the store of ore, a berth
        c.lathe([(-70, 20), (-60, 44), (40, 44), (52, 30), (60, 12)], 48, ["dark", "deck", "accent", "plate"])
        for w in parts.around(4, 45):
            with c.at(turn("z", w)):
                c.tube((62, 0, -52), (62, 0, 26), 16, "pipe", 24, caps="truss"), c.truss((44, 0, -20), (330, 0, 122), 9)
        c.dish((0, 40, 56), (0, 0.6, 1), 14)
    for w in parts.around(9):
        a = np.radians(w)
        with c.at(move(150 * np.cos(a), 150 * np.sin(a), -330 + g.uniform(-30, 30))):
            kits.stone(c, g.uniform(14, 30), 2)


CLASSES = {f.__name__: f for f in (cylinder, crater_town, crawler, chart_room, overgrown, fair, forge)}
LENGTHS = {"cylinder": CYL_L, "crater_town": CRATER, "crawler": CRAWLER, "chart_room": CHART, "overgrown": NAVE, "fair": 2 * FAIR, "forge": FORGE}
TEXELS = {"cylinder": CYL_L * 4.0, "crater_town": CRATER * 9.0, "crawler": CRAWLER * 34.0, "chart_room": CHART * 90.0, "overgrown": NAVE * 46.0, "fair": 2 * FAIR * 40.0, "forge": FORGE * 5.0}


def charts(out, spec, rng):
    """The chart room's sheets: displays, and a floor of dark stone without a name on it."""
    rooms.boards(out, spec, rng)
    rgb = atlas.rgb
    c = atlas.Canvas(1536, 512, rgb("4c5663"), 0.30, 0.0)
    for y in range(0, 512, 64):
        for x in range(0, 1536, 128):
            o = 64 * ((y // 64) % 2)
            c.rect((x + o) % 1536, y, 127, 63, mul=rng.uniform(0.80, 1.18)), c.rect((x + o + 127) % 1536, y, 1, 64, mul=0.45, dz=-2)
        c.rect(0, y + 63, 1536, 1, mul=0.45, dz=-2)
    c.a *= (0.86 + 0.28 * atlas.noise(rng, 512, 1536, 40, 4))[..., None]
    out["name"] = c


PICTURES = {"chart_room": charts, "overgrown": greens, "fair": bright}
SHADES = {"cylinder": lambda c, draft: np.ones((len(c.arrays()[0]), 4), np.float32), "chart_room": lambda c, draft: interiors.shade(c, 20 if draft else 48, 0.18, 5.0),
          "overgrown": lambda c, draft: interiors.shade(c, 20 if draft else 48, 0.45, 9.0), "fair": kits.shade}
