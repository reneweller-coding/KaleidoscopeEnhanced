#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""The shipyard's stations: kilometres of wheel, drum and lattice with ships at their berths.  Metres; every station
turns about Y (the shapes are laid out about Z and tipped over at the end of each function, core.py)."""
import numpy as np

from core import move, turn, size, ngon, slab
from parts import around, frame, hold, cans, tanks, vane, bell, berth, bow, drum, radiators, aerials
from ships import rock, net

UP = turn("x", -90)                                          # what was +Z becomes +Y


def berthed(c, kind):
    """A ship at its berth, drawn with few quads: its nose at z = 0, the hull lying to -Z, some 420 m long."""
    g = c.rng
    n = 28
    c.loft([(-52, slab(38, 34, 6)), (-14, slab(36, 32, 6)), (0, slab(17, 15, 3))], ["deck", "plate", "plate", "plate", "deck", "plate", "plate", "plate"])
    p = [(-14, 62), (14, 62), (14, 47), (-14, 47)]
    with c.at(move(z=-72)):
        c.lathe(p, n, ["plate", "deck", "dark", "deck"], closed=True)
        c.box((0, 0, 0), (98, 8, 11), "plate")
        c.box((0, 0, 0), (8, 98, 11), "plate")
    c.tube((0, 0, -340), (0, 0, -50), 10, "dark", 10)
    if kind == 0:
        c.box((0, 0, -150), (64, 52, 108), "plate", bevel=6)
        c.box((0, 0, -264), (66, 54, 104), "accent" if g.random() < 0.5 else "plate", bevel=6)
        for z in np.linspace(-198, -104, 5):
            c.box((0, 0, z), (67, 55, 4), "truss")
        c.greeble((-28, 26, -310), (0, 0, 206), (56, 0, 0), 40, 7)
    elif kind == 1:
        for z in np.linspace(-296, -112, 6):
            for x, y in ((-24, 13), (0, 13), (24, 13), (-24, -13), (0, -13), (24, -13), (-24, 37), (24, 37), (0, 37), (0, -37), (24, -37), (-24, -37)):
                if g.random() < 0.9:
                    c.box((x, y, z), (22, 22, 32), "can", fit=int(g.integers(9)))
    elif kind == 2:
        for z in np.linspace(-290, -120, 4):
            for s in (-1, 1):
                c.ball((s * 25, 0, z), 23, "plate", 18)
        for s in (-1, 1):
            c.truss((0, s * 24, -325), (0, s * 24, -95), 7, bays=16)
    else:
        for a in around(4, 45):
            t = np.radians(a)
            c.tube((27 * np.cos(t), 27 * np.sin(t), -315), (27 * np.cos(t), 27 * np.sin(t), -100), 17, "deck", 16, caps="dark")
    c.loft([(-388, slab(44, 38, 6)), (-335, slab(56, 48, 8))], "dark")
    for a in around(4, 45):
        with c.at(move(z=-350), turn("z", a)):
            c.box((62, 0, -12), (74, 2.4, 34), {"y": "vane", "": "truss"})
            c.lamp((100, 0, -12), 4, "blue")
    for x in (-12, 12):
        bell(c, x, 0, -388, 10, 15, 12)
    c.lamp((22, 0, -30), 3, "red")
    c.lamp((-22, 0, -30), 3, "green")


def ship_at(c, k=1.0, kind=None):
    """(craft, transforms) for parts.berth: a ship lying nose-in, k times the common size."""
    s = c.__class__(int(c.rng.integers(1 << 30)), c.ppm / k, c.length / k)
    s.cell = c.cell / k
    berthed(s, int(c.rng.integers(4)) if kind is None else kind)
    return s, move(z=0.0), turn("z", c.rng.choice([0, 90, 180, 270])), turn("x", 180), size(k)


def wheel(c, R, w, d, spokes=6, trunk=70, hub=150, docks=0, ships=0.5, ship=1.0, blocks=60, out=True, start=0.0, n=240,
          flank=False, arc=None):
    """A station's wheel about Z: the ring in steps (dock belt, window decks, roof), its trunks, its rim of berths."""
    g = c.rng
    k = 0.16 * d
    prof = [(-w / 2 + k, R), (w / 2 - k, R), (w / 2, R - k), (w / 2, R - 0.62 * d), (w / 2 - 1.6 * k, R - d), (-w / 2 + 1.6 * k, R - d),
            (-w / 2, R - 0.62 * d), (-w / 2, R - k)]
    regs = ["plate", "plate", "deck", "deck", "plate", "deck", "deck", "plate"]
    a0, a1 = arc or (0.0, 360.0)
    m = int(n * (a1 - a0) / 360)
    c.lathe(prof, m, regs, arc=(a0, a1), closed=True, ends="dark" if arc else None)
    q = [(-0.30 * w, R + 0.13 * d), (0.30 * w, R + 0.13 * d), (0.34 * w, R), (-0.34 * w, R)]
    c.lathe(q, m, ["plate", "dark", None, "dark"], arc=(a0, a1), closed=True, ends="dark" if arc else None)
    for s in (-1, 1):                                        # a painted band and a walkway of lamps on each flank
        y = s * (w / 2 + 0.02 * w)
        z0, z1 = R - 0.20 * d, R - 0.27 * d
        c.lathe([(y, z1), (y, z0)][::-s], m, "accent", arc=(a0, a1))
        c.lathe([(s * w / 2, z0), (y, z0)][::s], m, "truss", arc=(a0, a1))
        c.lathe([(y, z1), (s * w / 2, z1)][::s], m, "truss", arc=(a0, a1))
    for a in np.arange(a0 + 7.5, a1, 15.0):                  # frames across the ring
        with c.at(turn("z", a)):
            t = 0.022 * R
            c.box((R + 0.02 * d, 0, 0), (0.10 * d, t, w * 0.94), "dark")
            for s in (-1, 1):
                c.box((R - 0.36 * d, 0, s * (w / 2 + 0.02 * w)), (0.62 * d, t, 0.05 * w), "dark")
                c.lamp((R - 0.02 * d, 0, s * (w / 2 + 0.05 * w)), 0.03 * d, "white")
    for _ in range(int(blocks * (a1 - a0) / 360)):           # plant on the roof and the flanks
        a = g.uniform(a0, a1)
        with c.at(turn("z", a)):
            h = g.uniform(0.05, 0.22) * d
            q = g.random()
            if q < 0.6:
                c.box((R - d - h / 2, 0, g.uniform(-0.2, 0.2) * w), (h, g.uniform(0.012, 0.05) * R, g.uniform(0.1, 0.4) * w),
                      str(g.choice(["dark", "plate", "deck", "pipe"])))
            else:
                s = g.choice([-1, 1])
                c.box((R - g.uniform(0.3, 0.7) * d, 0, s * (w / 2 + h / 3)), (g.uniform(0.1, 0.3) * d, g.uniform(0.01, 0.04) * R, h), str(g.choice(["dark", "plate"])))
    for a in around(spokes, start):
        if not a0 <= a % 360 <= a1:
            continue
        with c.at(turn("z", a)):
            L = R - d - hub
            c.box((hub + L / 2, 0, 0), (L, trunk, trunk * 1.15), {"y": "deck", "z": "deck", "": "plate"}, bevel=0.14 * trunk)
            for f in np.linspace(0.08, 0.92, 6):
                c.box((hub + L * f, 0, 0), (0.18 * trunk, trunk * 1.16, trunk * 1.32), "truss", bevel=0.05 * trunk)
            for s in (-1, 1):
                for u in (-1, 1):
                    c.tube((hub, s * 0.62 * trunk, u * 0.4 * trunk), (R - d, s * 0.62 * trunk, u * 0.4 * trunk), 0.06 * trunk, "pipe", 8)
            c.box((R - d - 0.05 * d, 0, 0), (0.20 * d, 2.2 * trunk, 0.8 * w), "dark", bevel=0.04 * d)
            c.box((hub * 1.02, 0, 0), (0.24 * hub, 1.8 * trunk, 2.0 * trunk), "dark", bevel=0.1 * trunk)
    if docks:
        bw = min(0.8 * 2 * np.pi * R / docks, 230.0)
        for i, a in enumerate(around(docks, start + 180.0 / docks)):
            if not a0 + 4 <= a % 360 <= a1 - 4:
                continue
            sh = ship_at(c, ship * g.uniform(0.85, 1.25)) if g.random() < ships else None
            if flank:
                s = 1 if i % 2 else -1
                with c.at(turn("z", a), move(R - 0.42 * d, 0, s * w / 2), turn("x", 0 if s > 0 else 180), turn("z", 90)):
                    berth(c, bw * 0.8, 0.52 * d, 0.36 * d, sh)
            else:
                with c.at(turn("z", a), move(R + 0.13 * d, 0, 0), turn("y", 90), turn("z", 90)):
                    berth(c, bw, min(0.66 * w, 0.8 * bw), 0.42 * d, sh)


