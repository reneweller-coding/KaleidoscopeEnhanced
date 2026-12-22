#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""The inside of a station's wheel: the dock where the ships are worked, and the promenade where people live.

A wheel turns for weight, so its floor is the inside of the rim: it rises before and behind whoever stands on it until
the ceiling hides it.  Both halls are arcs of such a rim.  They are laid out unrolled -- s metres along the floor,
x across it, h up -- and bent round the axis by at() and strip().

The model keeps its axis at the origin and is scaled by the rim's radius (Craft.frame), so a scene can run a camera
round it: a point at angle a on the floor is 0.5 * (cos a, sin a).  The traffic is kept ASIDE metres beside its lanes,
one carrier to every PACE metres of hall: the scene's vertex stage fetches it from there and drives it along.
"""
import numpy as np

from core import move, turn, size, ngon
import atlas

R = 400.0                                                    # the rim's radius at the floor, metres
LANES = ((-15.0, -7.0), (7.0, 15.0))                         # traffic: x from, to; nothing else may stand there
ASIDE, PACE = 300.0, 64.0                                    # where the file keeps the traffic (see above)


def at(s, x=0.0, h=0.0, yaw=0.0):
    """The transforms to a place on the floor: there X runs across, Y up, Z along the hall."""
    f = np.array([[0.0, -1.0, 0.0, R], [0.0, 0.0, 1.0, 0.0], [-1.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 1.0]])
    return turn("z", np.degrees(s / R)), f, move(x, h, 0.0), turn("y", yaw)


def strip(c, pts, regs, s0, s1, n=None, closed=False, ppm=None):
    """A profile [(x, h)] drawn along the hall; its face is to the left walking along the points."""
    n = n or int((s1 - s0) / 5.0)
    c.lathe([(-x, R - h) for x, h in pts], n, regs, arc=(np.degrees(s0 / R), np.degrees(s1 / R)), closed=closed, ppm=ppm)


def beam(c, x, h, w, t, reg, s0, s1, n=None):
    """A bar of w x t running the length of the hall."""
    strip(c, [(x - w / 2, h - t / 2), (x - w / 2, h + t / 2), (x + w / 2, h + t / 2), (x + w / 2, h - t / 2)][::-1], reg, s0, s1, n, True)


def floor(c, x0, x1, s0, s1, L):
    """The floor with its painted lanes: the sheet's floor picture across the hall, every L metres again."""
    x, y, w, h = c.window("name")
    for i in range(int(round((s1 - s0) / L))):
        a, b = s0 + i * L, s0 + (i + 1) * L
        xs, ss = np.linspace(x0, x1, 27), np.linspace(b, a, 9)
        X, S = np.meshgrid(xs, ss)
        t = S / R
        G = np.stack([R * np.cos(t), R * np.sin(t), -X], -1)
        N = np.stack([-np.cos(t), -np.sin(t), 0 * t], -1)
        c.grid(G, np.stack([x + (X - x0) / (x1 - x0) * w, y + (S - a) / L * h], -1), N)


def person(c, s, x, h=0.0):
    """Someone standing about: legs, a coat, arms, a head."""
    g = c.rng
    k = g.uniform(0.92, 1.08)
    with c.at(*at(s, x, h, g.uniform(0, 360)), size(k), turn("x", -90)):     # what was +Z is up
        coat = str(g.choice(["accent", "dark", "plate", "can", "can", "pipe"]))
        for q in (-1, 1):
            c.loft([(0, ngon(4, 0.09, 45) + (q * 0.10, 0)), (0.84, ngon(4, 0.12, 45) + (q * 0.09, 0))], "dark", caps=(None, None))
            c.loft([(0.80 + g.uniform(0, 0.25), ngon(4, 0.055, 45) + (q * 0.30, g.uniform(-0.12, 0.12))), (1.42, ngon(4, 0.07, 45) + (q * 0.24, 0))], coat, caps=(None, None))
        c.loft([(0.70, ngon(6, 0.21, 0, 1, 0.72)), (1.20, ngon(6, 0.20, 0, 1, 0.72)), (1.46, ngon(6, 0.24, 0, 1, 0.66)), (1.54, ngon(6, 0.08))], coat, caps=(None, None))
        c.lathe([(1.50, 0.05), (1.58, 0.09), (1.66, 0.108), (1.74, 0.09), (1.80, 0.02)], 10, "pipe", smooth=True)


def crowd(c, n, s0, s1, places):
    """n people in twos and threes; places: [(x from, x to, h)]."""
    g = c.rng
    while n > 0:
        x0, x1, h = places[int(g.integers(len(places)))]
        s, x = g.uniform(s0, s1), g.uniform(x0, x1)
        for _ in range(int(g.integers(1, 4))):
            person(c, s + g.uniform(-1.1, 1.1), np.clip(x + g.uniform(-1.1, 1.1), x0, x1), h)
            n -= 1


