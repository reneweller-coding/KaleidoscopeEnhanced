#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Glide: the smooth ships of a people that no longer needs girders, tanks or seams.

What the rest of the yard shows on the outside -- frames, pipes, plating -- these have none of.  A hull is one plain
body, some kilometres long; what grows on it is parkland, lakes, terraces and towns, held under a skin of force the
scenes draw.  They carry no weapons; most of them are places to live.  Shapes and names are this project's own.

The sheet's regions are painted anew for them (pictures()):
  plate satin skin   deck terraces: parapet, hedge, lit rooms   dark the inside of a bay   vane a band of light
  name parkland from above   can a town from above   accent water   solar panes with rooms behind   rock leaves
"""
import numpy as np

import atlas
import interiors
from core import move, turn, size
from grown import tri, smooth, limb
from kits import kit
from kits import shade as kit_shade

FLOWER = 1000.0                                               # flower ship: the petal lies this far beside the core


# ---- surfaces ----------------------------------------------------------------------------------------------------------
def outline(a, b, n=4.0, k=96, x=0.0, z=0.0):
    """A superellipse seen from above, (k,2) as x, z: half width a, half length b, n = 2 an ellipse, large n a slab.
    Its points lie evenly along it, and it runs so that walls face outwards."""
    t = np.linspace(0, 2 * np.pi, 2048, endpoint=False)
    p = np.stack([a * np.sign(np.sin(t)) * np.abs(np.sin(t)) ** (2 / n), b * np.sign(np.cos(t)) * np.abs(np.cos(t)) ** (2 / n)], 1)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.roll(p, -1, 0) - p, axis=1))]
    s = np.linspace(0, d[-1], k, endpoint=False)
    p = np.concatenate([p, p[:1]])
    return np.stack([np.interp(s, d, p[:, 0]) + x, np.interp(s, d, p[:, 1]) + z], 1)


def sheet(c, P, reg, flat=False, along=None, v0=None, whole=False, fine=1.0):
    """A surface from a grid of points (rows, columns, 3), its normals from the grid.  The picture lies on it at the
    craft's texels a metre, folded back where the region ends.  flat: the picture as seen from above (land)."""
    P = np.asarray(P, float)
    du, dv = np.gradient(P, axis=1), np.gradient(P, axis=0) if P.shape[0] > 2 else np.repeat((P[-1] - P[0])[None], P.shape[0], 0)
    if np.linalg.norm(P[:, 0] - P[:, -1], axis=1).max() < 1e-6:
        du[:, 0] = du[:, -1] = 0.5 * (P[:, 1] - P[:, -2])
    N = np.cross(du, dv)
    L = np.linalg.norm(N, axis=-1, keepdims=True)
    N = np.where(L > 1e-9, N / np.maximum(L, 1e-9), (0.0, 1.0, 0.0))
    x, y, w, h = atlas.REGIONS[reg]
    x, y, w, h = x + 6, y + 6, w - 12, h - 12
    pm = c.ppm * fine
    if flat:
        o = c.rng.random(2) * 2
        U, V = tri(P[..., 0] * pm / w + o[0]), tri(P[..., 2] * pm / h + o[1])
    else:
        lu = np.linalg.norm(np.diff(P, axis=1), axis=-1).mean(0)
        lv = np.linalg.norm(np.diff(P, axis=0), axis=-1).mean(1)
        su, sv = np.r_[0, np.cumsum(lu)] * pm / w, np.r_[0, np.cumsum(lv)] * pm / h
        if whole:                                             # the region's height once over the rows
            sv = sv / max(sv[-1], 1e-9)
        elif reg == "deck":                                   # begin at a storey, so that a terrace is whole
            sv = sv + (np.floor(c.rng.random() * 24) * atlas.DECK / h if v0 is None else v0)
        else:
            sv = sv + (c.rng.random() if v0 is None else v0)
        su = su + c.rng.random()
        U, V = np.meshgrid(tri(su), tri(sv))
    c.grid(P, np.stack([x + U * w, y + (1 - V) * h], -1), N)


def glow_ring(c, z0, r0, z1, r1, n=72, inward=False):
    """A band of light round the z axis in one piece, so that it shines evenly all the way round."""
    a = np.linspace(0, 2 * np.pi, n + 1)
    P = np.stack([np.stack([r * np.cos(a), r * np.sin(a), np.full(n + 1, z)], 1) for z, r in ((z0, r0), (z1, r1))])
    sheet(c, P[:, ::-1] if inward else P, "vane", whole=True)


def closed(p):
    return np.concatenate([p, p[:1]])


def ring(p, y):
    """An outline at a height as a row of points, closed."""
    q = closed(np.asarray(p, float))
    return np.stack([q[:, 0], np.broadcast_to(np.asarray(y, float), len(q)), q[:, 1]], -1)


def wall(c, p, y0, y1, reg="plate", q=None, rows=2, **k):
    """A wall from outline p at y0 up to outline q (or p) at y1, facing outwards."""
    a, b = ring(p, y0), ring(p if q is None else q, y1)
    t = np.linspace(0, 1, rows)[:, None, None]
    sheet(c, a * (1 - t) + b * t, reg, **k)


def land(c, p, y, reg="name", inner=None, rows=9, rise=None, down=False, **k):
    """The ground inside outline p, or between it and outline inner.  rise(x, z) lifts it."""
    a = closed(np.asarray(p, float))
    b = np.repeat(a[:-1].mean(0)[None], len(a), 0) if inner is None else closed(np.asarray(inner, float))
    t = np.linspace(0, 1, rows)[:, None, None]
    q = a * (1 - t) + b * t
    h = np.full(q.shape[:2], float(y)) + (0 if rise is None else rise(q[..., 0], q[..., 1]))
    P = np.stack([q[..., 0], h, q[..., 1]], -1)
    sheet(c, P[:, ::-1] if down else P, reg, flat=True, **k)


def tier(c, y0, y1, p, q=None, side="plate", top="name", inner=None, under=None, rail=0.0, **k):
    """One storey of a hull: wall, ground, on wish an underside and a parapet."""
    q = p if q is None else q
    wall(c, p, y0, y1, side, q, **k)
    if top:
        land(c, q, y1, top, inner)
    if under:
        land(c, p, y0, under, down=True)
    if rail:
        wall(c, q, y1, y1 + rail, "plate", v0=0.2)


def piers(c, p, y0, y1, n, wide, deep, reg="plate"):
    """Upright fins along an outline, square to it: what divides a gallery into bays."""
    p = np.asarray(p, float)
    for i in np.linspace(0, len(p), n, endpoint=False).astype(int):
        d = p[(i + 1) % len(p)] - p[i - 1]
        a = np.degrees(np.arctan2(d[0], d[1]))
        with c.at(move(p[i, 0], (y0 + y1) / 2, p[i, 1]), turn("y", a)):
            c.box((0, 0, 0), (deep, y1 - y0, wide), reg)