def core(c, z0, z1, R, regs=("plate", "deck"), steps=6, seed=0):
    """A station's core: a stack of drums of differing width with plant between."""
    g = c.rng
    zs = np.linspace(z0, z1, steps + 1)
    for i, (a, b) in enumerate(zip(zs[:-1], zs[1:])):
        r = R * g.uniform(0.72, 1.0)
        e = 0.12 * (b - a)
        c.lathe([(a, 1e-3), (a, 0.6 * R)], 64, "dark")
        c.lathe([(a, 0.6 * R), (a + 0.6 * e, r), (b - 0.6 * e, r), (b, 0.6 * R)], 64, ["dark", str(g.choice(regs)), "dark"])
        c.lathe([(b, 0.6 * R), (b, 1e-3)], 64, "dark")
        for _ in range(14):
            with c.at(turn("z", g.uniform(0, 360))):
                h = g.uniform(0.03, 0.13) * R
                c.box((r + h / 2, 0, g.uniform(a + e, b - e)), (h, g.uniform(0.08, 0.35) * R, g.uniform(0.1, 0.4) * (b - a)), str(g.choice(["dark", "plate", "pipe"])))


def pole(c, z, R, s=1, ships=1, k=0.8):
    """The free-fall docks at an end of the core: a disc with a berth in the middle, masts round it."""
    with c.at(move(z=z), turn("x", 0 if s > 0 else 180)):
        c.lathe([(0, R), (0.35 * R, R), (0.5 * R, 0.8 * R), (0.5 * R, 1e-3)], 64, ["deck", "dark", "plate"])
        c.lathe([(0, 1e-3), (0, R)], 64, "dark")
        with c.at(move(z=0.5 * R)):
            berth(c, 1.0 * R, 0.8 * R, 0.3 * R, ship_at(c, k) if ships else None)
        for a in around(3, 30):
            t = np.radians(a)
            p = np.array([0.8 * R * np.cos(t), 0.8 * R * np.sin(t), 0.5 * R])
            c.struts([p], [p + (0, 0, 1.3 * R)], 0.012 * R)
            c.lamp(p + (0, 0, 1.32 * R), 0.05 * R, "red")


