#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""The shipyard's starships: one function a class, each taking the craft, its numbers drawn from the craft's own random
stream, so that two hulls of a class are sisters and not twins.  Metres, nose at +Z (core.py)."""
import numpy as np

from core import move, turn, size, ngon, slab
from parts import (around, frame, spine, crew_ring, drum, hold, cans, can_frame, tanks, vane, vanes, bell, drive_block,
                   bow, bridge, radiators, aerials)


def pick(g, *a):
    """One of the values."""
    return a[int(g.integers(len(a)))]


def family_merchanter(c):
    """A great family merchanter: crew ring behind the bow, armoured holds in two tiers, vanes fore and aft."""
    g = c.rng
    w, h = 150 * g.uniform(0.92, 1.1), 118 * g.uniform(0.92, 1.1)
    bow(c, 420, 92, 80, 105, pick(g, "blunt", "blunt", "wedge", "drum"))
    spine(c, 300, 420, 58, collars=1)
    crew_ring(c, 362, g.uniform(112, 142), g.uniform(48, 64), 34, spokes=pick(g, 3, 4, 4, 5, 6), blocks=22)
    hold(c, 40, 300, w, h, ribs=int(g.integers(4, 8)), name=True)
    after = pick(g, 0, 0, 1, 2)
    if after == 0:                                           # a second hold, a cage of cans, or a pair of long tanks
        hold(c, -230, 28, w * 1.04, h * 0.96, ribs=int(g.integers(5, 9)), greeble=80)
    elif after == 1:
        spine(c, -230, 34, 44, collars=3)
        for z0, z1 in zip(np.linspace(-226, 24, 5)[:-1], np.linspace(-226, 24, 5)[1:]):
            can_frame(c, z0 + 2, z1 - 2, 150, 118, 1, 2)
            for y in (-1, 1):
                cans(c, (0, y * 39, (z0 + z1) / 2), (7, 2, 2), (19.6, 16.5, 27.5), gap=0.05, miss=0.06)
            for x in (-1, 1):
                cans(c, (x * 51.5, 0, (z0 + z1) / 2), (2, 2, 2), (19.6, 16.5, 27.5), gap=0.05, miss=0.06)
    else:
        spine(c, -230, 34, 60, collars=4)
        for a in around(4, 45):
            with c.at(turn("z", a)):
                c.tube((58, 0, -212), (58, 0, 16), 29, "plate", 28, caps="dark")
                for z in np.linspace(-196, 0, 5):
                    with c.at(move(58, 0, z)):
                        c.lathe([(-3, 31), (3, 31), (3, 28), (-3, 28)], 28, ["accent", "truss", None, "truss"], closed=True)
    frame(c, 34, w * 1.10, h * 1.10, 14, 10)
    for s in (-1, 1) if after == 0 else ():                  # saddle tanks under the after hold
        for z in np.linspace(-200, 0, 5):
            c.tube((s * w * 0.36, -h * 0.62, z - 22), (s * w * 0.36, -h * 0.62, z + 22), 15, "plate", 18, caps="dark")
    bridge(c, 0, h / 2, 250, 60, 30, 70)
    spine(c, -300, -230, 74, collars=1)
    vanes(c, 322, around(pick(g, 3, 4, 4), 45), 40, 118, 58, 34, -36, cells=2)
    k = pick(g, 3, 4, 4, 6)
    vanes(c, -286, around(k, 90 if k == 3 else 45 if k == 4 else 30), 48, g.uniform(165, 235), 104, 50, g.uniform(-95, -30), cells=3)
    drive_block(c, -300, 138, 112, 92, [(-0.5, 0.42), (0.5, 0.42), (-0.5, -0.42), (0.5, -0.42), (0, 0)], 24)
    aerials(c, [(20, h / 2, 120), (-30, h / 2, 60), (0, -h / 2, 200)], 34)


def can_hauler(c):
    """A long-haul can carrier: a bare spine with cans clamped round it."""
    g = c.rng
    bow(c, 455, 70, 62, 80, "drum")
    crew_ring(c, 405, g.uniform(88, 118), 52, 28, spokes=pick(g, 3, 4, 5), blocks=14, start=90)
    spine(c, -380, 455, 44, collars=9)
    bays = pick(g, 7, 8, 9)
    empty = 0.05 if g.random() < 0.6 else 0.30              # some leave a port half laden
    zs = np.linspace(-300, 335, bays + 1)
    for z0, z1 in zip(zs[:-1], zs[1:]):
        z = (z0 + z1) / 2
        can_frame(c, z0 + 1, z1 - 1, 172, 172, 1, 1.5)
        frame(c, z0, 176, 176, 5, 5)
        for a in range(4):
            if g.random() < empty:
                continue
            with c.at(move(z=z), turn("z", 90 * a)):
                cans(c, (62, -20.4, 0), (2, 6, 2), (18.5, 19.2, 288 / bays), gap=0.06, miss=empty)   # four stacks like a pinwheel
    vanes(c, 362, around(3, 30), 34, 104, 44, 28, -26, cells=2)
    vanes(c, -345, around(3, 30), 40, 190, 84, 40, -60, cells=3)
    drive_block(c, -380, 104, 104, 74, [(-0.45, -0.45), (0.45, -0.45), (-0.45, 0.45), (0.45, 0.45)], 24)
    radiators(c, -372, -318, 40, 60, around(3, 90), 2)


def marginer(c):
    """A small, old, much patched trader: a stub of a crew drum, one hold, two unlike vanes."""
    g = c.rng
    bow(c, 118, 40, 36, 40, "wedge", greeble=30)
    drum(c, 60, 112, 38, bands=1)
    c.box((0, 0, 116), (34, 34, 14), "dark", bevel=3)
    hold(c, -72, 54, 74, 60, ribs=4, greeble=70, name=True)
    for s in (-1, 1) if g.random() < 0.5 else (1, -1):       # what the family has bolted on over the years
        k = pick(g, 0, 1, 2)
        c.truss((s * 40, -8, -46), (s * 40, -8, 56), 9)
        if k == 0:
            c.box((s * 56, -8, -20), (26, 34, 56), "can", fit=int(g.integers(9)))
            c.box((s * 54, -8, 34), (22, 30, 34), "accent", bevel=3)
        elif k == 1:
            c.tube((s * 54, -18, -60), (s * 54, -18, 40), 12, "plate", 18, caps="dark")
            c.tube((s * 54, 8, -60), (s * 54, 8, 10), 10, "pipe", 18, caps="dark")
        else:
            for z in (-40, -2, 36):
                c.ball((s * 60, -8, z), 17, pick(g, "plate", "accent"), 26)
    bridge(c, -8, 30, 30, 26, 13, 34)
    for a, sp, ch in ((28, 92, 44), (152, 92, 44), (270, 70, 40)):
        with c.at(move(z=-82), turn("z", a)):
            vane(c, 30, sp, ch, ch * 0.5, -26, cells=2)
    drive_block(c, -72, 68, 56, 44, [(-0.42, 0.0), (0.42, 0.0)], 15)
    aerials(c, [(20, 30, 0), (-20, 30, -40), (10, -30, 20)], 20)


def pusher(c):
    """One of the old slower-than-light pushers: a huge drive, a shield before it, a handful of people between."""
    g = c.rng
    with c.at(move(z=430)):                                  # the forward shield
        c.lathe([(-14, 170), (0, 176), (16, 160), (30, 110), (36, 40), (37, 1e-3)], 72, ["truss", "accent", "plate", "plate", "plate"])
        c.lathe([(-14, 1e-3), (-14, 170)], 72, "dark")
        for a in around(12):
            with c.at(turn("z", a)):
                c.struts([(160, 0, -14)], [(30, 0, -96)], 3.2)
                c.box((95, 0, -18), (120, 7, 8), "truss")
    spine(c, -60, 430, 46, collars=6)
    drum(c, 250, 330, 74, bands=1)
    for a in around(6, 30):
        with c.at(turn("z", a)):
            for z in (60, 150, 235):
                c.tube((62, 0, z - 34), (62, 0, z + 34), 27, "plate", 24)
                for zz, s in ((z - 34, -1), (z + 34, 1)):
                    with c.at(move(62, 0, zz)):
                        c.lathe([(0, 27), (s * 9, 20), (s * 13, 1e-3)][::s], 24, "plate", smooth=True)
                c.struts([(20, 0, z)], [(40, 0, z)], 3)
    radiators(c, -40, 20, 26, 230, around(4, 0), 1)
    radiators(c, -220, -60, 60, 220, around(4, 45), 3)
    c.loft([(-60, ngon(12, 60, 15)), (-90, ngon(12, 96, 15)), (-250, ngon(12, 108, 15)), (-300, ngon(12, 92, 15))], "dark")
    for z in np.linspace(-95, -245, 7):
        with c.at(move(z=z)):
            c.lathe([(-5, 116), (5, 116), (5, 100), (-5, 100)], 48, ["truss", "truss", None, "truss"], closed=True)
    for a in around(12, 15):
        with c.at(turn("z", a)):
            c.greeble((104, -22, -245), (0, 44, 0), (0, 0, 150), 26, 13, pipes=2)
    bell(c, 0, 0, -300, 78, 120, 48)
    for a in around(6):
        t = np.radians(a)
        bell(c, 74 * np.cos(t), 74 * np.sin(t), -300, 17, 30, 20)
    aerials(c, [(0, 24, 380), (24, 0, 395)], 50)


def tanker(c):
    """A tanker: spheres of volatiles on a double girder."""
    g = c.rng
    n = int(g.integers(4, 7))
    bow(c, 330, 66, 58, 74, pick(g, "blunt", "drum"))
    crew_ring(c, 285, g.uniform(84, 112), 46, 26, spokes=pick(g, 3, 4, 6), blocks=12)
    rows = pick(g, (0, 180), (90, 210, 330), (0, 90, 180, 270))
    spine(c, -300, 330, 36, collars=n)
    zs = np.linspace(-240, 240, n + 1)
    dz = zs[1] - zs[0]
    r = min(dz * 0.47, 62 if len(rows) == 2 else 56 if len(rows) == 3 else 47)
    x = r + (22 if len(rows) == 2 else 26)
    for a in rows:
        with c.at(turn("z", a)):
            with c.at(move(x, 0, 0)):
                tanks(c, -240, 240, r, n, pick(g, "plate", "plate", "accent"))
            if len(rows) == 2:
                for s in (-1, 1):
                    c.truss((x, s * (r + 9), -262), (x, s * (r + 9), 262), 15)
                    for z in zs:
                        c.struts([(0, 0, z)], [(x, s * (r + 9), z)], 3.4)
                for z in zs:
                    c.struts([(x, r + 9, z)], [(x, -r - 9, z)], 3.4)
            else:                                            # one girder outside each row
                c.truss((x + r + 9, 0, -262), (x + r + 9, 0, 262), 15)
                for z in zs:
                    c.struts([(10, 0, z)], [(x + r + 9, 0, z)], 3.6)
    for a in rows:
        t = np.radians(a + 90 if len(rows) == 2 else a + 180 / len(rows))
        c.tube((28 * np.cos(t), 28 * np.sin(t), -262), (28 * np.cos(t), 28 * np.sin(t), 250), 7, "pipe", 12)
    vanes(c, 248, (90, 270), 26, 96, 44, 26, -22, cells=2)
    vanes(c, -286, around(4, 45), 40, 168, 86, 42, -56, cells=3)
    drive_block(c, -300, 112, 92, 70, [(-0.55, 0), (0, 0), (0.55, 0)], 24)


def frame_carrier(c):
    """A heavy carrier: a long hull with four smaller ships riding in its frame."""
    g = c.rng
    sec = [(-330, 0.86), (-240, 1.0), (60, 1.0), (170, 0.9), (400, 0.62)]
    c.loft([(z, slab(96 * k, 74 * k, 16 * k)) for z, k in sec], ["plate", "plate", "plate", "plate", "plate", "plate", "plate", "plate"])
    for z in np.linspace(-320, 380, 22):
        k = np.interp(z, [s[0] for s in sec], [s[1] for s in sec])
        with c.at(move(z=z)):
            c.loft([(-3, slab(99 * k, 77 * k, 17 * k)), (3, slab(99 * k, 77 * k, 17 * k))], "truss", caps=("dark", "dark"))
    crew_ring(c, 215, 104, 84, 26, spokes=6, hub=0.34, blocks=26, regs=["plate", "plate", "deck", "plate", "dark", "plate", "deck", "plate"])
    bow(c, 400, 60, 46, 62, "wedge")
    bridge(c, 0, 37, 90, 44, 24, 74)
    rider = c.__class__(int(g.integers(1 << 30)), c.ppm, c.length)
    small_ship(rider)
    for a in (35, 145, 215, 325):
        t = np.radians(a)
        x, y = 104 * np.cos(t), 92 * np.sin(t)
        c.add(rider, move(x, y, -110), turn("z", a - 90), size(1.85))
        for z in (-190, -110, -30):                          # the clamps: an arm and a jaw on each side
            c.truss((x * 0.36, y * 0.36, z), (x * 0.80, y * 0.80, z), 15)
            with c.at(move(x, y, z), turn("z", a - 90)):
                for s in (-1, 1):
                    c.box((s * 33, -8, 0), (7, 40, 16), "truss", bevel=1.5)
                    c.lamp((s * 33, 14, 0), 3, "amber")
                c.box((0, -25, 0), (72, 9, 18), "hazard")
    vanes(c, 310, around(4, 45), 30, 96, 48, 26, -30, cells=2)
    vanes(c, -268, (0, 60, 120, 180, 240, 300), 46, 172, 96, 44, -70, cells=3)
    drive_block(c, -330, 108, 84, 84, [(-0.6, 0.45), (0, 0.45), (0.6, 0.45), (-0.6, -0.45), (0, -0.45), (0.6, -0.45)], 18)
    for s in (-1, 1):
        c.greeble((s * 48, -s * 28, -210), (0, s * 56, 0), (0, 0, 250), 90, 8, pipes=5)
    aerials(c, [(20, 37, 150), (-20, 37, 30), (0, -37, 120), (10, -37, 0)], 30)


def small_ship(c, z=0.0):
    """An insystem ship of a hundred metres, for the frames and berths of the large ones."""
    c.loft([(-60, slab(22, 18, 4)), (-20, slab(26, 20, 5)), (30, slab(24, 18, 5)), (62, slab(9, 7, 2))], ["plate", "plate", "accent", "plate", "plate", "plate", "plate", "plate"])
    c.box((0, 11, 8), (12, 7, 24), {"x": "deck", "z": "deck", "": "plate"}, bevel=1.5)
    for s in (-1, 1):
        c.tube((s * 16, -2, -58), (s * 16, -2, 6), 6, "dark", 12, caps="truss")
        c.box((s * 13, -2, -28), (10, 5, 44), "dark")
        bell(c, s * 16, -2, -58, 6.5, 9, 14)
    c.greeble((-9, 10, -52), (0, 0, 44), (18, 0, 0), 20, 4)
    c.greeble((9, -10, -52), (0, 0, 80), (-18, 0, 0), 26, 3)


def liner(c):
    """A passenger ship between stations: two rings that turn against each other, a promenade hull between."""
    g = c.rng
    bow(c, 300, 74, 66, 84, "blunt")
    drum(c, 130, 300, 46, regs=("plate", "deck", "plate"), bands=3)
    r1, r2, k = g.uniform(135, 175), g.uniform(120, 175), pick(g, 4, 5, 6, 8)
    crew_ring(c, 235, r1, 48, 30, spokes=k, hub=51 / r1, blocks=26)
    crew_ring(c, 165, r2, 48, 30, spokes=k, hub=51 / r2, blocks=26, start=75)
    c.loft([(-90, slab(96, 78, 18)), (130, slab(108, 88, 22))], ["deck", "plate", "plate", "plate", "deck", "plate", "plate", "plate"])
    for z in np.linspace(-80, 120, 9):
        frame(c, z, 110, 90, 5, 4)
    hold(c, -210, -90, 104, 84, ribs=4, name=True)
    bridge(c, 0, 44, 60, 40, 26, 80)
    vanes(c, 92, (0, 180), 52, 96, 60, 30, -30, cells=2)
    vanes(c, -190, around(4, 45), 56, 176, 96, 46, -64, cells=3)
    drive_block(c, -210, 104, 84, 74, [(-0.5, 0.0), (0.5, 0.0), (0, 0.55), (0, -0.55)], 21)
    aerials(c, [(18, 44, 0), (-18, 44, -40), (0, -44, 60), (12, 42, -150)], 30)


def ore_carrier(c):
    """An ore hauler: slung loads of rock in nets between two gantries, a tug's drive behind."""
    g = c.rng
    bow(c, 300, 62, 54, 62, "drum")
    drum(c, 246, 296, 60, bands=1)
    spine(c, -240, 300, 40, collars=6)
    zs = np.linspace(-170, 215, 5)
    for i, (z0, z1) in enumerate(zip(zs[:-1], zs[1:])):
        z = (z0 + z1) / 2
        for a in around(3, 90 if i % 2 else 30):
            with c.at(turn("z", a), move(66, 0, z)):
                rock(c, 38 * g.uniform(0.86, 1.08), 7)
                net(c, 42)
        frame(c, z0, 200, 200, 7, 8)
        for a in around(4, 45):
            t = np.radians(a)
            c.struts([(20 * np.cos(t), 20 * np.sin(t), z0)], [(136 * np.cos(t), 136 * np.sin(t), z0)], 4)
    frame(c, zs[-1], 200, 200, 7, 8)
    for x in (-97, 97):
        for y in (-97, 97):
            c.truss((x, y, zs[0]), (x, y, zs[-1]), 10)
    radiators(c, -235, -178, 26, 92, around(4, 0), 1)
    vanes(c, -206, around(4, 45), 34, 170, 72, 36, -48, cells=3)
    drive_block(c, -240, 118, 118, 78, [(-0.45, -0.45), (0.45, -0.45), (-0.45, 0.45), (0.45, 0.45)], 27)