def inside(p, x, z, grow=1.0):
    """Which points lie inside an outline (convex, round its middle)."""
    m = p.mean(0)
    a = np.arctan2(p[:, 0] - m[0], p[:, 1] - m[1])
    r = np.hypot(*(p - m).T)
    o = np.argsort(a)
    return np.hypot(x - m[0], z - m[1]) < grow * np.interp(np.arctan2(x - m[0], z - m[1]), a[o], r[o], period=2 * np.pi)


def town(c, p, y, n, tall, wide, grow=0.85, core=0.0, at=None):
    """Houses and towers on the ground inside an outline, the tallest near the middle; core keeps that share free."""
    g = c.rng
    lo, hi = p.min(0), p.max(0)
    x, z = g.uniform(lo[0], hi[0], n * 3), g.uniform(lo[1], hi[1], n * 3)
    ok = inside(p, x, z, grow) & ~inside(p, x, z, core)
    x, z = x[ok][:n], z[ok][:n]
    m = p.mean(0) if at is None else np.asarray(at, float)
    d = np.hypot((x - m[0]) / max(np.ptp(p[:, 0]) / 2, 1), (z - m[1]) / max(np.ptp(p[:, 1]) / 2, 1))
    h = tall * np.exp(-3.5 * d) * g.uniform(0.25, 1.0, len(x)) + 0.10 * tall * g.random(len(x)) + 0.03 * tall
    w = wide * g.uniform(0.5, 1.3, (len(x), 2))
    c.boxes(np.stack([x, y + h / 2, z], 1), np.stack([w[:, 0], h / 2, w[:, 1]], 1), "deck", top="can", base=False)


def spires(c, p, y, n, tall, r, grow=0.7, reg="deck"):
    """Slender round towers with a widened head."""
    g = c.rng
    lo, hi = p.min(0), p.max(0)
    done = 0
    while done < n:
        x, z = g.uniform(lo[0], hi[0]), g.uniform(lo[1], hi[1])
        if not inside(p, np.array([x]), np.array([z]), grow)[0]:
            continue
        h, q = tall * g.uniform(0.5, 1.0), r * g.uniform(0.7, 1.2)
        with c.at(move(x, y, z), turn("x", -90)):
            k = g.uniform(0.72, 0.9)
            c.lathe([(0, q), (h * k, q * 0.6), (h * k + q, q * 1.9), (h * k + 1.6 * q, q * 1.9), (h, q * 0.1)], 12, [reg, "plate", "vane", "plate"])
        done += 1


def lake(c, x, z, y, a, b, n=2.3):
    """Water in the park, a pale shore round it."""
    p = outline(a, b, n, 40, x, z)
    land(c, outline(a * 1.10, b * 1.10, n, 40, x, z), y + 1.5, "plate", p, rows=2)
    land(c, p, y + 1.0, "accent", rows=4)


def lamps(c, p, y, n, s, colour="white"):
    p = np.asarray(p, float)
    for i in np.linspace(0, len(p), n, endpoint=False).astype(int):
        c.lamp((p[i, 0], y, p[i, 1]), s, colour)


def scaled(c, k):
    """Work k times smaller, with the picture at the same texels on the finished craft."""
    class Small:
        def __enter__(s):
            s.old, c.ppm, c.cell = (c.ppm, c.cell), c.ppm * k, c.cell / k
            s.at = c.at(size(k))
            s.at.__enter__()

        def __exit__(s, *e):
            s.at.__exit__(*e)
            c.ppm, c.cell = s.old
    return Small()


# ---- city hulls --------------------------------------------------------------------------------------------------------
def keel(c, a, b, n, y0, y1, deep=0.55, regs=("plate", "plate"), k=96):
    """The underside: a body that rounds in below."""
    s = np.linspace(0, np.pi / 2, 8)
    for s0, s1 in zip(s[:-1], s[1:]):
        f0, f1 = 1 - (1 - deep) * (1 - np.sin(s0)), 1 - (1 - deep) * (1 - np.sin(s1))
        wall(c, outline(a * f0, b * (0.72 + 0.28 * np.sin(s0)), n, k), y0 + (y1 - y0) * (1 - np.cos(s0)), y0 + (y1 - y0) * (1 - np.cos(s1)), regs[0], outline(a * f1, b * (0.72 + 0.28 * np.sin(s1)), n, k), rows=2)
    land(c, outline(a * deep, b * 0.72, n, k), y0, regs[1], down=True)


def terrace_hull(c):
    """A city hull twelve kilometres long: keel, a band of light, an open gallery of bays, terraces, a town on top."""
    g = c.rng
    b, a, n = 6000.0, g.uniform(1700, 2500), g.uniform(2.8, 5.5)
    keel(c, a * 0.985, b * 0.985, n, -900, -210, g.uniform(0.35, 0.65))
    band = outline(a * 0.985, b * 0.985, n)
    wall(c, band, -210, -170, "vane", whole=True)
    lip = outline(a, b, n)
    tier(c, -170, -110, lip, side="plate", top="plate", inner=outline(a * 0.90, b * 0.955, n), under="plate")
    wall(c, outline(a * 0.90, b * 0.955, n), -110, 120, "dark", whole=True)      # the gallery, open all round
    piers(c, outline(a * 0.965, b * 0.985, n), -110, 120, int(g.integers(46, 74)), 60, a * 0.10)
    lamps(c, outline(a * 1.002, b * 1.001, n), -140, 48, 26, "white")
    y, k = 120.0, 1.0
    steps, up, inn = int(g.integers(4, 7)), g.uniform(120, 180), g.uniform(0.10, 0.15)
    land(c, lip, y, "plate", outline(a * 0.90, b * 0.955, n), rows=2, down=True)
    shift = g.uniform(-0.10, 0.10) * b
    for i in range(steps):
        p, q = outline(a * k, b * (0.25 + 0.75 * k), n, 96, 0, shift * (1 - k)), None
        k2 = k - inn * (1.0 + 0.4 * (i == 0))
        q = outline(a * k2, b * (0.25 + 0.75 * k2), n, 96, 0, shift * (1 - k2))
        last = i == steps - 1
        tier(c, y, y + up * 0.62, p, side="deck", top="name" if not last else None, inner=None if last else q, rail=9.0)
        if last:
            top, h = p, y + up * 0.62
        y += up * 0.62
        k = k2
    land(c, top, h, "name", rows=14)
    m = top.mean(0)
    for s in (-1, 1):
        lake(c, m[0] + s * a * k * 0.32, m[1] + s * b * g.uniform(0.10, 0.22), h, a * k * 0.30, b * g.uniform(0.07, 0.13))
    town(c, top, h, 420, g.uniform(420, 760), 46, 0.8, 0.0, at=m + (0, g.uniform(-0.3, 0.3) * b))
    spires(c, top, h, 9, g.uniform(700, 1100), 34, 0.6)
    lamps(c, top, h + 16, 40, 16, "warm")