def dock_wheel(c):
    """The great wheel: one ring, ships nose-in all round its rim, the old core through its middle."""
    with c.at(UP):
        wheel(c, 820, 250, 170, spokes=6, trunk=78, hub=150, docks=14, ships=0.72, ship=1.0, blocks=90)
        core(c, -330, 330, 165, steps=7)
        pole(c, 330, 120, 1, 1, 0.6)
        pole(c, -330, 120, -1, 0)
        radiators(c, 210, 320, 160, 330, around(4, 0), 2)
        radiators(c, -320, -210, 160, 330, around(4, 0), 2)
        aerials(c, [(150, 0, 60), (0, -150, 90), (-150, 0, -120)], 90)


def twin_wheel(c):
    """Two wheels on one long core, turning together, a lattice of tanks and berths between."""
    with c.at(UP):
        for z, r in ((330, 700), (-330, 700)):
            with c.at(move(z=z)):
                wheel(c, r, 190, 140, spokes=5, trunk=66, hub=140, docks=10, ships=0.55, ship=0.85, blocks=60, start=0 if z > 0 else 36, flank=True)
        core(c, -620, 620, 150, steps=11)
        for a in around(5, 18):
            with c.at(turn("z", a)):
                c.truss((300, 0, -260), (300, 0, 260), 40)
                for z in (-150, 0, 150):
                    c.ball((300, 0, z), 62, "plate" if z else "accent", 28)
                    c.struts([(150, 0, z)], [(240, 0, z)], 9)
        pole(c, 620, 130, 1, 1, 0.7)
        pole(c, -620, 130, -1, 1, 0.7)


