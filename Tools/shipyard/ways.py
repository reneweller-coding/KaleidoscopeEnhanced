#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""What goes its way out there: a railway on hoops and its night train, trawlers that fish the clouds between the stars,
cargo under parachutes, people at work on a line, gardens under glass, a tree that grows on a comet, and the hall where a
great ship's engine burns.
"""
import numpy as np

from core import Craft, basis, move, turn, size, ngon, slab
import atlas
import grown
import interiors
import kits
import parts
import rooms
import ships
from grown import limb, patch, smooth
from stations import UP

RING = [(-0.5, 0.0), (0.5, 0.0), (0.5, -1.0), (-0.5, -1.0)]


def hoop(c, R, w, d, regs="truss", n=48, z=0.0, arc=(0.0, 360.0)):
    """A flat ring of radius R round Z, w along Z and d deep."""
    c.lathe([(z + a * w, R + b * d) for a, b in RING], n, regs, closed=True, arc=arc)


# ---- the railway ------------------------------------------------------------------------------------------------------
SEGMENT = 80.0                                                # metres of line in one file; the scene bends it
TRAIN = 300.0


def track(c):
    """Eighty metres of a line through nowhere: two rails on a girder, a hoop with lamps every forty metres, and a mast
    down to the rock it stands on.  Laid along Z, the head of the rails at y = 0; the scene's shader bends it."""
    g = c.rng
    c.frame = (np.zeros(3), SEGMENT)
    c.cell = 2.6
    L = SEGMENT
    for s in (-1, 1):
        c.box((s * 1.20, -0.12, 0), (0.16, 0.24, L), "accent", skip="-z+z")
        c.box((s * 1.20, -0.27, 0), (0.42, 0.08, L), "truss", skip="-z+z")
        c.box((s * 3.4, -0.35, 0), (0.9, 0.14, L), {"+y": "hazard", "": "truss"}, skip="-z+z")
        z = np.arange(-L / 2 + 2, L / 2, 4.0)
        c.struts(np.c_[0 * z + s * 3.8, 0 * z - 0.3, z], np.c_[0 * z + s * 3.8, 0 * z + 0.85, z], 0.05)
        for y in (0.4, 0.85):
            z = np.linspace(-L / 2, L / 2, 21)
            q = np.c_[0 * z + s * 3.8, 0 * z + y, z]
            c.struts(q[:-1], q[1:], 0.05, "accent")
        for z in np.arange(-L / 2 + 4, L / 2, 8.0):
            c.lamp((s * 3.1, -0.10, z), 0.34, "warm")
    z = (np.arange(30) + 0.5) * L / 30 - L / 2           # so far apart that at the train's pace they do not strobe
    c.boxes(np.c_[0 * z, 0 * z - 0.42, z], np.broadcast_to((1.9, 0.13, 0.42), (len(z), 3)), "dark")
    c.truss((0, -2.6, -L / 2), (0, -2.6, L / 2), 5.0, 3.6, bays=16, r=0.20)
    c.tube((0, -2.2, -L / 2), (0, -2.2, L / 2), 0.55, "pipe", 10)
    for s in (-0.9, 0.9):
        c.tube((s, -3.1, -L / 2), (s, -3.1, L / 2), 0.28, "pipe", 8)
    for z in (-20.0, 20.0):                                  # the hoops, their lamps, the wire
        with c.at(move(0, 1.9, z)):
            hoop(c, 7.2, 1.1, 0.7, ["accent", "truss", "light", "truss"], 48)
            for a in parts.around(12, 15):
                p = np.array([np.cos(np.radians(a)), np.sin(np.radians(a)), 0]) * 7.5
                c.lamp(p, 0.75, "warm" if z < 0 else "white")
            c.struts([(0, 6.5, 0)], [(0, 4.2, 0)], 0.10)
            for s in (-1, 1):
                c.struts([(s * 5.9, -2.6, 0)], [(s * 2.4, -4.0, 0)], 0.3)
    for s in (-0.35, 0.35):
        z = np.linspace(-L / 2, L / 2, 33)
        sag = 0.5 * np.cos((z - 20) / 40 * 2 * np.pi) ** 2
        q = np.c_[0 * z + s, 5.6 + sag, z]
        c.struts(q[:-1], q[1:], 0.045)
    # the mast and its rock
    c.truss((0, -4.4, 0), (0, -31, 0), 3.0, r=0.2, up=(0, 0, 1))
    c.box((0, -5.0, 0), (6.5, 1.4, 6.5), "plate", bevel=0.4)
    for q in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
        c.struts([(q[0] * 6, -34, q[1] * 6)], [(q[0] * 1.2, -20, q[1] * 1.2)], 0.22)
    with c.at(move(0, -40, 0)):
        ships.rock(c, 11.5, squash=(1.1, 0.72, 1.0), n=48, m=24)
        c.box((3.6, 7.6, 2.6), (3.6, 2.4, 3.0), {"y": "plate", "": "deck"}, bevel=0.2)
        c.lamp((3.6, 9.4, 2.6), 0.5, "red")


def bogie(c, z, w=2.4):
    c.box((0, 0.62, z), (w * 0.8, 0.30, 3.0), "truss", bevel=0.05)
    for s in (-1, 1):
        c.box((s * w / 2, 0.62, z), (0.18, 0.34, 3.4), "dark", bevel=0.05)
        for q in (-1.05, 1.05):
            with c.at(move(s * w / 2, 0.45, z + q), turn("y", 90)):
                c.lathe([(-0.07, 0.10), (-0.07, 0.45), (0.07, 0.45), (0.07, 0.10)], 20, ["truss", "accent", "truss"])


def shell(c, z0, z1, body="accent", kind=0):
    """A carriage between two ends: panels, a band of tall windows, a roof with its lantern, gangways."""
    g = c.rng
    L, W = z1 - z0, 1.55
    m = (z0 + z1) / 2
    for z in (z0 + 3.4, z1 - 3.4):
        bogie(c, z)
    c.box((0, 0.98, m), (2 * W - 0.3, 0.26, L), "dark")
    glass = kind == 2
    for s in (-1, 1):
        n = int(round((L - 2.4) / 1.55))
        zs = np.linspace(z0 + 1.2, z1 - 1.2, n + 1)
        a = (lambda p, q, r, t: (p, q, r, t)) if s > 0 else (lambda p, q, r, t: (q, p, t, r))
        c.face(*a((s * W, 1.1, z1), (s * W, 1.1, z0), (s * W, 1.95, z0), (s * W, 1.95, z1)), body)
        c.face(*a((s * W, 3.25, z1), (s * W, 3.25, z0), (s * W, 3.62, z0), (s * W, 3.62, z1)), body)
        for e0, e1 in ((z0, zs[0]), (zs[-1], z1)):           # the doors
            c.face(*a((s * W, 1.95, e1), (s * W, 1.95, e0), (s * W, 3.25, e0), (s * W, 3.25, e1)), "plate")
        for i in range(n):
            u, v = zs[i], zs[i + 1]
            c.face(*a((s * (W - 0.03), 1.95, v - 0.10), (s * (W - 0.03), 1.95, u + 0.10), (s * (W - 0.03), 3.25, u + 0.10), (s * (W - 0.03), 3.25, v - 0.10)), "solar", fit=int(g.integers(6)))
            c.box((s * W, 2.6, u), (0.10, 1.34, 0.22), "truss")
        c.box((s * W, 2.6, zs[-1]), (0.10, 1.34, 0.22), "truss")
        c.box((s * (W + 0.02), 1.93, m), (0.09, 0.07, L), "truss"), c.box((s * (W + 0.02), 3.28, m), (0.09, 0.07, L), "truss")
        c.box((s * (W + 0.03), 1.20, m), (0.05, 0.08, L * 0.97), {"x": "light", "": "truss"}, fit=1)
    t = np.linspace(0, np.pi, 13)                            # the roof
    P = np.stack([np.stack([W * np.cos(t), 3.62 + 0.78 * np.sin(t), 0 * t + z], 1) for z in np.linspace(z0, z1, 12)])
    patch(c, P, "solar" if glass else "plate", 1.0, 2.0)
    for i, z in enumerate(np.linspace(z0, z1, 7)):
        q = np.stack([(W + 0.03) * np.cos(t), 3.62 + 0.82 * np.sin(t), 0 * t + z], 1)
        c.struts(q[:-1], q[1:], 0.055)
    if not glass:
        c.box((0, 4.44, m), (1.1, 0.34, L * 0.84), {"x": "light", "": "plate"}, bevel=0.05, fit=1)
        for z in np.linspace(z0 + 2.5, z1 - 2.5, 5):
            c.box((g.uniform(-.2, .2), 4.72, z), (0.8, 0.26, 1.2), "dark", bevel=0.06)
    for z, s in ((z0, -1), (z1, 1)):
        poly = np.concatenate([[(-W, 1.0), (W, 1.0)], np.stack([W * np.cos(t), 3.62 + 0.78 * np.sin(t)], 1)])
        c.cap(poly if s > 0 else poly[::-1], z, "plate", s)
        c.box((0, 2.2, z + 0.42 * s), (1.5, 2.5, 0.84), "dark")