def rock(c, r, seed=0, squash=(1, 1, 1), n=48, m=24, craters=0):
    """A lump of rock: a sphere pushed about by a few soft waves, with craters if it is a big one.  The picture runs
    along the rows and back again, so it has no seam (n a multiple of 48, m of 8)."""
    g = c.rng
    k = 5 if craters else 3
    w = g.normal(0, 1, (6 * k, 3)) * np.repeat([1.3, 3.0, 6.5, 14.0, 27.0][:k], 6)[:, None]
    ph, am = g.random(6 * k) * 6.28, np.repeat([0.17, 0.075, 0.035, 0.011, 0.006][:k], 6)
    cd = g.normal(0, 1, (craters, 3))
    cd /= np.maximum(np.linalg.norm(cd, axis=1, keepdims=True), 1e-9)
    cs = 0.07 + 0.33 * g.random(craters) ** 2.5
    a, b = np.meshgrid(np.linspace(0, 2 * np.pi, n + 1), np.linspace(-np.pi / 2, np.pi / 2, m + 1))
    u = np.stack([np.cos(b) * np.cos(a), np.cos(b) * np.sin(a), np.sin(b)], -1)

    def at(q):
        f = 1 + (np.sin(q @ w.T + ph) * am).sum(-1)
        for d, s in zip(cd, cs):
            t = np.arccos(np.clip(q @ d, -1, 1)) / s
            f = f - 0.20 * s * np.where(t < 1, 1 - t * t, 0) + 0.07 * s * np.exp(-((t - 1.05) / 0.2) ** 2)
        return q * f[..., None] * r * np.asarray(squash)
    P = at(u)
    e = 1e-3
    t1 = np.stack([-np.sin(a), np.cos(a), 0 * a], -1)
    t2 = np.cross(u, t1)
    N = np.cross(at(u + e * t1) - P, at(u + e * t2) - P)
    N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-12)
    x, y, rw, rh = c.window("rock")
    x, y, rw, rh = x + 24, y + 24, rw - 48, rh - 48          # clear of the lamps next to it, for the coarse mips
    j, i = np.mgrid[0:m + 1, 0:n + 1]
    T = np.stack([x + (1 - np.abs((i / 24.0) % 2 - 1)) * rw, y + (1 - np.abs((j / 4.0) % 2 - 1)) * rh], -1)
    c.grid(P, T, N)