def canyon_hull(c):
    """Two long bodies side by side on one keel; the gorge between them is where the ships go in and the falls come down."""
    g = c.rng
    b, a, n = 6000.0, g.uniform(900, 1150), g.uniform(3.6, 6.0)
    gap = g.uniform(330, 520)
    keel(c, 2 * a + gap / 2, b * 0.97, n, -1150, -520, 0.45)
    wall(c, outline(2 * a + gap / 2, b * 0.97, n), -520, -470, "vane", whole=True)
    land(c, outline(2 * a + gap / 2, b * 0.97, n), -470, "accent", rows=6)       # the river on the gorge's floor
    for s in (-1, 1):
        x = s * (a + gap / 2)
        p = outline(a, b, n, 96, x)
        wall(c, p, -470, 60, "deck", rows=3)
        lip = outline(a * 1.04, b * 1.008, n, 96, x)
        tier(c, 60, 105, lip, top="name", inner=outline(a * 0.80, b * 0.93, n, 96, x), under="plate", rail=10)
        p = outline(a * 0.80, b * 0.93, n, 96, x)
        wall(c, p, 105, 260, "deck")
        q = outline(a * 0.55, b * 0.80, n, 96, x)
        land(c, p, 260, "name", q)
        wall(c, q, 260, 380, "deck")
        land(c, q, 380, "name")
        lake(c, x, g.uniform(-0.4, 0.4) * b, 380, a * 0.26, b * 0.11)
        town(c, q, 380, 170, g.uniform(300, 520), 38, 0.85)
        spires(c, q, 380, 4, 760, 28)
        lamps(c, lip, 118, 40, 15, "warm")
    for z in np.linspace(-0.78, 0.78, int(g.integers(5, 9))) * b:                # bridges
        y = g.uniform(-160, 80)
        c.box((0, y, z), (gap * 1.35, 26, g.uniform(60, 130)), {"": "plate", "y": "name"})
        c.box((0, y - 22, z), (gap * 1.3, 14, 34), "vane")
    for z in np.linspace(-0.85, 0.85, 26) * b:                                   # bays in the gorge's walls
        for s in (-1, 1):
            y = g.uniform(-380, -120)
            c.box((s * gap / 2, y, z), (24, g.uniform(70, 120), g.uniform(150, 240)), {"": "plate", "x": "dark"})


def plate_hull(c):
    """Decks and nothing between them: nine thin lands, one over the other, held by force alone; lifts run on threads."""
    g = c.rng
    b, a = 5000.0, g.uniform(1500, 2100)
    n, m = g.uniform(2.0, 3.4), int(g.integers(6, 9))
    y, dy = 0.0, g.uniform(300, 420)
    P = []
    for i in range(m):
        k = 0.62 + 0.38 * np.sin(np.pi * (i + 0.7) / (m + 0.4)) + g.uniform(-0.04, 0.04)
        p = outline(a * k, b * k, n, 96, 0, g.uniform(-0.05, 0.05) * b)
        wall(c, p, y - 34, y, "deck", outline(a * k * 1.006, b * k * 1.003, n, 96, 0, p[:, 1].mean()))
        land(c, p, y, "name", rows=12)
        q = outline(a * k * 0.55, b * k * 0.6, n, 96, 0, p[:, 1].mean())
        wall(c, q, y - 120, y - 34, "plate", p, rows=3)
        land(c, q, y - 120, "vane" if i == 0 else "plate", down=True)
        for _ in range(2):
            lake(c, g.uniform(-0.4, 0.4) * a * k, p[:, 1].mean() + g.uniform(-0.5, 0.5) * b * k, y, a * k * g.uniform(0.12, 0.22), b * k * g.uniform(0.05, 0.12))
        town(c, p, y, 150, 190 if i < m - 1 else 420, 36, 0.8, at=p.mean(0) + g.uniform(-0.3, 0.3, 2) * (a, b))
        lamps(c, p, y + 12, 36, 14, "warm")
        P.append((p, y))
        y += dy
    for z in np.linspace(-0.45, 0.45, 5) * b:
        for x in (-0.28 * a, 0.28 * a):
            c.tube((x, 0, z), (x, P[-1][1], z), 7, "vane", 6)


def horseshoe(c):
    """A hull bent into a horseshoe round nothing at all: the land lies on its inner side and on top."""
    g = c.rng
    R, w, h, span = 2600.0, g.uniform(520, 760), g.uniform(330, 470), g.uniform(125, 150)
    t = np.radians(np.linspace(-span, span, 150))
    f = np.sqrt(np.clip(1 - (np.abs(t) / t[-1]) ** 9, 0.03, 1))                  # the ends round off
    sec = [(1.0, -0.25, "deck"), (1.0, 0.45, "plate"), (0.86, 0.72, "name"), (-0.72, 0.72, "deck"), (-0.80, 0.30, "name"), (-1.0, 0.24, "deck"),
           (-1.0, -0.15, "plate"), (-0.6, -0.80, "vane"), (-0.45, -0.86, "plate"), (0.45, -0.86, "vane"), (0.6, -0.80, "plate")]
    P = np.stack([np.stack([(R + x * w * f) * np.sin(t), y * h * f, (R + x * w * f) * np.cos(t)], -1) for x, y, _ in sec])
    for i in range(len(sec)):
        A, B = P[i], P[(i + 1) % len(sec)]
        s = np.linspace(0, 1, 4 if sec[i][2] == "name" else 2)[:, None, None]
        sheet(c, A * (1 - s) + B * s, sec[i][2], flat=sec[i][2] == "name", whole=sec[i][2] == "vane")
    for e, j in ((0, 1), (-1, -1)):                                             # the two blunt ends
        q = P[:, e]
        m = q.mean(0)
        for i in range(len(q)):
            tri_ = [q[i], q[(i + 1) % len(q)], m, m]
            o, _ = c.spot("plate", 40, 40)
            c.quads([tri_ if j > 0 else tri_[::-1]], [[o[0], o[0] + (30, 0), o[0] + (30, 30), o[0] + (0, 30)]])
    for a in np.linspace(-span * 0.9, span * 0.9, 34):
        r = np.radians(a)
        x = R + g.uniform(-0.5, 0.6) * w
        p = outline(g.uniform(30, 60), g.uniform(40, 90), 4, 16, x * np.sin(r), x * np.cos(r))
        k = g.uniform(60, 430) * np.exp(-(a / 70) ** 2) + 40
        tier(c, 0.72 * h, 0.72 * h + k, p, side="deck", top="can")
    for a in np.linspace(-span * 0.95, span * 0.95, 40):
        r = np.radians(a)
        q = R + w * 1.01 * float(np.interp(abs(a), np.degrees(t[75:]), f[75:]))
        c.lamp((q * np.sin(r), 0.1 * h, q * np.cos(r)), 20, "white")


