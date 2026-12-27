#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Havens: more of what the Commons and their neighbours built (glide.py has their smooth ships).

    tall_ship    a sailing ship nine hundred metres long, thirty-three masts; the water line is y = 0, the bow +Z
    great_bay    HALL metres of a hangar in a city hull: floor, two walls of berths, a ceiling; open towards +Z and -Z
    city_well    WELL metres of a well through a city hull, up is +Y: terraces with gardens all round, a bridge
    shell_tower  a tower from one storey of a shell world to the next, y = 0 .. TOWER, wide at both ends
    ice_palace   a comet with halls cut into its sunny side and towers of ice hanging below, up is +Y
    coral_hull   a hull nobody built: it grew, and people moved onto its shelves; nose +Z
"""
import numpy as np

import atlas
import glide
import kits
from core import move, turn, size, ngon
from glide import closed, glow_ring, inside, lamps, land, outline, piers, ring, sheet, spires, tier, town, wall
from grown import limb, smooth

HALL, WELL, TOWER = 400.0, 360.0, 1500.0


# ---- under sail --------------------------------------------------------------------------------------------------------------
def tall_ship(c):
    """Three rows of masts on a hull like a street of houses; gardens on her deck, lamps along her rail."""
    g = c.rng
    L, W = 900.0, 74.0

    def sec(z):
        s = z / (L / 2)
        w = W * max(1 - max(s - 0.25, 0) ** 2.2 * 1.9, 0.03) * (1 - 0.22 * max(-s - 0.6, 0) / 0.4)
        up, low = 34 + 26 * abs(s) ** 2.4, 30 * (1 - max(abs(s) - 0.7, 0) / 0.42)
        return (z, [(-0.22 * w, -low), (0.22 * w, -low), (0.80 * w, -0.3 * low), (w, 0.55 * up), (w * 1.02, up),
                    (-w * 1.02, up), (-w, 0.55 * up), (-0.80 * w, -0.3 * low)])
    c.loft([sec(z) for z in np.linspace(-L / 2, L / 2, 25)], ["plate", "plate", "plate", "deck", "name", "deck", "plate", "plate"], caps=("deck", "plate"))
    rail = lambda z: (sec(z)[1][4][0], sec(z)[1][4][1])
    zz = np.linspace(-L / 2, L / 2, 41)
    for s in (-1, 1):                                         # rail, its lamps, the band of light under the deck
        P = np.array([(s * rail(z)[0], rail(z)[1] + 3, z) for z in zz])
        c.struts(P[:-1], P[1:], 1.6, "plate")
        Q = np.stack([P - (0, 8, 0) + (s * 0.4, 0, 0), P - (0, 4, 0) + (s * 0.4, 0, 0)])
        sheet(c, Q if s > 0 else Q[:, ::-1], "vane", whole=True)
        for p in P[::2]:
            c.lamp(p + (0, 4, 0), 3.4, "warm")
    z0 = -L / 2 + 30                                          # the houses aft
    for i, (w, h, d) in enumerate(((118, 26, 96), (96, 22, 76), (70, 20, 52))):
        y = 50 + sum((26, 22, 20)[:i])
        c.box((0, y + h / 2, z0 + d / 2 - 14), (w, h, d), {"y": "name", "": "deck"}, bevel=3)
    for _ in range(90):                                       # huts and trees between the masts
        z = g.uniform(-0.28, 0.36) * L
        x, s = g.uniform(-0.78, 0.78) * rail(z)[0], g.uniform(5, 10)
        c.box((x, rail(z)[1] + 0.6 * s, z), (s, 1.5 * s, 1.6 * s), {"y": "accent", "": "deck"})
    for row, x0 in ((0, 0.0), (-1, -46.0), (1, 46.0)):
        for k, z in enumerate(np.linspace(-0.27, 0.37, 11) * L):
            f = 1 - 0.16 * abs(k - 4) / 5
            x, H, y0 = x0 * min(rail(z)[0] / W, 1), (250 if row == 0 else 196) * f, rail(z)[1] - 4
            c.tube((x, y0, z), (x, y0 + H, z), 2.6, "dark", 8, r1=0.8)
            c.lamp((x, y0 + H + 2, z), 3.0, "amber" if row else "white")
            y, wide, tall = y0 + 26, (62 if row == 0 else 38) * f, 0.24 * H
            while y + tall < y0 + 0.97 * H:                   # square sails, each a little smaller, full of wind
                u, v = np.meshgrid(np.linspace(-1, 1, 9), np.linspace(0, 1, 7))
                full = (1 - u * u) * np.sin(np.pi * (0.12 + 0.80 * v)) * 0.34 * tall
                P = np.stack([x + u * wide / 2 * (1 - 0.13 * v), y + v * tall * 0.94, z + 4 + full], -1)
                sheet(c, P, "can", fine=1.2), sheet(c, P[:, ::-1] - (0, 0, 0.8), "can", fine=1.2)
                for q, a in ((y, 1.04), (y + 0.94 * tall, 0.90)):
                    c.tube((x - wide / 2 * a, q, z + 3), (x + wide / 2 * a, q, z + 3), 1.0, "dark", 6)
                y, wide, tall = y + tall, wide * 0.84, tall * 0.86
            for s in (-1, 1):                                 # shrouds
                c.struts([(x + s * 17, y0 + 3, z - 6)], [(x, y0 + 0.62 * H, z)], 0.5)
    tip = np.array([0, rail(L / 2)[1] + 34, L / 2 + 120.0])
    c.tube((0, rail(L / 2)[1] - 4, L / 2 - 40), tip, 3.2, "dark", 8, r1=1.0), c.lamp(tip, 5, "white")
    for z, h in ((0.37 * L, 150), (0.31 * L, 200)):           # three-cornered sails over the bow
        a, b, d = np.array([0, rail(z)[1] + h, z + 4]), tip - (0, 4, 14), np.array([0, rail(z)[1] + 24, z + 50])
        t = np.linspace(0, 1, 7)[:, None, None]
        e = np.linspace(0, 1, 7)[None, :, None]
        P = a * (1 - t) + (b * e + d * (1 - e)) * t + np.array([1.0, 0, 0]) * 26 * np.sin(np.pi * t) * np.sin(np.pi * np.clip(e, 0.05, 0.95))
        s = np.sign(np.cross(P[3, 5] - P[3, 1], P[5, 3] - P[1, 3])[0])
        sheet(c, P if s > 0 else P[:, ::-1], "can"), sheet(c, (P[:, ::-1] if s > 0 else P) - (0.8, 0, 0), "can")
    c.lamp((0, 78, -L / 2 - 6), 7, "amber")


def sailcloth(out, spec, rng):
    """The smooth yard's sheet, the town's place taken by sailcloth: panels sewn together, the light shining through."""
    glide.pictures(out, spec, rng)
    c = atlas.Canvas(768, 768, atlas.rgb(spec.get("cloth", "efe6d2")), 0.9, 0.0)
    yy, xx = np.mgrid[0:768, 0:768] / 768.0
    f, big = atlas.noise(rng, 768, 768, 5, 3), atlas.noise(rng, 768, 768, 190, 3)
    seam = np.exp(-((xx * 12 % 1.0 - 0.5) / 0.035) ** 2) + 0.7 * np.exp(-((yy * 4 % 1.0 - 0.5) / 0.012) ** 2)
    tone = 0.90 + 0.10 * f + 0.22 * (big - 0.5) - 0.22 * np.clip(seam, 0, 1)
    dye = atlas.rgb(spec["accent"])
    band = ((yy * 4 % 1.0) > 0.86)[..., None] * 0.55
    c.a = c.a * tone[..., None] * (1 - band) + dye * band * tone[..., None]
    c.e = np.zeros((768, 768))
    c.z = 1.4 * np.clip(seam, 0, 1)
    out["can"] = c


# ---- inside the great hulls -----------------------------------------------------------------------------------------------------
def great_bay(c):
    """A length of the hangar: 620 m wide, 340 high.  Berths in five storeys on either side, lanes of lamps on the floor."""
    g = c.rng
    c.frame = (np.zeros(3), 1000.0)
    c.cell = 22.0
    X, Y, Z = 310.0, 170.0, HALL / 2
    for s in (-1, 1):
        x = np.array([-X, X]) if s > 0 else np.array([X, -X])
        z = np.linspace(-Z, Z, 9)
        P = np.stack([np.stack([np.full(9, a), np.full(9, -s * Y), z], 1) for a in np.linspace(x[0], x[1], 9)])
        sheet(c, P, "plate" if s > 0 else "dark", fine=0.6)
    for x in (-150, 0, 150):                                  # ceiling: strips of light between beams
        sheet(c, np.array([[(x + 9, Y - 4, z) for z in np.linspace(-Z, Z, 9)], [(x - 9, Y - 4, z) for z in np.linspace(-Z, Z, 9)]]), "vane", whole=True)
    for z in np.linspace(-Z, Z, 6)[:-1] + 40:
        c.box((0, Y - 12, z), (2 * X, 24, 12), "plate", bevel=3)
        for s in (-1, 1):
            c.box((s * (X - 9), 0, z), (18, 2 * Y, 16), "plate", bevel=3)
    for s in (-1, 1):
        for k in range(5):
            y = -Y + 68 * k + 10
            c.box((s * (X - 38), y, 0), (76, 7, HALL), {"y": "dark", "": "plate"})
            e = s * (X - 76.4)
            Q = np.array([[(e, y - 2.6, z) for z in np.linspace(-Z, Z, 9)], [(e, y + 2.6, z) for z in np.linspace(-Z, Z, 9)]])
            sheet(c, Q[:, ::-1] if s > 0 else Q, "vane", whole=True)
            q = np.array([[(s * X, y, z) for z in np.linspace(-Z, Z, 9)], [(s * X, y + 68, z) for z in np.linspace(-Z, Z, 9)]])
            sheet(c, q[:, ::-1] if s > 0 else q, "deck", fine=0.8)
            for z in np.linspace(-Z, Z, 6)[:-1] + 80:         # who works here, crates, small craft
                if g.random() < 0.7:
                    w = g.uniform(12, 26)
                    c.box((s * (X - g.uniform(22, 50)), y + 3.5 + w * 0.3, z + g.uniform(-16, 16)), (w, 0.6 * w, 1.5 * w), "accent" if g.random() < 0.4 else "plate", bevel=2)
                c.lamp((s * (X - 72), y + 8, z), 3.0, "warm")
    for x in (-190, -64, 64, 190):                            # lanes on the floor
        for z in np.linspace(-Z, Z, 11)[:-1] + 20:
            c.lamp((x, -Y + 2, z), 2.6, "blue" if abs(x) < 100 else "white")
    for _ in range(26):
        x, z, w = g.uniform(-215, 215), g.uniform(-Z + 20, Z - 20), g.uniform(8, 20)
        c.box((x, -Y + 0.4 * w, z), (w, 0.8 * w, 1.6 * w), "accent" if g.random() < 0.5 else "deck", bevel=1.5)


def city_well(c):
    """A length of the well: radius 600 at the wall, three terraces that reach inwards, trees and towers on them, a bridge."""
    g = c.rng
    c.frame = (np.zeros(3), 1300.0)
    R, k = 600.0, 96
    circle = lambda r: outline(r, r, 2, k)
    y0 = -WELL / 2
    for i in range(3):
        y, r = y0 + 120 * i, (492, 524, 470)[i]
        wall(c, circle(R)[::-1], y, y + 120, "deck")          # rooms behind, their windows towards the well
        q = circle(r)
        land(c, circle(R), y + 16, "name", q, rows=5, rise=lambda a, b: 5 + 5 * np.sin(a / 23) * np.sin(b / 31))
        land(c, circle(R), y - 4, "plate", q, rows=3, down=True)
        wall(c, q[::-1], y - 4, y + 9, "plate"), wall(c, circle(r - 1.5)[::-1], y + 9, y + 15, "vane", whole=True), wall(c, q[::-1], y + 15, y + 24, "plate", v0=0.2)
        lamps(c, circle(r - 3), y + 26, 24, 4.0, "warm")
        for _ in range(52):                                   # houses, hedges
            a, d, s = g.uniform(0, 6.283), g.uniform(r + 14, R - 24), g.uniform(8, 22)
            with c.at(turn("y", np.degrees(a)), move(0, y + 16 + 0.5 * s, d)):
                c.box((0, 0, 0), (1.3 * s, g.uniform(0.9, 2.6) * s, s), {"y": "can", "": "deck"})
        for _ in range(30):                                   # green that hangs over the edge
            a, l = g.uniform(0, 6.283), g.uniform(16, 62)
            p = np.array([(r - 2) * np.sin(a), y + 14, (r - 2) * np.cos(a)])
            line = smooth([p, p + np.array([-6 * np.sin(a), -0.4 * l, -6 * np.cos(a)]), p + np.array([-3 * np.sin(a), -l, -3 * np.cos(a)])], 7)
            limb(c, line, np.linspace(g.uniform(4, 9), 1.0, 7), "rock", 6, 1, 3)
    y = y0 + 150                                              # the bridge: a slim bow with a garden on it
    x = np.linspace(-520, 520, 41)
    up = 26 * (1 - (x / 520) ** 2)
    for s in (-1, 1):
        P = np.stack([np.stack([x, y + up + h, np.full(41, s * w)], 1) for h, w in ((-9, 8), (0, 22), (5, 22))])
        sheet(c, P[:, ::-1] if s < 0 else P, "plate")
    sheet(c, np.stack([np.stack([x, y + up + 4, np.full(41, w)], 1) for w in (21, 0, -21)]), "name", flat=True)
    sheet(c, np.stack([np.stack([x, y + up - 9, np.full(41, w)], 1) for w in (-8, 8)]), "vane", whole=True)
    for i in range(0, 41, 4):
        for s in (-1, 1):
            c.lamp((x[i], y + up[i] + 9, s * 21), 3.2, "white")


def shell_tower(c):
    """A tower a kilometre and a half high that carries the sky: roots of terraces below, the same again hanging above."""
    g = c.rng
    c.frame = (np.array([0, TOWER / 2, 0]), 1500.0)
    r = lambda y: 62 + 420 * np.abs(2 * y / TOWER - 1) ** 5.0
    y = np.linspace(0, TOWER, 45)
    with c.at(turn("x", -90)):
        c.lathe(np.stack([y, r(y)], 1), 64, ["deck" if i % 4 else "plate" for i in range(44)], smooth=True)
        for h in np.linspace(260, TOWER - 260, 9):
            glow_ring(c, h - 4, r(h) + 5, h + 4, r(h) + 5, 64)
            c.lathe([(h - 9, r(h)), (h - 7, r(h) + 5), (h + 7, r(h) + 5), (h + 9, r(h))], 64, ["plate", None, "plate"])
    for h, wide in ((95, 250), (190, 150), (330, 96), (560, 118), (840, 100), (1080, 128)):   # collars with gardens
        p, q = outline(r(h) + wide * 0.35, r(h) + wide * 0.35, 2, 64), outline(r(h) + wide, r(h) + wide, 2, 64)
        wall(c, p, h - 34, h, "plate", q), land(c, q, h, "name", outline(r(h) - 4, r(h) - 4, 2, 64), rows=4)
        wall(c, q, h, h + 7, "plate", v0=0.2), lamps(c, q, h + 9, 14, 6.0, "warm")
    for i in range(5):                                        # branches that carry small towns of their own
        a, h = g.uniform(0, 6.283), 420 + 190 * i
        d = np.array([np.cos(a), 0, np.sin(a)])
        far = g.uniform(210, 330)
        line = smooth([d * 50 + (0, h - 60, 0), d * far * 0.55 + (0, h - 34, 0), d * far + (0, h, 0)], 12)
        limb(c, line, np.linspace(26, 13, 12), "plate", 12, 1, 4)
        s = g.uniform(66, 104)
        p = outline(s, s, 2.6, 48, d[0] * far, d[2] * far)
        tier(c, h - 14, h + 8, outline(s * 0.6, s * 0.6, 2.6, 48, d[0] * far, d[2] * far), p, top="name")
        town(c, p, h + 8, 26, 70, 7, 0.8), lamps(c, p, h + 12, 10, 5.0, "warm")


# ---- ice, and what grows -----------------------------------------------------------------------------------------------------------
def ice_palace(c):
    """A comet fourteen hundred metres long; on its sunny side stairs of halls with pillars, domes and towers of ice."""
    g = c.rng
    with c.at(move(0, -330, 0)):
        kits.stone(c, 700, 5, 16, 0.75, (0.72, 0.50, 1.0))
    p = lambda k, z=0.0: outline(330 * k, 470 * k, 3.2, 72, 0, z)
    y, k = -90.0, 1.0
    for i, (h, nxt) in enumerate(((70, 0.80), (64, 0.60), (58, 0.42), (52, 0.26))):
        q = p(k)
        land(c, p(k * 1.16), y - 6, "can", p(k * 0.90), rows=4), wall(c, p(k * 1.16), y - 26, y - 6, "can")
        wall(c, p(k * 0.90), y - 6, y + h, "solar", rows=4)
        piers(c, p(k * 0.985), y - 6, y + h, int(54 * k) + 10, 9, 12, "can")
        tier(c, y + h, y + h + 13, p(k * 1.02), top="can", side="can", under="can")
        lamps(c, p(k * 0.93), y + 0.45 * h, int(40 * k) + 8, 8.0, "warm" if i % 2 else "blue")
        lamps(c, p(k * 1.03), y + h + 18, int(20 * k) + 6, 5.0, "white")
        y, k = y + h + 13, nxt
    with c.at(move(0, y, 0), turn("x", -90)):                 # the dome over the last hall
        t = np.linspace(0, np.pi / 2, 14)
        c.lathe(np.stack([150 * np.sin(t), np.maximum(104 * np.cos(t), 1.5)], 1), 48, "can", smooth=True)
        c.lathe([(148, 9), (240, 1)], 12, "can")
        glow_ring(c, -2, 108, 6, 108, 48)
    c.lamp((0, y + 246, 0), 13, "white")
    for i in range(34):                                       # towers: six-sided, some leaning on each other
        a, d = g.uniform(0, 6.283), g.uniform(0.62, 1.12)
        x, z, h, r = 330 * d * np.cos(a), 470 * d * np.sin(a), g.uniform(120, 420) * (1.25 - 0.55 * d), g.uniform(12, 30)
        with c.at(move(x, -120, z), turn("x", -90 + g.normal(0, 4)), turn("y", g.normal(0, 4))):
            c.loft([(0, ngon(6, r)), (0.72 * h, ngon(6, 0.78 * r)), (0.80 * h, ngon(6, 1.05 * r)), (h, ngon(6, 1.2))], ["can", "deck", "can"] * 2, caps=("dark", "can"))
            c.lamp((0, 0, h + 5), 6, "blue" if i % 3 else "warm")
    for i in range(40):                                       # what hangs below: long clear icicles
        a, d = g.uniform(0, 6.283), np.sqrt(g.random()) * 0.72
        x, z = 440 * d * np.cos(a), 620 * d * np.sin(a)
        h, r = g.uniform(90, 330) * (1.1 - d), g.uniform(14, 40)
        with c.at(move(x, -560, z), turn("x", 90 + g.normal(0, 3))):
            c.loft([(-60, ngon(7, 1.3 * r)), (0.3 * h, ngon(7, 0.7 * r)), (h, ngon(7, 1.0))], "can", caps=("can", "can"))


def icework(out, spec, rng):
    """The smooth yard's sheet with ice in the town's place: blue in its depth, white along its cracks and layers."""
    glide.pictures(out, spec, rng)
    n = 768
    yy, xx = np.mgrid[0:n, 0:n] / float(n)
    big, mid, fine = atlas.noise(rng, n, n, 210, 3), atlas.noise(rng, n, n, 60, 3), atlas.noise(rng, n, n, 7, 3)
    layer = 0.5 + 0.5 * np.sin(2 * np.pi * (yy * 11 + 1.4 * big + 0.35 * mid))
    crack = np.exp(-((atlas.noise(rng, n, n, 90, 3) - 0.5) / 0.012) ** 2) + 0.6 * np.exp(-((atlas.noise(rng, n, n, 44, 3) - 0.5) / 0.010) ** 2)
    k = np.clip(0.25 + 0.40 * layer ** 3 + 0.45 * (mid - 0.35) + 0.12 * fine + 0.55 * crack, 0, 1)[..., None]
    c = atlas.Canvas(n, n, atlas.rgb("ffffff"), 0.22, 0.0)
    c.a = atlas.rgb("4f93b8") * (1 - k) + atlas.rgb("eaf4f8") * k
    c.e = 0.05 + 0.13 * np.clip(big - 0.35, 0, 1) * (1 - k[..., 0])
    c.z = 2.5 * k[..., 0]
    out["can"] = c
    bark(out, spec, rng)                                      # the comet itself: old snow with dust in it


def bark(out, spec, rng):
    """The sheet's rock in the livery's second colour: what a comet or a grown hull is made of."""
    h, w = 128, 768
    f, big = atlas.noise(rng, h, w, 6, 3), atlas.noise(rng, h, w, 40, 3)
    c = atlas.Canvas(w, h, atlas.rgb(spec["rock"]), 0.75, 0.0)
    c.a = c.a * (0.62 + 0.45 * f + 0.5 * (big - 0.4))[..., None]
    c.z = 5 * f
    out["rock"] = c


def coralwork(out, spec, rng):
    """Gardens and houses as on every smooth hull, and the bark of the branches."""
    glide.pictures(out, spec, rng)
    bark(out, spec, rng)


def coral_hull(c):
    """It divides as it grows, always a little towards the bow; where a branch is thick enough, somebody has built."""
    g = c.rng
    L = 3000.0
    ends = []

    def grow(p, d, r, deep):
        n = 9
        way = [p]
        l = r * g.uniform(4.6, 7.0)
        for _ in range(4):
            d = d + g.normal(0, 0.16, 3) + np.array([0, 0, 0.24])
            d = d / np.linalg.norm(d)
            way.append(way[-1] + d * l / 4)
        line = smooth(way, n)
        limb(c, line, np.linspace(r, r * 0.80, n), "plate" if deep % 2 == 0 else "rock", 14 if r > 60 else 9 if r > 30 else 6, 1, 4, 0.03)
        for q, k in ((line[0], 1.0), (line[-1], 0.80)):                   # every fork is a knuckle, never an open end
            c.ball(q, r * k * 1.03, "plate" if deep % 2 == 0 else "rock", 14 if r > 60 else 9)
        if r > 46 and deep:
            ends.append((line[g.integers(3, 7)], r))
        if r < 21 or deep > 6:
            c.ball(line[-1], r * 0.95, "plate", 9), c.lamp(line[-1] + d * r, 0.42 * r, ("blue", "warm", "green")[int(g.integers(3))])
            return
        for _ in range(3 if g.random() < 0.35 and deep < 3 else 2):
            e = g.normal(0, 1, 3)
            e -= d * (e @ d)
            e /= np.linalg.norm(e)
            a = g.uniform(0.40, 0.85)
            grow(line[-1] - d * 0.2 * r, d * np.cos(a) + e * np.sin(a), r * g.uniform(0.66, 0.80), deep + 1)
    for s in (0, 1, 2):
        a = 2.094 * s + 0.4
        grow(np.array([90 * np.cos(a), 90 * np.sin(a), -0.44 * L]), np.array([0.45 * np.cos(a), 0.45 * np.sin(a), 1.0]) / 1.1, 124.0, 0)
    for p, r in ends:                                         # shelves: a pale rim, a garden, some houses
        w = r * g.uniform(1.9, 3.0)
        q = outline(w, w * g.uniform(0.8, 1.2), 2.2, 40, p[0], p[2])
        y = p[1] + 0.9 * r
        tier(c, y - 0.5 * r, y, outline(0.4 * w, 0.4 * w, 2.2, 40, p[0], p[2]), q, side="plate", top="name")
        wall(c, q, y, y + 7, "vane", whole=True)
        town(c, q, y, int(w / 7), 0.6 * w, 7, 0.75), lamps(c, q, y + 12, 7, 8.0, "warm")


CLASSES = {f.__name__: f for f in (tall_ship, great_bay, city_well, shell_tower, ice_palace, coral_hull)}
LENGTHS = dict(tall_ship=1000.0, great_bay=1000.0, city_well=1300.0, shell_tower=1500.0, ice_palace=1400.0, coral_hull=3000.0)
TEXELS = dict(tall_ship=6500.0, great_bay=5200.0, city_well=6800.0, shell_tower=6000.0, ice_palace=5600.0, coral_hull=6400.0)
PICTURES = dict({k: glide.pictures for k in CLASSES}, tall_ship=sailcloth, ice_palace=icework, coral_hull=coralwork)
SHADES = {}