def net(c, r, n=10):
    """A net round a load."""
    t = np.linspace(0, 2 * np.pi, 25)
    A, B = [], []
    for a in np.arange(n) * np.pi / n:
        p = np.stack([np.cos(t) * np.cos(a), np.cos(t) * np.sin(a), np.sin(t)], 1) * r
        A.append(p[:-1]), B.append(p[1:])
    for h in np.linspace(-0.8, 0.8, 7):
        q = np.sqrt(1 - h * h)
        p = np.stack([q * np.cos(t), q * np.sin(t), np.full_like(t, h)], 1) * r
        A.append(p[:-1]), B.append(p[1:])
    c.struts(np.concatenate(A), np.concatenate(B), 0.008 * r)


def survey_ship(c):
    """A far prober: sensor boom and great dishes forward, tanks amidships, oversized vanes."""
    g = c.rng
    spine(c, 150, 470, 24, collars=5)
    c.dish((0, 0, 486), (0, 0, 1), 62)
    for z, a in ((400, 0), (340, 120), (280, 240)):
        with c.at(move(z=z), turn("z", a)):
            c.truss((12, 0, 0), (70, 0, 0), 9)
            c.dish((82, 0, 0), (0.5, 0, 0.9), 28)
    bow(c, 96, 78, 70, 70, "drum")
    crew_ring(c, 60, 112, 50, 30, spokes=4, blocks=16)
    c.loft([(-60, slab(78, 66, 14)), (96, slab(70, 60, 13))], ["deck", "plate", "plate", "plate", "deck", "plate", "accent", "plate"])
    for a in around(6, 0):
        with c.at(turn("z", a)):
            c.tube((58, 0, -170), (58, 0, -70), 25, "plate", 24, caps="dark")
            for z in (-150, -120, -90):
                with c.at(move(58, 0, z)):
                    c.lathe([(-3, 26.5), (3, 26.5), (3, 24), (-3, 24)], 24, ["accent", "truss", None, "truss"], closed=True)
    spine(c, -230, -60, 50, collars=2)
    vanes(c, 20, around(3, 90), 36, 150, 62, 34, 40, cells=3)
    vanes(c, -204, around(pick(g, 4, 5, 6), 30), 46, g.uniform(200, 250), 88, 40, g.uniform(-110, -20), cells=4)
    drive_block(c, -230, 92, 92, 66, [(-0.42, -0.42), (0.42, -0.42), (-0.42, 0.42), (0.42, 0.42)], 21)
    aerials(c, [(0, 32, 40), (20, 32, -20), (0, -32, 20)], 28)


