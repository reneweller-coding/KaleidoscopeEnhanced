#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""The worn and the lost: a station's wheel with a piece torn out of it, the old ships of people who had to leave, a hull
so long that it takes minutes to go by, a freighter that lies dead in its ice, a base in the mud under tall trees, and
the dark stones an ore prospector lives among.
"""
import numpy as np

from core import basis, move, turn, size, ngon, slab
import atlas
import interiors
import kits
import parts
import rooms
import ships
import stations
from grown import limb, patch, smooth
from parts import around, radiators, aerials
from places import climb
from stations import UP


# ---- the torn wheel ---------------------------------------------------------------------------------------------------
TORN = (0.0, 286.0)                                           # degrees of the ring that are left
RIM, WIDE, DEEP = 780.0, 220.0, 160.0


def rim_profile(R, w, d):
    """The ring's section, as stations.wheel() has it."""
    k = 0.16 * d
    return [(-w / 2 + k, R), (w / 2 - k, R), (w / 2, R - k), (w / 2, R - 0.62 * d), (w / 2 - 1.6 * k, R - d), (-w / 2 + 1.6 * k, R - d),
            (-w / 2, R - 0.62 * d), (-w / 2, R - k)], ["plate", "plate", "deck", "deck", "plate", "deck", "deck", "plate"]


def tear(c, R, w, d, a0, way):
    """The torn end of a ring at a0 degrees, going on in rags for `way` (1, -1): strips of its skin, some bent outwards,
    its floors, the ribs and stringers, pipes that hang out."""
    g = c.rng
    prof, regs = rim_profile(R, w, d)
    on = lambda r, z, a: np.array([r * np.cos(np.radians(a)), r * np.sin(np.radians(a)), z])
    for i in range(8):
        p, q = np.array(prof[i], float), np.array(prof[(i + 1) % 8], float)
        n = max(int(round(np.linalg.norm(q - p) / 17.0)), 1)
        m = np.array([-(q - p)[1], (q - p)[0]]) / np.linalg.norm(q - p)              # outwards, (z, r)
        for j in range(n):
            A, B = p + (q - p) * j / n, p + (q - p) * (j + 1) / n
            e = 0.6 + 9.0 * g.beta(1.1, 2.4)
            arc = (a0, a0 + e) if way > 0 else (a0 - e, a0)
            c.lathe([A, B], 4, regs[i], arc=arc), c.lathe([B, A], 4, "dark", arc=arc)
            if g.random() < 0.55:                             # its end, bent
                a = a0 + way * e
                L, t = g.uniform(8, 30), g.uniform(0.3, 1.3) * g.choice([-0.5, 1.0])
                along = np.array([-np.sin(np.radians(a)), np.cos(np.radians(a)), 0.0]) * way
                out = on(m[1], 0, a) + np.array([0, 0, m[0]])
                u, v = on(A[1], A[0], a), on(B[1], B[0], a)
                s = L * (along * np.cos(t) + out * np.sin(t))
                k = g.uniform(0.2, 0.8)
                x = [u, v, v + s * k, u + s]
                x = x if way > 0 else x[::-1]
                c.face(*x, regs[i]), c.face(*x[::-1], "dark")
    for r in np.linspace(R - 0.84 * d, R - 0.16 * d, 5):      # the floors, seen from the side
        n = 9
        zs = np.linspace(-0.43 * w, 0.43 * w, n + 1)
        for z0, z1 in zip(zs[:-1], zs[1:]):
            e = 0.8 + 7.5 * g.beta(1.2, 2.2)
            arc = (a0, a0 + e) if way > 0 else (a0 - e, a0)
            c.lathe([(z0, r), (z1, r)], 4, "dark", arc=arc), c.lathe([(z1, r - 1.6), (z0, r - 1.6)], 4, "plate", arc=arc)
            if g.random() < 0.5:                              # walls of rooms that are open now
                a = a0 + way * g.uniform(0.2, 0.8) * e
                x = [on(r, z0, a), on(r, z1, a), on(r - 22, z1, a), on(r - 22, z0, a)]
                c.face(*x, "deck"), c.face(*x[::-1], "deck")
    P = np.array(prof)
    for k in range(5):                                        # ribs, each with less of it left
        a = a0 + way * (1.6 + 2.4 * k)
        for i in range(8):
            if g.random() < 0.16 + 0.16 * k:
                continue
            u, v = P[i], P[(i + 1) % 8]
            c.struts([on(u[1], u[0], a)], [on(v[1], v[0], a)], 3.0)
    for i in range(8):                                        # stringers
        t = a0 + way * np.linspace(0, 2 + 11 * g.beta(1.5, 2.0), 7)
        q = np.array([on(P[i][1], P[i][0], a) for a in t])
        q[3:] += np.cumsum(g.normal(0, 3.0, (4, 3)), 0)
        c.struts(q[:-1], q[1:], 1.9)
    for _ in range(26):                                       # pipes and cables
        r, z = g.uniform(R - 0.95 * d, R - 0.05 * d), g.uniform(-0.45, 0.45) * w
        n, L = 9, g.uniform(25, 150)
        q = on(r, z, a0) + np.outer(np.linspace(0, L, n), np.array([-np.sin(np.radians(a0)), np.cos(np.radians(a0)), 0.0]) * way)
        q += np.cumsum(g.normal(0, 0.06 * L, (n, 3)), 0) * np.linspace(0, 1, n)[:, None]
        q = smooth(q, 14)
        rr = g.uniform(0.7, 2.4)
        for u, v in zip(q[:-1], q[1:]):
            c.tube(u, v, rr, "pipe", 6)