def pusher_station(c):
    """A first station, made of the ships that came: three old pusher cores lashed side by side, a small wheel round
    them, no two parts alike."""
    g = c.rng
    with c.at(UP):
        for i, a in enumerate(around(3, 90)):
            t = np.radians(a)
            with c.at(move(118 * np.cos(t), 118 * np.sin(t), (-40, 60, 10)[i])):
                core(c, -420, 420, 104, steps=(7, 9, 8)[i], regs=("plate", "deck", "accent"))
                bell(c, 0, 0, -420, 84, 130, 40)
        for z in (-300, -120, 80, 280):
            c.truss((-260, 0, z), (260, 0, z), 34)
            c.truss((0, -240, z), (0, 270, z), 34)
        wheel(c, 560, 170, 120, spokes=4, trunk=62, hub=230, docks=8, ships=0.6, ship=0.85, blocks=70, start=45, n=200)
        for i in range(9):
            a, z = g.uniform(0, 360), g.uniform(-380, 380)
            with c.at(turn("z", a), move(z=z)):
                k = int(g.integers(3))
                if k == 0:
                    c.box((250, 0, 0), (110, 80, 130), "deck", bevel=10)
                elif k == 1:
                    c.tube((235, 0, -70), (235, 0, 70), 42, "plate", 24, caps="dark")
                else:
                    cans(c, (245, 0, 0), (2, 3, 2), (36, 36, 62))
                c.struts([(140, 0, 0)], [(240, 0, 0)], 12)
        with c.at(move(z=350)):
            radiators(c, 0, 120, 210, 330, (30, 150, 270), 2)
        aerials(c, [(0, 220, 380), (190, 0, 200), (-160, -100, 300)], 110)


def refinery(c):
    """An ore station: a small living drum, smelter towers, tank farms, slings of rock at the receiving frame."""
    g = c.rng
    with c.at(UP):
        core(c, -260, 260, 190, steps=5, regs=("dark", "plate", "dark"))
        with c.at(move(z=430)):
            wheel(c, 330, 150, 90, spokes=4, trunk=46, hub=90, docks=0, blocks=40, n=140)
        core(c, 260, 560, 90, steps=4)
        pole(c, 560, 100, 1, 1, 0.7)
        for a in around(6, 0):                               # the smelters
            with c.at(turn("z", a)):
                c.truss((190, 0, -40), (620, 0, -40), 70)
                x = 430
                c.tube((x, 0, -210), (x, 0, 130), 62, "dark", 28, caps="dark")
                for z in np.linspace(-190, 110, 6):
                    with c.at(move(x, 0, z)):
                        c.lathe([(-7, 70), (7, 70), (7, 58), (-7, 58)], 28, ["truss", "truss", None, "truss"], closed=True)
                c.tube((x, 0, 130), (x, 0, 210), 34, "pipe", 18, r1=24, caps="glow")
                c.greeble((x + 62, -30, -190), (0, 60, 0), (0, 0, 300), 30, 24, pipes=3)
                for s in (-1, 1):
                    c.tube((200, s * 26, 40), (x, s * 26, 40), 12, "pipe", 10)
                c.ball((590, 0, -40), 74, "plate" if a % 120 else "accent", 30)
                c.lamp((x, 0, 216), 16, "amber")
        for a in around(3, 30):                              # the receiving arms
            with c.at(turn("z", a)):
                c.truss((170, 0, -210), (900, 0, -210), 60)
                for i, x in enumerate((520, 680, 840)):
                    with c.at(move(x, 0, -300)):
                        rock(c, 62 * g.uniform(0.75, 1.1))
                        net(c, 70)
                    c.struts([(x, 0, -210)], [(x, 0, -240)], 8)
        radiators(c, 120, 250, 190, 420, around(3, 90), 2)