def carrier(c, s, x, way):
    """A dock tractor with a train of cans, in a lane.  Each wagon stands level on its own bit of the bent floor."""
    g = c.rng
    n = int(g.integers(1, 4))
    o, _ = c.spot("dark", 4, 4)

    def on(z):                                               # z metres ahead of the train's own middle
        return c.at(*at(s + way * z, x + ASIDE, 0, 0 if way > 0 else 180))

    def under(z):                                            # the shadow that goes along
        c.quads([[(-1.9, 0.05, z), (1.9, 0.05, z), (1.9, 0.05, -z), (-1.9, 0.05, -z)]], np.repeat(o, 4, 0)[None])
    with on(4.0 * n):
        under(2.6)
        c.box((0, 1.5, 0), (3.4, 2.4, 3.6), {"+z": "deck", "": "accent"}, bevel=0.3)
        c.box((0, 3.3, -0.5), (2.8, 1.2, 2.0), {"y": "plate", "": "deck"}, bevel=0.2)
        c.lamp((1.2, 1.2, 1.9), 0.45, "white")
        c.lamp((-1.2, 1.2, 1.9), 0.45, "white")
        c.lamp((0, 4.3, -0.6), 0.5, "amber")
    for i in range(n):
        with on(4.0 * n - 6.9 - i * 8.0):
            under(4.1)
            c.box((0, 0.9, 0), (3.0, 0.5, 7.2), "truss")
            for w in (-2.4, 2.4):
                c.box((0, 0.45, w), (3.2, 0.9, 1.2), "dark")
            c.box((0, 2.75, 0), (3.0, 3.0, 6.6), "can", fit=int(g.integers(9)))
            c.lamp((1.4, 0.9, -3.7), 0.3, "red")
            c.lamp((-1.4, 0.9, -3.7), 0.3, "red")


def gantry(c, s, no, name):
    """One ship's berth in the dock's wall: the seal with its door, the access ramp in its ribbed tube, the tower with
    the ship's lines, the board with her name."""
    g = c.rng
    with c.at(*at(s, -50.0)):
        c.box((1.0, 15, 0), (4, 30, 34), {"+x": "plate", "": "truss"}, bevel=1.5, skip="-x")
        c.box((3.4, 13, 0), (2.2, 22, 22), {"+x": "dock", "": "hazard"}, fit=2, skip="-x")
        for q in (-1, 1):
            c.box((3.6, 13, q * 13.4), (3.6, 26, 3.2), {"+x": "hazard", "": "truss"}, skip="-x")
            c.lamp((6.0, 27.5, q * 13.4), 1.0, "red")
        c.box((3.6, 27.2, 0), (3.6, 3.0, 30), "truss", skip="-x")
        for q in (-1, 1):                                    # the berth's number, twice, to be read from both ways
            k = 5.2
            u, v = np.array([0, 0, 1.0]), np.array([0, 1.0, 0])
            for i, f in enumerate("%02d" % (no % 100)):
                o = np.array([3.1, 30.6, q * 22.0]) - u * 0.6 * k + u * 0.6 * k * i
                c.face(o + u * 0, o + u * 0.6 * k, o + u * 0.6 * k + v * k, o + v * k, "digit", fit=int(f))
        c.box((4.6, 33.2, 0), (0.8, 6.0, 12.0), {"+x": "rad", "": "truss"}, fit=name, skip="-x")
        # the ramp: a ribbed tube from the lock down to the floor
        p = [np.array([4.5, 9.0, 7.0]), np.array([11.0, 8.6, 7.4]), np.array([20.0, 3.0, 8.2]), np.array([25.0, 1.9, 8.4])]
        for a, b in zip(p[:-1], p[1:]):
            c.tube(a, b, 2.3, "pipe", 14, caps="dark")
            L = np.linalg.norm(b - a)
            for f in np.linspace(0, 1, max(int(L / 1.6), 2)):
                q, d = a + (b - a) * f, (b - a) / L
                c.tube(q - d * 0.18, q + d * 0.18, 2.6, "truss", 14, caps="dark")
        c.box((26.4, 2.1, 8.5), (3.2, 4.2, 5.4), {"+x": "dock", "": "accent"}, fit=0, bevel=0.3)
        for q in p[1:3]:
            c.struts([q - (0, 2, 1.5), q - (0, 2, -1.5)], [(q[0], 0, q[2] - 1.5), (q[0], 0, q[2] + 1.5)], 0.22)
        # the tower: two girders, a head, the arm to the ship, the lines
        for q in (-13.0, -7.0):
            c.truss((14, 0, q), (14, 34, q), 2.6, r=0.16)
        for h in (11, 22, 33):
            c.box((14, h, -10), (4.6, 0.7, 9.4), "accent")
        c.box((14, 36, -10), (7, 4.4, 10), {"y": "plate", "": "deck"}, bevel=0.5)
        c.truss((3.5, 26, -10), (24, 26, -10), 3.0, r=0.18)
        c.box((23, 23.6, -10), (3.0, 2.2, 3.0), "hazard")
        c.struts([(23, 22.6, -10)], [(23, 9.5, -10)], 0.10)
        c.box((23, 7.6, -10), (6.0, 3.2, 3.0), "can", fit=int(g.integers(9)))
        for i in range(7):                                   # fuel, water, air, power: sagging from the tower to the wall
            z0, z1 = -13.2 + 0.9 * i, -10.5 + g.uniform(-1.5, 1.5) + 0.9 * i
            h0, h1 = g.uniform(19, 32), g.uniform(4, 24)
            t = np.linspace(0, 1, 9)
            sag = g.uniform(3, 8)
            q = np.stack([14 - 10 * t, h0 + (h1 - h0) * t - sag * 4 * t * (1 - t), z0 + (z1 - z0) * t], 1)
            r = g.uniform(0.16, 0.42)
            for a, b in zip(q[:-1], q[1:]):
                c.tube(a, b, r, str(g.choice(["pipe", "accent", "dark"])), 8)
        c.lamp((14, 39.0, -10), 0.9, "amber")
        for q in (-1, 1):
            c.lamp((17.8, 34.0, -10 + q * 4.6), 0.8, "white")