def torn_wheel(c):
    """A star station after the accident: a fifth of its wheel is gone, a spoke hangs loose, half the lights are out;
    where the ring ends somebody has begun to shut it with plates and girders."""
    g = c.rng
    R, w, d = RIM, WIDE, DEEP
    a0, a1 = TORN
    with c.at(UP):
        stations.wheel(c, R, w, d, spokes=6, trunk=72, hub=145, docks=13, ships=0.0, blocks=90, arc=(a0, a1), start=20)
        tear(c, R, w, d, a1, 1), tear(c, R, w, d, a0, -1)
        t = np.radians(320)                                   # the spoke whose end is gone: a stub with a frayed head
        u, v = np.array([np.cos(t), np.sin(t), 0]), np.array([-np.sin(t), np.cos(t), 0])
        with c.at(turn("z", 320)):
            c.box((255, 0, 0), (220, 72, 82), {"y": "deck", "z": "deck", "": "plate"}, bevel=10)
            for f in (170, 235, 300, 352):
                c.box((f, 0, 0), (13, 84, 95), "truss", bevel=3)
            for _ in range(40):
                y, z = g.uniform(-34, 34), g.uniform(-40, 40)
                L = g.uniform(15, 95)
                p = np.array([364.0, y, z])
                q = p + np.array([L, g.normal(0, 0.25 * L), g.normal(0, 0.25 * L)])
                c.struts([p], [q], g.uniform(0.8, 2.6), str(g.choice(["truss", "pipe", "plate"])))
            for _ in range(12):
                with c.at(move(g.uniform(364, 400), g.uniform(-34, 34), g.uniform(-40, 40)), turn("x", g.uniform(0, 180)), turn("y", g.uniform(-30, 30))):
                    c.box((0, 0, 0), (g.uniform(20, 60), 1.0, g.uniform(8, 26)), {"y": "deck", "": "truss"})
        for a, way in ((a1, 1), (a0, -1)):                    # what the repair crews have put up: girders, lamps
            with c.at(turn("z", a - way * 3)):
                for z in (-78, 78):
                    c.truss((R - d - 60, 0, z), (R + 60, 0, z), 14)
                    c.lamp((R + 64, 0, z), 9, "amber"), c.lamp((R - d - 64, 0, z), 9, "amber")
                c.truss((R + 50, 0, -90), (R + 50, 0, 90), 14)
        for _ in range(70):                                   # what drifts in the gap
            a = np.radians(g.uniform(a1 + 6, a0 + 354))
            r = R - d / 2 + g.normal(0, 95)
            with c.at(move(r * np.cos(a), r * np.sin(a), g.normal(0, 90)), turn("x", g.uniform(0, 360)), turn("y", g.uniform(0, 360))):
                q = g.random()
                if q < 0.45:
                    c.box((0, 0, 0), (g.uniform(6, 34), 1.0, g.uniform(8, 50)), {"+y": "plate", "-y": "dark", "": "truss"})
                elif q < 0.7:
                    c.box((0, 0, 0), (9, 9, 26), "can", fit=int(g.integers(9)))
                elif q < 0.85:
                    c.truss((0, 0, -30), (0, 0, 30), 9)
                else:
                    kits.shard(c, g.uniform(20, 44), g.uniform(16, 34), g.uniform(34, 70), gone=0.6)
        stations.core(c, -300, 300, 150, steps=7)
        stations.pole(c, 300, 112, 1, 0)
        radiators(c, -290, -190, 150, 290, around(4, 45), 2)
        aerials(c, [(140, 0, 80), (0, 150, 120), (-150, 0, 40)], 100)


# ---- those who had to leave -------------------------------------------------------------------------------------------
FLEET = 480.0                                                 # one cell of the kit, metres


def tramp(c):
    """A small old trader that has taken on what it could: tanks, boxes and a strapped-on shed."""
    g = c.rng
    parts.bow(c, 118, 40, 36, 40, "wedge", greeble=14)
    parts.drum(c, 60, 112, 38, bands=1, n=40)
    parts.hold(c, -72, 54, 74, 60, ribs=4, greeble=26)
    for s in (-1, 1):
        c.truss((s * 42, -6, -56), (s * 42, -6, 56), 8)
        for z in (-44, -8, 28):
            c.box((s * 57, g.uniform(-14, 2), z), (24, 25, 32), "can", fit=int(g.integers(9)))
    c.box((0, 38, -20), (46, 16, 78), {"x": "deck", "z": "deck", "": "plate"}, bevel=2)
    parts.bridge(c, -8, 46, 30, 24, 12, 30)
    for a in (30, 150, 270):
        with c.at(move(z=-84), turn("z", a)):
            parts.vane(c, 30, 88, 44, 22, -26, cells=2)
    parts.drive_block(c, -72, 68, 56, 44, [(-0.42, 0.0), (0.42, 0.0)], 15, greeble=20)


def barge(c):
    """A harbour tug with a raft of cans before it: people live in the cans, and some have windows cut into them."""
    g = c.rng
    c.truss((0, 0, -60), (0, 0, 190), 16)
    for i, z in enumerate(np.linspace(-34, 172, 7)):
        for x in (-1, 1):
            for y in (-1, 0, 1):
                if g.random() < 0.08:
                    continue
                q = g.random()
                c.box((x * 23, y * 23, z), (22, 21, 31), {"x": "deck", "y": "plate", "z": "dark"} if q < 0.4 else "can", fit=None if q < 0.4 else int(g.integers(9)), bevel=0)
        parts.frame(c, z + 17, 74, 78, 3, 3)
    c.loft([(-150, slab(52, 44, 9)), (-100, slab(60, 50, 9)), (-62, slab(44, 38, 8))], ["deck", "plate", "plate", "plate", "deck", "plate", "plate", "plate"])
    c.box((0, 32, -108), (30, 16, 34), {"x": "deck", "z": "deck", "": "plate"}, bevel=2)
    parts.drive_block(c, -150, 56, 48, 34, [(-0.45, 0.45), (0.45, 0.45), (-0.45, -0.45), (0.45, -0.45)], 9, greeble=18)
    for a in around(4, 45):
        with c.at(move(z=-128), turn("z", a)):
            parts.vane(c, 28, 74, 40, 20, -20, cells=2)


