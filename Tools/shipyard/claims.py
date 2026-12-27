#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Claims: what people put up where nobody has been long -- tanks on frames, a dish of nets, a station with its ring half
closed, farms under domes, sledges for a frozen sea, small shuttles; and one ship that is not theirs.

    tank_farm     one block of the farm, some 420 m; scenes set many side by side (craft frame, nose +Z)
    radio_net     a dish four kilometres wide of nets on ribs, its bowl open to +Z, the focus cabin on three legs
    young_station a wheel about Z, closed from RING0 to RING1 degrees, scaffolds and welders' lamps at both open ends
    ring_piece    the next eighteen degrees of it round the origin, two tugs clamped on (nose +Z the way it is pushed)
    dome_town     farms under ribs of glass on a moon: ground at y = 0, one unit TOWN metres (Craft.frame)
    sledges       a kit (kits.py) of 2 x 2 x 2 cargo sledges, runners down, nose +Z, pitch SLED metres
    shuttles      a kit of 2 x 2 x 2 station shuttles, nose +Z, pitch HOP metres
    moon_shards   a moon in twenty-seven pieces, a kit of 3 x 3 x 3 cells, each piece turned as it stood in the whole; its
                  direction is that of the spiral in shard_dirs(), the moon's radius SHARD metres, a cell's edge PIECE
    black_tangle  a ship of threads, nose +Z; those who fly it breathe something else and speak in chords