def sea_lens(c):
    """A lens four kilometres across with a sea in it: islands, a shore of terraces, the hull below smooth as a pebble."""
    g = c.rng
    R, H = 2000.0, g.uniform(420, 620)
    s = np.linspace(0, 1, 14)
    with c.at(turn("x", -90)):
        c.lathe(np.stack([-H * np.cos(s * np.pi / 2) ** 0.8, np.maximum(R * np.sin(s * np.pi / 2), 1)], 1), 120, "plate", smooth=True)
        glow_ring(c, 0, R, 36, R, 120)
    k, y = 1.0, 36.0
    for i in range(3):
        p, q = outline(R * k, R * k, 2, 120), outline(R * (k - 0.05), R * (k - 0.05), 2, 120)
        land(c, p, y, "name", q, rows=3)
        wall(c, q[::-1], y - 46, y, "deck")                                     # down towards the water
        y -= 46
        k -= 0.05
    land(c, outline(R * k, R * k, 2, 120), y, "accent", rows=16)
    for _ in range(int(g.integers(7, 12))):
        r, a, e = R * k * np.sqrt(g.uniform(0.02, 0.62)), g.uniform(0, 2 * np.pi), g.uniform(90, 330)
        o = outline(e, e * g.uniform(0.5, 1.4), g.uniform(1.8, 2.8), 40, r * np.sin(a), r * np.cos(a))
        top = g.uniform(30, 160)
        land(c, o, y, "name", rows=8, rise=lambda x, z, m=o.mean(0), e=e, t=top: t * np.exp(-(((x - m[0]) ** 2 + (z - m[1]) ** 2) / (0.42 * e) ** 2)))
        town(c, o, y + 6, 26, 90, 14, 0.7)
    spires(c, outline(R * 0.3, R * 0.3, 2, 40), y, 3, 560, 26)
    lamps(c, outline(R, R, 2, 120), 44, 60, 12, "warm")


def mountain_hull(c):
    """A hull whose mind wanted mountains: a range with snow on it, a valley with a lake, bays below."""
    g = c.rng
    b, a, n = 5200.0, g.uniform(1900, 2400), g.uniform(2.4, 3.2)
    keel(c, a, b, n, -760, -120, 0.5)
    wall(c, outline(a, b, n), -120, -80, "vane", whole=True)
    lip = outline(a * 1.015, b * 1.006, n)
    tier(c, -80, 40, lip, side="deck", top=None, under="plate", rail=14)
    ph, dr = g.uniform(0, 2 * np.pi, (7, 2)), g.normal(size=(7, 2))

    def rise(x, z):
        u, v = x / a, z / b
        r = np.clip(1 - (np.abs(u) ** n + np.abs(v) ** n), 0, 1) ** 0.55        # nothing at the edge
        h, f, w = np.zeros_like(x), 1.3, 1.0
        for i in range(7):                                    # ridges: folded waves, finer and finer
            q = np.sin((u * dr[i, 0] * a / b * 2 + v * dr[i, 1]) * f * 2.6 + ph[i, 0] + 0.7 * h) * np.cos((u * dr[i, 1] * a / b * 2 - v * dr[i, 0]) * f * 2.1 + ph[i, 1])
            h, f, w = h + w * (1 - np.abs(q)) ** 2, f * 1.72, w * 0.52
        valley = np.exp(-((u - 0.25 * np.sin(3.1 * v + ph[0, 0])) / 0.13) ** 2)
        return r * (1350 * np.clip(h / 1.45 - 0.24, 0, 1.3) ** 1.25 * (1 - 0.94 * valley) + 6)
    k = 150
    t = np.linspace(0, 1, 60)[:, None, None]
    p = closed(outline(a * 1.012, b * 1.004, n, k * 2))
    q = p * (1 - t) + p[:-1].mean(0) * t
    h = rise(q[..., 0], q[..., 1])
    P = np.stack([q[..., 0], 40 + h, q[..., 1]], -1)
    du, dv = np.gradient(P, axis=1), np.gradient(P, axis=0)
    N = np.cross(du, dv)
    N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-9)
    N[-1] = (0, 1, 0)
    x, y, w, hh = atlas.REGIONS["can"]                         # there: the heights, meadow below and snow on top
    v = np.clip(h / 1000 + 0.10 * (1 - N[..., 1]) + 0.05 * np.sin(q[..., 0] / 90) * np.cos(q[..., 1] / 110), 0, 1)
    c.grid(P, np.stack([x + 6 + tri(q[..., 1] * c.ppm * 0.8 / w + q[..., 0] * c.ppm * 0.3 / w) * (w - 12), y + 6 + (1 - v) * (hh - 12)], -1), N)
    lamps(c, lip, 60, 44, 18, "warm")
    for _ in range(90):                                       # the valley's farms
        v = g.uniform(-0.7, 0.7)
        u = 0.25 * np.sin(3.1 * v + ph[0, 0]) + g.normal() * 0.04
        y = 40 + float(rise(np.array(u * a), np.array(v * b)))
        s = g.uniform(9, 22)
        c.boxes([(u * a, y + s * 0.6, v * b)], [(s, s * 0.8, s * 1.4)], "deck", top="plate", base=False)


# ---- the middle ones ----------------------------------------------------------------------------------------------------
def drop(c):
    """A teardrop a kilometre long, all speed: bands of light round it, one garden under a pane at the brow."""
    g = c.rng
    L, R, f = 1000.0, g.uniform(115, 165), g.uniform(0.60, 0.72)
    z = np.linspace(0, 1, 46)
    r = R * (z ** g.uniform(0.75, 0.95)) * np.sqrt(np.clip((1 - z) / (1 - f), 0, None)) * (1 / (f ** 0.85))
    r = np.minimum(r, R * np.sqrt(np.clip(1 - ((z - f) / np.where(z < f, f, 1 - f)) ** 2, 0, 1)) ** 0.9)
    r = np.maximum(r, 0.5)
    prof = np.stack([(z - 0.5) * L, r], 1)
    band = set(int(i) for i in g.choice(np.arange(6, 32), int(g.integers(3, 6)), replace=False))
    flat = g.uniform(0.72, 1.0)
    with c.at(size(1.0, flat, 1.0)):
        c.lathe(prof, 72, [None if i in band else "plate" for i in range(len(prof) - 1)], smooth=True)
        for i in band:
            glow_ring(c, prof[i, 0], prof[i, 1], prof[i + 1, 0], prof[i + 1, 1])
            c.lathe([(prof[i, 0] - 2, prof[i, 1] + 0.5), (prof[i, 0] - 2, prof[i, 1] + 5), (prof[i, 0] + 2, prof[i, 1] + 5), (prof[i, 0] + 2, prof[i, 1] + 0.5)], 72, "plate")
    y = float(np.interp(f * L - L / 2, prof[:, 0], prof[:, 1])) * flat * 0.90      # the garden lies in the back, flush with it
    p = outline(R * 0.40, L * 0.13, 2.2, 48, 0, (f - 0.5) * L)
    tier(c, y - 20, y + 14, outline(R * 0.50, L * 0.165, 2.2, 48, 0, (f - 0.5) * L), p, side="plate", top=None)
    land(c, p, y + 14, "solar")
    lamps(c, p, y + 17, 14, 4, "warm")
    c.lamp((0, 0, L / 2), 7, "white")
    if g.random() < 0.6:                                      # rings that go with her, joined to nothing
        for k in range(int(g.integers(1, 4))):
            q, w = -0.34 * L + 70 * k, R * (0.62 + 0.10 * k)
            c.lathe([(q - 7, w + 6), (q + 7, w + 6), (q + 9, w), (q + 7, w - 6), (q - 7, w - 6), (q - 9, w)], 72, ["plate", "plate", "plate", None, "plate", "plate"], closed=True)
            glow_ring(c, q - 7, w - 6, q + 7, w - 6, inward=True)