def ark(c):
    """Two unlike hulls lashed side by side with girders, a tent of foil between them."""
    g = c.rng
    with c.at(move(-34, 0, 10)):
        c.loft([(-150, slab(48, 44, 9)), (100, slab(48, 44, 9)), (160, slab(22, 18, 4))], ["deck", "plate", "accent", "plate", "deck", "plate", "plate", "plate"])
        c.greeble((-20, 22, -140), (0, 0, 230), (40, 0, 0), 46, 7, pipes=4)
        parts.drive_block(c, -150, 46, 42, 30, [(-0.4, 0), (0.4, 0)], 9, greeble=14)
    with c.at(move(38, -8, -24)):
        parts.spine(c, -130, 130, 18, collars=3)
        for z in np.linspace(-94, 94, 5):
            c.ball((0, 0, z), 21, str(g.choice(["plate", "accent", "pipe"])), 24)
        c.lathe([(120, 1e-3), (120, 20), (150, 20), (168, 11), (168, 1e-3)], 24, ["dark", "deck", "plate", "dark"])
        parts.drive_block(c, -130, 34, 34, 28, [(0, 0)], 12, greeble=12)
    for z in (-110, -30, 50, 110):
        c.truss((-34, 10, z), (38, 2, z), 9)
    P = np.array([[(-20 + 50 * u, 24 + 8 * np.sin(np.pi * u) + g.normal(0, 1.4), -90 + 170 * v) for u in np.linspace(0, 1, 9)] for v in np.linspace(0, 1, 19)])
    patch(c, P[::-1], "pipe", 2, 3), patch(c, P, "pipe", 2, 3)
    for a in (60, 120, 240, 300):
        with c.at(move(z=-120), turn("z", a)):
            parts.vane(c, 40, 86, 46, 24, -30, cells=2)


def old_ring(c):
    """A ring ship from an earlier century: its wheel no longer turns."""
    c.tube((0, 0, -120), (0, 0, 150), 15, "plate", 18)
    parts.crew_ring(c, 40, 118, 34, 24, spokes=4, blocks=10)
    parts.drum(c, 110, 170, 30, bands=1, n=40)
    for a in around(6, 30):
        with c.at(turn("z", a)):
            c.tube((32, 0, -100), (32, 0, -10), 15, "plate", 16, caps="dark")
    parts.drive_block(c, -120, 66, 66, 40, [(-0.4, -0.4), (0.4, -0.4), (-0.4, 0.4), (0.4, 0.4)], 12, greeble=18)


def flotilla(c):
    """Eight ships of those who had to leave, no two alike, in the cells of a kit (kits.py)."""
    def at_berth(kind):
        def f(c):
            with c.at(move(z=200)):
                stations.berthed(c, kind)
        return f
    kits.kit(c, 2, FLEET, [tramp, at_berth(1), barge, at_berth(2), ark, tramp, old_ring, at_berth(0)])


# ---- the long hull ----------------------------------------------------------------------------------------------------
LONG = 4200.0