def twin_hull(c):
    """A freighter of two hulls: holds side by side with the drives behind them, the ring on the bridge between."""
    g = c.rng
    for s in (-1, 1):
        with c.at(move(s * 92, 0, 0)):
            hold(c, -150, 70, 86, 92, ribs=6, name=False)
            hold(c, 82, 250, 80, 86, ribs=5, name=(s != 0), greeble=40)
            c.loft([(250, slab(80, 86, 12)), (300, slab(46, 48, 8))], "plate")
            c.lamp((s * 20, 0, 302), 4, "red" if s > 0 else "green")
            drive_block(c, -150, 88, 94, 76, [(0, 0.45), (0, -0.45)], 23)
    spine(c, -190, 330, 46, collars=6)
    for z in (-120, -40, 40, 120, 200):
        c.truss((-50, 0, z), (50, 0, z), 22)
        c.box((0, 30, z), (96, 9, 14), "pipe")
    crew_ring(c, 318, g.uniform(98, 128), 50, 28, spokes=pick(g, 3, 4, 6), blocks=16)
    bow(c, 345, 62, 54, 70, "blunt")
    bridge(c, 0, 24, 150, 40, 30, 60)
    for s in (0, 180):
        with c.at(move(z=-140), turn("z", s)):
            vane(c, 136, 150, 96, 46, -62, cells=3)
    vanes(c, -150, (90, 270), 28, 210, 90, 44, -62, cells=3)
    aerials(c, [(92, 46, 0), (-92, 46, 140), (92, 46, 220)], 28)