"""
import numpy as np
from scipy.spatial import SphericalVoronoi

import glide
import grown
import kits
from core import move, turn, size, ngon, slab
from grown import limb, smooth
from parts import around, frame, number, cans, tanks, bell, bridge, aerials, radiators
from stations import berthed, wheel

RING0, RING1 = -118.0, 146.0                                  # the young station's ring stands between these angles
TOWN, SLED, HOP = 1200.0, 190.0, 90.0
SHARD, PIECE = 1000.0, 1260.0


# ---- tanks on frames ----------------------------------------------------------------------------------------------------
def tank_farm(c):
    """A block of the farm: eighteen round tanks and four long ones in a cage, pipes, walks with lamps, a pump house."""
    g = c.rng
    c.cell = 14.0
    X, Y, Z = (-92.0, 0.0, 92.0), (-46.0, 46.0), (-150.0, -50.0, 50.0, 150.0)
    for i, z in enumerate(Z[:3]):
        for x in X:
            for y in Y:
                if g.random() < 0.08:
                    continue
                with c.at(move(x, y, z)):
                    r = 39.0
                    c.ball((0, 0, 0), r, "plate" if g.random() < 0.8 else "accent", 34)
                    c.lathe([(-3, r + 1.6), (3, r + 1.6), (3, r - 1), (-3, r - 1)], 40, "accent" if i % 2 else "truss", closed=True)
                    c.tube((0, r - 2, 0), (0, r + 7, 0), 5, "pipe", 12, caps="dark")
                    c.lamp((0, r + 9, 0), 2.2, "red" if g.random() < 0.3 else "amber")
    for x in (-108, -36, 36, 108):                            # the long ones, at the end
        c.tube((x, -70, 150), (x, 70, 150), 30, "plate", 30, caps="dark")
        for y in (-44, 0, 44):
            c.box((x, y, 150), (62, 4, 62), "truss")
        number(c, (x, 18, 180.6), (-1, 0, 0), (0, 1, 0), 22, int(g.integers(10, 99)))
    xs, ys, zs = (-146.0, -46.0, 46.0, 146.0), (-96.0, 0.0, 96.0), (-206.0, -100.0, 0.0, 100.0, 206.0)
    for x in xs:                                              # the cage
        for y in (ys[0], ys[2]):
            c.truss((x, y, zs[0]), (x, y, zs[-1]), 7, bays=30)
    for z in zs:
        for y in (ys[0], ys[2]):
            c.truss((xs[0], y, z), (xs[-1], y, z), 6, bays=22)
        for x in (xs[0], xs[-1]):
            c.truss((x, ys[0], z), (x, ys[2], z), 6, bays=14)
    for x in (-46, 46):                                       # pipes between the rows, risers to them
        for k, y in enumerate((-8, 0, 8)):
            c.tube((x + 3 * k, y, -196), (x + 3 * k, y, 120), 2.6, "pipe", 8)
        for z in Z[:3]:
            c.tube((x - 12, 0, z), (x + 12, 0, z), 3.2, "pipe", 8), c.ball((x, 0, z), 7, "dark", 14)
    for x in xs[::3]:                                         # walks along the outside with their lamps
        c.box((x * 1.03, 2, 0), (7, 1.2, 404), "dark")
        for z in np.linspace(-190, 190, 11):
            c.lamp((x * 1.055, 5, z), 2.4, "warm" if g.random() < 0.8 else "white")
    c.box((0, ys[2] + 15, -152), (92, 26, 66), {"y": "plate", "": "deck"}, bevel=5)
    c.greeble((-40, ys[2] + 28, -180), (0, 0, 56), (80, 0, 0), 30, 9, pipes=4)
    aerials(c, [(30, ys[2] + 30, -160)], 26)
    c.dish((-24, ys[2] + 40, -150), (0.3, 0.5, 0.8), 17)
    for x in (-1, 1):
        for y in (-1, 1):
            for z in (-1, 1):
                c.lamp((x * 150, y * 100, z * 210), 4.5, "red" if y > 0 else "white")


# ---- an ear for far stars --------------------------------------------------------------------------------------------------
def radio_net(c):
    """The dish: twenty-four curved ribs, eleven hoops, nets between them, the cabin at the focus, a small station behind."""
    g = c.rng
    c.cell = 60.0
    R, F = 2000.0, 1700.0                                     # radius, focal length
    y = lambda r: r * r / (4 * F)
    n = 24
    rs = np.linspace(150, R, 12)
    P = np.array([[(r * np.cos(t), r * np.sin(t), y(r)) for r in rs] for t in np.radians(around(n))])
    for p in P:                                               # a rib: two chords and what joins them
        q = p - np.stack([p[:, 0] * 0.0, p[:, 1] * 0.0, 26 + 120 * (1 - rs / R)], 1)
        c.struts(p[:-1], p[1:], 9.0), c.struts(q[:-1], q[1:], 9.0), c.struts(p, q, 6.0), c.struts(p[:-1], q[1:], 6.0)
        c.lamp(p[-1] + (0, 0, 16), 17, "red"), c.lamp(p[6] + (0, 0, 9), 8, "white")
    for j, r in enumerate(rs):                                # the hoops
        t = np.radians(np.linspace(0, 360, 97))
        h = np.stack([r * np.cos(t), r * np.sin(t), np.full(97, y(r))], 1)
        c.struts(h[:-1], h[1:], 7.0 if j % 3 else 11.0, "truss" if j < 11 else "hazard")
    for i in range(n):                                        # the nets themselves are too fine for a mesh, the scene draws them;
        for j in range(11):                                   # here and there a panel of foil is spread
            if g.random() < 0.26:
                t = np.radians([15.0 * i + 0.6, 15.0 * (i + 1) - 0.6])
                a, b = rs[j] + 9, rs[j + 1] - 9
                q = [(r * np.cos(s), r * np.sin(s), y(r) + 2) for r, s in ((a, t[0]), (b, t[0]), (b, t[1]), (a, t[1]))]
                c.face(*q, "rad"), c.face(*q[::-1], "rad")
    for a in around(3, 30):                                   # the legs and the cabin at the focus
        t = np.radians(a)
        c.truss((1150 * np.cos(t), 1150 * np.sin(t), y(1150)), (60 * np.cos(t), 60 * np.sin(t), F - 40), 46, bays=44)
    with c.at(move(z=F)):
        c.loft([(-70, ngon(12, 60)), (-40, ngon(12, 92)), (30, ngon(12, 92)), (62, ngon(12, 50))], ["plate", "deck", "plate"] * 4, caps=("accent", "dark"))
        c.lathe([(-110, 12), (-70, 34)], 24, "dark"), c.lamp((0, 0, 70), 22, "white")
        for a in around(6):
            c.lamp((98 * np.cos(np.radians(a)), 98 * np.sin(np.radians(a)), 0), 12, "amber")
        c.dish((0, 74, 40), (0.2, 0.7, 0.6), 60)
    with c.at(move(z=-190)):                                  # the station at its back: a drum, a mast, two ships in
        c.loft([(-150, ngon(16, 70)), (-110, ngon(16, 118)), (60, ngon(16, 118)), (150, ngon(16, 80))], ["plate", "deck"] * 8, caps=("dark", "dark"))
        c.truss((0, 0, -480), (0, 0, -150), 44)
        for s in (-1, 1):
            with c.at(move(s * 130, 0, -320), turn("y", 90 * s), size(0.7)):
                berthed(c, int(g.integers(4)))
        c.lamp((0, 0, -500), 20, "red")


# ---- a station being born ----------------------------------------------------------------------------------------------------
def scaffold(c, R, w, d, s):
    """Round an open end of the ring: a cage of girders, cranes, platforms, the welders' lamps.  s: which way it opens."""
    g = c.rng
    for y0, y1 in ((0, 60), (60, 120)):
        for x in (R + 34, R - d - 34):
            for z in (-w / 2 - 34, w / 2 + 34):
                c.truss((x, s * y0, z), (x, s * y1, z), 11)
        for x in (R + 34, R - d - 34):
            c.truss((x, s * y1, -w / 2 - 34), (x, s * y1, w / 2 + 34), 11)
        for z in (-w / 2 - 34, w / 2 + 34):
            c.truss((R + 34, s * y1, z), (R - d - 34, s * y1, z), 11)
    for _ in range(34):                                       # lamps on the raw edge
        u, v = g.uniform(-0.5, 0.5), g.uniform(0, 1)
        if abs(u) < 0.36 and 0.2 < v < 0.8:
            u = 0.44 * np.sign(u)
        c.lamp((R - v * d, s * g.uniform(2, 14), u * w), g.uniform(3.0, 6.5), "white" if g.random() < 0.75 else "blue")
    for z in (-0.3 * w, 0.3 * w):                             # two cranes that reach over the gap
        c.truss((R + 40, s * 20, z), (R + 74, s * 150, z), 12), c.box((R + 40, s * 14, z), (30, 26, 30), {"y": "deck", "": "accent"}, bevel=3)
        c.struts([(R + 74, s * 150, z)], [(R + 20, s * 156, z)], 1.4), c.lamp((R + 78, s * 152, z), 7, "red")