def long_hull(c):
    """A bulk carrier four kilometres long, made to be seen from below: two keels with a lit canyon between them, holds
    whose doors carry their numbers, open bays with small craft in them, cranes, pipes a tunnel could be laid in."""
    g = c.rng
    c.cell = 24.0
    W, Z0, Z1 = 640.0, -1700.0, 1640.0
    c.loft([(Z0, slab(W * 0.94, 210, 50) + (0, 95)), (Z0 + 260, slab(W, 230, 56) + (0, 95)), (Z1 - 200, slab(W, 230, 56) + (0, 95)), (Z1, slab(W * 0.9, 200, 50) + (0, 90))],
           ["deck", "plate", "plate", "plate", "deck", "plate", "dark", "plate"])
    n = 9
    zs = np.linspace(Z0 + 40, Z1 - 40, n + 1)
    lit = [2, 5, 6]
    no = 1
    for i in range(n):                                        # the keels, section by section
        a, b = zs[i] + 16, zs[i + 1] - 16
        L, z = b - a, (a + b) / 2
        for s in (-1, 1):
            x = s * 196.0
            wide, high = 236.0, 150.0
            y = -20 - high / 2 - 2
            bay = (i in lit) if s > 0 else (i in (0, 4, 7))
            c.box((x, y, z), (wide, high, L), {"x": "deck", "-y": "plate", "+y": "plate", "z": "dark", "e": "plate"}, bevel=16, skip="-y" if bay else "")
            y0 = -20 - high - 2
            for k in range(7):                                # ribs across the bottom
                zz = a + 12 + (L - 24) * k / 6
                if not bay or k in (0, 6):
                    c.box((x, y0 - 2.5, zz), (wide * 0.92, 7, 7), "truss")
            if bay:                                           # an open bay: walls, a lit roof, craft on their cradles
                hx, hz, dp = wide / 2 - 22, L / 2 - 24, 104.0
                q = lambda u, v, h: (x + u * hx, y0 + h, z + v * hz)
                for u0, v0, u1, v1 in ((-1, -1, -1, 1), (-1, 1, 1, 1), (1, 1, 1, -1), (1, -1, -1, -1)):
                    c.face(q(u1, v1, 0), q(u0, v0, 0), q(u0, v0, dp), q(u1, v1, dp), "deck")
                c.face(q(-1, 1, dp), q(-1, -1, dp), q(1, -1, dp), q(1, 1, dp), "dark")
                for (A, B) in (((-1.21, 1), (1.21, 1.145)), ((-1.21, -1.145), (1.21, -1)), ((-1.21, -1), (-1, 1)), ((1, -1), (1.21, 1))):     # the rim round it
                    c.face(q(A[0], B[1], 0), q(A[0], A[1], 0), q(B[0], A[1], 0), q(B[0], B[1], 0), "hazard")
                for u in np.linspace(-0.8, 0.8, 5):
                    c.box((x + u * hx, y0 + dp - 3, z), (9, 3, 1.8 * hz), {"-y": "light", "": "dark"}, fit=1)
                for v in (-0.55, 0.0, 0.55):
                    if g.random() < 0.8:
                        with c.at(move(x + g.uniform(-20, 20), y0 + 46, z + v * hz), turn("y", 90 if g.random() < 0.6 else 0), size(0.92)):
                            ships.small_ship(c)
                    c.truss((x - hx, y0 + 84, z + v * hz), (x + hx, y0 + 84, z + v * hz), 9)
            else:
                m = 3
                for k in range(m):                            # doors in the bottom, a number on every one
                    zz = a + L * (k + 0.5) / m
                    c.box((x, y0 - 1.5, zz), (150, 5, L / m * 0.72), {"-y": "dock", "": "hazard"}, fit=int(g.choice([1, 1, 3])), skip="+y")
                    parts.number(c, (x, y0 - 4.4, zz), (0, 0, 1), (s, 0, 0), 44, no)
                    no += 1
                c.greeble((x + wide * 0.44, y0, a + 10), (0, 0, L - 20), (-wide * 0.88, 0, 0), 150, 11, lo=0.01, hi=0.07, pipes=7)
            c.greeble((x + s * wide / 2, y - s * high * 0.4, a + 10), (0, s * high * 0.8, 0), (0, 0, L - 20), 60, 9, lo=0.02, hi=0.1, pipes=4)
            for q in (-1, 1):
                c.lamp((x + q * wide * 0.46, y0 - 5, a + 5), 5.0, "white" if q * s > 0 else "amber")
                c.lamp((x + q * wide * 0.46, y0 - 5, b - 5), 5.0, "white" if q * s > 0 else "amber")
        # the canyon's roof: works, pipes, strips of light
        c.greeble((74, -20, a), (0, 0, L), (-148, 0, 0), 120, 26, lo=0.02, hi=0.16, pipes=6)
        for x in (-58, 58):
            c.box((x, -24, z), (7, 4, L * 0.92), {"-y": "light", "": "truss"}, fit=1)
        zz = zs[i]
        c.box((0, -92, zz), (156, 30, 18), {"-y": "hazard", "": "truss"}, bevel=2)
        c.box((0, 20, zz), (W * 1.03, 300, 14), "truss", bevel=20)
        for s in (-1, 1):                                     # a floodlight at every joint
            c.lamp((s * 66, -110, zz), 8.0, "warm"), c.lamp((s * (W / 2 + 8), 30, zz), 7.0, "red" if s > 0 else "green")
    for x, r in ((-28, 11), (4, 15), (34, 9)):
        c.tube((x, -52, Z0 + 60), (x, -52, Z1 - 60), r, "pipe", 14)
    for z in (-900, 260, 1180):                               # cranes that run along the canyon
        c.box((0, -176, z), (176, 14, 26), {"z": "hazard", "": "accent"}, bevel=2)
        c.box((24, -190, z), (32, 16, 34), {"": "deck", "y": "plate"}, bevel=3)
        c.struts([(18, -198, z), (30, -198, z)], [(18, -246, z), (30, -246, z)], 0.9), c.box((24, -256, z), (22, 21, 48), "can", fit=int(g.integers(9)))
        c.lamp((24, -200, z + 20), 6, "amber")
    # the head: ops decks, a chin with windows; the stern: twelve drives
    c.loft([(Z1, slab(W * 0.86, 250, 60) + (0, 40)), (Z1 + 230, slab(W * 0.80, 230, 60) + (0, 40)), (Z1 + 420, slab(W * 0.52, 130, 40) + (0, 60)), (Z1 + 500, slab(W * 0.30, 60, 20) + (0, 70))],
           ["deck", "plate", "plate", "plate", "deck", "plate", "deck", "plate"])
    for k in range(4):
        c.box((0, -84 - 13 * k, Z1 + 110), (300 - 56 * k, 15, 170 - 34 * k), {"x": "deck", "z": "deck", "": "plate"}, bevel=2)
    c.lamp((0, -140, Z1 + 110), 9, "red")
    c.greeble((W * 0.36, -75, Z1 + 20), (0, 0, 200), (-W * 0.72, 0, 0), 90, 10, pipes=6)
    parts.drive_block(c, Z0, W * 0.96, 380, 330, [(x, y) for y in (-0.55, 0.0, 0.55) for x in (-0.72, -0.24, 0.24, 0.72)], 62, taper=0.92, greeble=150)
    parts.vanes(c, Z0 + 230, (0, 180, 60, 120), 190, 560, 330, 150, -260, cells=4)
    radiators(c, Z0 + 420, Z0 + 900, 300, 260, (8, 172), 4)
    aerials(c, [(60, 210, 900), (-90, 210, 300), (110, 210, -400)], 150)


# ---- dead in the ice --------------------------------------------------------------------------------------------------
WINDOW = (0.0, 71.0, 262.0)                                   # the one light that is still on: the scene knows the place