def section_carrier(c):
    """A carrier of station parts: segments of a wheel to come, clamped along the keel."""
    g = c.rng
    bow(c, 400, 72, 62, 78, "blunt")
    drum(c, 335, 395, 66, bands=1)
    spine(c, -330, 400, 52, collars=8)
    for i, z in enumerate(np.linspace(-215, 245, 4)):
        for s in (-1, 1):
            if g.random() < 0.12:
                continue
            with c.at(move(0, s * -250, z), turn("z", 0 if s > 0 else 180)):
                p = [(-56, 372), (56, 372), (64, 362), (64, 330), (56, 318), (-56, 318), (-64, 330), (-64, 362)]
                c.lathe(p, 26, ["plate", "plate", "deck", "plate", "dark", "plate", "deck", "plate"], arc=(66, 114), closed=True, ends="dark")
                for a in (74, 90, 106):
                    with c.at(turn("z", a)):
                        c.box((376, 0, 0), (9, 26, 62), {"+x": "dock", "": "dark"}, fit=int(g.integers(4)))
            for q in (-36, 36):
                c.truss((q, s * 20, z), (q, s * 74, z), 14)
        frame(c, z + 58, 96, 96, 9, 8)
        frame(c, z - 58, 96, 96, 9, 8)
    vanes(c, 300, (0, 180), 30, 120, 50, 30, -30, cells=2)
    vanes(c, -300, around(4, 45), 40, 200, 92, 44, -64, cells=3)
    drive_block(c, -330, 122, 102, 84, [(-0.6, 0.42), (0, 0.42), (0.6, 0.42), (-0.6, -0.42), (0, -0.42), (0.6, -0.42)], 21)
    aerials(c, [(0, 31, 440), (20, 26, 100)], 30)