def young_station(c):
    """The wheel with a third of its ring still missing; girders already mark where it will be."""
    g = c.rng
    c.frame = (np.zeros(3), 1000.0)
    c.cell = 20.0
    R, w, d = 880.0, 190.0, 120.0
    wheel(c, R, w, d, spokes=6, trunk=46, hub=130, blocks=90, start=30.0, n=360, arc=(RING0, RING1))
    for a, s in ((RING0, -1), (RING1, 1)):
        with c.at(turn("z", a)):
            scaffold(c, R, w, d, s)
    q = np.arange(RING1 + 8, RING0 + 360 - 7, 3.0)            # what is still to be plated: bare girders through the gap
    for r in (R - 12, R - d + 12):
        for z in (-w / 2 + 14, w / 2 - 14):
            t = np.radians(q)
            P = np.stack([r * np.cos(t), r * np.sin(t), np.full(len(q), z)], 1)
            c.struts(P[:-1], P[1:], 2.6, "hazard")
    for k, a in enumerate(q):
        with c.at(turn("z", a)):
            if k % 2 == 0:
                for z in (-w / 2 + 14, w / 2 - 14):
                    c.struts([(R - 12, 0, z)], [(R - d + 12, 0, z)], 2.0)
                for r in (R - 12, R - d + 12):
                    c.struts([(r, 0, -w / 2 + 14)], [(r, 0, w / 2 - 14)], 2.0)
            if k % 4 == 0:
                c.lamp((R + 2, 0, 0), 5, "amber")
    c.loft([(-190, ngon(24, 70)), (-160, ngon(24, 128)), (160, ngon(24, 128)), (190, ngon(24, 70))], ["plate", "deck", "plate"] * 8, caps=("dark", "dark"))
    for s in (-1, 1):
        c.truss((0, 0, s * 190), (0, 0, s * 420), 34), c.lamp((0, 0, s * 430), 12, "red")
        with c.at(move(0, s * 30, s * 300), turn("x", 90 * s), size(0.55)):
            berthed(c, int(g.integers(4)))