def prism(c):
    """A bar of three, four or five sides, wound by a quarter turn from stern to bow; light runs along the edges."""
    g = c.rng
    L, k, w = 1400.0, int(g.integers(3, 6)), g.uniform(70, 120)
    twist, m = g.uniform(70, 130) * g.choice([-1, 1]), 70
    z = np.linspace(-0.5, 0.5, m)
    r = w * (1 - (2 * np.abs(z)) ** 5) ** 0.4 * (0.85 + 0.3 * np.cos(np.pi * z)) + 3
    e = 0.10
    for i in range(k):
        for a0, a1, reg in ((i + e, i + 1 - e, "deck" if i % 2 == 0 else "plate"), (i - e, i + e, "vane")):
            s = np.linspace(a0, a1, 7)
            f = s - np.floor(s)                                # from corner to corner of the polygon, the corner rounded
            q = np.cos(np.pi / k) / np.cos(2 * np.pi / k * (f - 0.5))
            q = np.minimum(q, 0.90)
            t = 2 * np.pi / k * s[None] + np.radians(twist) * z[:, None]
            P = np.stack([r[:, None] * q * np.cos(t), r[:, None] * q * np.sin(t), np.repeat(z[:, None] * L, len(s), 1)], -1)
            sheet(c, np.swapaxes(P, 0, 1)[:, ::-1], reg, whole=reg == "vane")
    for s in (-1, 1):
        c.lamp((0, 0, s * L * 0.502), 10, "white")


def flower(c):
    """A ship like a flower: a core with a crown of lights, and beside it (FLOWER) one petal for the scene to set round."""
    g = c.rng
    c.frame = (np.array([-FLOWER / 2, 0, 0]), 2 * FLOWER)
    c.lathe(np.stack([np.linspace(-420, 420, 40), 14 + 74 * np.sin(np.linspace(0.05, np.pi - 0.05, 40)) ** 1.4], 1), 48, "plate", smooth=True)
    for z, r in ((-120, 88), (0, 96), (120, 88)):
        c.lathe([(z - 14, r - 4), (z - 14, r + 6), (z + 14, r + 6), (z + 14, r - 4)], 48, ["plate", None, "plate"])
        glow_ring(c, z - 14, r + 6, z + 14, r + 6, 48)
    for t in range(3):
        for a in np.arange(12) * 30 + 15 * t:
            r, q = np.radians(a), 40 + 22 * t
            c.tube((q * np.cos(r), q * np.sin(r), 330 - 20 * t), (1.9 * q * np.cos(r), 1.9 * q * np.sin(r), 440 + 20 * t), 2.2, "plate", 6)
            c.lamp((1.9 * q * np.cos(r), 1.9 * q * np.sin(r), 440 + 20 * t), 9, "warm" if t else "white")
    u, v = np.meshgrid(np.linspace(-1, 1, 33), np.linspace(0, 1, 49))
    w = 165 * np.sin(np.pi * v ** 0.72) ** 0.8 + 6
    x, y = u * w, 640 * v                                      # the petal stands on its foot, leaning out by itself
    z = 95 * v ** 2 - 60 * (u * w / 170) ** 2 + 7 * np.cos(7 * u) * v
    P = np.stack([x, y, z], -1)
    with c.at(move(-FLOWER, 0, 0)):
        sheet(c, P, "name", fine=0.8)                         # inside: gardens
        Q = P + np.array([0, 0, -9.0])
        sheet(c, Q[:, ::-1], "plate")
        rim = np.concatenate([P[:, 0], P[-1, 1:], P[::-1, -1][1:]])
        sheet(c, np.stack([rim, rim + np.array([0, 0, -9.0])]), "vane", whole=True)
        for k in (-0.5, 0.0, 0.5):                            # its veins carry the light
            j = int((k + 1) * 16)
            c.struts(P[2:-3, j] + (0, 0, 1.5), P[3:-2, j] + (0, 0, 1.5), 2.6, "vane")
    assert FLOWER > 600


def needle(c):
    """A courier: a needle six hundred metres long, three plain rings that go with it."""
    g = c.rng
    L, R = 600.0, g.uniform(13, 19)
    z = np.linspace(0, 1, 40)
    c.lathe(np.stack([(z - 0.5) * L, 0.4 + R * np.sin(np.pi * z ** 0.8) ** 0.7], 1), 40, "plate", smooth=True)
    for k in np.sort(g.uniform(-0.40, 0.10, int(g.integers(2, 5)))):
        w = R * g.uniform(2.0, 3.6)
        c.lathe([(k * L - 5, w + 2), (k * L + 5, w + 2), (k * L + 5, w - 2), (k * L - 5, w - 2)], 56, ["plate", "plate", None, "plate"], closed=True)
        glow_ring(c, k * L - 5, w - 2, k * L + 5, w - 2, 56, inward=True)
    for k in np.linspace(0.02, 0.36, 6):
        glow_ring(c, k * L - 1.2, R * 1.03, k * L + 1.2, R * 1.03, 40)
    c.lamp((0, 0, L / 2), 4, "white")
    c.lamp((0, 0, -L / 2), 5, "blue")


def glasshouse(c):
    """A long hull of panes with a wood in it: hoops, ribs, gardens in three floors, seen through by the light."""
    g = c.rng
    b, a = 1500.0, g.uniform(330, 430)
    p = lambda k, z=0: outline(a * k, b * (0.1 + 0.9 * k), 2.6, 80, 0, z)
    keel(c, a, b, 2.6, -260, -60, 0.4, k=80)
    wall(c, p(1), -60, -44, "vane", whole=True)
    s = np.linspace(0, np.pi / 2, 9)
    for i in range(3):
        land(c, p(0.94 - 0.13 * i), -40 + 74 * i, "name", None if i == 2 else p(0.50), rows=6)
        town(c, p(0.90 - 0.13 * i), -40 + 74 * i, 60, 52, 9, 0.9)
        wall(c, p(0.94 - 0.13 * i), -58 + 74 * i, -40 + 74 * i, "deck")
    for s0, s1 in zip(s[:-1], s[1:]):                          # the panes stand open, every third is glass
        A, B = p(0.02 + 0.98 * np.cos(s0)), p(0.02 + 0.98 * np.cos(s1))
        y0, y1 = -44 + 330 * np.sin(s0), -44 + 330 * np.sin(s1)
        P0, P1 = np.stack([A[:, 0], np.full(80, y0), A[:, 1]], -1), np.stack([B[:, 0], np.full(80, y1), B[:, 1]], -1)
        c.struts(P0, np.roll(P0, -1, 0), 2.4, "truss")
        c.struts(P0[::2], P1[::2], 2.0, "truss")
        for j in range(80):
            if g.random() < 0.20:
                k = (j + 1) % 80
                c.face(P0[k], P0[j], P1[j], P1[k], "solar", fit=int(g.integers(6)))
    lamps(c, p(1), -30, 36, 7, "warm")