def shipyard(c):
    """A yard: a kilometre of lattice cradle with a hull growing in it, cranes on rails, floodlights, a crew drum."""
    g = c.rng
    W, H, L = 500, 460, 1180
    with c.at(UP):
        for x in (-W / 2, W / 2):
            for y in (-H / 2, H / 2):
                c.truss((x, y, -L / 2), (x, y, L / 2), 32)
        for z in np.linspace(-L / 2, L / 2, 6):
            for y in (-H / 2, H / 2):
                c.truss((-W / 2, y, z), (W / 2, y, z), 24)
            c.truss((-W / 2, -H / 2, z), (-W / 2, H / 2, z), 24, up=(0, 0, 1))
            for x in (-W / 2, W / 2):
                for y in (-H / 2, H / 2):
                    c.box((x, y, z), (58, 58, 64), "dark", bevel=8)
                    c.lamp((x * 0.86, y * 0.86, z), 12, "white")
        # the hull: finished aft, ribs forward
        hold(c, -430, -150, 170, 140, ribs=6, name=True)
        hold(c, -140, 60, 170, 140, ribs=5, greeble=40)
        for z in np.linspace(80, 430, 13):
            f = 1.0 if z < 300 else 1.0 - 0.4 * (z - 300) / 130
            frame(c, z, 170 * f, 140 * f, 12, 9)
        for x, y in ((-70, -56), (70, -56), (-70, 56), (70, 56), (0, 62), (0, -62)):
            c.struts([(x, y, 60)], [(x, y, 310)], 4)
        c.tube((0, 0, 60), (0, 0, 470), 17, "pipe", 14)
        c.loft([(-500, slab(130, 110, 12)), (-430, slab(150, 124, 14))], "dark")
        for x, y in ((-32, 24), (32, 24), (-32, -24), (32, -24)):
            bell(c, x, y, -500, 26, 36, 24)
        for z, x in ((-40, 90), (170, -60), (330, 40)):      # travelling cranes
            c.box((0, H / 2 - 40, z), (W, 26, 44), "accent", bevel=5)
            c.box((x, H / 2 - 66, z), (50, 34, 56), "hazard")
            c.struts([(x, H / 2 - 82, z)], [(x, 92, z)], 3)
            c.box((x, 90, z), (34, 12, 60), "plate")
        for s in (-1, 1):
            for z in (-470, 0, 470):
                c.box((s * (W / 2 + 60), 0, z), (90, 150, 110), {"x": "dock", "": "plate"}, fit=int(g.choice([0, 3])))
        with c.at(move(-W / 2 - 230, 0, 0)):                 # where the yard's people live
            drum(c, -210, 210, 110, bands=4)
            c.truss((60, 0, 0), (240, 0, 0), 60)
        with c.at(move(W / 2 + 105, 0, -230), turn("y", 90)):
            berth(c, 190, 150, 50, ship_at(c, 1.0, 0))
        aerials(c, [(0, H / 2, 500), (150, H / 2, -500)], 90)


def broken_wheel(c):
    """A star station that was never finished: two thirds of a wheel, the rest bare lattice."""
    g = c.rng
    with c.at(UP):
        wheel(c, 780, 210, 150, spokes=6, trunk=70, hub=140, docks=12, ships=0.4, ship=0.95, blocks=70, arc=(0.0, 228.0), start=20)
        a = np.radians(np.linspace(228, 360, 27))
        for r in (632, 778):
            for z in (-90, 90):
                p = np.stack([r * np.cos(a), r * np.sin(a), np.full_like(a, z)], 1)
                c.struts(p[:-1], p[1:], 6)
        P = {(r, z): np.stack([r * np.cos(a), r * np.sin(a), np.full_like(a, z)], 1) for r in (632, 778) for z in (-90, 90)}
        ks = [(632, -90), (778, -90), (778, 90), (632, 90)]
        for i in range(4):
            c.struts(P[ks[i]], P[ks[(i + 1) % 4]], 4.5)
            c.struts(P[ks[i]][:-1], P[ks[(i + 1) % 4]][1:], 3)
        for i in range(2, 25, 5):
            for q in g.choice(4, 2, replace=False):           # the first plates on the frame
                x, y = P[ks[q]], P[ks[(q + 1) % 4]]
                for j in range(int(g.integers(1, 4))):
                    if i + j + 1 < len(a):
                        c.face(x[i + j], x[i + j + 1], y[i + j + 1], y[i + j], "plate")
                        c.face(y[i + j], y[i + j + 1], x[i + j + 1], x[i + j], "dark")
            c.lamp(P[(778, 90)][i], 12, "amber")
        for t in (260, 320):
            t = np.radians(t)
            c.truss((130 * np.cos(t), 130 * np.sin(t), 0), (640 * np.cos(t), 640 * np.sin(t), 0), 54)
        core(c, -300, 260, 150, steps=6)
        pole(c, 260, 115, 1, 1, 0.65)
        radiators(c, -290, -190, 150, 300, around(3, 0), 2)
        aerials(c, [(140, 0, 80), (0, 150, 120)], 100)