def cold_ship(c):
    """A family's freighter that has lost its power and, from a burst tank, its water: the water has grown into trees of
    ice, sheets of it lie on the hull, a vane is broken off, a hold stands open.  The part of the sheet called rock is
    its ice."""
    g = c.rng
    w, h = 150.0, 118.0
    parts.bow(c, 420, 92, 80, 105, "blunt"), parts.spine(c, 300, 420, 58, collars=1)
    parts.crew_ring(c, 362, 128, 56, 34, spokes=4, blocks=22)
    parts.hold(c, 40, 300, w, h, ribs=6, name=True)
    with c.at(move(z=-101)):                                  # the after hold, torn open
        kits.shard(c, w * 1.02, h * 0.96, 250, skin=("plate", "plate", "accent", "plate"), gone=0.34)
    for z in np.linspace(-205, 10, 6):
        parts.cans(c, (0, -14, z), (3, 2, 1), (26, 24, 30), gap=0.25, miss=0.35)
    parts.spine(c, -300, 40, 40, collars=2)
    parts.frame(c, 34, w * 1.10, h * 1.10, 14, 10)
    parts.bridge(c, 0, h / 2, 250, 60, 30, 70)
    for s in (-1, 1):
        c.box((s * 30.3, WINDOW[1], WINDOW[2]), (0.8, 4.2, 16), {"x": "light", "": "dark"}, fit=1)
    c.box((0, WINDOW[1], WINDOW[2]), (16, 4.2, 71.5), {"z": "light", "": "dark"}, fit=1)
    parts.vanes(c, 322, around(4, 45), 40, 118, 58, 34, -36, cells=2)
    for a, sp in ((45, 210), (135, 74), (225, 200), (315, 215)):
        with c.at(move(z=-286), turn("z", a)):
            parts.vane(c, 48, sp, 104, 50 if sp > 100 else 92, -60, cells=3 if sp > 100 else 1)
            if sp < 100:
                for _ in range(9):
                    p = np.array([124, 0, g.uniform(-50, 40)])
                    c.struts([p], [p + (g.uniform(10, 46), g.normal(0, 9), g.normal(0, 12))], 1.3)
    parts.drive_block(c, -300, 138, 112, 92, [(-0.5, 0.42), (0.5, 0.42), (-0.5, -0.42), (0.5, -0.42), (0, 0)], 24)
    aerials(c, [(20, h / 2, 120), (-30, h / 2, 60), (0, -h / 2, 200)], 34)
    c.cell = 5.0

    def tree(p, d, L, r, level):                              # water that froze as it came out
        d = np.asarray(d, float) / np.linalg.norm(d)
        line = [np.asarray(p, float)]
        e = d.copy()
        for _ in range(6):
            e = e + g.normal(0, 0.10, 3)
            e /= np.linalg.norm(e)
            line.append(line[-1] + e * L / 6)
        q = smooth(line, 9)
        limb(c, q, np.linspace(r, r * 0.45, 9) * (1 + 0.16 * np.sin(np.arange(9) * 2.4)), "rock", 9 if level < 2 else 6, 2, 3)
        if level == 3:
            limb(c, np.stack([q[-1], q[-1] + e * L * 0.18, q[-1] + e * L * 0.34]), [r * 0.45, r * 0.22, 0.05], "rock", 6, 1, 1)
            return
        s, u = basis(e)
        k0 = g.uniform(0, 6.28)
        n = 5 if level == 0 else 4 if level == 1 else 3
        for i in range(n):
            a, sp = k0 + 6.283 * i / n + g.uniform(-.3, .3), g.uniform(0.30, 0.85)
            tree(q[-1], e * np.cos(sp) + (s * np.cos(a) + u * np.sin(a)) * np.sin(sp), L * g.uniform(0.55, 0.85), r * 0.52, level + 1)
    tree((60, 40, 24), (0.75, 0.62, -0.10), 62, 9.0, 0), tree((-52, -52, -60), (-0.6, -0.8, 0.15), 50, 7.0, 0), tree((30, 58, -170), (0.1, 1.0, -0.3), 40, 5.5, 1)

    def crust(n, box):                                        # sheets and lumps on the hull
        for _ in range(n):
            q = g.random(3)
            p, m = box(q)
            r = 4.0 + 30.0 * g.random() ** 3
            s, u = basis(m)
            M = np.eye(4)
            M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = s, u, m, p
            with c.at(M):
                kits.stone(c, r, 2 if r > 8 else 1, 7, 0.8, (g.uniform(0.7, 1.4), g.uniform(0.7, 1.4), g.uniform(0.07, 0.20)))
    crust(120, lambda q: (np.array([(q[0] - 0.5) * w * 0.9, h / 2 + 2, 45 + 250 * q[1]]), np.array([0, 1.0, 0])))
    crust(80, lambda q: (np.array([w / 2 + 2, (q[0] - 0.5) * h * 0.8, 45 + 250 * q[1]]), np.array([1.0, 0, 0])))
    crust(60, lambda q: (np.array([-w / 2 - 2, (q[0] - 0.5) * h * 0.8, 45 + 250 * q[1] ** 1.5]), np.array([-1.0, 0, 0])))
    crust(60, lambda q: (np.array([(q[0] - 0.5) * 130, 56, -300 + 330 * q[1]]), np.array([0, 1.0, 0])))
    crust(50, lambda q: (np.array([128 * np.cos(6.28 * q[0]), 128 * np.sin(6.28 * q[0]), 362 + 50 * (q[1] - 0.5)]), np.array([np.cos(6.28 * q[0]), np.sin(6.28 * q[0]), 0])))
    crust(24, lambda q: (np.array([(q[0] - 0.5) * 80, 41, 425 + 80 * q[1]]), np.array([0, 1.0, 0])))
    for _ in range(170):                                      # beards of ice under the edges
        s = float(g.choice([-1, 1]))
        p = np.array([s * (w / 2 + 2), -h / 2 + g.uniform(-2, 6), 44 + 250 * g.random()]) if g.random() < 0.6 else np.array([s * 72, -52, -220 + 240 * g.random()])
        L = 4 + 26 * g.random() ** 2.5
        limb(c, np.stack([p, p + (s * 0.12 * L, -0.5 * L, 0), p + (s * 0.3 * L, -L, g.normal(0, 0.1 * L))]), [0.10 * L, 0.055 * L, 0.02], "rock", 6, 1, 1)
    for _ in range(90):                                       # splinters round it
        a, r = g.uniform(0, 6.28), g.uniform(120, 260)
        with c.at(move(r * np.cos(a), r * np.sin(a) * 0.8, g.uniform(-330, 330))):
            kits.stone(c, 1.2 + 7 * g.random() ** 3, 1, 8, 0.4, g.uniform(0.5, 1.0, 3))


# ---- the base in the mud ----------------------------------------------------------------------------------------------
MUD = 400.0
TREES = ((-58, 46, 1.25), (64, 78, 1.4), (-96, 128, 1.3), (22, 150, 1.5), (118, -4, 1.2), (-128, -26, 1.35), (150, 96, 1.4), (-30, -96, 1.1), (84, -92, 1.25), (-150, 74, 1.3), (-86, -118, 1.4), (6, 214, 1.4), (-182, 178, 1.5), (120, 186, 1.5))
DOMES = ((-20, 30, 13.0), (16, 46, 10.0), (-44, 4, 9.0), (34, 14, 8.0), (4, 84, 11.0), (-26, 72, 7.5))
POLES = ((-8, 2), (24, -16), (-34, -24), (52, 34), (-6, 62), (-62, 22), (30, 78))