def cans(c, s, x, n, k, h):
    """Cans stacked on the floor: n along the hall, k deep, up to h high."""
    g = c.rng
    with c.at(*at(s, x)):
        for i in range(n):
            for j in range(k):
                for q in range(int(g.integers(1, h + 1))):
                    c.box((j * 3.4, 1.55 + q * 3.1, i * 7.2), (3.0, 3.0, 6.8), "can", fit=int(g.integers(9)))


def frontage(c, s, L, x, side, storeys, signs, tall=4.4, deep=3.0):
    """Shops, bars and lodgings along a wall: a lit front on the floor, rooms above it, a sign, a gallery."""
    g = c.rng
    f = "-x" if side > 0 else "+x"                           # the face towards the hall
    q = -side
    with c.at(*at(s, x)):
        d = deep * g.uniform(0.7, 1.3)
        n = max(int(round(L / 9.0)), 1)
        for i in range(n):
            z = (i - (n - 1) / 2) * L / n
            c.box((q * d / 2, tall / 2, z), (d, tall, L / n - 0.5), {f: "solar", "": "plate"}, fit=int(g.integers(6)), skip="-y")
        c.box((q * (d / 2 + 0.4), tall + 0.2, 0), (d + 1.4, 0.4, L - 0.3), "truss")
        for i in range(1, storeys):
            h = tall + 0.4 + (i - 1) * 3.9
            e = d - 0.8 - 0.35 * i
            c.box((q * e / 2, h + 1.95, 0), (e, 3.9, L - 0.6), {f: "deck", "": "plate"}, skip="-y")
            c.box((q * (e / 2 + 0.7), h + 3.9, 0), (e + 0.9, 0.25, L - 0.4), "truss")
        k = int(signs[int(g.integers(len(signs)))])
        w = min(L * 0.62, 11.0)
        c.box((q * (d + 0.9), tall + 1.9, 0), (0.35, w * 0.3, w), {f: "vane", "": "dark"}, fit=k)
        if g.random() < 0.6:                                 # one that stands out from the wall, to be read along the hall
            k = int(signs[int(g.integers(len(signs)))])
            z = g.uniform(-0.3, 0.3) * L
            c.box((q * (d + 2.6), tall + 5.4, z), (5.6, 1.9, 0.35), {"z": "vane", "": "dark"}, fit=k)
            c.struts([(q * d, tall + 6.4, z)], [(q * (d + 5), tall + 6.4, z)], 0.1)
    return k


def arch(c, s, w, h, t, d):
    """A section seal: the frame whose doors shut a stretch of the wheel off."""
    with c.at(*at(s)):
        for q in (-1, 1):
            c.box((q * (w / 2 - t / 2), h / 2, 0), (t, h, d), {"x": "hazard", "z": "plate", "": "plate"}, bevel=0.1 * t)
            c.box((q * (w / 2 - t * 1.05), h / 2, 0), (t * 0.3, h, d * 0.4), "dark")
            c.lamp((q * (w / 2 - t * 1.4), h * 0.55, d * 0.55), 0.8, "amber")
            c.lamp((q * (w / 2 - t * 1.4), h * 0.55, -d * 0.55), 0.8, "amber")
        c.box((0, h - t * 0.4, 0), (w, t * 0.8, d), {"z": "hazard", "": "plate"}, bevel=0.1 * t)
        c.box((0, h - t * 1.0, 0), (w - 2 * t, t * 0.5, d * 0.4), "dark")