def drum_cluster(c):
    """A capital station: six long drums round a seventh, dock discs at both ends."""
    with c.at(UP):
        drum(c, -560, 560, 150, bands=7)
        for i, a in enumerate(around(6, 0)):
            with c.at(turn("z", a), move(345, 0, 0)):
                drum(c, -480, 480, 138, bands=5, regs=("plate", "deck", "plate"))
                for z in (-250, 0, 250):
                    c.box((-172, 0, z), (90, 90, 70), "dark", bevel=9)
        for z in (-520, -170, 170, 520):
            with c.at(move(z=z)):
                c.lathe([(-16, 512), (16, 512), (16, 484), (-16, 484)], 160, ["plate", "deck", "dark", "deck"], closed=True)
                for a in around(12, 0):
                    with c.at(turn("z", a)):
                        c.box((498, 0, 0), (54, 34, 46), "dark")
                        c.lamp((530, 0, 0), 9, "white")
        for s in (-1, 1):
            with c.at(move(z=s * 640), turn("x", 0 if s > 0 else 180)):
                c.lathe([(-60, 380), (0, 420), (50, 420), (70, 380), (70, 1e-3)], 120, ["dark", "deck", "dark", "plate"])
                c.lathe([(-60, 1e-3), (-60, 380)], 120, "dark")
                for i, a in enumerate(around(6, 30)):
                    with c.at(turn("z", a), move(270, 0, 70), turn("z", 90)):
                        berth(c, 170, 130, 40, ship_at(c, 0.8) if c.rng.random() < 0.6 else None)
        for a in around(6, 30):
            with c.at(turn("z", a)):
                c.truss((470, 0, -520), (470, 0, 520), 44)
                c.tube((330, 0, -520), (330, 0, 520), 20, "pipe", 12)


def spindle(c):
    """The largest: three wheels of different girth on a spindle three kilometres long, mirrors at its head."""
    with c.at(UP):
        core(c, -900, 900, 135, steps=14)
        for z, r, w, d, n, k in ((-420, 560, 150, 110, 5, 8), (40, 900, 220, 160, 8, 16), (480, 420, 130, 90, 4, 0)):
            with c.at(move(z=z)):
                wheel(c, r, w, d, spokes=n, trunk=0.36 * w, hub=130, docks=k, ships=0.55, ship=0.85, blocks=50, start=17, n=240 if r > 600 else 160)
        for a in around(8, 0):                               # stays from the head to the great wheel
            with c.at(turn("z", a)):
                c.struts([(120, 0, 760), (120, 0, -700)], [(760, 0, 130), (760, 0, -50)], 5)
        for a in around(6, 0):
            with c.at(turn("z", a), move(130, 0, 800), turn("y", -38)):
                c.box((240, 0, 0), (420, 150, 7), {"z": "solar", "": "truss"})
                c.struts([(0, 0, -6)], [(450, 0, -6)], 9)
        pole(c, 900, 130, 1, 1, 0.8)
        pole(c, -900, 150, -1, 1, 0.9)