def dome(c, R, door):
    """A house of doubled cloth under pressure: a flattened half ball in gores, ropes over it, a lock with a lamp."""
    g = c.rng
    n = 48
    a, b = np.linspace(0, 2 * np.pi, n + 1), np.linspace(0.0, np.pi / 2, 13)
    A, B = np.meshgrid(a, b)
    puff = 1 + 0.035 * np.abs(np.cos(6 * A)) ** 0.7
    P = np.stack([R * puff * np.cos(B) ** 0.8 * np.cos(A), 0.72 * R * np.sin(B), -R * puff * np.cos(B) ** 0.8 * np.sin(A)], -1)
    P[-1, :, (0, 2)] = 0.0
    patch(c, P, "accent", 6, 2)
    for i in range(12):
        w = np.pi / 12 + i * np.pi / 6
        q = np.stack([R * 1.012 * np.cos(b) ** 0.8 * np.cos(w), 0.725 * R * np.sin(b), -R * 1.012 * np.cos(b) ** 0.8 * np.sin(w)], 1)
        c.struts(q[:-1], q[1:], 0.07, "truss")
        p = np.array([1.35 * R * np.cos(w), 0.1, -1.35 * R * np.sin(w)])
        c.struts([q[3]], [p], 0.035, "pipe"), c.box(p, (0.4, 0.8, 0.4), "truss")
    for i in range(10):                                       # small round windows, lit
        w = i * 0.628 + 0.2
        p = np.array([R * 1.02 * np.cos(w), 0.24 * R, -R * 1.02 * np.sin(w)]) * (0.965, 1, 0.965)
        with c.at(move(*p), turn("y", np.degrees(w) + 90)):
            c.lathe([(0.0, 0.85), (0.25, 0.85), (0.25, 0.62)], 20, "truss"), c.cap(ngon(20, 0.62), 0.12, "light", 1, fit=1)
    with c.at(turn("y", door), move(0, 0, R * 1.05)):
        c.box((0, 1.6, 0.6), (3.0, 3.2, 4.2), {"+z": "dock", "": "plate"}, bevel=0.3, fit=None)
        c.box((0, 1.4, 2.75), (1.7, 2.5, 0.12), {"+z": "hazard", "": "truss"})
        c.lamp((0, 3.5, 2.8), 0.42, "amber")