# ---- kits ---------------------------------------------------------------------------------------------------------------
def _machine(k):
    """One of the machine folk: a body no longer than an arm, plain and exact."""
    def make(c):
        g = np.random.default_rng(900 + k)
        t = k % 9
        if t == 0:                                            # a lozenge
            c.box((0, 0, 0), (0.34, 0.12, 0.62), "plate", bevel=0.05)
            c.box((0, 0.062, 0.02), (0.22, 0.012, 0.44), "vane")
        elif t == 1:                                          # a disc
            with c.at(turn("x", -90)):
                c.lathe([(-0.06, 0.02), (-0.05, 0.20), (0.0, 0.26), (0.05, 0.20), (0.06, 0.02)], 40, "plate", smooth=True)
                c.lathe([(-0.008, 0.263), (0.008, 0.263)], 40, "vane")
        elif t == 2:                                          # a tile
            c.box((0, 0, 0), (0.42, 0.42, 0.07), "accent", bevel=0.02)
            c.box((0, 0, 0), (0.44, 0.02, 0.075), "vane")
        elif t == 3:                                          # an egg
            z = np.linspace(-1, 1, 25)
            c.lathe(np.stack([z * 0.30, np.maximum(0.19 * np.sqrt(np.clip(1 - z * z, 0, 1)) * (1 - 0.18 * z), 1e-3)], 1), 36, ["vane" if i in (8, 9) else "plate" for i in range(24)], smooth=True)
        elif t == 4:                                          # a bundle of rods
            for a in range(7):
                x, y = (0, 0) if a == 0 else (0.085 * np.cos(a * np.pi / 3), 0.085 * np.sin(a * np.pi / 3))
                l = 0.30 if a == 0 else 0.18 + 0.10 * g.random()
                c.tube((x, y, -l), (x, y, l), 0.034, "plate" if a else "vane", 12, caps="plate")
        elif t == 5:                                          # a folded sheet
            q = np.array([(-0.26, 0.10), (-0.09, -0.06), (0.09, 0.10), (0.26, -0.06)])
            for (x0, y0), (x1, y1) in zip(q[:-1], q[1:]):
                c.face((x0, y0, 0.26), (x1, y1, 0.26), (x1, y1, -0.26), (x0, y0, -0.26), "accent")
                c.face((x1, y1 - 0.012, 0.26), (x0, y0 - 0.012, 0.26), (x0, y0 - 0.012, -0.26), (x1, y1 - 0.012, -0.26), "plate")
            for x, y in q:
                c.tube((x, y - 0.006, -0.27), (x, y - 0.006, 0.27), 0.012, "vane", 8)
        elif t == 6:                                          # two rings, one in the other
            for r, e in ((0.27, 0), (0.18, 90)):
                with c.at(turn("x", e)):
                    c.lathe([(-0.03, r + 0.02), (0.03, r + 0.02), (0.03, r - 0.02), (-0.03, r - 0.02)], 44, ["plate", "plate", "vane", "plate"], closed=True)
            c.ball((0, 0, 0), 0.08, "accent", 24)
        elif t == 7:                                          # a long box with a waist
            for s in (-1, 1):
                c.box((0, 0, s * 0.17), (0.20, 0.20, 0.26), "plate", bevel=0.03)
            c.box((0, 0, 0), (0.13, 0.13, 0.12), "vane")
        else:                                                 # a pebble with a hole
            with c.at(turn("y", 90)):
                a = np.linspace(0, 2 * np.pi, 21)[:-1]
                c.lathe(np.stack([0.07 * np.sin(-a), 0.19 + 0.09 * np.cos(-a)], 1)[::-1], 44, "accent", closed=True, smooth=True)
    return make


def machine_folk(c):
    """Twenty-seven of the machine folk, each in its cell (kits.py)."""
    kit(c, 3, 0.8, [_machine(k) for k in range(27)])


def _pod(k):
    """A module: a room of glass and pale skin with a rounded nose, ten to thirty metres long."""
    def make(c):
        g = np.random.default_rng(70 + k)
        L, w, h = g.uniform(14, 26), g.uniform(7, 11), g.uniform(4.5, 7)
        n = g.uniform(2.4, 4.5)
        s = np.linspace(0, np.pi / 2, 6)
        for lo, sg in ((-0.42 * h, -1), (0.0, 1)):
            for s0, s1 in zip(s[:-1], s[1:]):
                e = 0.42 * h if sg < 0 else 0.58 * h
                p = [outline(w / 2 * np.cos(t) + 0.01, L / 2 * (0.3 + 0.7 * np.cos(t)), n, 32) for t in (s0, s1)]
                y = [sg * e * np.sin(t) for t in (s0, s1)]
                glass = sg > 0 and s0 < 0.9
                if sg > 0:
                    wall(c, p[0], y[0], y[1], "solar" if glass else "plate", p[1])
                else:
                    wall(c, p[1], y[1], y[0], "plate", p[0])
        wall(c, outline(w / 2 * 1.02, L / 2 * 1.01, n, 32), -0.03 * h, 0.03 * h, "vane", whole=True)
        for x in (-1, 1):
            c.lamp((x * w * 0.36, -0.1 * h, -L * 0.47), 0.7, "blue")
    return make


def pod_swarm(c):
    """Twenty-seven modules (kits.py): pitch 34 m."""
    kit(c, 3, 34.0, [_pod(k) for k in range(27)])


def _block(k):
    """A block of the loose hull: rooms round it, on top a park, a town, a lake or a wood."""
    def make(c):
        g = np.random.default_rng(300 + k)
        a, b, h = g.uniform(360, 470), g.uniform(420, 490), g.uniform(110, 190)
        p = outline(a, b, 7, 56)
        wall(c, p, -h, h, "deck", rows=3)
        land(c, p, -h, "plate", down=True)
        wall(c, outline(a * 1.01, b * 1.01, 7, 56), -10, 10, "vane", whole=True)
        land(c, p, h, "name", rows=9)
        wall(c, p, h, h + 9, "plate")
        t = k % 4
        if t == 0:
            town(c, p, h, 90, 300 - h, 22, 0.8)
        elif t == 1:
            lake(c, 0, 0, h, a * 0.6, b * 0.6)
            town(c, p, h, 24, 60, 12, 0.92, 0.7)
        elif t == 2:
            q = outline(a * 0.6, b * 0.6, 5, 56)
            tier(c, h, h + 90, q, side="deck", top="name", rail=6)
            spires(c, q, h + 90, 3, 480 - h - 95, 12, 0.6)
        else:
            town(c, p, h, 40, 90, 16, 0.85)
            spires(c, p, h, 4, 480 - h, 13, 0.7)
        lamps(c, p, h + 12, 16, 9, "warm")
    return make