def ring_piece(c):
    """Eighteen degrees of ring round the origin on their way to the gap, a tug at either end."""
    g = c.rng
    c.frame = (np.zeros(3), 1000.0)
    R, w, d = 880.0, 190.0, 120.0
    with c.at(move(-(R - d / 2)), turn("z", -9.0)):
        wheel(c, R, w, d, spokes=0, trunk=46, hub=130, blocks=8, start=30.0, n=360, arc=(0.0, 18.0))
    for s in (-1, 1):
        with c.at(move(0, s * 172, 0)):                       # a tug that pushes along +Z, arms on the piece
            c.loft([(-46, ngon(8, 20, 22.5)), (-30, ngon(8, 28, 22.5)), (34, ngon(8, 28, 22.5)), (52, ngon(8, 16, 22.5))], ["accent", "plate"] * 4, caps=("dark", "dark"))
            c.box((0, 24, 24), (26, 16, 26), "deck", bevel=3)
            for x in (-11, 11):
                bell(c, x, 0, -46, 8, 13, 20)
            c.truss((0, -s * 26, 10), (0, -s * 74, 10), 9), c.truss((0, -s * 26, -20), (0, -s * 74, -20), 9)
            for x, col in ((-32, "red"), (32, "green")):
                c.lamp((x, 0, 20), 4.5, col)
            c.lamp((0, 36, 24), 5, "amber"), c.lamp((0, 0, 56), 6, "white")
    for _ in range(18):
        c.lamp((g.uniform(-60, 60), s * g.uniform(130, 140), g.uniform(-90, 90)), 3.4, "white")