def train(c):
    """The night train: an engine with a round nose and three eyes, nine carriages, the last with a glass end.  It runs
    towards +Z; thirty metres to a carriage."""
    g = c.rng
    c.frame = (np.zeros(3), TRAIN)
    c.cell = 3.0
    P = 30.0
    for i in range(10):
        m = -TRAIN / 2 + P * (i + 0.5)
        z0, z1 = m - 14.1, m + 14.1
        if i == 9:                                           # the engine
            for z in (z0 + 3.6, z0 + 11.5, z1 - 9.0):
                bogie(c, z)
            x = np.linspace(0, 1, 14)
            n = 24
            a = np.linspace(0, 2 * np.pi, n + 1)
            rows = []
            for f in x:                                      # a body that runs into a round nose
                k = np.sqrt(max(1 - max((f - 0.62) / 0.385, 0) ** 2.3, 0))
                rows.append(np.stack([np.sign(np.cos(a)) * np.abs(np.cos(a)) ** 0.6 * 1.62 * (0.12 + 0.88 * k), 2.55 - 0.45 * (1 - k) + np.sign(np.sin(a)) * np.abs(np.sin(a)) ** 0.6 * 1.62 * (0.10 + 0.90 * k), 0 * a + z0 + f * 28.6], 1))
            patch(c, np.array(rows), "accent", 2.0, 2.0)
            c.cap(np.array([(p[0], p[1]) for p in rows[0][:-1]])[::-1], z0, "plate", -1)
            for s in (-1, 1):
                for y, q in ((1.75, "light"), (3.35, "truss"), (1.5, "truss")):
                    c.box((s * 1.63, y, z0 + 9), (0.06, 0.12, 17.5), {"x": q, "": "truss"}, fit=1)
                for i_ in range(5):
                    c.box((s * 1.60, 2.55, z0 + 3.0 + 3.2 * i_), (0.12, 1.1, 2.2), "rad", bevel=0.04)
                c.box((s * 1.30, 3.45, z0 + 19.6), (0.5, 0.75, 2.2), {"x": "solar", "+z": "solar", "": "accent"}, fit=1, bevel=0.0)
            c.box((0, 4.05, z0 + 20.6), (1.9, 0.52, 1.6), {"+z": "solar", "": "accent"}, fit=2)
            for z in np.linspace(z0 + 2.5, z0 + 15.5, 5):
                with c.at(move(0, 4.05, z), UP):
                    c.lathe([(0, 0.62), (0.30, 0.55), (0.34, 0.1)], 20, ["dark", "truss"])
            for x_, y, r in ((0, 3.35, 0.42), (-0.85, 1.9, 0.30), (0.85, 1.9, 0.30)):
                c.lamp((x_, y, z0 + (26.7 if x_ == 0 else 26.9)), 2 * r, "white")
            c.box((0, 1.0, z1 + 0.2), (2.9, 0.8, 1.2), "hazard", bevel=0.2)
        else:
            shell(c, z0, z1, kind=2 if i in (0, 5) else 0)
            if i == 0:                                       # the glass end
                a = np.linspace(-np.pi / 2, np.pi / 2, 13)
                Q = np.stack([np.stack([1.5 * np.sin(a), 0 * a + y, z0 - 0.9 - 1.5 * np.cos(a)], 1) for y in np.linspace(1.2, 3.7, 5)])
                patch(c, Q[:, ::-1], "solar", 4.0, 1.0)
                for y in (1.2, 1.95, 3.7):
                    q = np.stack([1.53 * np.sin(a), 0 * a + y, z0 - 0.9 - 1.53 * np.cos(a)], 1)
                    c.struts(q[:-1], q[1:], 0.07)
                c.box((0, 1.08, z0 - 1.2), (3.0, 0.2, 2.4), "plate"), c.box((0, 3.82, z0 - 1.2), (3.0, 0.22, 2.4), "accent", bevel=0.08)
                for s in (-1, 1):
                    c.lamp((s * 1.1, 1.1, z0 - 2.3), 0.36, "red")


