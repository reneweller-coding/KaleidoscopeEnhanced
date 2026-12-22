#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Places under a sky: a landing field in the rain and a harbour that floats in a giant's clouds.

The field's ground lies at y = 0; the scene's shader paints it (the part of the sheet called rock), and goes on with the
same ground beyond the model's edge.  Its frame is Craft.frame: the origin is the middle of the field, one unit its size.
"""
import numpy as np

from core import move, turn, ngon, slab
import atlas
import parts
from stations import UP

PADS = ((-95.0, 60.0), (40.0, 150.0), (165.0, 20.0))         # the pads' middles: x, z
MASTS = ((-170, -20), (-150, 150), (-20, 10), (-40, 225), (110, 90), (110, 235), (250, 90), (235, -60))


def ground(c, R, n, skip=()):
    """The ground: a raster fine enough to carry the shade of what stands on it."""
    e = np.sign(np.linspace(-1, 1, n + 1)) * np.abs(np.linspace(-1, 1, n + 1)) ** 1.15 * R
    X, Z = np.meshgrid(e, e[::-1])
    o, _ = c.spot("rock", 20, 20)
    c.grid(np.stack([X, 0 * X, Z], -1), np.broadcast_to(o[0] + 10.0, X.shape + (2,)), np.broadcast_to((0.0, 1.0, 0.0), X.shape + (3,)))


def rain_port(c):
    """A landing field on a wet world: three pads under floodlight masts, a terminal, a control tower, hangars, tanks."""
    g = c.rng
    c.frame = (np.zeros(3), 1000.0)
    c.cell = 12.0
    ground(c, 500.0, 96)
    for i, (x, z) in enumerate(PADS):
        with c.at(move(x, 0, z)):
            with c.at(UP):
                c.lathe([(0, 46), (0.9, 45), (0.9, 38)][::-1], 64, ["dark", "hazard"])
            c.face((-38, 0.92, 38), (38, 0.92, 38), (38, 0.92, -38), (-38, 0.92, -38), "can", fit="all")
            for a in np.radians(np.arange(0, 360, 15)):
                c.lamp((45.6 * np.cos(a), 1.2, 45.6 * np.sin(a)), 0.9, "blue" if i != 1 else "green")
    for i, (x, z) in enumerate(MASTS):                       # the floodlights
        with c.at(move(x, 0, z), turn("y", np.degrees(np.arctan2(30 - x, 90 - z)))):
            c.truss((0, 0, 0), (0, 44, 0), 2.6, r=0.2)
            c.box((0, 1.0, 0), (6, 2, 6), "plate", bevel=0.4)
            c.box((0, 46.5, 0.4), (13, 6.0, 1.6), {"-z": "dark", "": "truss"})
            for k in range(8):
                c.box((-4.8 + 3.2 * (k % 4), 45.2 + 2.7 * (k // 4), 1.5), (2.5, 2.1, 0.8), {"+z": "light", "": "dark"}, fit=0)
            c.lamp((0, 51, 0), 0.9, "red")
    # the terminal along the far side, its hall lit, the tower beside it
    with c.at(move(-60, 0, 290)):
        c.box((0, 7, 0), (190, 14, 34), {"-z": "solar", "+y": "dark", "": "deck"}, skip="-y-z")
        for i in range(12):
            c.box((-87 + 15.8 * i, 5.4, -17.4), (15.2, 10.0, 0.6), {"-z": "solar", "": "truss"}, fit=int(g.integers(6)))
        c.box((0, 12.2, -20), (194, 1.2, 9), "accent")
        c.struts([(x, 0, -23.6) for x in np.arange(-92, 93, 16.7)], [(x, 11.8, -23.6) for x in np.arange(-92, 93, 16.7)], 0.45)
        c.box((-20, 19, 4), (120, 10, 24), {"-z": "deck", "+y": "dark", "": "deck"}, bevel=1)
        c.greeble((-78, 24, -6), (0, 0, 20), (116, 0, 0), 40, 5)
        c.box((58, 27, -14.5), (46, 11, 1), {"-z": "name", "": "truss"}, fit="all")
        c.struts([(40, 14, -13), (76, 14, -13)], [(40, 22, -13), (76, 22, -13)], 0.6)
    with c.at(move(74, 0, 300)):
        with c.at(UP):
            c.loft([(0, slab(17, 17, 3)), (56, slab(10, 10, 2))], ["plate", "deck"], caps=(None, "dark"))
            c.loft([(56, slab(14, 14, 3)), (59, slab(22, 22, 4)), (66, slab(24, 24, 4)), (68, slab(20, 20, 4))], ["plate"], caps=("dark", "dark"))
            for i in range(8):
                p = slab(23.4, 23.4, 4.0)
                a, b = p[i], p[(i + 1) % 8]
                k = 1.045
                c.face(np.r_[a * k, 59.6], np.r_[b * k, 59.6], np.r_[b * k, 65.0], np.r_[a * k, 65.0], "solar", fit=2)
            c.struts([(0, 0, 68)], [(0, 0, 92)], 0.5)
            c.lamp((0, 0, 93), 2.0, "red")
        c.dish((5, 72, 0), (-0.4, 0.3, -1), 4.5)
    for i, x in enumerate((205, 268, 331)):                  # hangars, one of them open and lit
        with c.at(move(x, 0, 262)):
            c.lathe([(-36, 29), (36, 29)], 40, "plate", arc=(0, 180))
            for z in np.arange(-36, 37, 12):
                c.lathe([(z - 0.6, 28.8), (z - 0.6, 30), (z + 0.6, 30), (z + 0.6, 28.8)], 40, "truss", arc=(0, 180))
            c.cap(np.array([(29 * np.cos(t), 29 * np.sin(t)) for t in np.linspace(0, np.pi, 24)])[::-1], -36, "dark", -1)
            c.box((0, 11, -36.6), (42, 22, 1), {"-z": "dock", "": "hazard"}, fit=0 if i == 1 else 1)
            c.lamp((0, 26, -37.5), 1.6, "amber")
    for i in range(5):                                       # tanks and their lines
        with c.at(move(-230 + 34 * (i % 3), 0, 175 + 36 * (i // 3))):
            c.ball((0, 15, 0), 13, "plate", 28)
            with c.at(UP):
                c.lathe([(0, 8.5), (8, 9.5)][::-1], 20, "truss")
            c.tube((0, 1.5, 0), (40, 1.5, -40), 0.7, "pipe", 8)
    for _ in range(9):                                       # cans waiting for a lift
        x, z = g.uniform(190, 330), g.uniform(120, 200)
        with c.at(move(x, 0, z), turn("y", float(g.choice([0, 90])))):
            for k in range(int(g.integers(1, 4))):
                for q in range(int(g.integers(1, 4))):
                    c.box((k * 3.6, 1.6 + 3.2 * q, 0), (3.2, 3.1, 9), "accent", bevel=0.15)
    for i in range(10):                                      # tractors and tankers with their lights on
        x, z = [(-95, 0), (-30, 100), (0, 190), (95, 45), (-150, 95), (110, 155), (60, -30), (-60, 175), (200, 95), (-10, 60)][i]
        with c.at(move(x + g.uniform(-5, 5), 0, z), turn("y", g.uniform(0, 360))):
            c.box((0, 1.6, 0), (3.2, 2.2, 5.4), {"+z": "deck", "": "accent"}, bevel=0.3)
            c.box((0, 3.1, 0.8), (2.8, 1.2, 2.6), {"": "deck", "+y": "plate"}, bevel=0.2)
            if i % 2:
                with c.at(move(0, 2.4, -8)):
                    c.lathe([(-5, 0.1), (-5, 1.7), (5, 1.7), (5, 0.1)][::-1], 16, ["dark", "plate", "dark"])
                c.box((0, 0.8, -8), (3, 0.6, 10.6), "truss")
            for w in (-1, 1):
                c.lamp((w * 1.1, 1.4, 2.9), 0.5, "white"), c.lamp((w * 1.2, 1.4, -2.9), 0.35, "red")
            c.lamp((0, 4.2, 0.4), 0.6, "amber")
    for x, z in PADS:                                        # each pad's service arm
        with c.at(move(x + 54, 0, z + 16)):
            c.truss((0, 0, 0), (0, 30, 0), 4, r=0.3)
            c.truss((0, 22, 0), (-24, 22, -6), 3, r=0.25)
            c.box((0, 32, 0), (6, 4, 6), {"": "deck", "+y": "plate"}, bevel=0.4)
            c.lamp((0, 35.5, 0), 1.2, "amber")
            for q in range(3):
                t = np.linspace(0, 1, 9)
                L = np.stack([-22 + 22 * t, 21 - 26 * t * (1 - t) - 19 * t, -6 + 6 * t + q], 1)
                for u, v in zip(L[:-1], L[1:]):
                    c.tube(u, v, 0.3, "pipe", 6)
    for a in np.arange(0, 360, 7.5):                         # posts along the fence
        x, z = 60 + 330 * np.cos(np.radians(a)), 110 + 250 * np.sin(np.radians(a))
        c.struts([(x, 0, z)], [(x, 5, z)], 0.15)
        c.lamp((x, 5.4, z), 0.8, "warm")


def port_pictures(out, spec, rng):
    """The pads' markings in place of cans, the hall's lit fronts in place of cells (interiors.pictures' own)."""
    import interiors
    spare = dict(out)
    interiors.pictures(spare, spec, rng, "promenade")
    out["solar"] = spare["solar"]
    rgb = atlas.rgb
    c, _ = atlas.plating(rng, 768, 768, rgb("55585c"), [rgb("ffffff")], lo=96, detail=0.1, win=0.0)
    white, yel = rgb("d8dad6"), rgb("d2a52a")
    c.disc(384, 384, 356, 338, col=yel, rough=0.6)
    c.disc(384, 384, 250, 240, col=white, rough=0.6)
    for a in range(4):
                                                              # four ticks towards the middle
        x, y = [(376, 60), (376, 628), (60, 376), (628, 376)][a]
        c.rect(x, y, 16 if a < 2 else 80, 80 if a < 2 else 16, col=white)
    c.mask(atlas.text_mask(768, 768, [("%02d" % rng.integers(2, 40), 384, 384, 230, "mm")]), white, alpha=0.9)
    y, x = np.mgrid[0:768, 0:768]
    d = np.hypot(x - 384, y - 384)
    c.a *= (1 - 0.75 * np.exp(-(d / 120.0) ** 2) * (0.6 + 0.6 * atlas.noise(rng, 768, 768, 40, 4)))[..., None]     # scorched
    atlas.wear(c, rng, 1.8)
    out["can"] = c


def cloud_harbour(c):
    """A harbour that floats: decks and berths round a mast, hung under seven lifting bodies, a keel with the scoops
    and the ballast far below."""
    g = c.rng
    with c.at(UP):
        # the lifting bodies: one above the mast, six round it, gores and bands like a melon's
        for i, a in enumerate([None] + parts.around(6, 15)):
            r = 150.0 if a is None else g.uniform(105, 124)
            at = move(0, 0, 470) if a is None else turn("z", a) @ move(238, 0, g.uniform(285, 330))
            with c.at(at):
                t = np.linspace(-np.pi / 2, np.pi / 2, 25)
                c.lathe(np.stack([np.sin(t) * r * 0.92, np.maximum(np.cos(t), 1e-4) * r], 1), 48, "plate" if i % 2 else "accent", smooth=True, swap=True)
                for q in np.arange(0, 360, 30.0):
                    with c.at(turn("z", q)):
                        p = np.stack([np.cos(t) * r * 1.008, 0 * t, np.sin(t) * r * 0.928], 1)
                        c.struts(p[:-1], p[1:], 1.5)
                for h in (-0.45, 0.0, 0.45):
                    k = np.sqrt(1 - h * h) * r
                    c.lathe([(h * r * 0.92 - 3, k * 1.0), (h * r * 0.92 - 3, k * 1.025 + 1), (h * r * 0.92 + 3, k * 1.025 + 1), (h * r * 0.92 + 3, k)], 48, "truss")
                    for w in np.radians(np.arange(0, 360, 60)):
                        c.lamp((np.cos(w) * k * 1.03, np.sin(w) * k * 1.03, h * r * 0.92), 5, "red" if h == 0 else "white")
                c.lathe([(-0.92 * r - 16, 18), (-0.92 * r - 16, 26), (-0.80 * r, 30)], 24, ["dark", "deck"])
                A = np.stack([np.cos(np.radians(np.arange(0, 360, 45))) * r * 0.8, np.sin(np.radians(np.arange(0, 360, 45))) * r * 0.8, np.full(8, -0.55 * r)], 1)
                if a is None:
                    c.struts(A, A * (0.35, 0.35, 0) + (0, 0, 150 - 470), 1.0, "pipe")
                else:
                    c.struts(A, A * (0.3, 0.3, 0) + (-90, 0, 95 - 300), 1.0, "pipe")
        c.lathe([(-60, 34), (330, 26)], 32, "deck")          # the mast
        for z in np.arange(-40, 330, 45.0):
            c.lathe([(z - 4, 30), (z - 4, 42), (z + 4, 42), (z + 4, 30)], 32, ["dark", "accent", "dark"])
        for z, R, h in ((90, 186, 24), (30, 250, 34), (-34, 170, 26)):       # three decks, the middle one the widest
            c.lathe([(-h / 2 + z, 40), (-h / 2 + z, R * 0.86), (z - 0.1 * h, R), (z + 0.35 * h, R), (z + h / 2, R * 0.94), (z + h / 2, 40)], 96, ["dark", "dark", "deck", "plate", "plate"])
            for a in g.uniform(0, 360, 34):                  # what stands on them
                k = g.uniform(0.35, 0.86) * R
                with c.at(turn("z", a), move(k, 0, z + h / 2)):
                    q = g.uniform(8, 30)
                    c.box((0, 0, q / 2), (g.uniform(10, 24), g.uniform(10, 26), q), {"z": "dark", "": "deck"}, bevel=1)
        for i, a in enumerate(parts.around(8)):              # berths and their arms
            with c.at(turn("z", a)):
                c.truss((245, 0, 26), (318, 0, 26), 12)
                c.box((322, 0, 26), (16, 26, 16), {"z": "dark", "": "hazard"}, bevel=1)
                c.box((252, 0, 30), (10, 40, 26), {"+x": "dock", "": "plate"}, fit=[0, 2, 1, 3][i % 4])
                c.lamp((332, 9, 34), 4, "amber"), c.lamp((332, -9, 34), 4, "white")
                c.struts([(318, 0, 32)], [(188, 0, 100)], 1.1, "pipe")
        for a in parts.around(3, 30):                        # wings that make weather into power
            with c.at(turn("z", a)):
                c.truss((40, 0, -70), (190, 0, -120), 10)
                with c.at(move(196, 0, -122), turn("y", 90)):
                    c.lathe([(-26, 44), (-26, 48), (26, 40), (26, 36)][::-1], 40, ["truss", "dark", "truss", "plate"], closed=True)
                    for q in range(5):
                        with c.at(turn("z", 72 * q), turn("x", 28)):
                            c.box((20, 0, 0), (36, 1.2, 9), "plate")
                    c.ball((0, 0, 0), 6, "accent", 16)
        c.truss((0, 0, -60), (0, 0, -430), 26, r=1.5)        # the keel, its scoops, its ballast
        c.tube((0, 0, -60), (0, 0, -420), 6, "pipe", 12)
        for z in (-190, -270, -350):
            for a in parts.around(4, z):
                with c.at(move(z=z), turn("z", a)):
                    c.box((32, 0, 0), (30, 16, 24), {"+x": "dock", "": "dark"}, fit=1, bevel=1.5)
                    c.lamp((49, 0, 10), 3, "amber")
        c.lathe([(-478, 0.1), (-470, 26), (-440, 40), (-418, 30), (-412, 0.1)][::-1], 36, ["dark", "plate", "plate", "dark"], smooth=False)
        c.lamp((0, 0, -484), 8, "red")
        c.struts([(0, 0, 608)], [(0, 0, 660)], 1.2)
        c.lamp((0, 0, 662), 7, "red")


CLASSES = {f.__name__: f for f in (rain_port, cloud_harbour)}
LENGTHS = {"rain_port": 1000.0, "cloud_harbour": 1140.0}
TEXELS = {"rain_port": 1000.0 * 9.0, "cloud_harbour": 4800.0}
PICTURES = {"rain_port": port_pictures}