def dock_hall(c):
    """The dock: ships' berths down one side, bars, chandlers and warehouses down the other, traffic between."""
    g = c.rng
    S0, S1 = 0.0, 768.0
    W, H = 50.0, 44.0
    c.cell = 4.0
    c.inside = R
    c.frame = (np.zeros(3), 2 * R)
    floor(c, -W, W, S0, S1, 32.0)
    strip(c, [(-W, H), (-W, 0)], "plate", S0, S1)                                       # the ships' side
    strip(c, [(W, 0), (W, H)], "plate", S0, S1)
    strip(c, [(W, H), (-W, H)], "dark", S0, S1)
    for s in np.arange(S0 + 8, S1, 16.0):                                               # ribs, girders, lamps
        with c.at(*at(s)):
            for q in (-1, 1):
                c.box((q * (W - 0.8), H / 2, 0), (1.6, H, 1.8), "truss")
            c.truss((-W, H - 3.0, 0), (W, H - 3.0, 0), 3.4, r=0.2, bays=24)
            for x in (-30, -10, 10, 30):
                c.box((x, H - 5.6, 0), (5.0, 0.7, 2.4), {"-y": "light", "": "dark"}, fit=0)
    for x, h, r in ((-42, 38, 1.5), (-37.5, 40, 1.0), (26, 39, 1.8), (31, 40.5, 0.9), (44, 37, 1.3)):     # ducts
        a = np.linspace(0, 2 * np.pi, 11)
        strip(c, [(x + r * np.cos(t), h + r * np.sin(t)) for t in a], "pipe", S0, S1)
    beam(c, -22, 35.5, 1.6, 2.4, "accent", S0, S1)                                      # the crane's rails
    beam(c, 22, 35.5, 1.6, 2.4, "accent", S0, S1)
    beam(c, 45.6, 8.2, 3.6, 0.35, "truss", S0, S1)                                      # the gallery over the shops
    for s in np.arange(S0 + 60, S1, 128.0):
        with c.at(*at(s + g.uniform(-20, 20))):
            c.box((0, 34.6, 0), (46, 2.6, 4.2), {"z": "hazard", "": "accent"})
            x = g.choice([-1, 1]) * g.uniform(7, 14)         # clear of the way down the middle
            c.box((x, 32.0, 0), (6, 3, 5.4), "dark", bevel=0.4)
            c.struts([(x - 1, 31, 0), (x + 1, 31, 0)], [(x - 1, 21, 0), (x + 1, 21, 0)], 0.12)
            c.box((x, 19.2, 0), (3.0, 3.0, 6.8), "can", fit=int(g.integers(9)))
    no = int(g.integers(4, 60))
    n = 12
    for i in range(n):
        s = S0 + (i + 0.5) * (S1 - S0) / n
        gantry(c, s, no + i, int(g.integers(4)))
        if g.random() < 0.75:
            cans(c, s + 17, -31, int(g.integers(2, 4)), int(g.integers(2, 4)), 3)
        if g.random() < 0.6:
            cans(c, s - 28, -45, int(g.integers(1, 4)), int(g.integers(1, 5)), 3)
    s = S0
    while s < S1 - 6:
        L = float(g.uniform(14, 30))
        L = min(L, S1 - s)
        q = g.random()
        if q < 0.80:
            frontage(c, s + L / 2, L, W, 1, 2, range(12))
        else:                                                                            # a warehouse door
            with c.at(*at(s + L / 2, W)):
                c.box((-0.8, 7, 0), (1.6, 14, L - 1), {"-x": "dock", "": "hazard"}, fit=1, skip="+x")
                c.lamp((-2.2, 15.4, 0), 1.0, "amber")
        if g.random() < 0.45:
            cans(c, s + 4, 31.5, int(g.integers(1, 3)), int(g.integers(1, 3)), 2)
        s += L
    for s in np.arange(S0 + 6, S1, 12.0):                                               # rooms and offices above the gallery
        with c.at(*at(s, W)):
            h = float(g.choice([7.8, 11.7, 15.6]))
            c.box((-1.0, 9.0 + h / 2, 0), (2.0, h, 11.0), {"-x": "deck", "": "plate"}, skip="+x")
    for s in (S0 + 4, S0 + 256, S0 + 512, S1 - 4):
        arch(c, s, 2 * W, H, 7.0, 6.0)
    for x, way in ((-11, 1), (11, -1)):                                                 # one carrier to each PACE of a lane
        for s in np.arange(S0 + PACE / 2, S1, PACE):
            if g.random() < 0.85:
                carrier(c, s + g.uniform(-9, 9), x, way)
    crowd(c, 190, S0 + 5, S1 - 5, [(17, 44, 0), (17, 44, 0), (30, 44, 0), (-28, -17, 0), (44.2, 47, 8.4), (-4, 4, 0)])