def mud_base(c):
    """A base on a world where it always rains: houses of cloth, tubes between them, walks of planks over the mud, pumps,
    lamps on poles, crates under sheets, people in rain coats, and over all of it trees a hundred and twenty metres high,
    on roots that a truck could drive under."""
    g = c.rng
    c.frame = (np.zeros(3), MUD)
    c.cell = 5.0
    e = np.linspace(-1, 1, 141)
    e = np.sign(e) * np.abs(e) ** 1.25 * MUD / 2
    X, Z = np.meshgrid(e, e)
    Y = 0.35 * np.sin(X * 0.11 + 0.5 * np.sin(0.07 * Z)) * np.sin(Z * 0.093) + 0.25 * np.sin(0.31 * X + 0.2 * Z)
    for x, z, k in TREES:
        Y += 1.9 * k * np.exp(-((X - x) ** 2 + (Z - z) ** 2) / (2 * (11.0 * k) ** 2))
    for x, z, r in DOMES:
        f = np.clip((np.hypot(X - x, Z - z) - r * 1.2) / 5.0, 0, 1)
        Y = Y * f
    Y -= 0.25
    patch(c, np.stack([X, Y, Z], -1)[:, ::-1], "name", 1, 1)
    height = lambda x, z: float(Y[np.abs(e - z).argmin(), np.abs(e - x).argmin()])
    for i, (x, z, r) in enumerate(DOMES):
        with c.at(move(x, -0.2, z)):
            dome(c, r, [170, 200, 120, 215, 180, 90][i])
    for i, j in ((0, 1), (0, 2), (1, 3), (1, 4), (4, 5)):     # the tubes from house to house
        (x0, z0, r0), (x1, z1, r1) = DOMES[i], DOMES[j]
        p, q = np.array([x0, 1.7, z0]), np.array([x1, 1.7, z1])
        d = (q - p) / np.linalg.norm(q - p)
        a, b = p + d * r0 * 0.9, q - d * r1 * 0.9
        c.tube(a, b, 1.7, "accent", 16)
        for f in np.linspace(0.03, 0.97, max(int(np.linalg.norm(b - a) / 2.2), 2)):
            m = a + (b - a) * f
            c.tube(m - d * 0.12, m + d * 0.12, 1.83, "truss", 16, caps="dark")
    walks = [((-8, 13), (-6, -34)), ((-6, -34), (34, -30)), ((-6, -4), (-40, -9)), ((-6, -10), (30, 2)), ((-40, -9), (-70, -36)), ((34, -30), (70, -44)), ((12, 32), (10, 60)), ((30, 2), (58, 24)), ((-6, -34), (-14, -70))]
    for (x0, z0), (x1, z1) in walks:                          # planks on posts, a rope along one side
        p, q = np.array([x0, 0.75, z0], float), np.array([x1, 0.75, z1], float)
        L = np.linalg.norm(q - p)
        d = (q - p) / L
        with c.at(move(*p), turn("y", np.degrees(np.arctan2(d[0], d[2])))):
            n = int(L / 0.42)
            for i in range(n):
                c.box((g.normal(0, 0.05), g.normal(0, 0.012), 0.42 * (i + 0.5)), (2.3, 0.09, 0.37), "pipe")
            zz = np.arange(0, L, 3.0)
            for s in (-1, 1):
                c.struts(np.c_[0 * zz + s * 1.05, 0 * zz - 1.6, zz], np.c_[0 * zz + s * 1.05, 0 * zz + (1.1 if s > 0 else 0.0), zz], 0.07, "pipe")
            c.struts(np.c_[0 * zz[:-1] + 1.05, 0 * zz[:-1] + 1.05, zz[:-1]], np.c_[0 * zz[1:] + 1.05, 0 * zz[1:] + 1.05, zz[1:]], 0.03, "truss")
    for x, z in POLES:                                        # lamps on poles
        y = height(x, z)
        c.struts([(x, y - 1, z)], [(x, 8.6, z)], 0.13), c.box((x, 8.7, z), (1.5, 0.22, 0.9), {"-y": "light", "": "dark"}, fit=1)
        c.lamp((x, 8.42, z), 0.55, "warm")
    pole = [np.array([x, 8.5, z]) for x, z in POLES]
    for i, j in ((0, 1), (0, 2), (1, 3), (0, 4), (2, 5), (4, 6), (3, 6)):      # wires between them, sagging
        t = np.linspace(0, 1, 13)[:, None]
        q = pole[i] + (pole[j] - pole[i]) * t
        q[:, 1] -= 5.2 * (t * (1 - t))[:, 0]
        c.struts(q[:-1], q[1:], 0.035, "dark")
    # the pump house by the water, a mast, the drill for the well
    with c.at(move(-70, 0, -40), turn("y", 35)):
        c.box((0, 2.2, 0), (9, 4.4, 6), {"x": "plate", "z": "deck", "": "plate"}, bevel=0.2), c.box((0, 4.7, 0), (10.4, 0.3, 7.6), "accent")
        for x in (-6.6, -8.4):
            with c.at(move(x, 0, 0), UP):
                c.lathe([(0, 0.8), (5.0, 0.8), (5.6, 0.1)], 18, ["plate", "accent"])
        c.tube((4, 1.2, -3), (4, 1.2, -30), 0.4, "pipe", 10), c.lamp((0, 5.2, 3.6), 0.5, "amber")
    with c.at(move(48, 0, -8)):
        c.truss((0, 0, 0), (0, 30, 0), 1.8, r=0.10), c.dish((0.6, 26, -0.6), (0.4, 0.5, -1), 2.6), c.lamp((0, 30.6, 0), 0.7, "red")
    for _ in range(46):                                       # crates and drums, some under a sheet
        x, z = [(30 + g.normal(0, 7), -36 + g.normal(0, 5)), (-32 + g.normal(0, 6), -22 + g.normal(0, 5)), (54 + g.normal(0, 6), 4 + g.normal(0, 5)), (20 + g.normal(0, 5), 64 + g.normal(0, 4))][int(g.integers(4))]
        k = g.uniform(0.9, 2.2)
        with c.at(move(x, height(x, z) + k * 0.4, z), turn("y", g.uniform(0, 90)), turn("x", g.normal(0, 4))):
            q = g.random()
            if q < 0.6:
                c.box((0, 0, 0), (k * g.uniform(1, 1.8), k, k), str(g.choice(["can", "plate", "accent"])), bevel=0.06)
            else:
                with c.at(UP):
                    c.lathe([(-0.6, 1e-3), (-0.6, 0.45), (0.6, 0.45), (0.6, 1e-3)], 14, ["dark", "accent", "dark"])
    with c.at(move(12, 0.2, -52), turn("y", 24)):             # a truck on six wheels, stuck to the axles
        c.box((0, 1.5, 0), (3.0, 0.5, 8.4), "truss"), c.box((0, 2.9, 2.9), (2.9, 2.3, 2.4), {"+z": "deck", "": "accent"}, bevel=0.3), c.box((0, 2.7, -1.6), (2.8, 1.8, 5.2), "can", fit=2)
        for s in (-1, 1):
            for z in (-3.1, -1.2, 2.8):
                with c.at(move(s * 1.55, 0.7, z), turn("y", 90)):
                    c.lathe([(-0.4, 0.3), (-0.4, 1.0), (0.4, 1.0), (0.4, 0.3)], 18, "dark"), c.cap(ngon(18, 0.6), 0.36, "truss", 1), c.cap(ngon(18, 0.6)[::-1], -0.36, "truss", -1)
            c.lamp((s * 1.1, 2.2, 4.15), 0.42, "white")
    for x, z, w in ((-6.2, -14, 20), (-5.8, -28, 200), (8, -32, 80), (-22, -6.5, 260), (18, -2.6, 60), (11, 48, 0), (-6.8, -30, 40), (31, -30, 140), (-40.4, -9.6, 300)):
        with c.at(move(x, 0.8, z), turn("y", w)):
            rooms.standing(c), c.box((0, 1.62, -0.02), (0.36, 0.34, 0.40), "hazard", bevel=0.12), c.lamp((0.24, 0.92, 0.32), 0.14, "white")
    tips = []
    for x, z, k in TREES:                                     # the trees: a trunk on roots, shelves of fungus, crowns out of sight
        top = []
        y0 = 5.0 * k
        n = 15
        lean = g.normal(0, 0.05, 2)
        line = np.stack([x + lean[0] * np.linspace(0, 62, n) * k + 1.2 * np.sin(np.linspace(0, 3, n) + x), y0 + np.linspace(0, 62, n) * k, z + lean[1] * np.linspace(0, 62, n) * k + 1.2 * np.cos(np.linspace(0, 3, n) + z)], 1)
        rr = np.interp(np.linspace(0, 1, n), [0, 0.12, 0.5, 1], [4.8, 3.5, 2.9, 2.5]) * k
        c.cell = 2.5
        limb(c, line, rr, "dark", 22, 4, 12, 0.03)
        for i in range(9):                                    # the roots: out of the trunk, over in an arch and down
            w = 0.698 * i + g.uniform(-.2, .2)
            r1 = g.uniform(11, 20) * k
            d = np.array([np.cos(w), 0, np.sin(w)])
            q = [np.array([x, y0 + g.uniform(2, 12) * k, z]) + d * 1.6 * k, np.array([x, y0 + 3.5 * k, z]) + d * 0.30 * r1, np.array([x, y0 * 0.75, z]) + d * 0.62 * r1, np.array([x, 0.6, z]) + d * r1, np.array([x, -2.0, z]) + d * (r1 + 5)]
            limb(c, smooth(q, 18), np.linspace(1.9, 0.7, 18) * k, "dark", 10, 2, 5, 0.04)
        for i in range(7):                                    # air roots from above
            w, r1 = g.uniform(0, 6.28), g.uniform(8, 30) * k
            p = np.array([x + r1 * np.cos(w), 64 * k, z + r1 * np.sin(w)])
            if any(np.hypot(p[0] - u, p[2] - v) < r + 3 for u, v, r in DOMES) or (abs(p[0]) < 13 and p[2] < 45):
                continue
            q = p + np.cumsum(g.normal(0, 0.5, (12, 3)), 0) * (1, 0, 1) - np.outer(np.linspace(0, 64 * k - g.choice([-1.0, 6.0, 14.0]), 12), (0, 1, 0))
            limb(c, smooth(q, 16), np.linspace(0.30, 0.14, 16) * k, "dark", 6, 1, 8, 0.05)
        for i in range(int(26 * k)):                          # shelves: half discs that shine
            w, y = g.uniform(0, 6.28), g.uniform(7, 44) * k
            t = (y - y0) / (62 * k)
            rad = float(np.interp(t, np.linspace(0, 1, n), rr)) * 0.94
            m = np.array([np.interp(t, np.linspace(0, 1, n), line[:, 0]), y, np.interp(t, np.linspace(0, 1, n), line[:, 2])])
            s = g.uniform(1.1, 3.6)
            with c.at(move(*(m + rad * np.array([np.cos(w), 0, np.sin(w)]))), UP):
                c.lathe([(-0.10 * s, 0.05), (0.02 * s, s), (0.16 * s, 0.93 * s), (0.30 * s, 0.05)], 20, ["glow", "accent", "pipe"], smooth=False)
        for i in range(5):                                    # branches and what hangs from them
            w = 1.257 * i + g.uniform(-.3, .3)
            t = g.uniform(0.62, 0.98)
            m = np.array([np.interp(t, np.linspace(0, 1, n), line[:, j]) for j in range(3)])
            d = np.array([np.cos(w), 0.35, np.sin(w)])
            q = smooth([m, m + d * 10 * k, m + d * 20 * k + (0, 2, 0), m + d * 30 * k + (0, -1, 0)], 12)
            limb(c, q, np.linspace(1.3, 0.35, 12) * k, "dark", 8, 2, 4)
            tips += [q[-1], q[8], q[5]]
            for u in (q[-1], q[8]):
                tips += [u + g.normal(0, 5, 3) * (1, 0.4, 1) for _ in range(4)]
        for a in np.arange(3):
            tips.append(line[-1] + g.normal(0, 7, 3))
    for p in tips:
        interiors.leaves(c, p, g.uniform(4.0, 7.5), 60, 1.5)
        q = p + np.cumsum(g.normal(0, 0.5, (7, 3)), 0) - np.c_[0 * np.arange(7), np.linspace(0, g.uniform(6, 22), 7), 0 * np.arange(7)]
        c.struts(q[:-1], q[1:], 0.07, "dark")
    for _ in range(260):                                      # broad low leaves out of the mud
        x, z = g.uniform(-150, 150), g.uniform(-130, 190)
        if any(np.hypot(x - u, z - v) < r + 4 for u, v, r in DOMES) or abs(x + 6) < 7 and z < 20 or (abs(z + 32) < 6 and -10 < x < 40):
            continue
        y, k = height(x, z), g.uniform(0.6, 1.7)
        for i in range(6):
            w = 1.047 * i + g.uniform(-.3, .3)
            t = np.linspace(0, 1, 6)
            r = 1.7 * k * t
            mid = np.stack([x + np.cos(w) * r, y + k * (2.0 * t - 1.7 * t * t), z + np.sin(w) * r], 1)
            side = np.array([-np.sin(w), 0, np.cos(w)]) * (0.36 * k * np.sin(np.pi * np.clip(t * 0.92 + 0.06, 0, 1)))[:, None]
            P = np.stack([mid - side, mid + (0, 0.06 * k, 0), mid + side], 1)
            patch(c, P, "rock", 0.12, 0.12), patch(c, P[:, ::-1], "rock", 0.12, 0.12)