def depot(c):
    """A fuel depot: spheres in a lattice cube, berths on its corners."""
    g = c.rng
    s = 330
    with c.at(UP):
        p = (-s, 0, s)
        for x in p:
            for y in p:
                if x and y:                                  # the cube's edges alone, so the tanks stand free
                    c.truss((x, y, -s), (x, y, s), 32)
                    c.truss((x, -s, y), (x, s, y), 32)
                    c.truss((-s, x, y), (s, x, y), 32)
        for x in (-1, 1):
            for y in (-1, 1):
                for z in (-1, 1):
                    q = np.array([x, y, z]) * s / 2
                    r = 142 * g.uniform(0.86, 1.04)
                    c.ball(q, r, str(g.choice(["plate", "plate", "accent"])), 44)
                    with c.at(move(*q)):
                        for ax in ("x", "y"):
                            with c.at(turn(ax, 90 if ax == "x" else 0)):
                                c.lathe([(-7, r * 1.03), (7, r * 1.03), (7, r * 0.98), (-7, r * 0.98)], 44, "truss", closed=True)
                    c.struts([q * 0.35], [q * 1.95], 7)
        core(c, -470, 470, 78, steps=8)
        pole(c, 470, 110, 1, 1, 0.8)
        pole(c, -470, 110, -1, 1, 0.8)
        for a in around(4, 0):
            with c.at(turn("z", a), move(s + 20, 0, 0), turn("y", 90), turn("z", 90)):
                berth(c, 190, 150, 60, ship_at(c, 0.95, 2) if a < 270 else None)
        with c.at(move(z=250)):
            wheel(c, 640, 90, 60, spokes=4, trunk=34, hub=340, blocks=40, start=45, n=180)
        radiators(c, -460, -350, 80, 360, around(4, 45), 1)


def relay(c):
    """A listening post at a jump point: a thin mast of a station under great dishes, a small wheel for its watch."""
    with c.at(UP):
        c.truss((0, 0, -700), (0, 0, 640), 60)
        core(c, -170, 170, 95, steps=5)
        wheel(c, 300, 90, 64, spokes=4, trunk=36, hub=80, blocks=36, n=140, docks=4, ships=0.5, ship=0.55)
        for z, a, r in ((420, 0, 190), (420, 180, 190), (-420, 90, 210), (-420, 270, 210)):
            with c.at(move(z=z), turn("z", a)):
                c.truss((20, 0, 0), (170, 0, 0), 34)
                c.box((180, 0, 0), (50, 60, 60), "dark", bevel=8)
                c.dish((280, 0, 0), (1, 0, 0.35 if z > 0 else -0.35), r)
        c.tube((0, 0, 630), (0, 0, 752), 11, "truss", 10)
        c.dish((0, 0, 760), (0, 0, 1), 130)
        for a in around(4, 45):
            with c.at(turn("z", a)):
                c.truss((40, 0, -600), (560, 0, -600), 26)
                for i in range(4):
                    c.box((150 + i * 120, 0, -600), (108, 260, 5), {"z": "solar", "": "truss"})
        aerials(c, [(30, 0, 300), (-30, 0, 240), (0, 30, -280), (0, -30, 560)], 130)
        c.lamp((0, 0, -712), 20, "red")


def rock_station(c):
    """A station grown into an asteroid: docks and towers out of the rock, a wheel round its waist."""
    g = c.rng
    with c.at(UP):
        k = c.cell
        rock(c, 400, squash=(1.0, 0.82, 1.12), n=240, m=120, craters=110)
        c.cell = k
        wheel(c, 760, 170, 120, spokes=5, trunk=58, hub=300, docks=10, ships=0.55, ship=0.9, blocks=70, n=220)
        for _ in range(34):
            u = g.normal(0, 1, 3)
            u /= np.linalg.norm(u)
            if abs(u[2]) < 0.2:
                continue
            s, v = np.cross(u, (0, 0, 1.0)), None
            s /= np.linalg.norm(s)
            v = np.cross(u, s)
            m = np.eye(4)
            m[:3, 0], m[:3, 1], m[:3, 2] = s, v, u
            m[:3, 3] = u * 400 * np.array([1.0, 0.82, 1.12])
            with c.at(m):
                w, h = g.uniform(40, 130), g.uniform(60, 190)
                c.box((0, 0, h / 2 - 50), (w, w * g.uniform(0.6, 1.2), h), {"x": "deck", "y": "deck", "": "plate"}, bevel=0.06 * w)
                c.box((0, 0, h - 40), (w * 0.6, w * 0.5, 40), "dark", bevel=3)
                if g.random() < 0.5:
                    c.struts([(0, 0, h - 40)], [(0, 0, h + 110)], 3)
                    c.lamp((0, 0, h + 114), 9, "red")
        core(c, 420, 640, 105, steps=3)
        pole(c, 640, 120, 1, 1, 0.8)
        core(c, -640, -420, 105, steps=3)
        pole(c, -640, 120, -1, 1, 0.8)


