#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Reaches: large works, some of the Commons, some of the merchants.

    hoop_plate    one plate of a ring land, PLATE wide (X) and SPAN long (Z), its land up (+Y): ribs below, rim walls
    library_moon  a moon with a slice cut out of it, both cut faces shelves from top to bottom, axis +Y
    ice_town      a town that hangs under the ice: y = 0 is the ice, everything reaches down
    divers        the boats of that town, a kit of eight, nose +Z
    quarry        a pit in a moon, ten steps deep, its rim at y = 0
    ore_trucks    what drives in it, a kit of eight, nose +Z, wheels on the cell's floor
    loop_ship     a ship that brakes with a loop: slim hull, eight arms with winches at its middle, nose +Z
    great_door    a piece of a city hull with a round door in it, the door's plane z = 0, outside +Z
    door_leaf     one of the door's LEAVES leaves, the edge to its neighbour bent like a wave; the door's middle is the origin
"""
import numpy as np

import kits
from core import move, turn
from glide import lamps, land, outline, ring, sheet, wall
from grown import smooth
from nights import waves

PLATE, SPAN, DOOR, LEAVES = 1000.0, 380.0, 300.0, 12


# ---- a ring land in pieces -----------------------------------------------------------------------------------------------------
def hoop_plate(c):
    g = c.rng
    c.frame = (np.zeros(3), 1000.0)
    x, z = np.linspace(-PLATE / 2, PLATE / 2, 121), np.linspace(-SPAN / 2, SPAN / 2, 49)
    X, Z = np.meshgrid(x, z)
    hill = np.maximum(waves(g, 30, 13.0, 9, 5)(X / 170.0, Z / SPAN), -1.5) * np.clip((500 - np.abs(X)) / 60, 0, 1)
    P = np.stack([X, hill, Z], -1)
    sheet(c, P if np.cross(P[0, 1] - P[0, 0], P[1, 0] - P[0, 0])[1] > 0 else P[:, ::-1], "rock", fine=0.4)
    for s in (-1, 1):                                             # rim walls
        c.box((s * 508, 14, 0), (16, 96, SPAN), {"y": "vane", "x": "deck", "": "dark"}, bevel=1.5)
        for q in np.linspace(-SPAN / 2 + 24, SPAN / 2 - 24, 9):
            c.box((s * 518, 6, q), (8, 84, 12), "plate", bevel=1.0), c.lamp((s * 508, 65, q), 4.5, "white")
    for y, h, reg in ((-13, 14, "plate"), (-24, 8, "deck"), (-33, 10, "dark")):   # the slab in its layers
        c.box((0, y - 0.5 * h + 6, 0), (PLATE, h, SPAN), {"y": "plate", "z": reg, "x": reg})
    for q in np.linspace(-PLATE / 2 + 30, PLATE / 2 - 30, 20):    # ribs under it, pipes between them
        c.truss((q, -44, -SPAN / 2 + 6), (q, -44, SPAN / 2 - 6), 16, h=22, bays=18)
    for q in np.linspace(-SPAN / 2 + 26, SPAN / 2 - 26, 7):
        c.box((0, -40, q), (PLATE - 40, 14, 5), "truss", bevel=0.6)
    for i in range(11):
        q = -440 + 88 * i
        c.tube((q, -40, -SPAN / 2 + 3), (q, -40, SPAN / 2 - 3), 5 + 3 * (i % 3), ("pipe", "accent", "pipe")[i % 3], 12)
    for s in (-1, 1):                                             # the edges that will meet: hooks and lamps
        for q in np.linspace(-470, 470, 32):
            c.box((q, -20, s * (SPAN / 2 + 3)), (12, 20, 9), "hazard" if int(q) % 3 else "dark", bevel=0.6)
        for q in np.linspace(-485, 485, 21):
            c.lamp((q, 0, s * (SPAN / 2 + 2)), 3.6, "amber")


# ---- a moon full of books --------------------------------------------------------------------------------------------------------
def library_moon(c):
    g = c.rng
    R, open_ = 500.0, np.radians(43.0)
    c.frame = (np.zeros(3), 1000.0)
    dent = waves(g, 30, 9.0, 11, 0)
    a, b = np.linspace(open_, 2 * np.pi - open_, 193), np.linspace(-np.pi / 2, np.pi / 2, 97)
    A, B = np.meshgrid(a, b)
    r = R + (dent(A, 0 * A) + 0.8 * waves(g, 26, 9.0, 9, 0)(2 * B, 0 * B)) * np.cos(B) * np.clip(np.minimum(A - open_, 2 * np.pi - open_ - A) / 0.12, 0, 1)
    P = np.stack([r * np.cos(B) * np.sin(A), r * np.sin(B), r * np.cos(B) * np.cos(A)], -1)
    sheet(c, P, "rock", fine=0.5)
    n, h = 23, 2 * 470.0 / 23
    for s in (-1, 1):                                             # the two cut faces, storey over storey
        d = np.array([np.sin(s * open_), 0, np.cos(s * open_)])   # from the axis outwards
        inn = np.array([-s * np.cos(open_), 0, s * np.sin(open_)])  # into the gap
        for i in range(n):
            y0 = -470 + h * i
            r1 = np.sqrt(max(R * R - max(abs(y0), abs(y0 + h)) ** 2, 1.0)) - 4
            if r1 < 60:
                continue
            at = lambda q, y, o: d * q + inn * o + np.array([0, y, 0])
            f = [at(34, y0, 0), at(r1, y0, 0), at(r1, y0 + h, 0), at(34, y0 + h, 0)]
            f = f if np.cross(f[1] - f[0], f[3] - f[0]) @ inn > 0 else [f[1], f[0], f[3], f[2]]
            c.face(*f, "deck" if i % 3 else "can")
            m, w = (34 + r1) / 2, r1 - 34
            with c.at(move(*at(m, y0, 9)), turn("y", np.degrees(np.arctan2(d[0], d[2])) - 90)):
                c.box((0, 0, 0), (w, 3.0, 18), {"y": "plate", "": "vane"})
            q = np.arange(50, r1 - 8, 14.0)
            c.struts([at(k, y0, 17.5) for k in q], [at(k, y0 + 5, 17.5) for k in q], 0.4, "accent")
            c.struts([at(34, y0 + 5, 17.5)], [at(r1, y0 + 5, 17.5)], 0.45, "accent")
            for k in q[::3]:
                c.lamp(at(k, y0 + h - 5, 6), 2.6, "warm")
            for k in range(int(g.integers(1, 5))):                # carrels that stand out, stairs
                u = g.uniform(60, max(r1 - 20, 61))
                with c.at(move(*at(u, y0 + 0.36 * h, 16)), turn("y", np.degrees(np.arctan2(d[0], d[2])) - 90)):
                    c.box((0, 0, 0), (g.uniform(10, 26), 0.62 * h, 22), {"y": "plate", "": "can"}, bevel=1.0)
    with c.at(turn("x", -90)):
        c.lathe([(-480, 6), (-470, 33), (470, 33), (480, 6)], 40, ["plate", "solar", "plate"])
    for i in range(15):                                           # bridges from face to face, bent outwards
        y = -400 + 57 * i + g.uniform(-8, 8)
        r1 = np.sqrt(R * R - y * y)
        q = g.uniform(0.30, 0.80) * r1
        t = np.linspace(-open_, open_, 25)
        line = np.stack([q * np.sin(t), np.full(25, y) + 7 * np.cos(t / open_ * np.pi / 2), q * np.cos(t)], 1)
        c.struts(line[:-1], line[1:], 3.4, "plate")
        for p in line[2:-1:4]:
            c.lamp(p + (0, 6, 0), 2.6, "white")


# ---- under the ice -------------------------------------------------------------------------------------------------------------------
def ice_town(c):
    g = c.rng
    c.frame = (np.array([0.0, -300.0, 0.0]), 800.0)
    drums = [(0, 0, 92, 430)] + [(300 * np.cos(a) * k, 300 * np.sin(a) * k, r, l) for a, k, r, l in zip(np.arange(7) * 0.8976 + 0.2, g.uniform(0.62, 0.95, 7), g.uniform(36, 66, 7), g.uniform(150, 360, 7))]
    for x, z, r, l in drums:
        with c.at(move(x, 0, z), turn("x", 90)):                  # lathe runs along +Z, here downwards
            p, regs, y = [(-14, 1.5 * r), (0, 1.5 * r), (12, 0.45 * r), (30, 0.42 * r)], ["dark", "dark", "truss"], 30.0
            while y < l:
                k = g.uniform(0.75, 1.0) * r
                p += [(y, k), (y + 26, k), (y + 26, 0.62 * r), (y + 34, 0.62 * r)]
                regs += ["plate", "deck", "plate", "vane"]
                y += 34
            c.lathe(p, 48, regs)
            t = np.linspace(0, np.pi / 2, 9)                      # the dome at its foot, lit
            c.lathe([(p[-1][0] + 0.75 * r * np.sin(u), 0.8 * r * np.cos(u) + 1e-3) for u in t], 40, "solar", smooth=True)
        c.lamp((x, -(p[-1][0] + 0.75 * r + 5), z), 7, "white")
        for a in np.linspace(0, 2 * np.pi, 10, endpoint=False):   # stays up into the ice
            c.struts([(x + 0.7 * r * np.cos(a), -60, z + 0.7 * r * np.sin(a))], [(x + 2.1 * r * np.cos(a), 6, z + 2.1 * r * np.sin(a))], 1.8, "truss")
        for a in np.linspace(0, 2 * np.pi, 8, endpoint=False):
            c.lamp((x + 1.02 * r * np.cos(a), -0.5 * l, z + 1.02 * r * np.sin(a)), 3.4, "warm")
    for i in range(1, 8):                                         # tubes from drum to drum
        x, z, r, l = drums[i]
        x2, z2, r2, l2 = drums[i % 7 + 1]
        for y in (-70, -138):
            c.tube((x, y, z), (0, y - 12, 0), 9, "deck", 16)
        c.tube((x, -104, z), (x2, -104, z2), 7, "pipe", 14)
    for i in range(4):                                            # berths for the boats
        a = 1.57 * i + 0.5
        p = np.array([190 * np.cos(a), -300 - 24 * i, 190 * np.sin(a)])
        c.truss((60 * np.cos(a), p[1], 60 * np.sin(a)), p, 12)
        with c.at(move(*p), turn("y", -np.degrees(a))):
            c.box((0, 0, 0), (60, 4, 44), {"y": "dark", "": "hazard"}, bevel=0.6), c.box((0, 14, -12), (30, 22, 14), "deck", bevel=0.8)
            for u in (-28, 28):
                for v in (-20, 20):
                    c.lamp((u, 4, v), 4, "white")


def divers(c):
    g = c.rng

    def ball(r, n):
        for i in range(n):
            z = (n - 1) * r * 0.95 - 1.9 * r * i
            c.ball((0, 0, z), r, "plate" if i else "solar", 28)
            with c.at(move(0, 0, z - 0.45 * r)):
                c.tube((0, 0, -0.10 * r), (0, 0, 0.10 * r), 0.97 * r, "hazard" if i % 2 else "accent", 28)
        for s in (-1, 1):
            c.tube((0.95 * r * s, -0.6 * r, -n * r * 0.9), (0.95 * r * s, -0.6 * r, n * r * 0.8), 0.26 * r, "pipe", 12, caps="dark")
            c.lamp((0.95 * r * s, -0.55 * r, n * r * 0.8 + 0.5), 0.34 * r, "white"), c.tube((0.7 * r * s, 0.5 * r, -n * r), (0.7 * r * s, 0.5 * r, -n * r - 0.5 * r), 0.4 * r, "dark", 16, caps="rad")
        c.lamp((0, 1.1 * r, 0), 0.2 * r, "red")

    def ray(w):
        a = np.linspace(-1, 1, 33)
        L = np.stack([np.stack([w * a, s * 0.13 * w * (1 - np.abs(a) ** 1.6), 0.55 * w * (1 - np.abs(a) ** 1.5) * f - 0.12 * w * np.abs(a)], 1) for s, f in ((0, 1.0), (1, 0.35), (0.8, -0.35), (0, -0.8))])
        for q in (L, L * (1, -1, 1)):
            n = np.cross(q[1, 17] - q[1, 16], q[2, 16] - q[1, 16])
            sheet(c, q if n[1] * np.sign(q[1, 16, 1]) > 0 else q[:, ::-1], "plate")
        c.ball((0, 0.05 * w, 0.32 * w), 0.16 * w, "solar", 24)
        for s in (-1, 1):
            c.lamp((0.45 * w * s, 0, 0.30 * w), 0.05 * w, "white"), c.lamp((0.98 * w * s, 0, -0.12 * w), 0.04 * w, "green" if s > 0 else "red")

    def barge():
        c.truss((0, 0, -15), (0, 0, 14), 3.2)
        for i in range(4):
            c.ball((0, -3.4, -11 + 7 * i), 3.2, "pipe", 24), c.ball((0, 3.4, -11 + 7 * i), 3.2, "accent" if i % 2 else "pipe", 24)
        c.box((0, 0, 15.5), (6, 6, 5), {"z": "deck", "": "plate"}, bevel=0.6)
        for s in (-1, 1):
            c.lamp((2.2 * s, 2.6, 18.4), 1.0, "white"), c.tube((3.4 * s, 0, -13), (3.4 * s, 0, -17), 1.3, "dark", 16, caps="rad")

    def sledge():
        c.box((0, 0, 0), (9, 1.2, 22), {"y": "dark", "": "hazard"}, bevel=0.3), c.ball((0, 2.6, 7), 2.9, "solar", 24)
        c.struts([(-3, 0.6, 10), (3, 0.6, 10)], [(-4, 4, 17), (4, 4, 17)], 0.35, "truss")
        for s in (-1, 1):
            c.lamp((4 * s, 4.2, 17), 1.1, "white"), c.tube((4 * s, 0, -8), (4 * s, 0, -13), 1.5, "dark", 16, caps="rad")
        for i in range(3):
            c.box((0, 2.2, 0.5 - 5 * i), (6, 3.2, 4), ("can", "plate", "accent")[i], bevel=0.3)
    kits.kit(c, 2, 42.0, [lambda _: ball(4.2, 1), lambda _: ball(3.8, 3), lambda _: ray(17), lambda _: barge(), lambda _: sledge(), lambda _: ball(5.4, 2), lambda _: ray(11), lambda _: ball(3.0, 4)])


# ---- a pit ---------------------------------------------------------------------------------------------------------------------------
def quarry(c):
    g = c.rng
    c.frame = (np.zeros(3), 2000.0)
    a = np.linspace(0, 2 * np.pi, 193)
    prof = [(1000, 0), (760, 6), (640, 14), (600, 10)]            # radius and height, from the plain inwards
    for i in range(10):
        r, y = 590 - 44 * i, 8 - 30 * i
        prof += [(r, y), (r - 6, y - 28), (r - 9, y - 30)]
    prof += [(130, -300), (60, -304), (1, -306)]
    prof = np.array(prof, float)
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(prof, axis=0).T))]
    s = np.unique(np.r_[np.linspace(0, d[-1], 130), d])
    r, y = np.interp(s, d, prof[:, 0]), np.interp(s, d, prof[:, 1])
    A, S = np.meshgrid(a, s / d[-1])
    push, lift = waves(g, 30, 15.0, 23, 7), waves(g, 30, 9.0, 17, 9)
    big = np.clip((r - 600) / 150, 0, 1)[:, None]             # the steps stay true: cars drive on them
    k = np.clip((1000 - r) / 80, 0, 1)[:, None] * np.clip(r / 200, 0, 1)[:, None] * (0.12 + 0.88 * big)
    P = np.stack([(r[:, None] + push(A, S) * k) * np.sin(A), y[:, None] + lift(A, S) * k * (0.4 + 2.3 * big), (r[:, None] + push(A, S) * k) * np.cos(A)], -1)
    P = P if np.cross(P[2, 1] - P[2, 0], P[3, 0] - P[2, 0])[1] > 0 else P[:, ::-1]
    sheet(c, P, "rock", fine=0.4)
    for i in range(10):                                           # lamps along the steps, huts, ramps' marks
        r, y = 590 - 44 * i - 24, -21 - 30 * i
        lamps(c, outline(r + 12, r + 12, 2, 90), y + 13, int(22 - i), 3.4, "white")
        for u in g.uniform(0, 360, 5):
            with c.at(turn("y", u), move(0, y + 5, r + 6)):
                c.box((0, 0, 0), (g.uniform(8, 24), 9, 8), {"y": "plate", "": "deck"}, bevel=0.5), c.lamp((0, 7, -5), 2.4, "amber")
    for i, (u, n, l) in enumerate(((35, 2, 80), (150, 4, 95), (250, 1, 90), (320, 6, 70), (95, 7, 60))):    # wheel diggers
        r, y = 590 - 44 * n - 26, -22 - 30 * n
        with c.at(turn("y", u), move(0, y, r), turn("y", 180 + 25 * (i % 3 - 1))):
            for x in (-9, 9):
                c.box((x, 3, 0), (6, 6, 28), {"x": "dark", "": "rad"}, bevel=1.5)
            c.box((0, 11, -3), (16, 10, 24), {"z": "deck", "": "accent"}, bevel=0.8)
            c.truss((0, 14, 6), (0, 29, l - 17), 6), c.truss((0, 14, -8), (0, 34, -0.6 * l), 5), c.box((0, 32, -0.6 * l), (12, 10, 10), "hazard", bevel=0.6)
            c.struts([(0, 16, 0), (0, 40, 0), (0, 40, 0)], [(0, 40, 0), (0, 31, l - 6), (0, 36, -0.55 * l)], 0.8, "truss")
            for x in (-5.4, 5.4):                                 # the fork that holds the wheel (OpenPit.vert turns it)
                c.box((x, 30, l - 8), (2.2, 4, 21), "accent", bevel=0.4)
            with c.at(move(0, 30, l), turn("y", 90)):
                c.tube((0, 0, -2), (0, 0, 2), 12, "dark", 32, caps="truss")
                for t in np.linspace(0, 360, 14, endpoint=False):
                    with c.at(turn("z", t)):
                        c.box((13.4, 0, 0), (5, 4, 6), "hazard", bevel=0.4)
            for p in ((5, 22, 8), (-5, 22, 8), (0, 42, 0), (0, 36, l - 4)):
                c.lamp(p, 2.6, "white")
    for u in (10, 200):                                           # belts from the bottom to the rim
        with c.at(turn("y", u)):
            p, q = np.array((0, -290, 120.0)), np.array((0, 26, 640.0))
            c.truss(p, q, 12, h=10, bays=46), c.box((0, 40, 652), (34, 44, 30), {"y": "plate", "": "deck"}, bevel=1.0)
            for t in np.linspace(0.05, 0.95, 12):
                m = p * (1 - t) + q * t
                c.struts([m], [m - (0, 26, 0)], 1.4, "truss"), c.lamp(m + (0, 8, 0), 2.4, "warm")


def ore_trucks(c):
    g = c.rng
    F = -13.0                                                     # the ground in every cell

    def wheels(xs, zs, r=2.6, w=2.4):
        for x in xs:
            for z in zs:
                c.tube((x - w / 2, F + r, z), (x + w / 2, F + r, z), r, "dark", 20, caps="truss")

    def truck(full):
        wheels((-5, 5), (-7, 0, 9)), c.box((0, F + 4.4, 0), (7, 2, 24), "dark", bevel=0.3)
        c.loft([(-12, [(-6, F + 9), (6, F + 9), (6.5, F + 14), (-6.5, F + 14)]), (-9, [(-4, F + 6), (4, F + 6), (6.5, F + 14), (-6.5, F + 14)]), (6, [(-4, F + 7), (4, F + 7), (6.5, F + 14.5), (-6.5, F + 14.5)])], "accent", caps=("accent", "accent"))
        c.box((-3, F + 9.5, 10), (5, 6, 5), {"z": "deck", "": "plate"}, bevel=0.4)
        if full:
            for _ in range(20):
                with c.at(move(g.uniform(-4.4, 4.4), F + g.uniform(13.4, 16), g.uniform(-9, 4))):
                    kits.stone(c, g.uniform(1.4, 2.6), 1)
        for s in (-1, 1):
            c.lamp((3.4 * s, F + 6, 12.8), 1.0, "white"), c.lamp((3.4 * s, F + 6, -12.6), 0.7, "red")

    def digger():
        for x in (-4.4, 4.4):
            c.box((x, F + 1.9, 0), (3, 3.8, 14), {"x": "dark", "": "rad"}, bevel=1.0)
        c.box((0, F + 7, -1.5), (9, 6, 11), {"z": "deck", "": "accent"}, bevel=0.6)
        k = [(1, F + 8, 4), (1, F + 19, 11), (1, F + 9, 16)]
        c.truss(k[0], k[1], 1.8), c.truss(k[1], k[2], 1.4), c.box((1, F + 7.5, 16), (5, 4, 3.6), "hazard", bevel=0.4)
        c.lamp((-2, F + 11, 4), 1.0, "white"), c.lamp((3, F + 11, 4), 1.0, "white")

    def tower():
        wheels((-4, 4), (-5, 5), 1.8), c.box((0, F + 3.6, 0), (9, 2.4, 14), "plate", bevel=0.3), c.truss((0, F + 5, 0), (0, F + 28, 0), 2)
        for x in (-3, -1, 1, 3):
            c.lamp((x, F + 28.5, 0.8), 1.8, "white")

    def tank():
        wheels((-4, 4), (-9, -4, 8)), c.tube((0, F + 8.6, -13), (0, F + 8.6, 5), 4.4, "pipe", 24, caps="hazard")
        c.box((0, F + 7, 9.5), (8, 8, 6), {"z": "deck", "": "plate"}, bevel=0.5), c.lamp((3, F + 4, 13), 0.9, "white"), c.lamp((-3, F + 4, 13), 0.9, "white")

    def bus():
        wheels((-3.4, 3.4), (-8, 8), 1.8), c.box((0, F + 7, 0), (8, 8, 24), {"y": "plate", "": "deck"}, bevel=0.8), c.lamp((2.8, F + 5, 12.4), 0.9, "white"), c.lamp((-2.8, F + 5, 12.4), 0.9, "white")

    def drill():
        for x in (-4, 4):
            c.box((x, F + 1.9, 0), (3, 3.8, 15), {"x": "dark", "": "rad"}, bevel=1.0)
        c.box((0, F + 6, -3), (8, 5, 8), {"z": "deck", "": "accent"}, bevel=0.5), c.truss((0, F + 2, 6), (0, F + 27, 6), 2.6), c.tube((0, F + 0.4, 6), (0, F + 24, 6), 0.6, "pipe", 10)
        c.lamp((0, F + 28, 6), 1.2, "red"), c.lamp((3, F + 9.4, 1), 1.0, "white")
    kits.kit(c, 2, 42.0, [lambda _: truck(1), lambda _: truck(0), lambda _: digger(), lambda _: tower(), lambda _: tank(), lambda _: bus(), lambda _: drill(), lambda _: truck(1)])


# ---- braking on the wind of a star ------------------------------------------------------------------------------------------------------
def loop_ship(c):
    g = c.rng
    c.lathe([(-300, 10), (-292, 26), (-250, 26), (-244, 15), (-150, 15), (-146, 34), (-70, 34), (-66, 15), (60, 15), (64, 22), (190, 22), (196, 14), (250, 14), (292, 5), (300, 0.5)], 40,
            ["dark", "plate", "dark", "truss", "plate", "pipe", "plate", "truss", "plate", "deck", "plate", "accent", "plate", "plate"])
    with c.at(move(0, 0, 0)):
        for z, r in ((0, 50.0), (24, 50.0)):                      # the winch wheel
            t = np.linspace(0, 2 * np.pi, 49)
            q = np.stack([r * np.cos(t), r * np.sin(t), np.full(49, z)], 1)
            c.struts(q[:-1], q[1:], 2.2, "accent")
        for i in range(8):
            with c.at(turn("z", 45 * i)):
                c.truss((14, 0, 12), (74, 0, 12), 8), c.box((66, 0, 12), (20, 16, 20), {"x": "hazard", "": "dark"}, bevel=1.0)
                c.tube((66, -11, 12), (66, 11, 12), 8, "pipe", 20, caps="dark"), c.lamp((80, 0, 12), 3.4, "amber")
    for i in range(6):                                            # tanks round the stern, radiators
        with c.at(turn("z", 60 * i)):
            c.ball((30, 0, -196), 17, "pipe", 24), c.struts([(13, 0, -196)], [(20, 0, -196)], 2.0, "truss")
        if i % 3 == 0:
            with c.at(turn("z", 60 * i + 30)):
                c.box((78, 0, 126), (100, 2, 70), "rad", bevel=0.4), c.struts([(21, 0, 104), (21, 0, 148)], [(32, 0, 104), (32, 0, 148)], 1.6, "truss")
    c.greeble((-14, 23, 80), (28, 0, 0), (0, 0, 90), 40, 6)
    for z in (-292, 70, 130, 188, 286):
        for i in range(4):
            c.lamp(((27 if z < 0 else 23 if z < 200 else 7) * np.cos(1.571 * i + 0.4), (27 if z < 0 else 23 if z < 200 else 7) * np.sin(1.571 * i + 0.4), z), 2.6, ("red", "white", "white", "green")[i])


# ---- a door ----------------------------------------------------------------------------------------------------------------------------------
def great_door(c):
    """A piece of hull a kilometre and a half wide; the opening is DOOR in radius, a hall fifty metres deep behind it."""
    g = c.rng
    c.frame = (np.zeros(3), 1600.0)
    n = 160
    t = np.linspace(0, 2 * np.pi, n + 1)
    e = 800 / np.maximum(np.abs(np.cos(t)), np.abs(np.sin(t)) * 1.45)
    for k0, k1, reg in ((0.0, 0.34, "deck"), (0.34, 0.68, "plate"), (0.68, 1.0, "deck")):   # the hull round the door
        r = [360 + (e - 360) * k for k in np.linspace(k0, k1, 7)]
        P = np.stack([np.stack([q * np.cos(t), q * np.sin(t), np.full(n + 1, 0.0)], 1) for q in r])
        sheet(c, P if np.cross(P[0, 1] - P[0, 0], P[1, 0] - P[0, 0])[2] > 0 else P[:, ::-1], reg, fine=0.9)
    c.lathe([(0, 362), (26, 356), (34, 340), (34, 322), (20, 306), (-52, DOOR + 2), (-52, 344)], n, ["plate", "accent", "vane", "accent", "dark", "dark"], swap=False)
    c.lathe([(-420, DOOR + 4), (-110, DOOR + 4), (-110, 344)], n, ["deck", "dark"], swap=True)
    for z in np.linspace(-150, -390, 7):                          # ribs, lamps on them, quays
        c.lathe([(z - 7, DOOR + 5), (z - 7, DOOR - 9), (z + 7, DOOR - 9), (z + 7, DOOR + 5)], n, "plate")
        for i in range(24):
            c.lamp((288 * np.cos(0.2618 * i + 0.13), 288 * np.sin(0.2618 * i + 0.13), z), 5, "warm")
    e = np.linspace(0, 2 * np.pi, n + 1)
    P = np.stack([np.stack([r * np.cos(e), r * np.sin(e), np.full(n + 1, -420.0)], 1) for r in np.linspace(3, DOOR + 6, 9)])
    sheet(c, P if np.cross(P[0, 1] - P[0, 0], P[1, 0] - P[0, 0])[2] > 0 else P[:, ::-1], "can", fine=0.9)
    for i in range(48):
        a = 2 * np.pi * i / 48
        c.lamp((349 * np.cos(a), 349 * np.sin(a), 38), 7, "white" if i % 4 else "amber")
    for i in range(LEAVES):                                       # the guides the leaves run in
        with c.at(turn("z", 360.0 / LEAVES * i)):
            c.box((520, 0, 6), (320, 26, 12), {"z": "hazard", "": "dark"}, bevel=1.0), c.box((690, 0, 18), (54, 60, 36), {"z": "plate", "": "deck"}, bevel=2.0), c.lamp((690, 0, 40), 8, "amber")
    for i in range(220):                                          # quays, huts, masts on the skin
        x, y = g.uniform(-770, 770), g.uniform(-530, 530)
        r, w = np.hypot(x, y), g.uniform(8, 40)
        if 380 + w < r and abs((np.degrees(np.arctan2(y, x)) + 15) % 30 - 15) * r / 57 > 50:
            c.box((x, y, 0.25 * w), (w, g.uniform(0.4, 1.4) * w, 0.5 * w), {"z": "plate", "": ("deck", "dark", "can")[i % 3]}, bevel=0.8)
            if i % 4 == 0:
                c.lamp((x, y, 0.5 * w + 3), 4, "warm")


def door_leaf(c):
    """The sector between two neighbours' edges; the edge is bent, so that the leaves part like the petals of a flower."""
    c.frame = (np.zeros(3), 700.0)
    r = np.linspace(0, DOOR + 26, 41)
    bend = 0.62 * np.sin(np.pi * np.clip(r / DOOR, 0, 1)) + 0.30 * r / DOOR
    half = np.pi / LEAVES
    for z, s in ((9.0, 1), (-9.0, -1)):
        P = np.stack([np.stack([r * np.cos(bend + u), r * np.sin(bend + u), np.full(41, z)], 1) for u in np.linspace(-half, half, 9)])
        out = np.cross(P[4, 21] - P[4, 20], P[5, 20] - P[4, 20])[2] * s > 0
        sheet(c, P if out else P[:, ::-1], "plate" if s > 0 else "dark", fine=1.0)
    for u, s in ((-half, -1), (half, 1)):                         # the edges: a seal with a line of light in it
        q = np.stack([r * np.cos(bend + u), r * np.sin(bend + u)], 1)
        for z0, z1, reg in ((-9, -3, "dark"), (-3, 3, "vane"), (3, 9, "dark")):
            P = np.stack([np.c_[q, np.full(41, z0)], np.c_[q, np.full(41, z1)]])
            nrm = np.cross(P[0, 21] - P[0, 20], P[1, 20] - P[0, 20])
            to = s * np.array([-np.sin(bend[20] + u), np.cos(bend[20] + u), 0])
            sheet(c, P if nrm @ to > 0 else P[:, ::-1], reg, whole=True)
        line = np.c_[q * 0.998, np.full(41, 10.5)]
        c.struts(line[2:-1], line[3:], 2.0, "accent")
    for k in (0.35, 0.6, 0.85):                                   # ribs across it, a hatch, lamps
        i = int(40 * k)
        u = np.linspace(-0.8 * half, 0.8 * half, 9)
        line = np.stack([r[i] * np.cos(bend[i] + u), r[i] * np.sin(bend[i] + u), np.full(9, 11.0)], 1)
        c.struts(line[:-1], line[1:], 2.6, "truss"), c.lamp(line[4] + (0, 0, 5), 5, "amber")


CLASSES = {f.__name__: f for f in (hoop_plate, library_moon, ice_town, divers, quarry, ore_trucks, loop_ship, great_door, door_leaf)}
LENGTHS = dict(hoop_plate=1000.0, library_moon=1000.0, ice_town=800.0, divers=84.0, quarry=2000.0, ore_trucks=84.0, loop_ship=600.0, great_door=1600.0, door_leaf=700.0)
TEXELS = dict(hoop_plate=6400.0, library_moon=7200.0, ice_town=5600.0, divers=2600.0, quarry=6800.0, ore_trucks=2600.0, loop_ship=3600.0, great_door=7600.0, door_leaf=3600.0)
SHADES = dict(divers=kits.shade, ore_trucks=kits.shade)