def leaves(c, p, r, n, leaf=0.42):
    """A clump of leaves: small cards at random round a centre, shaded as the ball they make up."""
    g = c.rng
    d = g.normal(size=(n, 3))
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    q = np.asarray(p, float) + d * r * g.uniform(0.55, 1.05, (n, 1))
    u = np.cross(d, g.normal(size=(n, 3)))
    u /= np.linalg.norm(u, axis=1, keepdims=True)
    v = np.cross(d, u) + d * g.uniform(-0.7, 0.7, (n, 1))
    s = leaf * g.uniform(0.6, 1.2, (n, 1))
    P = np.stack([q - u * s - v * s * 0.7, q + u * s * 0.4 - v * s, q + u * s + v * s * 0.7, q - u * s * 0.4 + v * s], 1)
    o, _ = c.spot("rock", 22, 22, n)
    T = o[:, None] + np.array([(0, 22), (22, 22), (22, 0), (0, 0)], float)
    c.quads(P, T, np.repeat(d[:, None], 4, 1))


def tree(c, k):
    """A small tree: a leaning trunk and a few clumps of leaves."""
    g = c.rng
    top = np.array([g.uniform(-.35, .35), 2.4, g.uniform(-.35, .35)]) * k
    c.tube((0, 0, 0), top, 0.13 * k, "dark", 7, r1=0.07 * k)
    for _ in range(int(g.integers(4, 7))):
        q = top + np.array([g.uniform(-1, 1), g.uniform(0.0, 1.5), g.uniform(-1, 1)]) * k
        c.tube(top * 0.8, q, 0.05 * k, "dark", 4, r1=0.02 * k)
        leaves(c, q, g.uniform(0.7, 1.05) * k, 90, 0.21 * k)


def promenade(c):
    """Where the station lives: three storeys of rooms and shops on both sides of a strip of green, bridges across."""
    g = c.rng
    S0, S1 = 0.0, 640.0
    W, H = 27.0, 25.0
    c.cell = 3.0
    c.inside = R
    c.frame = (np.zeros(3), 2 * R)
    floor(c, -W, W, S0, S1, 18.0 * (S1 - S0) / (18.0 * round((S1 - S0) / 18.0)))
    strip(c, [(-W, H - 5), (-W, 0)], "plate", S0, S1)
    strip(c, [(W, 0), (W, H - 5), (W - 7, H)], "plate", S0, S1)
    strip(c, [(-W + 7, H), (-W, H - 5)], "plate", S0, S1)
    strip(c, [(W - 7, H), (-W + 7, H)], "dark", S0, S1)
    for s in np.arange(S0 + 4, S1, 8.0):                                                # the day: a strip of panels
        with c.at(*at(s)):
            c.box((0, H - 0.5, 0), (13.0, 0.5, 7.0), {"-y": "light", "": "truss"}, fit=0)
            for q in (-1, 1):
                c.box((q * 12.5, H - 0.4, 0), (3.0, 0.4, 5.0), {"-y": "light", "": "truss"}, fit=1)
    for s in np.arange(S0 + 8, S1, 16.0):
        with c.at(*at(s)):
            c.box((0, H - 1.0, 4.0), (2 * W - 12, 1.4, 0.8), "truss")
            for q in (-1, 1):
                c.box((q * (W - 5.0), 6.6, 4.0), (0.7, 13.2, 0.7), "truss")
    for h in (4.7, 9.1):                                                                 # two galleries a side
        for q in (-1, 1):
            beam(c, q * (W - 4.2), h, 3.2, 0.35, "truss", S0, S1)
            beam(c, q * (W - 5.7), h + 1.15, 0.12, 0.14, "accent", S0, S1)
            beam(c, q * (W - 5.7), h + 0.65, 0.08, 0.08, "truss", S0, S1)
            for s in np.arange(S0 + 2, S1, 4.0):
                with c.at(*at(s, q * (W - 5.7), h)):
                    c.box((0, 0.6, 0), (0.1, 1.2, 0.1), "truss")
    for q in (-1, 1):
        s = S0
        while s < S1 - 5:
            L = min(float(g.uniform(9, 20)), S1 - s)
            frontage(c, s + L / 2, L, q * W, q, 1, range(12), tall=4.2, deep=2.2)
            for i in (1, 2):
                h = 4.9 + (i - 1) * 4.4
                with c.at(*at(s + L / 2, q * W)):
                    f = "-x" if q > 0 else "+x"
                    if g.random() < 0.3:
                        c.box((-q * 1.0, h + 2.0, 0), (2.0, 4.0, L - 0.6), {f: "solar", "": "plate"}, fit=int(g.integers(6)))
                    else:
                        c.box((-q * 1.0, h + 2.0, 0), (2.0, 4.0, L - 0.6), {f: "deck", "": "plate"})
                    if g.random() < 0.35:
                        c.box((-q * 2.3, h + 3.0, 0), (0.3, 1.5, 5.0), {f: "vane", "": "dark"}, fit=int(g.integers(12)))
                    if g.random() < 0.4:                                                 # green hanging from the gallery
                        for z in np.arange(-L / 2 + 1, L / 2 - 1, 1.1):
                            leaves(c, (-q * 5.9, h - 0.4 - g.uniform(0, 0.8), z), g.uniform(0.4, 0.75), 11, 0.24)
            with c.at(*at(s + L / 2, q * W)):
                c.box((-q * 0.8, 15.6, 0), (1.6, 4.0, L - 0.4), {("-x" if q > 0 else "+x"): "deck", "": "plate"})
            s += L
    for s in np.arange(S0 + 10, S1, 20.0):                                              # the strip of green
        with c.at(*at(s)):
            c.box((0, 0.35, 0), (4.2, 0.7, 14.5), {"+y": "rock", "": "plate"}, bevel=0.1)
            for z in np.arange(-6, 7, g.uniform(3.4, 4.6)):
                with c.at(move(g.uniform(-0.6, 0.6), 0.6, z)):
                    tree(c, g.uniform(0.9, 1.5))
            for _ in range(22):
                leaves(c, (g.uniform(-1.7, 1.7), 0.85, g.uniform(-6.8, 6.8)), g.uniform(0.25, 0.55), 12, 0.2)
            for q in (-1, 1):                                                            # benches and lamp posts
                z = g.uniform(-4, 4)
                c.box((q * 3.1, 0.48, z), (0.7, 0.10, 2.6), "accent")
                c.box((q * 2.8, 0.85, z), (0.10, 0.5, 2.6), "accent")
                for e in (-1.1, 1.1):
                    c.box((q * 3.1, 0.22, z + e), (0.6, 0.44, 0.10), "dark")
                c.tube((q * 3.0, 0, 8.6), (q * 3.0, 4.4, 8.6), 0.08, "dark", 6)
                c.lamp((q * 3.0, 4.6, 8.6), 0.75, "warm")
    for s in np.arange(S0 + 45, S1, 90.0):                                              # bridges from gallery to gallery
        with c.at(*at(s + g.uniform(-8, 8))):
            h = float(g.choice([4.7, 9.1]))
            c.box((0, h, 0), (2 * W - 11, 0.45, 3.4), "truss")
            for z in (-1.6, 1.6):
                c.box((0, h + 1.2, z), (2 * W - 11, 0.14, 0.12), "accent")
                c.struts(np.stack([np.linspace(-20, 20, 21), np.full(21, h), np.full(21, z)], 1),
                         np.stack([np.linspace(-20, 20, 21), np.full(21, h + 1.2), np.full(21, z)], 1), 0.05)
            c.box((0, h - 1.4, 0), (12.0, 2.2, 0.4), {"z": "vane", "": "dark"}, fit=int(g.integers(12)))
    for s in (S0 + 3, S0 + 213, S0 + 426, S1 - 3):
        arch(c, s, 2 * W, H, 3.4, 3.0)
    crowd(c, 420, S0 + 4, S1 - 4, [(12, 20, 0), (-20, -5, 0), (12, 20, 0), (-20, -5, 0), (21.7, 24, 4.9), (-24, -21.7, 4.9), (21.7, 24, 9.3), (-24, -21.7, 9.3)])