def lab_ship(c):
    """A colony and laboratory ship: four long drums in one cage, turning in pairs."""
    g = c.rng
    bow(c, 330, 84, 74, 80, "drum")
    spine(c, -240, 330, 48, collars=5)
    for i, a in enumerate(around(4, 45)):
        with c.at(turn("z", a), move(88, 0, 0)):
            drum(c, -170, 270, 50, regs=("plate", "deck", "plate"), bands=5, n=56)
            c.tube((0, 0, -205), (0, 0, 305), 13, "dark", 16, caps="truss")
    for z in np.linspace(-185, 285, 6):
        with c.at(move(z=z)):
            c.lathe([(-6, 150), (6, 150), (6, 138), (-6, 138)], 64, ["plate", "truss", "dark", "truss"], closed=True)
            for a in around(4, 0):
                t = np.radians(a)
                c.struts([(20 * np.cos(t), 20 * np.sin(t), 0)], [(140 * np.cos(t), 140 * np.sin(t), 0)], 4)
    for a in around(8, 22.5):
        t = np.radians(a)
        c.tube((144 * np.cos(t), 144 * np.sin(t), -185), (144 * np.cos(t), 144 * np.sin(t), 285), 4, "pipe", 8)
    vanes(c, 302, around(4, 0), 40, 130, 50, 30, -26, cells=2)
    vanes(c, -222, around(4, 0), 46, 220, 84, 42, -60, cells=3)
    drive_block(c, -240, 124, 124, 86, [(-0.45, -0.45), (0.45, -0.45), (-0.45, 0.45), (0.45, 0.45), (0, 0)], 26)
    aerials(c, [(0, 37, 370), (20, 37, 350)], 30)