# ---- farms on a moon -----------------------------------------------------------------------------------------------------------
def dome_town(c):
    """Seven domes of ribs and glass over fields, tunnels between them, a landing field, masts; the ground is y = 0."""
    g = c.rng
    c.frame = (np.zeros(3), TOWN)
    c.cell = 16.0
    spots = [(0.0, 0.0, 190.0), (-330.0, 90.0, 130.0), (310.0, -60.0, 150.0), (60.0, 370.0, 120.0), (-250.0, -270.0, 140.0), (180.0, -370.0, 105.0), (420.0, 260.0, 95.0)]
    for i, (x, z, r) in enumerate(spots):
        h = 0.62 * r
        with c.at(move(x, 0, z)):
            t = np.radians(np.linspace(0, 360, 49))
            wall_ = np.stack([r * np.sin(t[:-1]), r * np.cos(t[:-1])], 1)
            glide.wall(c, wall_ * 1.05, 0, 16, "deck", wall_ * 1.03)
            glide.land(c, wall_ * 1.03, 16, "plate", inner=wall_ * 0.97)
            glide.land(c, wall_ * 0.98, 9, "name", rows=11, rise=lambda a, b: 5 * np.sin(a / 17) * np.sin(b / 21))
            for _ in range(int(r / 6)):                       # houses and trees among the fields
                a, q = g.uniform(0, 6.28), r * 0.86 * np.sqrt(g.random())
                s = g.uniform(5, 11)
                c.box((q * np.sin(a), 9 + 0.6 * s, q * np.cos(a)), (s, 1.4 * s, 1.3 * s), {"y": "plate", "": "deck"})
                if g.random() < 0.5:
                    c.lamp((q * np.sin(a) + s, 11 + s, q * np.cos(a)), 2.2, "warm")
            m, k = 9, 24                                      # the ribs: meridians, circles, one slant each
            b = np.linspace(0, np.pi / 2, m)
            G = np.array([[(r * np.cos(v) * np.sin(u), 16 + h * np.sin(v), r * np.cos(v) * np.cos(u)) for v in b] for u in np.radians(around(k))])
            for u in range(k):
                nxt = G[(u + 1) % k]
                c.struts(G[u][:-1], G[u][1:], 1.5 if u % 3 else 2.6)
                c.struts(G[u][:-1], nxt[:-1], 1.1)
                c.struts(G[u][:-2], nxt[1:-1], 0.7)
            c.box((0, 16 + h, 0), (13, 7, 13), "dark", bevel=2)
            c.lamp((0, 24 + h, 0), 5, "red")
            for a in around(8, 10 * i):
                c.lamp((r * 1.07 * np.sin(np.radians(a)), 20, r * 1.07 * np.cos(np.radians(a))), 3.2, "warm")
            c.lamp((0, 13, 0), 9, "warm")
    for i, j in ((0, 1), (0, 2), (0, 3), (0, 4), (4, 5), (2, 6)):                      # tunnels
        a, b = np.array(spots[i][:2]), np.array(spots[j][:2])
        d = (b - a) / np.linalg.norm(b - a)
        p, q = a + d * spots[i][2] * 1.04, b - d * spots[j][2] * 1.04
        c.tube((p[0], 7, p[1]), (q[0], 7, q[1]), 9, "deck", 14)
        for s in np.linspace(0.1, 0.9, 5):
            e = p + (q - p) * s
            c.box((e[0], 6, e[1]), (22, 13, 22), "truss"), c.lamp((e[0], 17, e[1]), 2.2, "amber")
    for x, z in ((-90, -520), (60, -540)):                    # the field, a shuttle on it
        glide.wall(c, np.stack([52 * np.sin(np.radians(np.arange(0, 360, 10))), 52 * np.cos(np.radians(np.arange(0, 360, 10)))], 1) + (x, z), 0, 5, "hazard")
        glide.land(c, np.stack([52 * np.sin(np.radians(np.arange(0, 360, 10))), 52 * np.cos(np.radians(np.arange(0, 360, 10)))], 1) + (x, z), 5, "dark", rows=4)
        for a in around(12):
            c.lamp((x + 50 * np.sin(np.radians(a)), 7, z + 50 * np.cos(np.radians(a))), 2.4, "blue")
    with c.at(move(-90, 18, -520), size(0.9)):
        _shuttle(3)(c)
    for x, z in ((-480, -120), (500, 60), (-90, 560)):
        c.truss((x, 0, z), (x, 150, z), 10), c.dish((x, 126, z), (0.4, 0.5, 0.4), 22), c.lamp((x, 156, z), 6, "red")
    cans(c, (-430, 14, -380), (5, 2, 4), (18, 14, 26), miss=0.25)


# ---- on the ice ------------------------------------------------------------------------------------------------------------------
def _sledge(k):
    """A sledge as long as a street: two runners, a frame of girders, its load, a house over the bow."""
    def make(c):
        g = np.random.default_rng(40 + k)
        L, w = g.uniform(112, 150), g.uniform(36, 48)
        for s in (-1, 1):
            z = np.linspace(-L / 2, L / 2, 15)
            up = np.clip((z - 0.32 * L) / (0.18 * L), 0, 1) ** 2 * 13
            P = np.stack([np.full(15, s * w * 0.44), up + 2, z], 1)
            for a, b in zip(P[:-1], P[1:]):
                c.tube(a, b, 2.4, "plate", 8)
            for q in np.linspace(-0.44, 0.36, 7) * L:
                c.struts([(s * w * 0.44, 3, q)], [(s * w * 0.32, 18, q + 4)], 1.1), c.struts([(s * w * 0.44, 3, q)], [(s * w * 0.32, 18, q - 6)], 1.1)
            c.truss((s * w * 0.32, 19, -L * 0.47), (s * w * 0.32, 19, L * 0.42), 4.5)
        for q in np.linspace(-0.44, 0.38, 6) * L:
            c.truss((-w * 0.32, 19, q), (w * 0.32, 19, q), 4)
        c.box((0, 22, -2), (w * 0.86, 1.6, 0.90 * L), "dark")
        kind = k % 4
        if kind == 0:
            cans(c, (0, 40, -0.10 * L), (2, 2, 4), (w * 0.38, 15, 19), miss=0.12)
        elif kind == 1:
            for q in np.linspace(-0.34, 0.12, 3) * L:
                c.ball((0, 41, q), 17, "plate", 28), c.box((0, 26, q), (26, 8, 26), "truss")
        elif kind == 2:
            c.box((0, 38, -0.10 * L), (w * 0.8, 30, 0.6 * L), {"y": "plate", "": "deck"}, bevel=4)
            c.greeble((-w * 0.3, 53, -0.36 * L), (0, 0, 0.5 * L), (w * 0.6, 0, 0), 26, 6, pipes=3)
        else:
            c.tube((0, 42, -0.40 * L), (0, 42, 0.20 * L), 17, "accent", 26, caps="dark")
            for q in np.linspace(-0.36, 0.16, 5) * L:
                c.box((0, 40, q), (36, 38, 2.4), "truss")
        with c.at(move(0, 22, 0.36 * L)):
            c.box((0, 9, 0), (w * 0.62, 18, 20), {"y": "plate", "": "deck"}, bevel=3), c.box((0, 23, -1), (w * 0.44, 10, 13), {"y": "plate", "": "deck"}, bevel=2)
            c.truss((w * 0.2, 28, -4), (w * 0.2, 50, -4), 2.6), c.lamp((w * 0.2, 52, -4), 2.6, "red")
            for s in (-1, 1):
                c.lamp((s * w * 0.24, 12, 12), 3.4, "white")
        for s in (-1, 1):
            for q in (-0.44, 0.0):
                c.lamp((s * w * 0.42, 24, q * L), 2.0, "amber")
        c.lamp((0, 26, -L * 0.48), 2.8, "red")
    return make