def mirror_wheel(c):
    """A farm station: a wheel under petals of mirrors that throw a dim sun onto its glazed roof."""
    with c.at(UP):
        wheel(c, 560, 240, 130, spokes=6, trunk=62, hub=130, docks=9, ships=0.45, ship=0.85, blocks=30, n=200)
        with c.at(move(z=0)):
            c.lathe([(100, 428), (-100, 428)], 200, "deck")
        core(c, -300, 380, 130, steps=7)
        for a in around(9, 10):
            with c.at(turn("z", a), move(150, 0, 330), turn("y", -28)):
                for i, w in enumerate((150, 210, 260, 290)):
                    c.box((140 + i * 178, 0, 0), (168, w, 6), {"+z": "solar", "-z": "rad", "": "truss"})
                c.truss((0, 0, -22), (790, 0, -22), 26)
                c.lamp((800, 0, -10), 14, "blue")
        pole(c, -300, 130, -1, 1, 0.8)
        aerials(c, [(0, 130, -200), (120, 0, -150)], 100)


def rock_field(c):
    """A stretch of asteroid belt to go round a rock station: boulders of all sizes in a thick ring.  Radius 0.5 of the
    file is 1500 m; nothing lies in the inner 0.30 but a few small ones near the ring's own plane, under the camera."""
    g = c.rng
    c.frame = ((0, 0, 0), 3000.0)
    with c.at(UP):
        k = c.cell
        for n, lo, hi, m in ((22, 60, 150, 24), (56, 22, 60, 16), (110, 6, 22, 8)):
            for _ in range(n):
                s = lo * (hi / lo) ** g.random() ** 1.6
                if m == 8 and g.random() < 0.35:             # small ones drift through the station's surroundings
                    d, h = g.uniform(560, 860), g.uniform(-190, -70)
                else:
                    d, h = 900 + s + (1500 - 900 - 2 * s) * g.random() ** 0.8, g.normal(0, 150)
                a = g.uniform(0, 2 * np.pi)
                with c.at(move(d * np.cos(a), d * np.sin(a), h), turn("x", g.uniform(0, 360)), turn("y", g.uniform(0, 360))):
                    rock(c, s * 0.8, squash=g.uniform(0.6, 1.15, 3), n=48, m=m, craters=7 if m == 24 else 0)
        c.cell = k


def convoy(kind):
    """A light ship for a scene that shows dozens: the hull that lies at the stations' berths, one of its four loads."""
    def f(c):
        with c.at(move(z=200)):
            berthed(c, kind)
    f.__name__ = "convoy%d" % kind
    f.__doc__ = convoy.__doc__
    return f


CLASSES = {f.__name__: f for f in (dock_wheel, twin_wheel, pusher_station, refinery, shipyard, broken_wheel, drum_cluster,
                                   spindle, depot, relay, rock_station, rock_field, mirror_wheel,
                                   convoy(0), convoy(1), convoy(2), convoy(3))}
LENGTHS = {"convoy0": 430.0, "convoy1": 430.0, "convoy2": 430.0, "convoy3": 430.0, "dock_wheel": 2500.0, "twin_wheel": 2100.0, "pusher_station": 1950.0, "refinery": 1900.0, "shipyard": 1500.0,
           "broken_wheel": 2400.0, "drum_cluster": 1900.0, "spindle": 2700.0, "depot": 1700.0, "relay": 1600.0,
           "rock_station": 2300.0, "rock_field": 3000.0, "mirror_wheel": 1900.0}