def lander(c):
    """A cargo shuttle, the only craft here that ever meets air: a lifting body with a flat scorched belly, short wings,
    two fins and three drives.  A hundred metres long."""
    g = c.rng
    w, h, L = g.uniform(27, 34), g.uniform(15, 19), 100.0

    def sec(z, a, b, y=0.0):                                 # a flat belly, slab sides leaning in, a rounded back
        x = np.array([0.5, 0.5, 0.42, 0.24, 0.0, -0.24, -0.42, -0.5, -0.5, -0.38, 0.38]) * w * a
        v = np.array([-0.30, 0.10, 0.36, 0.48, 0.52, 0.48, 0.36, 0.10, -0.30, -0.42, -0.42]) * h * b + y
        return z, np.stack([x, v], 1)
    regs = ["plate", "plate", "accent", "plate", "plate", "accent", "plate", "plate", "dark", "dark", "dark"]
    c.loft([sec(-46, 0.92, 0.94), sec(-30, 1, 1), sec(14, 1, 1), sec(30, 0.86, 0.90, -0.4), sec(42, 0.60, 0.62, -1.6), sec(50, 0.24, 0.26, -3.2)],
           regs, caps=("dark", "dark"))
    y = 0.43 * h
    c.loft([(10, slab(0.40 * w, 0.26 * h, 1.0) + (0, y)), (24, slab(0.36 * w, 0.24 * h, 1.0) + (0, y - 0.5)), (33, slab(0.22 * w, 0.06 * h, 0.2) + (0, y - 0.16 * h))],
           "deck", caps=("dark", "deck"))                    # the flight deck
    span, root = g.uniform(20, 27), g.uniform(40, 52)
    for s in (-1, 1):
        xs = np.linspace(0.44 * w, 0.44 * w + span, 5)
        for x0, x1 in zip(xs[:-1], xs[1:]):                  # the wings, swept, thinning toward the tip
            p = []
            for x in (x0, x1):
                f = (x - xs[0]) / span
                p.append((x, -30 + root * (1 - 0.62 * f) - 4 * f, -36 + 2 * f, 1.7 * (1 - 0.7 * f), -0.27 * h + 1.6 * f))
            (xa, za, ta, ha, ya), (xb, zb, tb, hb, yb) = p
            up = [(s * xa, ya + ha, za), (s * xb, yb + hb, zb), (s * xb, yb + hb, tb), (s * xa, ya + ha, ta)]
            dn = [(s * xa, ya - ha, za), (s * xb, yb - hb, zb), (s * xb, yb - hb, tb), (s * xa, ya - ha, ta)]
            o = 1 if s > 0 else -1
            c.face(*up[::o], "plate"), c.face(*dn[::-o], "dark")
            for i, j in ((0, 1), (2, 3)):
                c.face(*[up[i], dn[i], dn[j], up[j]][::o], "dark")
            if x1 == xs[-1]:
                c.face(*[up[1], dn[1], dn[2], up[2]][::o], "accent")
                c.lamp((s * (x1 + 0.4), yb, (zb + tb) / 2), 1.2, "red" if s > 0 else "green")
        with c.at(move(s * 0.40 * w, 0.34 * h, -36), turn("z", 90 - s * 16)):
            c.box((7.5, 0, 0), (17, 1.1, 17), {"y": "plate", "": "accent"}, bevel=0.3)
            c.box((7.5, 0, -9.4), (15, 0.8, 1.6), "truss")
        c.box((s * (0.5 * w + 0.12), -0.09 * h, -6), (0.35, 0.34 * h, 26), {"x": "dock", "": "truss"}, fit=1, skip="-x" if s > 0 else "+x")
        c.tube((s * 0.30 * w, 0.40 * h, -28), (s * 0.30 * w, 0.40 * h, 6), 1.1, "pipe", 10)
    c.greeble((-0.18 * w, 0.49 * h, -40), (0, 0, 44), (0.36 * w, 0, 0), 46, 1.4, pipes=5)
    for x in (-0.27, 0.0, 0.27):
        bell(c, x * w, 0.05 * h, -46, 3.6, 5.5, 24)
    c.lamp((0, 0.56 * h, -20), 1.1, "white")


CLASSES = {f.__name__: f for f in (family_merchanter, can_hauler, marginer, pusher, tanker, frame_carrier, liner, ore_carrier,
                                   survey_ship, twin_hull, section_carrier, lab_ship, lander)}
LENGTHS = {"lander": 100.0, "marginer": 270.0, "pusher": 900.0, "can_hauler": 1000.0, "frame_carrier": 920.0}