def sledges(c):
    """Eight sledges."""
    def low(f):
        def g(c):
            with c.at(move(0, -30, 0)):
                f(c)
        return g
    kits.kit(c, 2, SLED, [low(_sledge(k)) for k in range(8)])


def _shuttle(k):
    """A shuttle: a blunt body with a flat belly, stub wings turned up at the tips, two drives, a lit cabin."""
    def make(c):
        g = np.random.default_rng(60 + k)
        L, w, h = g.uniform(44, 58), g.uniform(12, 16), g.uniform(9, 12)

        def sec(z, a, b, y=0.0):
            return (z, [(-a, -0.42 * b + y), (a, -0.42 * b + y), (a * 1.06, -0.05 * b + y), (a * 0.62, 0.52 * b + y), (-a * 0.62, 0.52 * b + y), (-a * 1.06, -0.05 * b + y)])
        c.loft([sec(-0.50 * L, 0.42 * w, 0.8 * h), sec(-0.36 * L, 0.52 * w, h), sec(0.18 * L, 0.50 * w, h), sec(0.38 * L, 0.36 * w, 0.72 * h, -0.4), sec(0.50 * L, 0.12 * w, 0.26 * h, -1.6)],
               ["dark", "plate", "deck", "plate", "deck", "plate"], caps=("dark", "plate"))
        c.box((0, 0.46 * h, 0.25 * L), (0.56 * w, 2.0, 5.5), "deck", bevel=0.6)
        for s in (-1, 1):
            a = [(s * 0.50 * w, -1.5, -0.42 * L), (s * 0.50 * w, -1.5, 0.02 * L), (s * 1.18 * w, -0.4, -0.26 * L), (s * 1.18 * w, -0.4, -0.44 * L)]
            t = np.array([0, 0.5, 0])
            q = [np.array(p) for p in a]
            c.face(q[0] + t, q[1] + t, q[2] + t, q[3] + t, "accent"), c.face(q[3] - t, q[2] - t, q[1] - t, q[0] - t, "plate")
            c.face(q[3] + t, q[2] + t, q[1] + t, q[0] + t, "accent"), c.face(q[0] - t, q[1] - t, q[2] - t, q[3] - t, "plate")
            c.box((s * 1.18 * w, 1.6, -0.36 * L), (0.7, 5.4, 0.15 * L), "accent")
            c.lamp((s * 1.20 * w, 4.6, -0.36 * L), 0.9, "red" if s > 0 else "green")
            bell(c, s * 0.21 * w, 0, -0.5 * L, 2.9, 4.2, 16)
        c.lamp((0, 0.62 * h, -0.30 * L), 0.9, "white"), c.lamp((0, -0.1 * h, 0.50 * L), 1.0, "white")
    return make