def loose_hull(c):
    """Twenty-seven blocks of a hull that nothing but force holds together (kits.py), pitch 1000 m."""
    kit(c, 3, 1000.0, [_block(k) for k in range(27)])


def _guest(k):
    """One hull of the great meeting, made small enough for its cell: every one another shape."""
    def make(c):
        g = np.random.default_rng(500 + 7 * k)
        old, c.rng = c.rng, g
        t = k % 9
        if t == 0:                                            # terraces
            b, a, n = 430, g.uniform(110, 170), g.uniform(2.4, 5)
            keel(c, a, b, n, -90, -20, 0.5, k=48)
            wall(c, outline(a, b, n, 48), -20, -12, "vane", whole=True)
            y, f = -12, 1.0
            for i in range(4):
                p, q = outline(a * f, b * (0.3 + 0.7 * f), n, 48), outline(a * (f - 0.17), b * (0.3 + 0.7 * (f - 0.17)), n, 48)
                tier(c, y, y + 22, p, side="deck", top="name", inner=q if i < 3 else None)
                y, f = y + 22, f - 0.17
            town(c, outline(a * (f + 0.17), b * 0.5, n, 48), y, 40, 90, 7, 0.7)
        elif t == 1:                                          # a drop
            with scaled(c, 0.86):
                drop(c)
        elif t == 2:                                          # a wound bar
            with scaled(c, 0.62):
                prism(c)
        elif t == 3:                                          # decks
            for i in range(6):
                f = 0.6 + 0.4 * np.sin(np.pi * (i + 0.8) / 6.6)
                p = outline(150 * f, 400 * f, 2.4, 48)
                wall(c, p, i * 42 - 118, i * 42 - 110, "deck")
                land(c, p, i * 42 - 110, "name", rows=5)
                land(c, p, i * 42 - 118, "plate", down=True, rows=3)
                town(c, p, i * 42 - 110, 14, 22, 6)
        elif t == 4:                                          # a ring round a ball
            with c.at(turn("x", g.uniform(50, 90))):
                R = g.uniform(300, 380)
                c.lathe([(-34, R + 16), (34, R + 16), (34, R - 16), (-34, R - 16)], 96, ["deck", "plate", "name", "plate"], closed=True)
            c.ball((0, 0, 0), g.uniform(90, 150), "plate", 40)
        elif t == 5:                                          # a shell of slices
            for i, z in enumerate(np.linspace(-360, 360, 15)):
                r = 170 * np.sqrt(max(1 - (z / 400) ** 2, 0.02))
                c.lathe([(z - 13, r * 0.96), (z - 9, r), (z + 9, r), (z + 13, r * 0.96)], 48, ["plate", "deck", "plate"])
                c.lathe([(z - 13, 1), (z - 13, r * 0.96)], 48, "plate")
                c.lathe([(z + 13, r * 0.96), (z + 13, 1)], 48, "plate")
            c.tube((0, 0, -400), (0, 0, 400), 30, "vane", 24)
        elif t == 6:                                          # two cones, nose to nose
            z = np.linspace(-430, 430, 30)
            c.lathe(np.stack([z, 8 + 160 * (np.abs(z) / 430) ** 1.3 * (1 - (np.abs(z) / 432) ** 12)], 1), 56, ["vane" if i in (13, 14, 15) else "plate" if i % 5 else "deck" for i in range(29)], smooth=True)
        elif t == 7:                                          # an arrow of three blades
            for i in range(3):
                with c.at(turn("z", 120 * i + 90)):
                    u, v = np.meshgrid(np.linspace(0, 1, 12), np.linspace(0, 1, 26))
                    x, zz = 10 + u * 230 * (1 - v) ** 0.8, (v - 0.5) * 860 - 60 * u * (1 - v)
                    P = np.stack([x, 10 * (1 - u), zz], -1)
                    sheet(c, P[:, ::-1], "plate")
                    sheet(c, P * (1, -1, 1), "deck")
            c.tube((0, 0, -400), (0, 0, 430), 14, "vane", 16, r1=2)
        else:                                                 # an arch
            with scaled(c, 0.15):
                horseshoe(c)
        c.rng = old
    return make


def great_meeting(c):
    """Twenty-seven hulls, each of another kind (kits.py), pitch 1000 m."""
    kit(c, 3, 1000.0, [_guest(k) for k in range(27)])