def jungle(out, spec, rng):
    """Leaves for the rock's strip, bark for the dark works; the mud is the scene's."""
    import places
    keep = dict(out)
    places.greens(keep, spec, rng)
    out["rock"], out["dark"] = keep["rock"], keep["dark"]
    rgb = atlas.rgb
    c = atlas.Canvas(768, 768, rgb("8f4a22"), 0.8, 0.0)       # cloth: folds, dirt that has run down it
    n, f = atlas.noise(rng, 768, 768, 90, 5), atlas.noise(rng, 768, 768, 12, 3)
    c.a *= (0.55 + 0.7 * n + 0.15 * f)[..., None]
    c.z = 7 * f + 9 * n
    out["accent"] = c
    c = atlas.Canvas(768, 384, rgb("6e5a44"), 0.9, 0.0)       # planks
    x = np.arange(768)[None]
    f = atlas.noise(rng, 384, 768, 26, 4)
    grain = 0.5 + 0.5 * np.sin(np.arange(384)[:, None] * 0.9 + 9 * f + 0 * x)
    c.a *= (0.55 + 0.35 * grain + 0.35 * f)[..., None]
    c.z = 3 * grain
    out["pipe"] = c
    rooms.cloths(out, dict(spec, clothes=("c98a2a", "7a8a3a", "3a5a6a", "b04a2a", "5a5048", "8a8478", "c99a7a", "7a5240", "1d1712")), rng)


# ---- dark stones ------------------------------------------------------------------------------------------------------
def rubble(c):
    """The stones round a prospector's claim, some with a cut face and a marker lamp: 27 pieces."""
    g = c.rng

    def one(i):
        def f(c):
            fine = i % 4 == 0
            if i % 9 == 4:                                    # a claimed one: an anchor, a lamp, a painted board
                kits.stone(c, 7.4, 3, 11, 0.4, g.uniform(0.7, 1.0, 3))
                c.truss((0, 5.0, 0), (0, 9.4, 0), 0.7, r=0.06), c.lamp((0, 9.6, 0), 0.6, "amber")
                c.box((0, 8.0, 0.45), (2.6, 1.7, 0.12), {"z": "hazard", "": "truss"}, bevel=0.03)
            else:
                kits.stone(c, 10.0 * g.uniform(0.7, 0.95), 4 if fine else 3, 12, 0.4, g.uniform(0.55, 1.0, 3))
        return f
    kits.kit(c, 3, 22.0, [one(i) for i in range(27)])


CLASSES = {f.__name__: f for f in (torn_wheel, flotilla, long_hull, cold_ship, mud_base, rubble)}
LENGTHS = {"torn_wheel": 2400.0, "flotilla": 2 * FLEET, "long_hull": LONG, "cold_ship": 850.0, "mud_base": MUD, "rubble": 66.0}
TEXELS = {"torn_wheel": 4600.0, "flotilla": 2 * FLEET * 5.2, "long_hull": LONG * 2.4, "cold_ship": 850.0 * 5.4, "mud_base": MUD * 34.0, "rubble": 66.0 * 40}
PICTURES = {"mud_base": jungle}
SHADES = {"flotilla": kits.shade, "rubble": kits.shade}
