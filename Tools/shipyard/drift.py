#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Drift: what floats and was not launched -- the giants of the blue air, lantern ships of paper, seeds that travel.

sky_giant is a living thing two and a half kilometres long that never comes down; woods grow on its back, and some
people have hung their houses in them.  Its fins lie along X: a scene's vertex stage may let them beat.  lantern_folk
and seed_ships are kits of twenty-seven (kits.py).  All of it is peaceful; shapes and names are this project's own.

The sheet (pictures()): plate the giant's hide, accent the skin of its fins and the seeds' down, dark its belly, name
the woods on its back, can the lanterns' paper with its light behind it, deck rooms; the rest as in glide.py.
"""
import numpy as np

import atlas
import glide
import grown
from core import move
from glide import outline, sheet, wall
from grown import limb, patch, smooth
from kits import kit
from kits import shade as kit_shade


def sky_giant(c):
    """The living one: a broad, calm body, five pairs of fins, a fluke astern, woods from brow to tail."""
    g = c.rng
    from scipy.interpolate import PchipInterpolator
    zs = np.array([-1180, -1000, -700, -300, 150, 560, 860, 1050, 1130])
    ws = np.array([22, 52, 120, 215, 262, 240, 178, 96, 8]) * g.uniform(0.94, 1.08)
    ups = np.array([14, 34, 78, 128, 150, 142, 112, 62, 6]) * g.uniform(0.92, 1.06)
    los = np.array([14, 34, 90, 168, 208, 186, 128, 66, 6]) * g.uniform(0.94, 1.08)
    W, U, D = (PchipInterpolator(zs, q) for q in (ws, ups, los))
    bend = lambda z: 34 * np.sin(z / 560.0 + 0.4)
    m, n = 84, 72
    z = np.linspace(-1180, 1130, m)
    a = np.linspace(0, 2 * np.pi, n + 1)
    # the hide; below, the long folds of its throat
    Z, A = z[:, None], a[None]
    s, k = np.sin(A), np.cos(A)
    fold = np.where(s < -0.25, 1 + 0.030 * np.cos(17 * A) * np.clip((Z + 300) / 700, 0, 1) * np.clip((1060 - Z) / 200, 0, 1), 1.0)
    P = np.stack([W(Z) * k * fold, np.where(s > 0, U(Z), D(Z)) * s * fold + bend(Z), np.broadcast_to(Z, (m, n + 1))], -1)
    half = n // 2
    patch(c, P[:, :half + 1], "plate", 4, 9)
    patch(c, P[:, half:], "dark", 3, 9)
    # the woods on its back
    zz = np.linspace(-960, 1000, 120)
    u = np.linspace(0.86, -0.86, 44)
    ph = g.uniform(0, 6.28, 6)
    X = u[None] * W(zz)[:, None]
    base = U(zz)[:, None] * np.sqrt(1 - u[None] ** 2) + bend(zz)[:, None]
    edge = np.clip((0.86 - np.abs(u[None])) / 0.14, 0, 1) * np.clip((zz[:, None] + 960) / 120, 0, 1) * np.clip((1000 - zz[:, None]) / 100, 0, 1)
    crowns = 13 * np.abs(np.sin(X / 17 + ph[0]) * np.sin(zz[:, None] / 19 + ph[1])) + 16 * np.sin(X / 71 + ph[2]) * np.sin(zz[:, None] / 97 + ph[3]) + 14
    glade = np.clip(np.sin(X / 90 + ph[4]) + np.sin(zz[:, None] / 170 + ph[5]) - 0.9, 0, 1)
    H = base - 2 + edge * (crowns * (1 - glade) + 6)
    sheet(c, np.stack([X, H, np.broadcast_to(zz[:, None], X.shape)], -1), "name", flat=True)
    # houses along the glades, lamps between them
    for _ in range(90):
        i, j = int(g.integers(10, 108)), int(g.integers(7, 37))
        p = np.array([X[i, j], H[i, j], zz[i]])
        if glade[i, j] < 0.15:
            if g.random() < 0.35:
                c.lamp(p + (0, 5, 0), g.uniform(3, 6), "warm")
            continue
        w, h = g.uniform(7, 13), g.uniform(9, 26)
        c.box(p + (0, h / 2 - 3, 0), (w, h + 6, g.uniform(8, 20)), "deck")
        c.lamp(p + (0, h + 3, 0), 3.5, "amber")
    # fins: broad at the shoulder, small astern
    for s_ in (-1, 1):
        for zc, chord, span, dip in ((700, 250, 560, -0.10), (380, 170, 330, -0.18), (90, 140, 270, -0.20), (-190, 120, 230, -0.18), (-450, 100, 190, -0.12)):
            u1, v1 = np.linspace(0, 1, 21), np.linspace(0, 1, 9)
            UU, VV = np.meshgrid(u1, v1)
            lead = zc + 0.5 * chord - 0.75 * chord * UU ** 1.6
            trail = zc - 0.5 * chord - 1.05 * chord * UU ** 1.3
            tip = np.sqrt(np.clip(1 - UU ** 5, 0, 1))
            mid = 0.5 * (lead + trail)
            Zf = mid + (trail + (lead - trail) * VV - mid) * (0.06 + 0.94 * tip)
            Xf = W(zc) * 0.90 + span * UU
            Yf = bend(zc) - 0.30 * D(zc) + dip * span * UU ** 1.4
            thick = 9 * np.sqrt(np.clip(4 * VV * (1 - VV), 0, 1)) * (1 - 0.85 * UU)
            for sg in (1, -1):
                patch(c, np.stack([s_ * Xf, Yf + sg * thick, Zf], -1), "accent", 1.0, 1.0, flip=(sg * s_ > 0))
            line = np.stack([s_ * Xf[-1], Yf[-1], Zf[-1]], 1)
            limb(c, line, np.linspace(15, 3, 21) * chord / 250, "plate", 8, 1, 3)
    # the fluke
    for s_ in (-1, 1):
        u1, v1 = np.linspace(0, 1, 19), np.linspace(0, 1, 9)
        UU, VV = np.meshgrid(u1, v1)
        lead, trail = -1080 - 230 * UU ** 1.5, -1190 - 170 * UU ** 0.8 + 40 * np.sin(np.pi * UU)
        Zf = trail + (np.maximum(lead, trail + 2) - trail) * VV
        for sg in (1, -1):
            patch(c, np.stack([s_ * 330 * UU, bend(-1180) + sg * 8 * (1 - UU) * np.sqrt(4 * VV * (1 - VV)) + 18 * UU ** 2, Zf], -1), "accent", 1.0, 1.0, flip=(sg * s_ > 0))
    # barbels under the chin, a row of small eyes, lights down the flank that grew there
    for i in range(12):
        w = g.uniform(-0.8, 0.8)
        z0 = g.uniform(640, 960)
        p0 = np.array([W(z0) * w * 0.8, -D(z0) * np.sqrt(1 - (0.8 * w) ** 2) * 0.97 + bend(z0), z0])
        Lb = g.uniform(160, 330)
        q = [p0, p0 + (0, -0.35 * Lb, -0.15 * Lb), p0 + (g.uniform(-30, 30), -0.7 * Lb, -0.45 * Lb), p0 + (g.uniform(-50, 50), -0.85 * Lb, -0.95 * Lb)]
        line = smooth(q, 24)
        limb(c, line, np.linspace(6.5, 0.9, 24), "dark", 8, 1, 5, 0.05)
        c.lamp(line[-1], 6, "green" if i % 3 else "blue")
    for s_ in (-1, 1):
        for i in range(5):
            z0 = 1010 - 34 * i
            p = np.array([s_ * W(z0) * 0.985, bend(z0) + 4, z0])
            c.ball(p, 9 - i, "dark", 16)
            c.lamp(p + (s_ * (8 - i), 0, 2), 2.4, "white")
        for z0 in np.arange(-900, 900, 47.0):
            w = 0.20 + 0.10 * np.sin(z0 / 130)
            c.lamp((s_ * W(z0) * np.cos(w) * 1.004, -D(z0) * np.sin(w) * 1.004 + bend(z0), z0), g.uniform(3.5, 6.5), "green" if g.random() < 0.7 else "blue")


def _lantern(k):
    """A paper hull some thirty metres tall, folded or ribbed, its lamp inside, a boat of wood under it."""
    def make(c):
        g = np.random.default_rng(500 + k)
        H, R = g.uniform(17, 25), g.uniform(6.5, 11.5)
        t = np.linspace(0, 1, 23)
        kind = k % 6
        r = {0: np.sin(np.pi * (0.10 + 0.80 * t)) ** 0.6, 1: 0.72 + 0.28 * np.sin(np.pi * t), 2: np.sin(np.pi * (0.06 + 0.86 * t ** 0.75)) ** 0.9,
             3: 0.45 + 0.55 * t ** 0.8 * (t < 0.86) + 0.55 * (t >= 0.86) * (1 - 1.8 * (t - 0.86)), 4: 0.60 + 0.40 * np.cos(4 * np.pi * t) ** 2, 5: 1 - 0.62 * t ** 1.5}[kind]
        r = R * r / r.max()
        folds = (0, 9, 0, 6, 12, 8)[kind]
        a = np.linspace(0, 2 * np.pi, 73)
        y = -0.36 * H + H * t
        w = r[:, None] * (1 + (0.085 * np.cos(folds * a)[None] if folds else 0.0 * a[None]))
        P = np.stack([w * np.cos(a), np.broadcast_to(y[:, None], w.shape), w * np.sin(a)], -1)
        patch(c, P[:, ::-1], "can", 2 if folds == 0 else 1, 1)
        for i in (0, -1):                                     # the hoops the paper hangs between
            limb(c, np.stack([r[i] * 1.03 * np.cos(a), np.full(73, y[i]), r[i] * 1.03 * np.sin(a)], 1), np.full(73, 0.45), "pipe", 6, 6, 1)
        n = 32                                                # its boat
        b0, b1 = outline(r[0] * 0.62, r[0] * 1.15, 2.4, n), outline(r[0] * 0.34, r[0] * 0.72, 2.2, n)
        yb = y[0] - 3.4
        wall(c, b1, yb - 2.2, yb, "pipe", b0)
        wall(c, b0, yb, yb + 0.7, "pipe")
        glide.land(c, b1, yb - 2.2, "pipe", down=True, rows=3)
        glide.land(c, b0, yb + 0.1, "pipe", rows=3)
        for x, z in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
            c.tube((0.42 * r[0] * x, yb, 0.62 * r[0] * z), (0.66 * r[0] * x, y[0], 0.66 * r[0] * z), 0.16, "pipe", 5)
        c.lamp((0, yb + 1.1, r[0] * 0.95), 0.8, "warm"), c.lamp((0, yb + 1.1, -r[0] * 0.95), 0.6, "amber")
        q = np.array([0, y[-1], 0])                           # a tail of ribbon from its crown
        L = g.uniform(5, 9)
        line = smooth([q, q + (0, 0.25 * L, -0.2 * L), q + (0.1 * L, 0.35 * L, -0.7 * L), q + (-0.1 * L, 0.2 * L, -1.2 * L)], 14)
        side = np.array([0.8, 0.1, 0.0])
        for sg in (1, -1):
            rows = np.stack([line - side * np.linspace(1, 0.2, 14)[:, None], line + side * np.linspace(1, 0.2, 14)[:, None]], 1)
            patch(c, rows, "accent", 0.2, 1, flip=sg < 0)
    return make


def lantern_folk(c):
    """Twenty-seven paper ships (kits.py): pitch 48 m."""
    kit(c, 3, 48.0, [_lantern(k) for k in range(27)])


def _seed(k):
    """A seed with a crown of down, some thirty metres across; what sleeps in it is no larger than a barn."""
    def make(c):
        g = np.random.default_rng(800 + k)
        L, R = g.uniform(6, 9), g.uniform(1.5, 2.3)
        t = np.linspace(0, 1, 19)
        r = R * np.sin(np.pi * t ** 0.8) ** 0.8 + 0.12
        a = np.linspace(0, 2 * np.pi, 33)
        rib = 1 + 0.10 * np.cos(8 * a)
        y = -15.5 + L * t
        P = np.stack([r[:, None] * rib * np.cos(a), np.broadcast_to(y[:, None], (19, 33)), r[:, None] * rib * np.sin(a)], -1)
        patch(c, P[:, ::-1], "plate", 1, 0.4)
        c.lamp((0, -15.6, 0), 1.0, "warm")
        for i in range(6):
            w = 2 * np.pi * i / 6 + 0.2
            c.lamp((R * 1.12 * np.cos(w), -15.5 + 0.45 * L, R * 1.12 * np.sin(w)), 0.55, "amber")
        top = np.array([g.uniform(-1, 1), g.uniform(2, 5), g.uniform(-1, 1)])
        stem = smooth([(0, y[-1], 0), (0.2, y[-1] + 4, 0.1), top - (0, 3, 0), top], 16)
        limb(c, stem, np.linspace(0.34, 0.20, 16), "dark", 7, 1, 4)
        n, open_ = int(g.integers(34, 48)), g.uniform(0.25, 0.75)
        for i in range(n):                                    # the down: each hair a ribbon with a feathered end
            w = 2.39996 * i + g.uniform(-0.1, 0.1)
            e = open_ + (1.35 - open_) * np.sqrt((i + 0.5) / n)            # from the crown's middle outwards
            d = np.array([np.sin(e) * np.cos(w), np.cos(e), np.sin(e) * np.sin(w)])
            Lh = g.uniform(12.5, 16.5)
            s = np.linspace(0, 1, 9)[:, None]
            line = top + d * Lh * s + np.array([0, -1.0, 0]) * 1.6 * s ** 2 + np.array([0, 1.0, 0]) * 0.8 * s ** 3
            side = np.cross(d, (0.0, 1.0, 0.0) if abs(d[1]) < 0.95 else (1.0, 0.0, 0.0))
            side /= np.linalg.norm(side)
            wide = 0.10 + 0.55 * np.clip((s - 0.55) / 0.45, 0, 1) ** 1.2 * (1 - 0.35 * np.clip((s - 0.9) / 0.1, 0, 1))
            rows = np.stack([line - side * wide, line + side * wide], 1)
            for sg in (1, -1):
                patch(c, rows, "glow", 0.4, 1, flip=sg < 0, v=0.15 + 0.7 * s[:, 0])
    return make


def seed_ships(c):
    """Twenty-seven seeds (kits.py): pitch 44 m."""
    kit(c, 3, 44.0, [_seed(k) for k in range(27)])


def pictures(out, spec, rng):
    """The living hide and fins of grown.py, the woods of glide.py, and paper with a lamp behind it."""
    a, b = {}, {}
    grown.pictures(a, spec, np.random.default_rng(int(rng.integers(1 << 30))))
    glide.pictures(b, spec, np.random.default_rng(int(rng.integers(1 << 30))))
    out.update(b)
    out.update({k: a[k] for k in ("plate", "accent", "dark")})
    rgb, Canvas, noise = atlas.rgb, atlas.Canvas, atlas.noise
    if "paper" in spec:
        paper, ink = rgb(spec["paper"]), rgb(spec.get("ink", "7a2418"))
        c = Canvas(768, 768, paper, 0.85, 0.0)
        yy, xx = np.mgrid[0:768, 0:768] / 768.0
        f, big = noise(rng, 768, 768, 7, 3), noise(rng, 768, 768, 150, 3)
        rib = np.exp(-((yy * 14 % 1.0 - 0.5) / 0.045) ** 2)
        lamp = np.exp(-((yy - 0.62) / 0.34) ** 2)             # brightest low down, where the lamp hangs
        pic = np.zeros((768, 768))
        for _ in range(9):                                    # brush strokes: branches and moons
            x, y, an, w = rng.uniform(0, 1), rng.uniform(0.1, 0.9), rng.uniform(0, 6.28), rng.uniform(0.006, 0.013)
            for _ in range(int(rng.integers(20, 46))):
                pic = np.maximum(pic, np.exp(-((xx - x) ** 2 + (yy - y) ** 2) / w ** 2))
                x, y, an, w = x + 0.011 * np.cos(an), y + 0.011 * np.sin(an), an + rng.normal(0, 0.16), w * 0.985
        for _ in range(3):
            x, y, r = rng.uniform(0.1, 0.9), rng.uniform(0.2, 0.8), rng.uniform(0.04, 0.09)
            pic = np.maximum(pic, 0.75 * np.clip((r - np.hypot(xx - x, yy - y)) * 60, 0, 1))
        c.a = c.a * ((0.80 + 0.20 * f + 0.25 * (big - 0.5)) * (1 - 0.45 * rib))[..., None]
        c.a = c.a * (1 - 0.80 * pic[..., None]) + ink * 0.80 * pic[..., None]
        c.e = (0.20 + 0.75 * lamp) * (0.86 + 0.14 * f) * (1 - 0.35 * rib)
        c.z = 2.0 * rib
        out["can"] = c


CLASSES = dict(sky_giant=sky_giant, lantern_folk=lantern_folk, seed_ships=seed_ships)
LENGTHS = dict(sky_giant=2600.0, lantern_folk=144.0, seed_ships=132.0)
TEXELS = dict(sky_giant=6000.0, lantern_folk=3400.0, seed_ships=2600.0)
PICTURES = {k: pictures for k in CLASSES}
SHADES = {k: kit_shade for k in ("lantern_folk", "seed_ships")}