def shuttles(c):
    """Eight shuttles."""
    kits.kit(c, 2, HOP, [_shuttle(k) for k in range(8)])


# ---- the other kind ------------------------------------------------------------------------------------------------------------
def black_tangle(c):
    """No hull: some ninety threads that run side by side from bow to stern, wind round each other and part again, knots
    where they meet, and in the middle something that glows."""
    g = c.rng
    L = 900.0
    n = 88
    t = np.linspace(0, 1, 74)
    body = lambda s: 118 * np.sin(np.pi * s ** 0.8) ** 0.8 * (1 + 0.22 * np.sin(9.0 * s + 1.0)) + 6
    for i in range(n):
        a0, turns, rr = g.uniform(0, 6.28), g.choice([-1, 1]) * g.uniform(0.3, 1.5), g.uniform(0.25, 1.05)
        a = a0 + 6.28 * turns * t + 0.5 * np.sin(6.28 * (t * g.uniform(1, 3) + g.random()))
        r = body(t) * rr * (1 + 0.30 * np.sin(6.28 * (t * g.uniform(1.5, 4.0) + g.random())))
        s0, s1 = g.uniform(-0.06, 0.03), g.uniform(0.97, 1.10)
        z = L * (s0 + (s1 - s0) * t - 0.5)
        line = np.stack([r * np.cos(a), 0.78 * r * np.sin(a), z], 1)
        fat = g.uniform(1.6, 5.8) * (0.35 + 0.65 * np.sin(np.pi * np.clip(t, 0.02, 0.98)) ** 0.5)
        limb(c, line, fat, "plate" if g.random() < 0.7 else "dark", 6, 1, 9, 0.10)
        for j in g.integers(6, 68, 2):
            c.lamp(line[j], g.uniform(2.0, 4.0), ("green", "blue", "amber")[int(g.integers(3))])
        for k in (0, -1):
            c.lamp(line[k], 3.2, "green" if k else "amber")
    for i in range(9):                                        # knots and what lives in them
        s = 0.12 + 0.095 * i
        a = g.uniform(0, 6.28)
        r = 0.42 * body(np.array(s))
        c.ball((r * np.cos(a), 0.78 * r * np.sin(a), L * (s - 0.5)), g.uniform(15, 30), "dark" if i % 3 else "glow", 22, squash=g.uniform(0.7, 1.1))
    for i in range(22):                                       # long feelers ahead and astern
        e = 1 if i % 3 else -1
        a, q = g.uniform(0, 6.28), g.uniform(160, 330)
        p = np.array([14 * np.cos(a), 11 * np.sin(a), e * 0.47 * L])
        d = np.array([np.cos(a), np.sin(a), 0.0])
        line = smooth([p, p + d * 0.12 * q + (0, 0, e * 0.35 * q), p + d * 0.34 * q + (0, 0, e * 0.7 * q), p + d * g.uniform(0.3, 0.7) * q + (0, 0, e * q)], 26)
        limb(c, line, np.linspace(3.4, 0.7, 26), "plate", 6, 1, 4), c.lamp(line[-1], 3.6, "green" if e > 0 else "blue")


# ---- a moon in pieces ----------------------------------------------------------------------------------------------------------
def shard_dirs(n=27):
    """Where the pieces stood: a spiral over the sphere, the same in the scene's vertex stage."""
    i = np.arange(n)
    y = 1 - 2 * (i + 0.5) / n
    r = np.sqrt(1 - y * y)
    return np.stack([r * np.cos(2.39996323 * i), y, r * np.sin(2.39996323 * i)], 1)