def shade(c, dirs=40, CELL=0.8, REACH=14.0):
    """The shade of a hall's insides.  No sky is seen in there, so what counts is what stands near: rays through a
    raster of the unrolled hall, a hit counting the less the farther off it is (none beyond REACH metres).  A room that
    is not bent (Craft.inside is None: rooms.py) is taken as it stands."""
    P, N, _ = c.arrays()
    bent = c.inside is not None

    def roll(q):
        if not bent:
            return q
        a = np.arctan2(q[..., 1], q[..., 0])
        return np.stack([a * c.inside, -q[..., 2], c.inside - np.hypot(q[..., 0], q[..., 1])], -1)
    g = np.random.default_rng(1)
    lane = roll(P.mean(1))[:, 1] > 0.5 * ASIDE if bent else np.zeros(len(P), bool)    # traffic is judged in its lane, but leaves no shade there: it moves
    P = P.copy()
    P[lane, :, 2] += ASIDE
    X = P[~lane]
    tri = np.concatenate([X[:, (0, 1, 2)], X[:, (0, 2, 3)]])
    ar = 0.5 * np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1)
    idx = np.repeat(np.arange(len(tri)), np.minimum(np.ceil(ar / (CELL * CELL) * 5.0), 60000).astype(int))
    u, v = g.random(len(idx)), g.random(len(idx))
    f = u + v > 1
    u[f], v[f] = 1 - u[f], 1 - v[f]
    t = tri[idx]
    S = roll(t[:, 0] + u[:, None] * (t[:, 1] - t[:, 0]) + v[:, None] * (t[:, 2] - t[:, 0]))
    lo = S.min(0) - 2 * CELL
    dim = np.ceil((S.max(0) + 2 * CELL - lo) / CELL).astype(int)
    solid = np.zeros(dim, bool)
    solid[tuple(((S - lo) / CELL).astype(int).T)] = True
    Q = (P * 0.84 + P.mean(1, keepdims=True) * 0.16).reshape(-1, 3)
    M = N.reshape(-1, 3)
    a = np.arctan2(Q[:, 1], Q[:, 0])
    ct, st = np.cos(a), np.sin(a)
    n = np.stack([-st * M[:, 0] + ct * M[:, 1], -M[:, 2], -(ct * M[:, 0] + st * M[:, 1])], 1).astype(np.float32) if bent else M
    q = (roll(Q) + n * CELL * 1.5 - lo).astype(np.float32)
    i = np.arange(dirs) + 0.5
    ph, z = i * np.pi * (3 - np.sqrt(5)), 1 - 2 * i / dirs
    r = np.sqrt(1 - z * z)
    num, den = np.zeros(len(q), np.float32), np.zeros(len(q), np.float32)
    for d in np.stack([r * np.cos(ph), r * np.sin(ph), z], 1).astype(np.float32):
        w = np.maximum(n @ d, 0.0)
        k = np.nonzero(w > 0.05)[0]
        free = np.ones(len(k), np.float32)
        for s in [m * (REACH / 14.0) for m in (0.7, 1.6, 2.8, 4.4, 6.5, 9.5)]:
            p = np.clip(((q[k] + d * s) / CELL).astype(np.int32), 0, dim - 1)
            free = np.minimum(free, np.where(solid[p[:, 0], p[:, 1], p[:, 2]], s / REACH, 1.0))
        num[k] += w[k] * free
        den[k] += w[k]
    return np.clip(num / np.maximum(den, 1e-6), 0.03, 1.0).reshape(-1, 4)