# ---- the sheet ----------------------------------------------------------------------------------------------------------
def pictures(out, spec, rng):
    """The regions as these hulls need them (see above).  spec: hull, accent (the band's light), land, sea."""
    rgb, Canvas, noise = atlas.rgb, atlas.Canvas, atlas.noise
    hull, glow = rgb(spec["hull"]), rgb(spec.get("bloom", "bfe4ff"))
    tone = [rgb(t) for t in spec.get("tone", ("ffd9a0", "ffe9cc", "fff4e0"))]
    # the skin: one piece, a breath of cloud in it, hairlines far apart and a few lit ports
    c = Canvas(1536, 1536, hull, 0.26, 0.12)
    c.a *= (0.955 + 0.09 * noise(rng, 1536, 1536, 420, 3))[..., None]
    for i in range(0, 1536, 256):
        c.rect(i, 0, 1, 1536, mul=0.90, dz=-0.5)
        c.rect(0, i, 1536, 1, mul=0.90, dz=-0.5)
    for _ in range(46):
        x, y, n = int(rng.integers(0, 190)) * 8, int(rng.integers(0, 190)) * 8, int(rng.integers(3, 22))
        for i in range(n):
            c.rect(x + 7 * i, y, 3, 2, col=tone[int(rng.integers(3))], emis=0.75)
    for _ in range(9):                                        # a panel in another shade
        c.rect(int(rng.integers(6)) * 256, int(rng.integers(6)) * 256, 256, 256, mul=rng.uniform(0.93, 1.05), rough=0.34)
    out["plate"] = c
    # terraces: parapet, hedge, rooms
    D = atlas.DECK
    c = Canvas(1536, 768, hull * 0.95, 0.4, 0.05)
    leaf = [rgb(t) for t in ("4f7a3c", "6f8f45", "3c6440", "87984c")]
    for y in range(0, 768, D):
        c.rect(0, y, 1536, 7, dz=3)                           # the parapet
        c.rect(0, y + 7, 1536, D - 7, col=hull * 0.30, dz=-3)
        x = 0
        while x < 1536:                                       # rooms, in groups
            w = int(rng.integers(5, 26))
            if rng.random() < 0.62:
                t, k = tone[int(rng.integers(3))], rng.uniform(0.35, 1.0)
                c.rect(x, y + 11, w - 2, 9, col=t * k, emis=0.85 * k, rough=0.2)
            x += w
        x = 0
        while x < 1536:                                       # what hangs over the parapet
            w = int(rng.integers(10, 90))
            if rng.random() < 0.45:
                c.rect(x, y + 3, w, int(rng.integers(5, 11)), col=leaf[int(rng.integers(4))] * rng.uniform(0.7, 1.15), rough=0.9, dz=1)
            x += w
    out["deck"] = c
    # inside a bay: pale depth, rails of light, things parked
    c = Canvas(1536, 768, hull * 0.42, 0.5, 0.2)
    c.a *= (0.6 + 0.6 * noise(rng, 768, 1536, 90, 3))[..., None]
    for x in range(0, 1536, 96):
        c.rect(x, 0, 7, 768, mul=1.8, dz=6)
    for y in (90, 340, 590):
        c.rect(0, y, 1536, 5, col=glow, emis=0.9)
        for x in range(12, 1536, 96):
            if rng.random() < 0.7:
                w, h = rng.integers(30, 74), rng.integers(30, 90)
                c.rect(x, y + 180 - h, w, h, col=hull * rng.uniform(0.5, 1.1), dz=5)
                c.rect(x + 3, y + 180 - h // 2, w - 6, 3, col=tone[int(rng.integers(3))], emis=0.9)
    out["dark"] = c
    # a band of light: brightest in the middle, divided finely
    yy = np.abs(np.linspace(-1, 1, 384))[:, None]
    c = Canvas(768, 384, glow, 0.3, 0.0)
    k = np.clip(1.15 - yy, 0, 1) ** 0.7 * (0.82 + 0.18 * np.cos(np.arange(768)[None] * 2 * np.pi / 24))
    c.a = np.clip(glow * k[..., None] + 0.25 * k[..., None] ** 4, 0, 1)
    c.e = np.clip(k, 0, 1)
    out["vane"] = c
    # parkland from above: meadow, woods, paths, ponds, farms
    H, W = 512, 1536
    base = [rgb(t) for t in spec.get("land", ("6f8a42", "8fa050", "41653a"))]
    n1, n2, n3 = noise(rng, H, W, 210, 4), noise(rng, H, W, 90, 5), noise(rng, H, W, 7, 2)
    c = Canvas(W, H, base[0], 0.9, 0.0)
    m = np.clip((n1 - 0.40) * 5, 0, 1)[..., None]
    c.a = base[0] * (1 - m) + base[1] * m
    wood = np.clip((n2 - 0.50) * 16, 0, 1)
    c.a = c.a * (1 - wood[..., None]) + base[2] * wood[..., None] * (0.55 + 0.75 * n3[..., None])
    c.z = wood * (4 + 6 * n3)
    pond = np.clip((0.335 - n2) * 40, 0, 1)
    c.mask(pond, rgb(spec.get("sea", "2f6f86")), rough=0.08)
    path = np.exp(-((np.abs(n1 - 0.5) + 0.6 * np.abs(n2 - n1) * 0) / 0.006) ** 2) + np.exp(-(np.abs(n2 - 0.42) / 0.006) ** 2)
    c.mask(np.clip(path, 0, 1) * (1 - wood) * (1 - pond), hull * 0.95, rough=0.8, alpha=0.75)
    for _ in range(150):
        x, y = int(rng.integers(W - 12)), int(rng.integers(H - 12))
        if wood[y, x] < 0.5 and pond[y, x] < 0.1:
            c.rect(x, y, rng.integers(3, 9), rng.integers(3, 9), col=hull, dz=5, rough=0.6)
            c.rect(x + 1, y + 1, 2, 2, col=tone[0], emis=0.9)
    out["name"] = c
    # a town's roofs, or (alps) heights: meadow, wood, rock, snow from the bottom of the picture to its top
    if spec.get("alps"):
        v = 1 - np.linspace(0, 1, 768)[:, None] + 0.10 * (noise(rng, 768, 768, 60, 4) - 0.5)
        c = Canvas(768, 768, base[0], 0.9, 0.0)
        f = noise(rng, 768, 768, 14, 4)
        for lo, col in ((0.03, base[1]), (0.10, base[2]), (0.30, rgb("7d7468")), (0.42, rgb("5f5a57")), (0.60, rgb("eef2f6"))):
            c.mask(np.clip((v - lo) * 26 + (f - 0.5) * 3, 0, 1), col)
        c.a *= (0.72 + 0.56 * f)[..., None]
        c.z = f * 14
    else:
        c = Canvas(768, 768, hull * 0.9, 0.6, 0.05)
        for x in range(0, 768, 24):
            for y in range(0, 768, 24):
                r = rng.random()
                w, h = rng.integers(10, 22, 2)
                c.rect(x + 1, y + 1, w, h, col=hull * rng.uniform(0.7, 1.1) if r < 0.55 else leaf[int(rng.integers(4))] * rng.uniform(0.7, 1.1), dz=3 if r < 0.55 else 1, rough=0.6 if r < 0.55 else 0.95)
                if r < 0.30:
                    c.rect(x + 3, y + 3, 3, 3, col=tone[int(rng.integers(3))], emis=0.9)
    out["can"] = c
    # water
    c = Canvas(768, 768, rgb(spec.get("sea", "2f6f86")), 0.07, 0.0)
    f = noise(rng, 768, 768, 26, 4)
    c.a *= (0.75 + 0.5 * noise(rng, 768, 768, 190, 3))[..., None]
    c.z = f * 5
    out["accent"] = c
    # panes, rooms behind them
    c = Canvas(768, 512, rgb("26343c"), 0.10, 0.2)
    for x in range(0, 768, 32):
        for y in range(0, 512, 32):
            k = rng.random()
            c.rect(x + 2, y + 2, 28, 28, col=tone[int(rng.integers(3))] * (0.25 + 0.6 * k) if k > 0.35 else leaf[int(rng.integers(4))] * 0.6, emis=0.75 * k if k > 0.35 else 0.0, dz=-2)
    out["solar"] = c
    c = Canvas(768, 384, hull * 0.9, 0.35, 0.3)
    out["truss"] = c
    keep = dict(out)
    interiors.pictures(keep, dict(spec, floor="6a6c66"), rng, "promenade")
    out["rock"] = keep["rock"]


CLASSES = dict(terrace_hull=terrace_hull, canyon_hull=canyon_hull, plate_hull=plate_hull, horseshoe=horseshoe, sea_lens=sea_lens,
               mountain_hull=mountain_hull, drop=drop, prism=prism, flower=flower, needle=needle, glasshouse=glasshouse,
               machine_folk=machine_folk, pod_swarm=pod_swarm, loose_hull=loose_hull, great_meeting=great_meeting)
LENGTHS = dict(terrace_hull=12000.0, canyon_hull=12000.0, plate_hull=10000.0, horseshoe=6600.0, sea_lens=4000.0, mountain_hull=10400.0,
               drop=1000.0, prism=1400.0, flower=1300.0, needle=600.0, glasshouse=3000.0, machine_folk=2.4, pod_swarm=102.0,
               loose_hull=3000.0, great_meeting=3000.0)
TEXELS = {k: 6000.0 for k in CLASSES}
TEXELS.update(machine_folk=2600.0, pod_swarm=2600.0, loose_hull=6500.0, great_meeting=6500.0)
PICTURES = {k: pictures for k in CLASSES}
SHADES = {k: kit_shade for k in ("machine_folk", "pod_swarm", "loose_hull", "great_meeting")}