def moon_shards(c):
    """The pieces: old crust with craters outside, broken rock down their sides, the edges of neighbours fit together."""
    g = c.rng
    D = shard_dirs()
    sv = SphericalVoronoi(D)
    sv.sort_vertices_of_regions()
    unit = lambda v: v / np.linalg.norm(v, axis=-1, keepdims=True)
    K, F = g.normal(size=(26, 3)), g.uniform(0, 6.28, 26)
    K = unit(K) * np.geomspace(3, 26, 26)[:, None]
    lumps = lambda p, e=0.9: (np.sin(p @ K.T + F) / np.linalg.norm(K, axis=1) ** e).sum(-1)
    pits = [(unit(g.normal(size=3)), 0.035 * (0.24 / 0.035) ** g.random() ** 2) for _ in range(170)]

    def crust(d):
        h = 1 + 0.012 * lumps(d)
        for q, r in pits:
            x = np.arccos(np.clip(d @ q, -1, 1)) / r
            h = h + r * 0.16 * np.where(x < 1, x * x - 0.75, 0.25 * np.exp(-((x - 1) / 0.22) ** 2) * (x < 1.9))
        return h

    def jag(d):                                               # the break wanders; for both neighbours alike
        return unit(d + 0.030 * np.stack([lumps(d * 1.9 + k, 0.6) for k in (0.0, 5.0, 11.0)], -1))

    def shard_(k):
        def make(c):
            V = sv.vertices[sv.regions[k]]
            B = []
            for a, b in zip(V, np.roll(V, -1, 0)):
                m = max(int(np.linalg.norm(b - a) / 0.026), 2)
                B += [unit(a + (b - a) * t / m) for t in range(m)]
            B = np.array(B + B[:1])
            E, mid, z = jag(B), D[k], 0.72 * SHARD * D[k]
            s = np.linspace(0, 1, 22)[:, None, None] ** 0.85
            d = unit(mid + (E - mid) * s)
            top = d * crust(d)[..., None]
            q = np.linspace(0, 1, 15)[1:, None]
            deep = 0.36 + 0.05 * lumps(E * 2.0)
            rho = crust(E) * (1 - q) + deep * q
            pull = 1 - 0.16 * q ** 1.4 + 0.020 * lumps(np.stack([E * (1 + 3 * v) for v in q[:, 0]]) * 1.7, 0.45) * np.minimum(3 * q, 1)
            side = unit(mid + (E - mid) * pull[..., None]) * rho[..., None]
            floor_ = side[-1] + (0.40 * mid - side[-1]) * np.linspace(0, 1, 9)[:, None, None]
            floor_ = floor_ + mid * (0.02 * lumps(floor_ * 6, 0.5) * np.minimum(4 * np.linspace(0, 1, 9)[:, None], 1))[..., None]
            for P, out in ((top, mid), (np.concatenate([top[-1:], side]), None), (floor_, -mid)):
                P = P * SHARD - z
                i, j = len(P) // 2, P.shape[1] // 3
                n = np.cross(P[i, j + 1] - P[i, j], P[i + 1 if i + 1 < len(P) else i, j] - P[i - 1, j])
                away = out if out is not None else (P[i, j] + z) - mid * ((P[i, j] + z) @ mid)
                glide.sheet(c, P if n @ away > 0 else P[:, ::-1], "rock")
        return make
    kits.kit(c, 3, PIECE, [shard_(k) for k in range(27)])


def fields(out, spec, rng):
    """The yard's usual sheet, but the name's strip shows farmland from above (glide.py)."""
    b = {}
    glide.pictures(b, spec, rng)
    out["name"] = b["name"]


CLASSES = {f.__name__: f for f in (tank_farm, radio_net, young_station, ring_piece, dome_town, sledges, shuttles, black_tangle, moon_shards)}
LENGTHS = dict(tank_farm=430.0, radio_net=4000.0, young_station=1000.0, ring_piece=500.0, dome_town=TOWN, sledges=2 * SLED, shuttles=2 * HOP, black_tangle=1100.0, moon_shards=3 * PIECE)
TEXELS = dict(tank_farm=430.0 * 11.0, radio_net=4000.0 * 1.6, young_station=1000.0 * 7.0, ring_piece=500.0 * 9.0, dome_town=TOWN * 7.0, sledges=2 * SLED * 14.0, shuttles=2 * HOP * 24.0, moon_shards=3 * PIECE * 0.8)
PICTURES = {"dome_town": fields, "black_tangle": grown.pictures}
SHADES = {k: kits.shade for k in ("sledges", "shuttles", "moon_shards")}