# ---- the sheet's pictures that only a hall has ----------------------------------------------------------------------
SIGNS = (("LANTERN BAR", "ff5a3c"), ("SLEEPOVER", "ff9ad0"), ("NOODLES", "ffd23c"), ("CHANDLER", "7dff9a"),
         ("CREW HIRE", "6ad0ff"), ("DRY DOCK", "ff8a2a"), ("CARGO BOARD", "9fe8ff"), ("TEA HOUSE", "ffe2a0"),
         ("STATION BANK", "8fa8ff"), ("ROOMS", "ff4f7a"), ("CUSTOMS", "e8f0ff"), ("GALLEY 9", "c8ff5a"))
SHIPS = (("ADELE MARROW", "LOADING"), ("LONG PATIENCE", "CLEARED"), ("LITTLE WREN", "IN PORT"), ("OXBOW NINE", "INBOUND"))


def pictures(out, spec, rng, hall):
    """Replace the regions a hall has no use for (atlas.make): name -> the floor, vane -> signs, solar -> shop fronts,
    rad -> the ships' boards, rock -> leaves."""
    rgb, Canvas, text = atlas.rgb, atlas.Canvas, atlas.text_mask
    grey = rgb(spec.get("floor", "5d6066"))
    c, _ = atlas.plating(rng, 1536, 512, grey, [rgb("ffffff")], lo=64, patch=0.10, patch_col=[grey * 0.8, grey * 1.15], detail=0.15, win=0.0)
    for y in range(0, 512, 8):                               # a tread
        c.rect(0, y, 1536, 2, mul=0.94, dz=-0.6)
    yel, wht = rgb("c9a227"), rgb("c4c6c2")
    m = lambda x: int(round((x + 50) / 100 * 1536))
    if hall == "dock":
        for a, b in LANES:
            for x in (a - 1.0, b + 1.0):
                c.rect(m(x) - 3, 0, 6, 512, col=yel, rough=0.6, metal=0.0)
            for y in range(20, 512, 128):
                c.rect(m((a + b) / 2) - 2, y, 4, 60, col=wht * 0.9, rough=0.6, metal=0.0)
        c.rect(m(-17.6), 0, 8, 512, col=rgb("9c3b2a"), rough=0.6, metal=0.0)
        yy, xx = np.mgrid[0:512, 0:22]
        s = ((xx + yy) // 16) % 2 == 0
        x = m(-23)
        c.a[:, x:x + 22][s] = yel
        c.a[:, x:x + 22][~s] = (0.07, 0.07, 0.07)
        c.mask(text(1536, 512, [("KEEP CLEAR", m(-35), 250, 52, "mm"), ("LINE", m(-35), 310, 52, "mm")]), yel, alpha=0.7)
    else:                                                    # the promenade: large flags with a darker border
        for x in range(0, 1536, 96):
            for y in range(0, 512, 128):
                c.rect(x, y, 96, 128, mul=rng.uniform(0.9, 1.12))
                c.frame(x, y, 96, 128, 2, mul=0.7, dz=-1)
        for x in (330, 1190):
            c.rect(x, 0, 16, 512, col=rgb(spec["accent"]) * 0.8)
    atlas.wear(c, rng, 1.8 if hall == "dock" else 0.7)
    out["name"] = c

    c = Canvas(768, 384, (0.03, 0.03, 0.035), 0.4, 0.2)
    for i, (t, col) in enumerate(SIGNS):
        x, y = (i % 3) * 256, (i // 3) * 96
        px = 52
        while atlas.font(px).getlength(t) > 214:
            px -= 2
        c.frame(x + 8, y + 8, 240, 80, 4, col=rgb(col), emis=1.0)
        c.mask(text(768, 384, [(t, x + 128, y + 48, px, "mm")]), rgb(col), emis=1.0)
    out["vane"] = c

    c = Canvas(768, 384, (0.02, 0.025, 0.03), 0.3, 0.2)
    amber, green, cool = rgb("ffb03a"), rgb("6dff9a"), rgb("bfe0ff")
    for i, (t, w) in enumerate(SHIPS):
        x, y = (i % 2) * 384, (i // 2) * 192
        c.frame(x + 6, y + 6, 372, 180, 3, col=amber * 0.6, emis=0.8)
        px = 50
        while atlas.font(px).getlength(t) > 340:
            px -= 2
        c.mask(text(768, 384, [(t, x + 22, y + 26, px)]), cool, emis=1.0)
        c.mask(text(768, 384, [(w, x + 22, y + 92, 34)]), green, emis=1.0)
        c.mask(text(768, 384, [("%02d%02d" % (rng.integers(24), rng.integers(60)), x + 362, y + 92, 34, "ra")]), amber, emis=1.0)
        for k in range(8):
            c.rect(x + 22 + k * 43, y + 146, 36, 16, col=amber if k < 3 + i else amber * 0.2, emis=1.0 if k < 3 + i else 0.3)
    out["rad"] = c

    c = Canvas(768, 512, rgb("33363b"), 0.4, 0.4)
    warm = [rgb(q) for q in ("ffcf8a", "ff9d5a", "cfe4ff", "ffe6bd", "ff86a8", "a8ffd8")]
    for i in range(6):
        x, y = (i % 3) * 256, (i // 3) * 256
        w = warm[i]
        c.rect(x + 12, y + 40, 232, 196, col=w * 0.75, emis=0.8, metal=0.0)
        for yy in range(y + 70, y + 150, 26):                # shelves, bottles, whatever it is they sell
            c.rect(x + 20, yy, 150, 3, col=w * 0.25, emis=0.2)
            for _ in range(22):
                c.rect(x + int(rng.integers(20, 160)), yy - int(rng.integers(8, 20)), int(rng.integers(3, 9)), 18, col=w * rng.uniform(0.15, 1.0), emis=0.5)
        c.rect(x + 12, y + 178, 162, 58, col=w * 0.18, emis=0.15)
        for _ in range(int(rng.integers(3, 7))):             # people at the counter
            px = x + int(rng.integers(20, 160))
            c.rect(px, y + 132, 14, 58, col=(0.03, 0.03, 0.04), emis=0.0)
            c.disc(px + 7, y + 126, 7, col=(0.03, 0.03, 0.04))
            c.e[y + 117:y + 135, px - 2:px + 16] = 0.0
        c.rect(x + 184, y + 60, 54, 176, col=w * 0.9, emis=0.9, metal=0.0)     # the door
        for k in (x + 12, x + 92, x + 176, x + 240):
            c.rect(k, y + 40, 6, 200, col=(0.10, 0.10, 0.11), dz=3, emis=0.0)
        c.rect(x + 211, y + 60, 4, 176, col=(0.10, 0.10, 0.11), dz=2, emis=0.0)
        c.rect(x + 4, y + 8, 248, 26, col=rgb(spec["accent"]) * rng.uniform(0.7, 1.3), dz=4)
    out["solar"] = c

    n = atlas.noise(rng, 128, 768, 10, 3)
    leaf = rgb("4f7a35") * (0.45 + 1.1 * n)[..., None]
    c = Canvas(768, 128, (0, 0, 0), 0.8, 0.0)
    c.a[:] = np.clip(leaf + (rng.random((128, 768, 1)) - 0.5) * 0.10, 0, 1)
    c.z = n * 14
    out["rock"] = c


CLASSES = {"dock_hall": dock_hall, "promenade": promenade}
LENGTHS = {"dock_hall": 800.0, "promenade": 800.0}
TEXELS = {"dock_hall": 800.0 * 15.36, "promenade": 800.0 * 26.0}
PICTURES = {"dock_hall": lambda o, s, g: pictures(o, s, g, "dock"), "promenade": lambda o, s, g: pictures(o, s, g, "promenade")}
SHADES = {k: lambda c, draft: shade(c, 20 if draft else 40) for k in CLASSES}