def carriages(out, spec, rng):
    """The windows of a train at night: warm compartments, somebody in most of them; its sides in lacquer with lines."""
    rgb, Canvas, noise = atlas.rgb, atlas.Canvas, atlas.noise
    c = Canvas(768, 512, (0.02, 0.02, 0.025), 0.12, 0.1)
    warm = [rgb(q) for q in ("ffca80", "ffb765", "ffe0b0", "f8b070", "ffd49a", "ffc070")]
    y, x = np.mgrid[0:256, 0:256]
    for i in range(6):
        s = (slice((i // 3) * 256, (i // 3) * 256 + 256), slice((i % 3) * 256, (i % 3) * 256 + 256))
        X, Y, w = (i % 3) * 256, (i // 3) * 256, warm[i]
        g = np.exp(-(((x - 128) / 150.0) ** 2 + ((y - 40) / 170.0) ** 2))
        c.a[s] = w * (0.30 + 0.75 * g)[..., None]
        c.e[s] = 0.30 + 0.62 * g
        c.rect(X, Y + 196, 256, 60, col=w * 0.30, emis=0.22)
        for q in (0, 1):                                     # high-backed seats, a small table between them
            c.rect(X + (14 if q == 0 else 190), Y + 100, 52, 130, col=rgb(spec["accent"]) * 0.7, emis=0.20)
        c.rect(X + 96, Y + 176, 64, 7, col=w * 0.35, emis=0.3), c.rect(X + 124, Y + 183, 8, 60, col=w * 0.25, emis=0.2)
        c.disc(X + 128, Y + 158, 13, col=(1.0, 0.92, 0.70), emis=1.0)             # the lamp on it
        c.rect(X + 125, Y + 166, 6, 12, col=w * 0.3)
        for q, px in ((rng.random(), 46), (rng.random(), 206)):                    # who travels
            if q < 0.62:
                tone = (0.05, 0.035, 0.03)
                c.disc(X + px, Y + 104, 17, col=tone)
                c.rect(X + px - 24, Y + 122, 48, 90, col=tone)
                c.e[Y + 84:Y + 212, X + px - 24:X + px + 24] *= (c.a[Y + 84:Y + 212, X + px - 24:X + px + 24].sum(-1) > 0.2)
        if i % 3 == 1:                                       # a drawn curtain
            f = 0.6 + 0.4 * np.sin(x[:, :58] / 4.0)
            c.a[Y:Y + 256, X:X + 58] = rgb("8a2f2c") * f[..., None]
            c.e[Y:Y + 256, X:X + 58] = 0.30 * f
        c.rect(X, Y + 44, 256, 5, col=(0.05, 0.05, 0.05), dz=3, emis=0.0)
        c.frame(X, Y, 256, 256, 6, col=(0.05, 0.05, 0.05), dz=4, emis=0.0)
    out["solar"] = c
    base = rgb(spec["accent"])
    c = Canvas(768, 768, base, 0.16, 0.25)
    n = noise(rng, 768, 768, 160, 4)
    c.a *= (0.82 + 0.36 * n)[..., None]
    for y in range(0, 768, 64):
        c.rect(0, y + 10, 768, 3, col=rgb("c9a45a"), metal=0.9, rough=0.3)
        c.rect(0, y + 16, 768, 1, col=rgb("c9a45a"), metal=0.9, rough=0.3)
    for x in range(0, 768, 96):
        c.rect(x, 0, 2, 768, mul=0.6, dz=-2)
    out["accent"] = c


# ---- the trawler ------------------------------------------------------------------------------------------------------
TRAWL = 1500.0


def trawler(c):
    """A trawler of the clouds: a stubby ship with a gantry over its stern, two warps, and behind it a net eight hundred
    metres long, its mouth held open by a hoop of floats with lamps on them.  +Z is ahead; the net fills the stern half."""
    g = c.rng
    c.frame = (np.array([0.0, 0.0, -430.0]), TRAWL)
    with c.at(move(0, 0, 120)):
        c.loft([(-95, slab(86, 62, 12)), (-30, slab(96, 74, 14)), (70, slab(92, 78, 16)), (120, slab(66, 70, 18)), (152, slab(22, 34, 8))], ["plate", "plate", "accent", "plate", "plate", "plate", "deck", "plate"], caps=("dark", "plate"))
        c.greeble((-30, 38, -80), (0, 0, 130), (60, 0, 0), 90, 13, pipes=8)
        c.box((0, 52, 78), (52, 26, 40), {"z": "deck", "x": "deck", "+y": "plate"}, bevel=4)     # the wheelhouse
        c.box((0, 72, 84), (38, 14, 26), {"z": "solar", "x": "deck", "+y": "plate", "": "deck"}, bevel=2.5)
        c.struts([(0, 79, 80)], [(0, 118, 74)], 1.4), c.lamp((0, 120, 74), 5, "white")
        c.dish((10, 86, 74), (0.4, 0.6, 0.6), 9)
        for s in (-1, 1):
            c.truss((s * 38, 30, -88), (s * 26, 96, -118), 9)                                       # the gantry
            c.tube((s * 52, -8, -92), (s * 52, -8, 20), 16, "dark", 20, caps="truss")
            parts.bell(c, s * 52, -8, -92, 17, 22, 24)
            with c.at(move(s * 24, 44, -44), turn("y", 90)):                                         # winches
                c.lathe([(-15, 5), (-15, 15), (-12, 15), (-12, 10), (12, 10), (12, 15), (15, 15), (15, 5)], 24, ["dark", "hazard", "truss", "pipe", "truss", "hazard", "dark"])
            for z in (-60, 0, 60):
                c.lamp((s * 50, 26, z), 4, "amber")
            c.lamp((s * 49, 6, 100), 6, "green" if s > 0 else "red")
            for k in range(3):                                                                      # floodlights aft
                c.box((s * (10 + 9 * k), 101, -120), (7, 6, 4), {"-z": "light", "": "dark"}, fit=0)
            c.dish((s * 40, 44, 40), (s, 0.7, 0.2), 8)
        c.truss((-28, 97, -118), (28, 97, -118), 9)
        c.box((0, 14, -96), (54, 26, 6), {"-z": "dock", "": "hazard"}, fit=0)
        c.cap(slab(86, 62, 12)[::-1], -95.4, "dark", -1)
    # the net: a funnel that closes to a long bag, drawn as two families of slanting threads
    zs = lambda f: -190 - 930 * f
    r = lambda f: 235 * (1 - f) ** 0.62 * (1 - 0.25 * f) + 34 + 16 * np.sin(np.pi * np.clip((f - 0.72) / 0.28, 0, 1)) - 44 * np.clip((f - 0.90) / 0.10, 0, 1)
    m, n = 44, 36
    f = np.linspace(0, 1, m + 1)
    for sg in (-1, 1):
        a = 2 * np.pi * (np.arange(n)[:, None] / n + sg * f[None] * 1.35)
        q = np.stack([r(f) * np.cos(a), r(f) * np.sin(a), np.broadcast_to(zs(f), a.shape)], -1)
        c.struts(q[:, :-1].reshape(-1, 3), q[:, 1:].reshape(-1, 3), np.broadcast_to(np.interp(f[:-1], [0, 1], [0.95, 0.75]), (n, m)).ravel(), "accent")
    for k in (0.0, 0.16, 0.34, 0.54, 0.76):                  # hoops that keep it open, floats on them
        with c.at(move(0, 0, zs(k))):
            hoop(c, r(k) + 2, 5, 4, "truss", 72)
            for i, w in enumerate(parts.around(18 if k == 0 else 9)):
                p = np.array([np.cos(np.radians(w)), np.sin(np.radians(w)), 0]) * (r(k) + 7)
                c.ball(p, 6.5 if k == 0 else 4.5, "hazard", 12)
                c.lamp(p * (1 + 8 / (r(k) + 7)), 5.5 if k == 0 else 4, "amber" if i % 3 else "white")
    c.lamp((0, 0, zs(1.0) - 6), 14, "red")
    for w in parts.around(6, 30):                            # the warps: from the gantry to the hoop
        p = np.array([np.cos(np.radians(w)) * 237, np.sin(np.radians(w)) * 237, zs(0)])
        a = np.array([18.0 * np.sign(np.cos(np.radians(w))), 98.0, 0.0])
        t = np.linspace(0, 1, 13)[:, None]
        q = a + (p - a) * t + np.array([0, -26.0, 0]) * (4 * t * (1 - t))
        c.struts(q[:-1], q[1:], 0.9, "pipe")
    ps = np.linspace(0.62, 0.985, 24)                        # what is in the bag: light, in a skin of its own
    c.lathe([(zs(k), max(r(k) * 0.90 * np.sin(np.pi * np.clip((k - 0.60) / 0.40, 0, 1)) ** 0.45, 0.05)) for k in ps[::-1]], 40, "glow", smooth=True)


# ---- the parachute ----------------------------------------------------------------------------------------------------
def canopy(c):
    """A load under its parachute: twenty-four gores with a vent, the lines, a round pod with its shield below.  +Y is
    up; ninety metres from vent to shield."""
    g = c.rng
    c.frame = (np.array([0.0, -15.0, 0.0]), 90.0)
    n, k = 24, 6
    a = np.linspace(0, 2 * np.pi, n * k + 1)
    f = np.linspace(0.07, 1, 20)
    puff = np.abs(np.sin(a * n / 2)) ** 0.7
    rows = []
    for q in f:
        t = q * np.pi * 0.54
        R = 27.0 * np.sin(t) ** 0.95
        rows.append(np.stack([np.cos(a) * (R + 1.5 * q * (puff - 0.5)), 24.0 * np.cos(t) + 0.9 * puff * q, np.sin(a) * (R + 1.5 * q * (puff - 0.5))], 1))
    P = np.array(rows)
    x, y, w, h = c.window("can")
    U, V = np.meshgrid((a / (2 * np.pi) * n) % 1.0 * 0 + a / (2 * np.pi), f)
    T = np.stack([x + 6 + U * (w - 12), y + 6 + V * (h - 12)], -1)
    du, dv = np.gradient(P, axis=1), np.gradient(P, axis=0)
    du[:, 0] = du[:, -1] = 0.5 * (P[:, 1] - P[:, -2])
    N = np.cross(du, dv)
    N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-9)
    if N[10, 0] @ P[10, 0] < 0:
        N = -N
    c.grid(P, T, N), c.grid((P * 0.996)[:, ::-1], T[:, ::-1], -N[:, ::-1])
    hem = P[-1][:: k][:-1]
    knot = np.array([0.0, -34.0, 0.0])
    c.struts(hem, np.repeat([knot], n, 0), 0.085, "pipe")
    for i in range(n):
        j = P[:, i * k] * 1.003
        c.struts(j[:-1:2], j[2::2] if len(j[2::2]) == len(j[:-1:2]) else j[1::2], 0.10, "truss")
    with c.at(move(0, -46, 0)):
        for w0 in parts.around(4, 45):
            p = np.array([np.cos(np.radians(w0)) * 3.6, 4.0, np.sin(np.radians(w0)) * 3.6])
            c.struts([p], [knot - (0, -46, 0)], 0.14, "pipe")
        with c.at(UP):
            c.lathe([(-9.6, 0.1), (-8.9, 4.2), (-7.4, 6.3), (-6.6, 6.5), (-1.0, 5.4), (3.2, 4.4), (4.6, 2.6), (4.8, 0.1)], 40, ["dark", "dark", "hazard", "plate", "accent", "plate", "dark"])
            hoop(c, 5.7, 0.8, 0.5, "truss", 40, z=-1.6)
        for w0 in parts.around(6):
            with c.at(turn("y", w0)):
                c.box((5.55, -3.4, 0), (0.7, 3.0, 2.6), {"x": "solar", "": "accent"}, bevel=0.0, fit=int(g.integers(6)))
                c.lamp((5.8, 0.4, 0), 0.8, "red" if int(w0) % 120 == 0 else "white")


def silk(out, spec, rng):
    """The parachute's cloth in place of the cans: white, its seams and the ripstop's raster; the scene dyes it."""
    c = atlas.Canvas(768, 768, (0.86, 0.86, 0.86), 0.75, 0.0)
    n = atlas.noise(rng, 768, 768, 120, 5)
    c.a *= (0.80 + 0.32 * n)[..., None]
    for x in range(0, 768, 32):
        c.rect(x, 0, 3, 768, mul=0.55, dz=3)
    for y in range(0, 768, 64):
        c.rect(0, y, 768, 2, mul=0.72, dz=2)
    out["can"] = c
    interiors_ = dict(out)
    carriages(interiors_, spec, rng)
    out["solar"] = interiors_["solar"]


# ---- people at work ---------------------------------------------------------------------------------------------------
def suited(c, arms, legs, head=0.0, tool=0):
    """Someone in a suit for the outside: two metres tall in it, looking along +Z, the hips at the origin.  arms and legs:
    for each side the two joints and the end."""
    W = lambda secs, cloth, n=14: rooms.wrap(c, secs, cloth, n)
    with c.at(turn("x", -90), turn("z", 180)):               # wrap() stands along z, looking along -y
        W([(-0.10, 0.16, 0.13), (0.0, 0.24, 0.19), (0.16, 0.25, 0.20), (0.36, 0.29, 0.22), (0.52, 0.27, 0.20), (0.60, 0.17, 0.15)], 0)
        W([(0.06, 0.262, 0.212), (0.09, 0.275, 0.222), (0.12, 0.262, 0.212)], 2)
    with c.at(move(0, 0.80, 0.02), turn("y", head)):
        c.ball((0, 0, 0), 0.205, "plate", 24)
        a, b = np.meshgrid(np.linspace(-1.15, 1.15, 15), np.linspace(-0.62, 0.72, 11))
        P = np.stack([np.sin(a) * np.cos(b), np.sin(b), np.cos(a) * np.cos(b)], -1)
        patch(c, P * 0.222, "glow", 1.0, 1.0)
        for s in (-1, 1):
            c.lamp((s * 0.20, 0.10, 0.10), 0.06, "white")
    c.box((0, 0.36, -0.32), (0.50, 0.66, 0.24), "plate", bevel=0.05)
    c.box((0, 0.70, -0.32), (0.40, 0.05, 0.18), "accent", bevel=0.01)
    c.greeble((-0.2, 0.08, -0.44), (0, 0.5, 0), (0.4, 0, 0), 10, 0.05)
    for s in (-1, 1):
        c.box((s * 0.31, 0.12, -0.26), (0.08, 0.10, 0.44), "truss", bevel=0.01)
        c.lamp((s * 0.27, 0.62, -0.38), 0.05, "red" if s < 0 else "green")
    c.box((0, 0.30, 0.235), (0.26, 0.18, 0.08), "accent", bevel=0.02), c.lamp((0.06, 0.32, 0.285), 0.035, "green"), c.lamp((-0.02, 0.32, 0.285), 0.035, "amber")
    for s, (e, w) in zip((-1, 1), arms):
        p = np.array([s * 0.30, 0.46, 0.0])
        e, w = np.array(e, float), np.array(w, float)
        rooms.limbs(c, [p, e, w], (0.115, 0.098, 0.080), 0)
        d = (w - e) / np.linalg.norm(w - e)
        rooms.limbs(c, [w, w + 0.13 * d], (0.072, 0.060), 3)
        rooms.limbs(c, [w - 0.02 * d, w + 0.02 * d], (0.092, 0.092), 2)
        if s > 0 and tool:                                   # a wrench, or a lamp on a handle
            q = w + 0.15 * d
            if tool == 1:
                c.struts([q - (0, 0.10, 0)], [q + (0, 0.24, 0)], 0.018), c.ball(q + (0, 0.27, 0), 0.05, "truss", 10)
            else:
                c.box(q + (0, 0.06, 0.04), (0.10, 0.12, 0.16), "hazard", bevel=0.01), c.lamp(q + (0, 0.06, 0.13), 0.09, "white")
    for s, (k, f) in zip((-1, 1), legs):
        p, k, f = np.array([s * 0.13, -0.06, 0.0]), np.array(k, float), np.array(f, float)
        rooms.limbs(c, [p, k, f], (0.145, 0.118, 0.095), 0)
        d = np.array([0.0, -0.25, 1.0]) if abs(f[1] - k[1]) > 0.2 else np.array([0.0, 0.8, -0.5])
        rooms.limbs(c, [f + (0, -0.02, -0.03), f + 0.17 * d / np.linalg.norm(d)], (0.088, 0.075), 3)
    # the line's end: a coil at the belt
    t = np.linspace(0, 1, 40)
    q = np.stack([-0.30 - 0.9 * t ** 1.4, 0.02 + 0.10 * np.sin(9 * t) - 0.35 * t, -0.10 - 0.25 * t + 0.10 * np.cos(9 * t)], 1)
    c.struts(q[:-1], q[1:], 0.012, "accent")


POSES = [
    (([(-0.55, 0.62, 0.20), (-0.60, 0.80, 0.48)], [(0.52, 0.40, 0.28), (0.40, 0.48, 0.60)]), ([(-0.18, -0.46, 0.16), (-0.22, -0.88, -0.02)], [(0.20, -0.44, 0.22), (0.16, -0.80, -0.06)]), 10, 1),
    (([(-0.50, 0.20, 0.10), (-0.42, 0.10, 0.42)], [(0.56, 0.62, 0.12), (0.72, 0.92, 0.26)]), ([(-0.16, -0.42, 0.26), (-0.20, -0.62, -0.12)], [(0.18, -0.48, 0.10), (0.24, -0.90, -0.06)]), -20, 0),
    (([(-0.46, 0.30, 0.26), (-0.22, 0.34, 0.54)], [(0.46, 0.30, 0.26), (0.22, 0.36, 0.54)]), ([(-0.18, -0.38, 0.30), (-0.20, -0.72, 0.10)], [(0.18, -0.38, 0.30), (0.20, -0.72, 0.10)]), 0, 2),
    (([(-0.62, 0.52, 0.0), (-0.92, 0.60, 0.10)], [(0.62, 0.50, 0.0), (0.92, 0.44, 0.14)]), ([(-0.22, -0.46, 0.06), (-0.34, -0.86, -0.10)], [(0.22, -0.46, 0.10), (0.30, -0.84, -0.14)]), 25, 0),
    (([(-0.52, 0.34, 0.22), (-0.50, 0.30, 0.54)], [(0.50, 0.66, 0.18), (0.42, 0.98, 0.34)]), ([(-0.14, -0.50, 0.02), (-0.14, -0.94, -0.04)], [(0.14, -0.50, 0.04), (0.16, -0.94, -0.02)]), -8, 1),
    (([(-0.44, 0.16, 0.18), (-0.30, 0.00, 0.40)], [(0.48, 0.22, 0.24), (0.44, 0.30, 0.56)]), ([(-0.20, -0.30, 0.34), (-0.22, -0.66, 0.24)], [(0.20, -0.32, 0.32), (0.22, -0.70, 0.18)]), 12, 2),
    (([(-0.60, 0.40, 0.14), (-0.74, 0.62, 0.36)], [(0.50, 0.18, 0.06), (0.46, -0.08, 0.20)]), ([(-0.18, -0.44, 0.20), (-0.18, -0.70, -0.16)], [(0.18, -0.50, 0.04), (0.20, -0.92, -0.12)]), -30, 0),
    (([(-0.40, 0.60, 0.30), (-0.16, 0.76, 0.52)], [(0.46, 0.56, 0.28), (0.26, 0.72, 0.52)]), ([(-0.18, -0.44, 0.18), (-0.18, -0.86, 0.04)], [(0.18, -0.44, 0.18), (0.18, -0.86, 0.04)]), 0, 0),
]


def crew(c):
    """Eight people in suits, each about something else.  In the cells of a kit (kits.py), +Y up, two metres to a
    person."""
    kits.kit(c, 2, 3.0, [lambda c, p=p: suited(c, *p) for p in POSES])


def suits(out, spec, rng):
    """Cloth for the suits (white, scuffed, with lines), a gilded visor."""
    rooms.cloths(out, dict(spec, clothes=("e6e4de", "d9d2c4", spec["accent"], "5a5f66", "c8cdd2", "b0582e", "c99a7a", "7a5240", "2a2c30")), rng)
    g = atlas.Canvas(384, 384, atlas.rgb("e8a83c"), 0.05, 1.0)
    out["glow"] = g


def worksite(c):
    """Where they work: the end of a station's girder with a wing of cells half unrolled, a lift arm, a hut with its
    hatch open, boxes, floodlights.  Sixty metres; +Y up."""
    g = c.rng
    c.frame = (np.zeros(3), 60.0)
    c.cell = 1.2
    c.truss((0, 0, -60), (0, 0, 22), 4.4, r=0.16, bays=20)
    c.truss((-34, 0, 14), (34, 0, 14), 3.0, r=0.12, bays=22)
    for s in (-1, 1):                                        # the wing: finished panes, then bare rails
        for i in range(7):
            x = s * (5.0 + 4.3 * i)
            for j in range(4):
                if (i * 1.0 + 0.4 * j) < (6.4 if s < 0 else 3.4):
                    c.box((x, 1.9, 18.4 + 5.0 * j), (4.1, 0.10, 4.8), {"+y": "solar", "-y": "rad", "": "truss"})
            c.struts([(x - 2.1, 1.7, 16)], [(x - 2.1, 1.7, 36.4)], 0.07)
        c.struts([(s * 2.8, 1.7, 16.0)], [(s * 33.0, 1.7, 16.0)], 0.10), c.struts([(s * 2.8, 1.7, 36.4)], [(s * 33.0, 1.7, 36.4)], 0.10)
        c.lamp((s * 33.4, 1.9, 36.4), 0.5, "red" if s < 0 else "green")
    with c.at(move(0, 4.6, -7)):                             # the hut: a lock, a window, light inside
        with c.at(turn("z", 0)):
            c.lathe([(-6.0, 0.1), (-6.0, 2.4), (-5.4, 3.0), (5.4, 3.0), (6.0, 2.4), (6.0, 1.45)], 48, ["dark", "accent", "plate", "accent", "dark"])
        hoop(c, 3.12, 0.4, 0.3, "truss", 48, z=-2.2), hoop(c, 3.12, 0.4, 0.3, "truss", 48, z=2.2)
        c.lathe([(6.0, 1.45), (2.0, 1.45)], 32, "deck")      # the lock's inside
        c.cap(ngon(32, 1.45), 2.0, "light", 1, fit=1)
        with c.at(move(1.5, 0, 6.05), turn("y", 112)):
            c.lathe([(0, 0.05), (0, 1.5), (0.18, 1.5), (0.18, 0.05)], 32, ["dark", "hazard", "plate"])
        for s in (-1, 1):
            c.box((s * 2.95, 0.4, 0), (0.24, 1.1, 2.6), {"x": "light", "": "truss"}, fit=1)
        c.struts([(1.2, -2.7, -4), (-1.2, -2.7, -4), (1.2, -2.7, 4), (-1.2, -2.7, 4)], [(2, -4.4, -4), (-2, -4.4, -4), (2, -4.4, 4), (-2, -4.4, 4)], 0.12)
        c.dish((0, 4.0, -3), (0.3, 1, 0.2), 1.3), c.lamp((0, 3.3, 4.4), 0.4, "amber")
    q = [np.array(p, float) for p in ((-2.2, 2.2, 8), (-7.5, 11.5, 10), (-2.0, 17.5, 17), (4.5, 13.0, 23))]      # the arm
    for a, b, r in zip(q[:-1], q[1:], (0.46, 0.38, 0.30)):
        c.tube(a, b, r, "plate", 16), c.ball(a, r * 1.6, "accent", 16)
    c.ball(q[-1], 0.5, "hazard", 16)
    c.box(q[-1] - (0, 1.0, 0), (1.6, 0.14, 1.3), "hazard"), c.struts([q[-1]], [q[-1] - (0, 1.0, 0)], 0.10)
    with c.at(move(*(q[-1] + (0, -3.2, 1.2))), turn("x", -24), turn("z", 8)):     # a pane on its way
        c.box((0, 0, 0), (4.1, 0.10, 4.8), {"+y": "solar", "-y": "rad", "": "truss"})
        c.struts([(-2, 0.05, -2), (2, 0.05, -2)], [(0, 2.0, -1.4), (0, 2.0, -1.4)], 0.03)
    for i in range(9):                                       # boxes and spools on the girder
        z = -34 + 3.4 * i + g.uniform(-.5, .5)
        if g.random() < 0.75:
            c.box((g.uniform(-1.2, 1.2), 2.2 + 0.55, z), (1.4, 1.1, 1.7), str(g.choice(["accent", "hazard", "plate"])), bevel=0.08)
        else:
            with c.at(move(0, 3.1, z), turn("y", 90)):
                c.lathe([(-0.7, 0.2), (-0.7, 1.0), (-0.6, 1.0), (-0.6, 0.6), (0.6, 0.6), (0.6, 1.0), (0.7, 1.0), (0.7, 0.2)], 24, ["dark", "truss", "truss", "pipe", "truss", "truss", "dark"])
    for x, z in ((-6, 15), (7, 15), (-20, 15), (21, 15), (0, -28)):    # floodlights on stems
        c.struts([(x, 1.5, z)], [(x, 5.6, z)], 0.07)
        with c.at(move(x, 5.8, z), turn("x", 28 if z > 0 else -20)):
            c.box((0, 0, 0), (1.5, 0.9, 0.5), {"+z": "light", "": "dark"}, fit=0)
    for z in np.arange(-56, 14, 7.0):
        c.lamp((2.4, 2.4, z), 0.22, "amber" if int(z) % 2 else "white")


# ---- gardens under glass ----------------------------------------------------------------------------------------------
GLOBE = 10.0                                                  # radius of a garden's glass, metres


def ground(c, f, reg, n=26, r=0.93):
    """The soil in a globe: a height field f(x, z) (shares of the radius) out to the glass, a bowl of rock under it."""
    a, q = np.linspace(0, 2 * np.pi, 49), np.linspace(0, 1, n) ** 0.8
    X, Z = q[:, None] * np.cos(a) * r, q[:, None] * np.sin(a) * r
    Y = f(X, Z)
    k = np.sqrt(np.maximum(r * r - np.minimum(Y, 0.6) ** 2, 0.05)) / r         # the rim follows the glass
    P = np.stack([X * k, Y, Z * k], -1) * GLOBE
    patch(c, P, reg, 3.0, 2.0)
    b = np.linspace(0, 1, 9)[:, None]
    rim = P[-1]
    low = np.stack([rim[:, 0] * np.cos(b * 1.45), rim[:, 1] - (0.52 * GLOBE + rim[:, 1] * 0.1) * np.sin(b * 1.57) ** 0.9 * (1 + 0.10 * np.sin(5 * a + 3 * b)), rim[:, 2] * np.cos(b * 1.45)], -1)
    patch(c, low, "dark", 5.0, 1.0)
    return lambda x, z: np.array([x * GLOBE, f(np.array(x), np.array(z)) * GLOBE, z * GLOBE], float)


def glass(c):
    """The globe itself: ribs in a net, a foot with its lamps and thrusters, and the pane -- its inside only (the scene
    puts the sky on it)."""
    R = GLOBE
    a, b = np.linspace(0, 2 * np.pi, 61), np.linspace(-np.pi / 2 + 1e-3, np.pi / 2 - 1e-3, 31)
    A, B = np.meshgrid(a, b)
    P = np.stack([np.cos(B) * np.cos(A), np.sin(B), np.cos(B) * np.sin(A)], -1)
    x, y, w, h = c.window("glow")
    c.grid(P * R, np.stack([x + 20 + (A / 6.2832) * (w - 40), y + 20 + (B / np.pi + 0.5) * (h - 40)], -1), -P)
    t = np.linspace(0, 2 * np.pi, 49)
    for w0 in parts.around(3):                               # great circles standing, two lying
        q = np.stack([np.cos(t) * np.cos(np.radians(w0)), np.sin(t), np.cos(t) * np.sin(np.radians(w0))], 1) * R * 1.008
        c.struts(q[:-1], q[1:], 0.075, "accent")
    for v in (0.52, -0.05):
        q = np.stack([np.cos(t) * np.sqrt(1 - v * v), 0 * t + v, np.sin(t) * np.sqrt(1 - v * v)], 1) * R * 1.008
        c.struts(q[:-1], q[1:], 0.075, "accent")
    with c.at(UP):
        c.lathe([(-R * 1.10, 0.1), (-R * 1.10, 2.6), (-R * 1.02, 4.2), (-R * 0.86, 5.35), (-R * 0.80, 5.9)], 48, ["dark", "plate", "accent", "plate"])
        c.lathe([(R * 0.985, 1.4), (R * 1.03, 1.3), (R * 1.07, 0.1)], 32, "accent")
    c.lamp((0, R * 1.10, 0), 0.55, "white")
    for i, w0 in enumerate(parts.around(8)):
        p = np.array([np.cos(np.radians(w0)) * 4.7, -R * 0.98, np.sin(np.radians(w0)) * 4.7])
        c.lamp(p, 0.42, "amber" if i % 2 else "blue")


def firs(c, at, n, k, reg="rock", spread=0.75):
    """Conifers: stacked skirts of needles on thin stems."""
    g = c.rng
    for _ in range(n):
        a, r = g.uniform(0, 2 * np.pi), spread * np.sqrt(g.random())
        p = at(r * np.cos(a), r * np.sin(a))
        h = k * g.uniform(0.6, 1.25)
        c.struts([p], [p + (0, h * 0.4, 0)], 0.05 * h, "dark")
        with c.at(move(*p), UP):
            for i in range(4):
                z = h * (0.18 + 0.20 * i)
                c.lathe([(z, h * (0.30 - 0.062 * i)), (z + 0.34 * h, 0.01)], 9, reg)


def broad(c, p, k):
    """A leafy tree."""
    g = c.rng
    top = p + np.array([g.uniform(-.15, .15), 0.62, g.uniform(-.15, .15)]) * k
    c.tube(p, top, 0.06 * k, "dark", 7, r1=0.035 * k)
    for _ in range(6):
        interiors.leaves(c, top + np.array([g.uniform(-.34, .34), g.uniform(-.05, .42), g.uniform(-.34, .34)]) * k, 0.26 * k, 46, 0.075 * k)


def house(c, p, w, l, h, yaw, reg="plate", roof="accent"):
    """A small house: walls, a gable roof, lit windows, a door."""
    with c.at(move(*p), turn("y", yaw)):
        c.box((0, h * 0.42, 0), (w, h * 1.05, l), reg)
        for s in (-1, 1):
            a, b = (s * (w / 2 + 0.16), h * 0.90, l / 2 + 0.16), (s * (w / 2 + 0.16), h * 0.90, -l / 2 - 0.16)
            t0, t1 = (0, h * 1.55, l / 2 + 0.16), (0, h * 1.55, -l / 2 - 0.16)
            c.face(*((a, b, t1, t0) if s > 0 else (b, a, t0, t1)), roof)
            c.quads([[(-w / 2, h * 0.94, s * l / 2), (w / 2, h * 0.94, s * l / 2), (0, h * 1.50, s * l / 2), (0, h * 1.50, s * l / 2)][:: s]], [np.repeat(c.spot(reg, 30, 30)[0] + 9.0, 4, 0)])
            for z in (-0.25, 0.25):
                c.box((s * (w / 2 + 0.02), h * 0.55, z * l), (0.05, h * 0.34, l * 0.20), {"x": "light", "": "accent"}, fit=1)
        c.box((0, h * 0.34, l / 2 + 0.02), (w * 0.26, h * 0.66, 0.05), {"z": "light", "": "accent"}, fit=1)


def terraria(c):
    """Eight gardens, each under a glass of its own twenty metres across: a wood with a hut, a lake with a boat, a
    desert, a village in the snow, terraces with a pagoda, a meadow with a windmill, a reef, an orchard."""
    g = c.rng
    wave = lambda x, z, k, p: np.sin(k * x + p) * np.cos(k * 0.8 * z + 1.7 * p)

    def wood(c):
        at = ground(c, lambda x, z: -0.22 + 0.10 * wave(x, z, 3.1, 0.5) + 0.05 * wave(x, z, 7, 1), "rock")
        firs(c, at, 46, 2.7), glass(c)
        house(c, at(0.12, 0.20), 1.8, 2.4, 1.5, 30)
        c.lamp(at(-0.12, 0.30) + (0, 0.4, 0), 0.35, "amber")

    def lake(c):
        at = ground(c, lambda x, z: -0.20 + 0.30 * np.clip(np.hypot(x - 0.1, z) - 0.52, 0, 1) - 0.16 * (np.hypot(x - 0.1, z) < 0.55) * (1 - np.hypot(x - 0.1, z) / 0.55) + 0.03 * wave(x, z, 6, 2), "rock")
        with c.at(move(0.8, -2.15, 0), UP):
            c.lathe([(-0.02, 5.6), (0.0, 0.05)], 40, "solar")
        for a in np.linspace(0, 2 * np.pi, 9)[:-1]:
            broad(c, at(0.1 + 0.72 * np.cos(a + 0.2), 0.72 * np.sin(a + 0.2)), g.uniform(2.2, 3.2))
        with c.at(move(1.6, -2.1, 1.2), turn("y", 40)):       # the boat, somebody's lantern in it
            c.loft([(-1.0, slab(0.3, 0.3, 0.05) + (0, 0.15)), (0, slab(0.8, 0.4, 0.1) + (0, 0.1)), (1.0, slab(0.2, 0.3, 0.05) + (0, 0.2))], "accent")
            c.lamp((0, 0.75, -0.7), 0.24, "warm"), c.struts([(0, 0.1, -0.7)], [(0, 0.7, -0.7)], 0.025)
        house(c, at(-0.62, 0.22), 1.7, 2.2, 1.4, 100), glass(c)

    def desert(c):
        at = ground(c, lambda x, z: -0.28 + 0.13 * np.abs(np.sin(2.6 * x + 1.2 * z + 0.6 * np.sin(3 * z))) + 0.02 * wave(x, z, 9, 0), "pipe")
        for _ in range(9):
            p = at(g.uniform(-.55, .55), g.uniform(-.55, .55))
            h = g.uniform(1.4, 2.8)
            c.tube(p - (0, .2, 0), p + (0, h, 0), 0.24, "name", 10, r1=0.20), c.ball(p + (0, h, 0), 0.21, "name", 10)
            for s in (-1, 1):
                q = p + (s * 0.7, h * g.uniform(0.35, 0.6), 0)
                c.tube(p + (0, q[1] - p[1] - 0.1, 0), q, 0.14, "name", 8), c.tube(q, q + (0, h * 0.35, 0), 0.14, "name", 8), c.ball(q + (0, h * 0.35, 0), 0.14, "name", 8)
        for r_, q in ((1.6, (0.35, -0.38)), (1.1, (-0.45, 0.30)), (0.8, (-0.30, 0.42))):
            with c.at(move(*at(*q))):
                kits.stone(c, r_, 2, squash=(1, 0.8, 1))
        with c.at(move(*(at(0.05, 0.35))), turn("y", 20)):    # a tent with a lamp in it
            for i in range(6):
                a0, a1 = np.radians(60 * i), np.radians(60 * i + 60)
                c.quads([[(1.3 * np.cos(a1), 0, 1.3 * np.sin(a1)), (1.3 * np.cos(a0), 0, 1.3 * np.sin(a0)), (0, 1.7, 0), (0, 1.7, 0)]], [np.repeat(c.spot("light", 4, 4)[0] * 0 + np.array([[2688 + 192, 2560 + 60]]), 4, 0)])
        glass(c)

    def snow(c):
        at = ground(c, lambda x, z: -0.24 + 0.26 * np.exp(-((x + 0.25) ** 2 + (z + 0.35) ** 2) / 0.09) + 0.05 * wave(x, z, 4, 1), "rad")
        for q, y in (((0.30, 0.25), 20), ((0.10, 0.45), -30), ((0.45, -0.10), 80), ((-0.15, 0.20), 50), ((0.05, 0.02), -70)):
            house(c, at(*q), 1.4, 1.8, 1.15, y, "plate", "rad")
        firs(c, at, 18, 2.0, "dark"), glass(c)
        with c.at(move(*at(-0.42, 0.40))):                    # a chapel, its light on
            c.box((0, 0.9, 0), (1.0, 1.9, 1.0), "plate"), c.lamp((0, 1.5, 0.55), 0.3, "warm")
            with c.at(UP):
                c.lathe([(1.8, 0.85), (3.6, 0.02)], 4, "accent")

    def pagoda(c):
        steps = lambda v: np.floor(v * 6) / 6 + np.clip((v * 6 - np.floor(v * 6) - 0.8) * 5, 0, 1) / 6
        at = ground(c, lambda x, z: -0.38 + 0.42 * steps(np.clip(1 - np.hypot(x, z) * 1.12, 0, 1)), "rock", 40)
        with c.at(move(0, -0.2, 0), UP):
            for i in range(5):
                w = 1.55 - 0.24 * i
                z = 1.25 * i
                c.lathe([(z, w * 0.72), (z + 0.85, w * 0.70)], 8, "accent"), c.lathe([(z + 0.80, w * 1.30), (z + 0.94, w * 1.22), (z + 1.30, w * 0.58)], 8, ["dark", "can"])
                for a in parts.around(8, 22.5):
                    c.lamp((w * 1.25 * np.cos(np.radians(a)), w * 1.25 * np.sin(np.radians(a)), z + 0.72), 0.15, "warm")
            c.lathe([(6.1, 0.12), (7.3, 0.02)], 8, "truss")
        for _ in range(12):
            a, r = g.uniform(0, 6.28), g.uniform(0.45, 0.75)
            broad(c, at(r * np.cos(a), r * np.sin(a)), g.uniform(1.2, 2.0))
        glass(c)

    def mill(c):
        at = ground(c, lambda x, z: -0.26 + 0.12 * np.exp(-(x ** 2 + z ** 2) / 0.12) + 0.04 * wave(x, z, 5, 3), "rock")
        with c.at(move(*at(0, 0))):
            with c.at(UP):
                c.lathe([(0, 1.35), (3.6, 0.85)], 8, "plate"), c.lathe([(3.6, 1.0), (4.7, 0.05)], 8, "accent")
            with c.at(move(0, 3.7, 0.95), turn("z", 20)):
                for a in parts.around(4):
                    with c.at(turn("z", a)):
                        c.struts([(0, 0, 0.1)], [(3.1, 0, 0.1)], 0.05)
                        c.box((1.9, 0.34, 0.1), (2.3, 0.62, 0.04), "can")
            for y in (1.0, 2.3):
                c.lamp((0, y, 1.2 - 0.1 * y), 0.26, "warm")
        for i in range(26):                                   # sheep, as far as one can tell
            p = at(g.uniform(-.65, .65), g.uniform(-.65, .65))
            if i < 14:
                c.ball(p + (0, 0.26, 0), 0.22, "rad", 8), c.ball(p + (0.18, 0.34, 0.05), 0.09, "dark", 6)
            else:
                interiors.leaves(c, p + (0, 0.1, 0), 0.35, 26, 0.11)
        for a in (0.7, 2.1, 4.0):
            broad(c, at(0.66 * np.cos(a), 0.66 * np.sin(a)), 2.6)
        glass(c)

    def reef(c):
        at = ground(c, lambda x, z: -0.42 + 0.10 * wave(x, z, 4, 0.4) + 0.14 * np.exp(-((x - 0.3) ** 2 + z ** 2) / 0.08), "pipe")
        for _ in range(34):
            x, z = g.uniform(-.7, .7), g.uniform(-.7, .7)
            if np.hypot(x, z) > 0.74:
                continue
            p, h = at(x, z), g.uniform(1.0, 3.4)
            reg = str(g.choice(["accent", "can", "name", "accent"]))
            q = [p]
            for _ in range(4):
                q.append(q[-1] + np.array([g.normal(0, .22), h / 4, g.normal(0, .22)]))
            limb(c, smooth(q, 12), np.linspace(0.20, 0.07, 12), reg, 7, 1, 2, 0.10)
            for _ in range(5):
                s = q[int(g.integers(1, 4))]
                limb(c, smooth([s, s + (g.normal(0, .35), 0.4, g.normal(0, .35)), s + (g.normal(0, .6), 0.95, g.normal(0, .6))], 8), np.linspace(0.11, 0.04, 8), reg, 6, 1, 1, 0.1)
            c.lamp(q[-1], 0.14, str(g.choice(["blue", "green", "amber"])))
        for i in range(36):                                   # fishes in a ring
            a, r, y = 0.35 * i + g.uniform(-.1, .1), g.uniform(3.2, 6.6), g.uniform(-0.6, 4.6)
            with c.at(move(r * np.cos(a), y, r * np.sin(a)), turn("y", -np.degrees(a)), size(0.34)):
                c.loft([(-1.0, slab(0.05, 0.9, 0.02)), (-0.55, slab(0.08, 0.2, 0.03)), (0.2, slab(0.30, 0.75, 0.12)), (0.9, slab(0.06, 0.12, 0.02))], "light" if i % 3 == 0 else "can")
        glass(c)

    def orchard(c):
        at = ground(c, lambda x, z: -0.24 + 0.10 * np.sin(2.0 * x + 0.5) + 0.05 * wave(x, z, 4, 2), "rock")
        for x in (-0.5, -0.25, 0.25, 0.5):
            for z in (-0.5, -0.25, 0.0, 0.25, 0.5):
                if np.hypot(x, z) < 0.68:
                    p = at(x, z)
                    broad(c, p, g.uniform(1.7, 2.2))
                    for _ in range(5):
                        c.lamp(p + (g.uniform(-.7, .7), g.uniform(1.0, 2.0), g.uniform(-.7, .7)), 0.16, "red" if x < 0 else "amber")
        house(c, at(0.0, -0.45), 2.2, 1.7, 1.5, 0), glass(c)
        for z in np.arange(-0.3, 0.65, 0.12):                 # lamps along the path
            for s in (-1, 1):
                p = at(0.07 * s, z)
                c.struts([p], [p + (0, 0.7, 0)], 0.02), c.lamp(p + (0, 0.75, 0), 0.16, "warm")
    kits.kit(c, 2, 24.0, [wood, desert, lake, snow, pagoda, reef, mill, orchard])


def clear(c, draft):
    """The gardens' shade, as if the glass were not there: every one for itself, the pane throwing none."""
    out = []
    x, y, w, h = atlas.REGIONS["glow"]
    for a, b in c.marks:
        P, N, T = (np.concatenate(q[a:b]) for q in (c.P, c.N, c.T))
        m = T.mean(1)
        pane = (m[:, 0] > x) & (m[:, 0] < x + w) & (m[:, 1] > y) & (m[:, 1] < y + h)
        one = Craft(0, 1, 1)
        one.P, one.N, one.T = [P[~pane]], [N[~pane]], [T[~pane]]
        ao = np.ones(P.shape[:2], np.float32)
        ao[~pane] = one.shade(*((24, 200, 80000) if draft else (64, 420, 500000)))
        out.append(ao)
    return np.concatenate(out)


def soils(out, spec, rng):
    """Grass and leaves, sand, snow, water, painted wood for the gardens."""
    rgb, Canvas, noise = atlas.rgb, atlas.Canvas, atlas.noise

    def ground_(w, h, col, k, dz=5, r=0.9):
        c = Canvas(w, h, rgb(col), r, 0.0)
        n, f = noise(rng, h, w, 70, 4), noise(rng, h, w, 7, 2)
        c.a = np.clip(c.a * (1 - k + 2 * k * (0.6 * n + 0.4 * f))[..., None], 0, 1)
        c.z = dz * n + 2 * f
        return c
    out["rock"] = ground_(768, 128, "5a8a38", 0.55)           # leaves and grass
    out["pipe"] = ground_(768, 384, "d8a860", 0.25)           # sand
    out["rad"] = ground_(768, 384, "e6edf4", 0.12)            # snow
    out["name"] = ground_(1536, 512, "4f8f5a", 0.35)          # cactus, weed
    out["dark"] = ground_(1536, 768, "4a3a2e", 0.40, 14)      # earth and bark
    out["plate"] = ground_(1536, 1536, "e4dccb", 0.12)        # walls
    c = Canvas(768, 512, rgb("1f6f86"), 0.06, 0.0)
    n = noise(rng, 512, 768, 26, 4)
    c.a *= (0.7 + 0.6 * n)[..., None]
    c.z = 4 * n
    out["solar"] = c
    g = Canvas(384, 384, (0.5, 0.5, 0.5), 0.05, 0.0)
    out["glow"] = g


# ---- the tree on the comet --------------------------------------------------------------------------------------------
COMETREE = 1900.0


def comet_tree(c):
    """A tree that has taken root on a comet: it drinks the ice and has nothing to weigh it down, so it grows a kilometre
    and a half.  In its forks hang houses with lights in them."""
    g = c.rng
    c.frame = (np.array([0.0, 420.0, 0.0]), COMETREE)
    first = len(c.P)
    with c.at(move(0, -60, 0)):
        ships.rock(c, 300, squash=(1.15, 0.86, 1.0), n=144, m=72, craters=14)
    ice = np.concatenate([np.asarray(q).reshape(-1, 3) for q in c.P[first:]]) + (0, 60, 0)
    far = np.linalg.norm(ice, axis=1)

    def onto(d):
        """The comet's surface in a direction from its middle."""
        d = np.asarray(d, float) / np.linalg.norm(d)
        return np.array([0, -60.0, 0]) + d * far[np.argmax(ice @ d / far)]
    tips = []

    def grow(p, d, L, r, level):
        n = 9
        line = [p]
        for _ in range(n - 1):                               # each limb bends towards the light, a little aimlessly
            d = d + g.normal(0, 0.13, 3) + np.array([0.0, 0.035, 0.0])
            d /= np.linalg.norm(d)
            line.append(line[-1] + d * L / (n - 1))
        line = smooth(line, 16 if level < 3 else 9)
        r1 = r * (0.62 if level < 5 else 0.3)
        limb(c, line, np.linspace(r, r1, len(line)), "dark", (18, 14, 11, 8, 6, 5, 4)[level], 2, max(1, int(L / (r * 9))), 0.05)
        if level >= 2 and g.random() < 0.20 and r > 5:
            houses.append((line[len(line) // 2], r))
        if level == 5:
            tips.append((line[-1], d)), tips.append((line[len(line) // 2], d))
            return
        kids = 3 if level < 2 else 2 + (g.random() < 0.45)
        w0 = g.uniform(0, 360)
        s, u = basis(d)
        for i in range(kids):
            w = np.radians(w0 + 360.0 * i / kids + g.uniform(-18, 18))
            sp = g.uniform(0.42, 0.78)
            e = d * np.cos(sp) + (s * np.cos(w) + u * np.sin(w)) * np.sin(sp)
            grow(line[-1], e, L * g.uniform(0.70, 0.84), r1 * (0.90 if i == 0 else 0.72), level + 1)
    houses = []
    grow(onto((0, 1, 0)) - (0, 40, 0), np.array([0.06, 1.0, 0.03]), 330, 46, 0)
    for i in range(13):                                      # roots over the ice
        a = 2 * np.pi * i / 13 + g.uniform(-.2, .2)
        q = [onto((0, 1, 0)) + (0, 45, 0)]
        for j, el in enumerate((66, 50, 32, 14, -4, -20, -36)):
            e = np.radians(el + g.uniform(-4, 4))
            b = a + g.normal(0, 0.09) * j
            q.append(onto((np.cos(b) * np.cos(e), np.sin(e), np.sin(b) * np.cos(e))) + g.uniform(-3, 9) * np.array([np.cos(b) * np.cos(e), np.sin(e), np.sin(b) * np.cos(e)]))
        limb(c, smooth(q, 44), np.linspace(27, 3, 44) * g.uniform(0.7, 1.1), "dark", 9, 2, 6, 0.07)
    for p, d in tips:                                        # the leaves: great blades in clumps
        interiors.leaves(c, p + d * 8, g.uniform(34, 58), 34, 11.0)
        if g.random() < 0.30:
            c.lamp(p + g.normal(0, 30, 3), g.uniform(4, 8), str(g.choice(["amber", "warm", "white", "blue"])))
    for p, r in houses:                                      # the houses: round, windows all about, a lamp under each
        q = p - np.array([0.0, r + 26, 0.0])
        c.struts([p], [q + (0, 14, 0)], 0.9, "truss")
        with c.at(move(*q), UP):
            c.lathe([(-9, 0.1), (-7, 9), (-1, 13), (7, 13), (9, 15), (17, 1.0)], 16, ["dark", "accent", "deck", "accent", "accent"])
        c.lamp(q - (0, 11, 0), 4.5, "warm")
    for _ in range(7):                                       # and some on the ice
        a = g.uniform(0, 6.28)
        p = onto((np.cos(a) * 0.62, 1.0, np.sin(a) * 0.62))
        with c.at(move(*p)):
            c.ball((0, 0, 0), 15, "deck", 20), c.lamp((0, 17, 0), 4, "amber")


def bark(out, spec, rng):
    """Bark for the dark, leaves for the rock's strip -- but the comet uses that too, so the ice is drawn by the scene."""
    rgb, Canvas, noise = atlas.rgb, atlas.Canvas, atlas.noise
    c = Canvas(1536, 768, rgb("5b4636"), 0.85, 0.0)
    n, f = noise(rng, 768, 1536, 90, 5), noise(rng, 768, 1536, 11, 3)
    y, x = np.mgrid[0:768, 0:1536]
    rib = np.abs(np.sin(x / 13.0 + 5 * n + 0.6 * np.sin(y / 40.0)))
    c.z = 13 * rib + 4 * f
    c.a *= (0.45 + 0.65 * rib * (0.6 + 0.5 * f) + 0.25 * n)[..., None]
    out["dark"] = c
    n = noise(rng, 128, 768, 10, 3)
    c = Canvas(768, 128, (0.86, 0.90, 0.92), 0.7, 0.0)
    c.a *= (0.55 + 0.65 * n)[..., None]
    c.z = n * 14
    out["rock"] = c


# ---- the engine hall --------------------------------------------------------------------------------------------------
HALL = 160.0


def engine_hall(c):
    """The heart of a great ship: a vessel a hundred and forty metres long in which its star burns, coils round it, walks
    in three storeys, pumps, pipes, and the few who mind it.  z runs along the hall, y up, the vessel's axis at y = 0."""
    g = c.rng
    c.frame = (np.zeros(3), HALL)
    c.cell = 1.6
    c.inside = None
    Z, R = 70.0, 24.0
    # the vessel: glass (the sheet's glow) between the coils
    c.lathe([(-Z, 5.6), (Z, 5.6)], 72, "glow", ppm=c.ppm * 0.4)
    for z in np.arange(-Z + 3.5, Z, 7.0):
        big = int(round((z + Z) / 7)) % 3 == 0
        w, r0, r1 = (3.4, 5.4, 9.6) if big else (2.1, 5.4, 7.8)
        c.lathe([(z - w / 2, r0), (z - w / 2, r1 - 0.5), (z - w / 2 + 0.5, r1), (z + w / 2 - 0.5, r1), (z + w / 2, r1 - 0.5), (z + w / 2, r0)], 72, ["dark", "accent", "pipe" if big else "plate", "accent", "dark"])
        hoop(c, r1 + 0.16, 0.30, 0.3, "light", 72, z=z)
        for a in parts.around(12 if big else 8, 15):
            with c.at(turn("z", a)):
                c.box((r1 + 0.3, 0, z), (0.9, 1.3, w * 0.62), "accent" if big else "truss", bevel=0.12)
        if big:                                              # its feet and its lines
            for s in (-1, 1):
                c.box((s * 6.4, -11.5, z), (2.4, 9.5, 2.6), "plate", bevel=0.3)
                c.tube((s * 8.2, 4.8, z), (s * 19.5, 13.5, z), 0.55, "pipe", 12), c.tube((s * 9.4, -1.5, z), (s * 21, -1.5, z), 0.42, "pipe", 12)
                c.struts([(s * 9.6, 0, z)], [(s * 22, 0, z)], 0.3)
    # the shell of the hall: ribs, plates between them, works on the walls
    a = np.linspace(0, 360, 17)
    for i in range(16):
        w0 = (a[i] + a[i + 1]) / 2
        with c.at(turn("z", w0)):
            half = R * np.tan(np.radians(11.25))
            c.face((R, half, -HALL / 2), (R, -half, -HALL / 2), (R, -half, HALL / 2), (R, half, HALL / 2), "plate" if i % 4 else "dark", swap=True)
            if i % 2 == 0 and not 225 < w0 < 315:
                c.greeble((R - 0.02, half * 0.9, -HALL / 2), (0, 0, HALL), (0, -1.8 * half, 0), 120, 1.7, lo=0.03, hi=0.2, pipes=6)
    for z in np.arange(-HALL / 2 + 4, HALL / 2, 10.5):
        q = np.array([(np.cos(np.radians(w)) * (R - 0.5), np.sin(np.radians(w)) * (R - 0.5), z) for w in a])
        c.struts(q[:-1], q[1:], 0.55, "accent"), c.struts(q[:-1] * (0.955, 0.955, 1), q[1:] * (0.955, 0.955, 1), 0.2)
        for w in (52, 128):
            p = np.array([np.cos(np.radians(w)), np.sin(np.radians(w)), 0]) * (R - 2.0)
            with c.at(move(p[0], p[1], z + 5), turn("z", w + 90)):
                c.box((0, 0, 0), (1.0, 0.3, 5.2), {"+y": "light", "": "dark"}, fit=1)
    # the deck, walks on both sides in two storeys, their rails and stairs
    c.box((0, -16.4, 0), (30, 0.5, HALL), {"+y": "name", "": "dark"})
    for s in (-1, 1):
        for y, x, w in ((-7.0, 14.6, 4.0), (3.4, 16.4, 3.6)):
            c.box((s * x, y, 0), (w, 0.28, HALL), {"+y": "plate", "-y": "dark", "": "hazard"})
            z = np.arange(-HALL / 2 + 1, HALL / 2, 2.0)
            for e in ((x - w / 2 + 0.1),):
                c.struts(np.c_[0 * z + s * e, 0 * z + y, z], np.c_[0 * z + s * e, 0 * z + y + 1.1, z], 0.035)
                for h in (0.55, 1.1):
                    c.struts([(s * e, y + h, -HALL / 2)], [(s * e, y + h, HALL / 2)], 0.04, "accent")
            for z in np.arange(-HALL / 2 + 6, HALL / 2, 10.5):
                c.struts([(s * (x + w / 2), y, z)], [(s * (x + w / 2 + 4.0), y - 3.2, z)], 0.2)
                c.lamp((s * (x - w / 2 + 0.1), y - 0.25, z), 0.26, "warm")
            for z in np.arange(-HALL / 2 + 11, HALL / 2, 21.0):      # boards along the back of the walk
                rooms.desk(c, s * (x + w / 2 - 0.6), y + 0.14, z + g.uniform(-3, 3), 2.6, 90 * s, [int(g.integers(12)), 100 + int(g.integers(6))])
            for _ in range(9):
                with c.at(move(s * (x + g.uniform(-1.2, 0.6)), y + 0.14, g.uniform(-HALL / 2 + 4, HALL / 2 - 4)), turn("y", float(g.choice([-90 * s, 90 * s, 0, 180])) + g.uniform(-40, 40))):
                    rooms.standing(c)
        for z in (-46, 8, 52):                               # stairs from storey to storey
            for i in range(26):
                c.box((s * 15.6, -7.0 + 0.40 * (i + 0.5), z + 0.42 * i), (1.3, 0.06, 0.40), "truss")
            for q in (-0.7, 0.7):
                c.struts([(s * 15.6 + q, -7.0, z)], [(s * 15.6 + q, 3.4, z + 10.9)], 0.08), c.struts([(s * 15.6 + q, -5.9, z)], [(s * 15.6 + q, 4.5, z + 10.9)], 0.035, "accent")
        for i, z in enumerate(np.arange(-68, 72, 13.0)):     # pumps and heat exchangers on the deck
            with c.at(move(s * 12.0, -16.1, z + g.uniform(-1.5, 1.5))):
                if i % 2:
                    with c.at(UP):
                        c.lathe([(0, 1.9), (0.5, 1.9), (0.5, 1.55), (4.6, 1.55), (5.4, 0.9), (5.4, 0.1)], 28, ["dark", "hazard", "plate", "accent", "dark"])
                    c.tube((0, 4.0, 0), (-s * 5.2, 6.2, 0), 0.4, "pipe", 10)
                else:
                    c.box((0, 1.5, 0), (3.2, 3.0, 5.2), {"x": "rad", "+y": "dark", "": "plate"}, bevel=0.25), c.greeble((-1.2, 3.0, -2.2), (0, 0, 4.4), (2.4, 0, 0), 24, 0.8)
                    c.lamp((-s * 1.7, 2.5, 1.6), 0.2, "green")
        for q, r in ((21.0, 0.8), (19.2, 0.5)):              # mains along the hall
            c.tube((s * q * 0.72, -q * 0.62, -HALL / 2), (s * q * 0.72, -q * 0.62, HALL / 2), r, "pipe", 14)
    for x in (-3.4, 3.4):                                    # the crane over it all
        c.box((x, 17.0, 0), (0.5, 0.9, HALL), "accent")
    c.box((0, 16.6, 26), (9.5, 1.5, 3.2), {"z": "hazard", "": "accent"}, bevel=0.2), c.box((0, 14.7, 26), (2.6, 2.0, 2.6), "plate", bevel=0.2), c.struts([(0, 13.6, 26)], [(0, 11.4, 26)], 0.12)
    for z, s in ((-HALL / 2 + 0.2, 1), (HALL / 2 - 0.2, -1)):    # the ends: a gate with the vessel's cap, a room with a window
        c.cap(ngon(16, R / np.cos(np.radians(11.25)), 11.25)[:: s], z, "dark", s)
        with c.at(move(0, 0, z), turn("y", 0 if s > 0 else 180)):
            c.lathe([(0, 11), (3, 11), (6, 9.0), (9.8, 6.2)], 72, ["accent", "plate", "dark"])
            for w in parts.around(16):
                c.box((12.5 * np.cos(np.radians(w)), 12.5 * np.sin(np.radians(w)), 0.5), (1.2, 1.2, 1.0), "accent", bevel=0.1)
            c.box((0, -11.6, 2.0), (22, 5.6, 4.0), {"+z": "deck", "": "plate"}, bevel=0.3)
            for i in range(7):
                c.box((-9 + 3.0 * i, -11.2, 4.04), (2.7, 2.6, 0.08), {"z": "solar", "": "truss"}, fit=int(g.integers(6)))
            c.lamp((0, 14.6, 1.2), 0.7, "red")


def works_boards(out, spec, rng):
    """The hall's boards (rooms.boards), a deck with lanes, a plain glass for the vessel."""
    rooms.boards(out, spec, rng)
    c, _ = atlas.plating(rng, 1536, 512, atlas.rgb("4c5056"), [atlas.rgb("ffffff")], lo=48, detail=0.2, win=0.0)
    for y in (60, 440):
        c.rect(0, y, 1536, 8, col=atlas.rgb("c9a227"))
    atlas.wear(c, rng, 1.4)
    out["name"] = c
    g = atlas.Canvas(384, 384, (0.9, 0.9, 0.9), 0.2, 0.0)
    g.e[:] = 1.0
    out["glow"] = g


CLASSES = {f.__name__: f for f in (track, train, trawler, canopy, crew, worksite, terraria, comet_tree, engine_hall)}
LENGTHS = {"track": SEGMENT, "train": TRAIN, "trawler": TRAWL, "canopy": 90.0, "crew": 6.0, "worksite": 60.0, "terraria": 48.0, "comet_tree": COMETREE, "engine_hall": HALL}
TEXELS = {"track": SEGMENT * 60.0, "train": TRAIN * 60.0, "canopy": 90.0 * 40.0, "crew": 6.0 * 220.0, "worksite": 60.0 * 90.0, "terraria": 48.0 * 60.0, "engine_hall": HALL * 60.0}
PICTURES = {"track": carriages, "train": carriages, "canopy": silk, "crew": suits, "terraria": soils, "comet_tree": bark, "engine_hall": works_boards}
SHADES = {"crew": kits.shade, "terraria": clear, "engine_hall": lambda c, draft: interiors.shade(c, 20 if draft else 48, 0.35, 8.0)}
