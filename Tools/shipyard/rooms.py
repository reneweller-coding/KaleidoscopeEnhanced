#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Rooms aboard: a freighter's bridge, a liner's lounge with a window on the sky, and a station's farm.

The bridge and the lounge stand as they are drawn: x across, y up, z towards the window; the window is a hole, so
whatever a scene puts outside is seen through it.  The lounge lies in a crew ring, whose floor rises to both sides.
The farm is a hall inside a wheel like those of interiors.py, laid out with the same functions.
"""
import numpy as np

from core import basis, move, turn, size
import atlas
import interiors
from interiors import at, strip, beam, floor, crowd, leaves

FRAME = 44.0                                                 # metres that make one unit of the bridge's and the lounge's files
RING = 95.0                                                  # radius of the ring the lounge lies in


def wrap(c, secs, cell, n=14):
    """A soft body round z through ellipses (z, half width, half depth[, x, y]), dressed in one of nine cloths."""
    a = np.linspace(0, 2 * np.pi, n + 1)
    s = np.array([tuple(q) + (0.0,) * (5 - len(q)) for q in secs], float)
    P = np.stack([s[:, 3:4] + np.cos(a) * s[:, 1:2], s[:, 4:5] + np.sin(a) * s[:, 2:3], np.repeat(s[:, :1], n + 1, 1)], -1)
    du, dv = np.gradient(P, axis=1), np.gradient(P, axis=0)
    du[:, 0] = du[:, -1] = 0.5 * (P[:, 1] - P[:, -2])
    N = np.cross(du, dv)
    N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-9)
    x, y, w, h = c.window("can", cell)
    U, V = np.meshgrid(1 - np.abs(np.linspace(-1, 1, n + 1)), np.linspace(1, 0, len(s)))
    c.grid(P, np.stack([x + 8 + U * (w - 16), y + 8 + V * (h - 16)], -1), N)


SKINS, HAIR, SUITS = (6, 7), 8, (0, 1, 2, 3, 4, 5)           # which of the nine cloths is what (cloths())


def body(c, suit, skin):
    """Hips to crown, from z = 0 up; it looks along -y."""
    wrap(c, [(-0.02, 0.15, 0.10), (0.06, 0.185, 0.125), (0.18, 0.165, 0.112), (0.32, 0.18, 0.118), (0.45, 0.215, 0.115), (0.52, 0.19, 0.095), (0.555, 0.09, 0.075), (0.575, 0.058, 0.058)], suit)
    wrap(c, [(0.55, 0.052, 0.055), (0.62, 0.052, 0.058), (0.645, 0.062, 0.075, 0, -0.010), (0.69, 0.075, 0.092, 0, -0.012), (0.75, 0.080, 0.100, 0, -0.008), (0.81, 0.072, 0.092), (0.845, 0.045, 0.06), (0.86, 0.004, 0.004)], skin)
    wrap(c, [(0.62, 0.060, 0.045, 0, 0.040), (0.70, 0.084, 0.080, 0, 0.026), (0.77, 0.090, 0.100, 0, 0.012), (0.83, 0.080, 0.098, 0, 0.004), (0.87, 0.05, 0.065), (0.882, 0.004, 0.004)], HAIR)


def limbs(c, pts, r, cloth):
    """An arm or a leg: soft bars from joint to joint."""
    for (p, q), (r0, r1) in zip(zip(pts[:-1], pts[1:]), zip(r[:-1], r[1:])):
        d = np.asarray(q, float) - p
        L = np.linalg.norm(d)
        s, u = basis(d)
        M = np.eye(4)
        M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = s, u, d / L, p
        with c.at(M):
            wrap(c, [(-r0 * 0.9, 0.003, 0.003), (-0.5 * r0, r0 * 0.8, r0 * 0.8), (0, r0, r0), (L, r1, r1), (L + 0.5 * r1, r1 * 0.8, r1 * 0.8), (L + r1 * 0.9, 0.003, 0.003)], cloth, 9)


def seated(c, x, y, z, yaw, suit=0, back=True):
    """Someone sitting, looking along +z before the turn; their chair with them unless they have a sofa."""
    g = c.rng
    skin = int(g.choice(SKINS))
    with c.at(move(x, y, z), turn("y", yaw)):
        if back:
            c.tube((0, 0, 0), (0, 0.42, 0), 0.07, "truss", 8)
            c.box((0, 0.05, 0), (0.62, 0.08, 0.62), "truss", bevel=0.03)
            c.box((0, 0.47, 0.02), (0.56, 0.12, 0.54), "dark", bevel=0.04)
            with c.at(move(0, 0.55, -0.27), turn("x", -9)):
                c.box((0, 0.34, 0), (0.52, 0.66, 0.11), "dark", bevel=0.05)
                c.box((0, 0.76, 0.01), (0.28, 0.16, 0.09), "dark", bevel=0.04)
            for s in (-1, 1):
                c.box((0.33 * s, 0.72, 0.05), (0.09, 0.05, 0.40), "truss", bevel=0.02)
        with c.at(move(0, 0.56, -0.06), size(g.uniform(0.96, 1.04))):
            with c.at(turn("x", -90 - g.uniform(0, 9)), turn("z", 180 + g.uniform(-12, 12))):
                body(c, suit, skin)
            for s in (-1, 1):
                k = 0.10 * s
                limbs(c, [(k, 0.03, 0.04), (k * 1.4, 0.06, 0.46), (k * 1.4, -0.40, 0.50)], (0.092, 0.070, 0.052), suit)
                limbs(c, [(k * 1.4, -0.42, 0.50), (k * 1.5, -0.45, 0.63)], (0.052, 0.045), HAIR)
                e, w = np.array((0.28 * s, 0.23, 0.08)), np.array((0.17 * s, 0.24 + g.uniform(-0.05, 0.07), 0.36))
                limbs(c, [(0.20 * s, 0.47, -0.02), e, w], (0.058, 0.048, 0.036), suit)
                limbs(c, [w, w + (-0.02 * s, 0.0, 0.09)], (0.036, 0.030), skin)


def standing(c, suit=None):
    """Someone on their feet at the origin, looking along +z."""
    g = c.rng
    suit, skin = int(g.choice(SUITS)) if suit is None else suit, int(g.choice(SKINS))
    with c.at(size(g.uniform(0.94, 1.05))):
        with c.at(move(0, 0.90, 0), turn("x", -90), turn("z", 180 + g.uniform(-10, 10))):
            body(c, suit, skin)
        for s in (-1, 1):
            k = 0.095 * s
            limbs(c, [(k, 0.92, 0), (k * 1.15, 0.48, 0.02), (k * 1.2, 0.08, 0)], (0.095, 0.068, 0.050), (suit + 3) % 6 if g.random() < 0.5 else suit)
            limbs(c, [(k * 1.2, 0.045, -0.02), (k * 1.4, 0.035, 0.14)], (0.050, 0.042), HAIR)
            e = np.array((0.26 * s, 1.12, g.uniform(-0.06, 0.04)))
            w = e + (g.uniform(-0.12, 0.02) * s, g.uniform(-0.25, 0.10), g.uniform(0.06, 0.24))
            limbs(c, [(0.20 * s, 1.37, 0), e, w], (0.058, 0.047, 0.036), suit)
            limbs(c, [w, w + (0, -0.07, 0.03)], (0.036, 0.030), skin)


def cloths(out, spec, rng):
    """Nine plain cloths in place of the cans: six for clothes, two skins, one for hair and shoes."""
    c = atlas.Canvas(768, 768, (0, 0, 0), 0.9, 0.0)
    for i, q in enumerate(spec.get("clothes", ("8f8a7e", "7a2f2c", "2f4a63", "c2b8a2", "3d3f45", "4f6b58", "c99a7a", "7a5240", "1d1712"))):
        x, y = (i % 3) * 256, (i // 3) * 256
        n = atlas.noise(rng, 256, 256, 60, 3)
        c.a[y:y + 256, x:x + 256] = atlas.rgb(q) * (0.80 + 0.4 * n)[..., None]
        c.z[y:y + 256, x:x + 256] = (6 if i < 6 else 1) * n
        if i < 3:                                             # a belt, a collar
            c.rect(x, y + 214, 256, 9, mul=0.45), c.rect(x, y + 8, 256, 14, mul=0.6)
    out["can"] = c


def screen(c, p, w, h, tilt, yaw, cell, reg="vane"):
    """A display that looks along -z before its turns: its glass, a shell round it."""
    with c.at(move(*p), turn("y", yaw), turn("x", tilt)):
        c.box((0, 0, 0.05), (w + 0.08, h + 0.08, 0.08), {"-z": "dark", "": "truss"}, bevel=0.02)
        c.face((w / 2, -h / 2, 0.0), (-w / 2, -h / 2, 0.0), (-w / 2, h / 2, 0.0), (w / 2, h / 2, 0.0), reg, fit=cell)


def desk(c, x, y, z, w, yaw, cells):
    """A console: a body with a lit strip, a slanted board of keys, screens standing behind it."""
    g = c.rng
    with c.at(move(x, y, z), turn("y", yaw)):
        c.box((0, 0.33, 0.10), (w, 0.66, 0.44), {"z": "dark", "": "plate"}, bevel=0.03)
        c.box((0, 0.10, -0.125), (w * 0.94, 0.05, 0.02), {"-z": "light", "": "dark"}, fit=5)
        n = max(int(round(w / 1.1)), 1)
        for i in range(n):                                   # the board, sloping towards whoever sits there
            u, v = -w / 2 + w * i / n, -w / 2 + w * (i + 1) / n
            c.face((v - 0.01, 0.70, -0.56), (u + 0.01, 0.70, -0.56), (u + 0.01, 0.90, 0.14), (v - 0.01, 0.90, 0.14), "rad", fit=int(g.integers(4)))
        c.face((-w / 2, 0.64, -0.56), (w / 2, 0.64, -0.56), (w / 2, 0.64, 0.14), (-w / 2, 0.64, 0.14), "dark")
        c.box((0, 0.67, -0.57), (w, 0.07, 0.05), "accent")
        c.box((0, 0.80, 0.24), (w, 0.34, 0.20), "plate", bevel=0.03)
        k = len(cells)
        for i, q in enumerate(cells):
            s = w / k
            screen(c, (-w / 2 + s * (i + 0.5), 1.22, 0.30), s * 0.90, s * 0.90 / 2.67 if q < 100 else 0.62, 8, 0, q % 100, "vane" if q < 100 else "solar")


def bridge_room(c):
    """The bridge of a great freighter: a watch of six at their boards, screens, and the whole sky ahead of them."""
    g = c.rng
    c.frame = (np.zeros(3), FRAME)
    c.cell = 0.6
    LOW = -1.0                                               # the pit before the window, where the helm sits
    W = 9.0
    P = [(-W, 4.6), (-6.2, 7.6), (-2.3, 9.0), (2.3, 9.0), (6.2, 7.6), (W, 4.6)]      # the window's line on the floor
    Z0, EDGE = -8.0, 1.6
    c.box((0, -0.15, (Z0 + EDGE) / 2), (2 * W, 0.30, EDGE - Z0), {"+y": "plate", "+z": "hazard", "": "dark"})
    c.box((0, LOW - 0.15, (EDGE + 9.4) / 2), (2 * W, 0.30, 9.4 - EDGE), {"+y": "plate", "": "dark"})
    c.box((0, 0.45 * LOW, EDGE - 0.02), (2 * W, -LOW * 0.9, 0.06), "dark")
    c.box((0, 0.02, EDGE - 0.05), (2 * W, 0.05, 0.10), {"": "light"}, fit=5)
    for x in (-3.4, 3.4):                                    # steps down
        for i in range(3):
            c.box((x, LOW + 0.125 + 0.25 * i, EDGE + 0.75 - 0.27 * i), (1.3, 0.25, 0.27), {"+y": "plate", "": "accent"})
    # the window: sill, five panes between leaning posts, the header with its boards
    SILL, TOP, H = 0.05, 4.3, 5.2
    lean = lambda p, h: np.array([p[0] * (1 + 0.012 * (h - LOW)), h, p[1] + 0.13 * (h - LOW)])
    for a, b in zip(P[:-1], P[1:]):
        c.face(lean(b, LOW), lean(a, LOW), lean(a, SILL), lean(b, SILL), "dark")
        c.face(lean(b, TOP), lean(a, TOP), lean(a, H), lean(b, H), "dark")
        u = np.array([b[0] - a[0], b[1] - a[1]])
        L = np.linalg.norm(u)
        yaw = -np.degrees(np.arctan2(u[1], u[0]))
        mid = (np.array(a) + b) / 2
        for h, t, q in ((SILL, 0.22, "accent"), (TOP, 0.26, "truss")):
            m = lean(mid, h)
            with c.at(move(*m), turn("y", yaw)):
                c.box((0, 0, 0), (L + 0.1, t, 0.42), q, bevel=0.04)
        m = lean(mid, SILL)
        with c.at(move(*m), turn("y", yaw)):                 # an instrument ledge
            c.box((0, -0.18, -0.36), (L * 0.96, 0.10, 0.5), {"+y": "dark", "": "truss"}, bevel=0.02)
            for k in np.arange(-L / 2 + 0.3, L / 2 - 0.2, 0.45):
                if g.random() < 0.6:
                    c.lamp((k, -0.11, -0.5), 0.05, str(g.choice(["amber", "green", "blue", "red"])))
        for k in range(2):                                   # boards hung under the header
            t = (k + 0.5) / 2
            q = np.array(a) + u * t
            m = lean(q, TOP + 0.42)
            screen(c, (m[0], m[1], m[2] - 0.45), L / 2 * 0.86, 0.60, -16, yaw, int(g.integers(4, 12)))
    for i, p in enumerate(P):
        a, b = lean(p, LOW), lean(p, H)
        c.struts([a], [b], 0.12 if 0 < i < 5 else 0.24, "plate")
        c.struts([a + (0, 0, -0.14)], [b + (0, 0, -0.14)], 0.06, "accent")
    # walls and ceiling
    for s in (-1, 1):
        c.box((s * (W + 0.15), (LOW + H) / 2, (Z0 + 5.0) / 2), (0.3, H - LOW, 5.0 - Z0), {"x": "dark", "": "plate"})
        for i, z in enumerate((-6.6, -4.2, -1.8, 0.6, 3.0)):
            c.box((s * (W - 0.12), 2.3, z + 1.2), (0.26, H - 0.2, 0.24), "accent" if i % 2 else "plate", bevel=0.04)
            screen(c, (s * (W - 0.10), 2.75, z), 2.0, 0.75, 0, 90 * s, int(g.integers(12)))
            screen(c, (s * (W - 0.10), 1.75, z), 0.95, 0.95, 0, 90 * s, int(g.integers(6)), "solar") if i % 2 else c.greeble((s * (W - 0.05), 1.2, z - 0.8), (0, 0, 1.6 * s), (0, 0.9, 0), 26, 0.16, lo=0.03, hi=0.12, pipes=3)
        c.greeble((s * (W - 0.02), 3.4, Z0 if s > 0 else 4.4), (0, 0, 12.0 * s), (0, 1.5, 0), 60, 0.25, pipes=8)
        desk(c, s * (W - 1.0), 0, -3.2, 3.2, 90 * s, [100 + int(g.integers(6)), int(g.integers(4)), 100 + int(g.integers(6))])
        seated(c, s * (W - 2.0), 0, -3.2 + 0.4 * s, 90 * s, 1 if s > 0 else 2)
    c.box((0, (LOW + H) / 2, Z0 - 0.15), (2 * W, H - LOW, 0.3), "dark")
    c.box((0, H + 0.1, 0.6), (2 * W, 0.2, 18.0), {"-y": "dark", "": "plate"})
    c.greeble((-W, H, 8.0), (0, 0, -15.5), (2 * W, 0, 0), 150, 0.28, lo=0.01, hi=0.05, pipes=14)
    for x in (-4.6, 4.6):
        c.box((x, H - 0.34, 0), (0.55, 0.10, 11.0), {"-y": "light", "": "truss"}, fit=1)
    for z in np.arange(-6, 7.5, 2.6):
        c.box((0, H - 0.22, z), (2 * W, 0.44, 0.26), "truss")
    # the helm: four boards in the pit, the captain above and behind them, two more at the plot
    for i, x in enumerate((-4.9, -1.75, 1.75, 4.9)):
        z = 6.1 - 0.075 * x * x
        yaw = np.degrees(np.arctan(0.15 * x)) * 0.8
        desk(c, x, LOW, z, 2.5, yaw, [int(g.integers(4)), 100 + i, 4 + int(g.integers(8))][:: 1 if i % 2 else -1])
        t = np.radians(yaw)
        if i != 2 or g.random() < 0.7:
            seated(c, x - 1.35 * np.sin(t), LOW, z - 1.35 * np.cos(t), yaw + g.uniform(-8, 8), [1, 0, 2, 1][i])
    c.box((0, 0.16, -1.0), (3.4, 0.32, 3.0), {"+y": "plate", "": "accent"}, bevel=0.05)
    c.box((0, 0.10, 0.52), (3.0, 0.05, 0.03), {"+z": "light", "": "dark"}, fit=5)
    seated(c, 0, 0.32, -0.9, 0, 2)
    for s in (-1, 1):
        with c.at(move(0.86 * s, 1.18, -0.45), turn("y", -28 * s), turn("x", 58)):
            c.box((0, 0, 0.03), (0.66, 0.46, 0.05), "truss", bevel=0.02)
            c.face((0.31, -0.21, 0.0), (-0.31, -0.21, 0.0), (-0.31, 0.21, 0.0), (0.31, 0.21, 0.0), "solar", fit=int(g.integers(6)))
        c.struts([(0.86 * s, 0.32, -0.45)], [(0.86 * s, 1.15, -0.45)], 0.05)
    for x0, x1 in ((-W, -4.2), (-2.6, 2.6), (4.2, W)):       # the rail over the pit
        n = int((x1 - x0) / 1.2) + 1
        X = np.linspace(x0, x1, n)
        c.struts(np.c_[X, 0 * X, 0 * X + EDGE - 0.15], np.c_[X, 0 * X + 1.0, 0 * X + EDGE - 0.15], 0.025)
        for h in (0.5, 1.0):
            c.struts([(x0, h, EDGE - 0.15)], [(x1, h, EDGE - 0.15)], 0.03, "accent" if h == 1.0 else "truss")
    with c.at(move(-5.4, 0, -0.9)):                          # the plot: a table with a chart in it, two who stand there
        c.box((0, 0.42, 0), (1.5, 0.84, 1.5), {"y": "dark", "": "plate"}, bevel=0.12)
        c.face((-0.62, 0.86, 0.62), (0.62, 0.86, 0.62), (0.62, 0.86, -0.62), (-0.62, 0.86, -0.62), "solar", fit=0)
    for x, z in ((-6.5, -0.4), (-5.1, -2.1), (5.2, -0.6)):
        with c.at(move(x, 0, z), turn("y", 90)):
            standing(c)


def bend(c, r=RING):
    """Lay what has been drawn flat into a ring: the floor rises to both sides."""
    for i in range(len(c.P)):
        P, N = c.P[i], c.N[i]
        a = P[..., 0] / r
        h = r - P[..., 1]
        ca, sa = np.cos(a), np.sin(a)
        c.P[i] = np.stack([h * sa, r - h * ca, P[..., 2]], -1).astype(np.float32)
        c.N[i] = np.stack([ca * N[..., 0] - sa * N[..., 1], sa * N[..., 0] + ca * N[..., 1], N[..., 2]], -1).astype(np.float32)


def shrub(c, k):
    """An indoor tree: a few thin stems, a loose crown of small leaves."""
    g = c.rng
    for _ in range(4):
        top = np.array([g.uniform(-.45, .45), g.uniform(1.5, 2.6), g.uniform(-.45, .45)]) * k
        c.tube((g.uniform(-.12, .12), 0, g.uniform(-.12, .12)), top, 0.030 * k, "dark", 6, r1=0.014 * k)
        for f in (0.62, 0.82, 1.0, 1.12):
            leaves(c, top * f + g.normal(0, 0.12, 3) * k, g.uniform(0.26, 0.46) * k, 95, 0.075 * k)


def sofa(c, x, z, yaw, w=2.4):
    """A sofa, its seat towards +z before the turn."""
    with c.at(move(x, 0, z), turn("y", yaw)):
        c.box((0, 0.24, 0), (w, 0.36, 0.95), "accent", bevel=0.10)
        c.box((0, 0.62, -0.40), (w, 0.62, 0.24), "accent", bevel=0.10)
        for s in (-1, 1):
            c.box((s * (w / 2 - 0.08), 0.46, 0.0), (0.24, 0.52, 0.95), "accent", bevel=0.10)
        c.box((0, 0.05, 0), (w * 0.94, 0.08, 0.8), "dark")


def lounge(c):
    """A liner's lounge: forty metres of window, carpets, plants and lamps, a few people who have come to look."""
    g = c.rng
    c.frame = (np.zeros(3), FRAME)
    c.cell = 0.9
    W, H, ZW, ZB = 21.0, 6.2, 7.0, -7.5
    c.box((0, -0.15, (ZW + ZB) / 2), (2 * W, 0.3, ZW - ZB + 1), {"+y": "name", "": "dark"}, fit=None)
    c.box((0, H + 0.2, (ZW + ZB) / 2), (2 * W, 0.4, ZW - ZB + 1), {"-y": "plate", "": "dark"})
    # the window: a low sill, tall panes between slender posts, a rounded header
    for x in np.arange(-W, W + 0.1, 4.2):
        c.box((x, H / 2, ZW), (0.22, H, 0.5), {"-z": "accent", "": "plate"}, bevel=0.06)
        c.box((x, H - 0.55, ZW - 0.45), (0.16, 1.1, 0.9), "plate", bevel=0.05)
    c.box((0, 0.22, ZW), (2 * W, 0.44, 0.6), {"+y": "accent", "": "plate"}, bevel=0.08)
    c.box((0, H - 0.25, ZW), (2 * W, 0.6, 0.6), "plate", bevel=0.10)
    c.box((0, 1.10, ZW - 0.55), (2 * W, 0.07, 0.10), "accent", bevel=0.02)
    for x in np.arange(-W + 1, W, 2.1):
        c.tube((x, 0, ZW - 0.55), (x, 1.10, ZW - 0.55), 0.03, "truss", 6)
    c.box((0, 0.05, ZW - 0.40), (2 * W, 0.04, 0.10), {"+y": "light", "": "dark"}, fit=1)
    for s in (-1, 1):                                        # the ends: a door each
        c.box((s * W, H / 2, 0), (0.3, H, ZW - ZB), {"x": "plate", "": "dark"})
        c.box((s * (W - 0.2), 1.6, -1.0), (0.3, 3.2, 4.0), {"x": "dock", "": "accent"}, fit=1)
    # behind: the bar, shelves with their light, doors
    c.box((0, H / 2, ZB), (2 * W, H, 0.3), {"+z": "plate", "": "dark"})
    for i in range(5):
        c.box((-8.4 + 4.2 * i, 1.75, ZB + 0.35), (4.0, 3.0, 0.5), {"+z": "solar", "": "accent"}, fit=i)
    c.box((0, 0.55, ZB + 2.4), (17, 1.1, 0.8), {"+y": "plate", "": "accent"}, bevel=0.08)
    c.box((0, 0.10, ZB + 2.85), (16.6, 0.05, 0.04), {"+z": "light", "": "dark"}, fit=1)
    for x in np.arange(-7.5, 7.6, 1.5):
        c.tube((x, 0, ZB + 3.4), (x, 0.72, ZB + 3.4), 0.05, "truss", 8)
        c.box((x, 0.76, ZB + 3.4), (0.42, 0.10, 0.42), "accent", bevel=0.04)
    # the ceiling's lamps: globes at different heights, and a long cove
    for x in np.arange(-W + 2.1, W, 4.2):
        for z in (-3.2, 2.4):
            q = np.array([x + g.uniform(-.8, .8), H - g.uniform(0.9, 1.9), z + g.uniform(-.7, .7)])
            c.tube(q, (q[0], H, q[2]), 0.02, "dark", 5)
            c.lamp(q, g.uniform(0.34, 0.52), "warm")
    c.box((0, H - 0.10, -0.4), (2 * W, 0.08, 0.5), {"-y": "light", "": "truss"}, fit=1)
    # groups to sit in, and the green between them
    for i, x in enumerate(np.arange(-16.8, 17, 8.4)):
        z = 2.4 + g.uniform(-0.5, 0.5)
        sofa(c, x - 1.9, z, 12), sofa(c, x + 1.9, z, -12)
        c.box((x, 0.34, z + 1.7), (1.5, 0.07, 0.9), "plate", bevel=0.03)
        c.box((x, 0.17, z + 1.7), (0.5, 0.30, 0.4), "dark")
        c.lamp((x + 0.4, 0.50, z + 1.75), 0.20, "warm")
        for s in (-1, 1):
            if g.random() < 0.72:
                seated(c, x + s * (1.9 + g.uniform(-0.5, 0.5)), -0.12, z + 0.1, -12 * s + g.uniform(-14, 14), int(g.choice(SUITS)), back=False)
    for x in np.arange(-12.6, 13, 8.4):
        z = 1.6 + g.uniform(-0.4, 0.4)
        c.box((x, 0.30, z), (1.3, 0.60, 1.3), {"+y": "rock", "": "plate"}, bevel=0.10)
        with c.at(move(x, 0.55, z), size(1.0, 1.0, 1.0)):
            shrub(c, g.uniform(0.9, 1.15))
        for _ in range(14):
            leaves(c, (x + g.uniform(-.5, .5), 0.70, z + g.uniform(-.5, .5)), g.uniform(0.14, 0.3), 26, 0.065)
    for x, yaw in ((-14.5, 12), (-13.7, -6), (-6.1, 4), (0.8, -3), (1.5, 9), (2.2, -14), (9.0, 6), (15.3, 0), (16.2, -10), (-19, 20)):
        with c.at(move(x, 0, ZW - 1.25 + g.uniform(-0.25, 0.1)), turn("y", yaw)):
            standing(c)
    for x in (-4.4, -2.6, 3.1, 6.3):
        with c.at(move(x, 0, ZB + 4.2)):
            standing(c)
    for _ in range(5):
        with c.at(move(g.uniform(-W + 2, W - 2), 0, g.uniform(-2.4, -0.6))):
            standing(c)
    bend(c)


def farm_hall(c):
    """A station's farm: racks of green in five storeys along both sides under rosy lamps, water below, a crane that
    tends them.  Laid out as the halls of interiors.py are (at, strip): s along, x across, h up."""
    g = c.rng
    S0, S1, W, H = 0.0, 320.0, 15.0, 13.5
    c.cell = 2.5
    c.inside = interiors.R
    c.frame = (np.zeros(3), 2 * interiors.R)
    floor(c, -W, W, S0, S1, 20.0)
    strip(c, [(-W, H), (-W, 0)], "plate", S0, S1), strip(c, [(W, 0), (W, H)], "plate", S0, S1)
    strip(c, [(W, H), (-W, H)], "dark", S0, S1)
    LANES = ((-11.6, 3.0), (-5.6, 2.4), (5.6, 2.4), (11.6, 3.0))                     # the racks: middle, depth
    for x, d in LANES:
        tall = 5 if abs(x) > 8 else 3
        for k in range(tall):
            h = 0.55 + 2.35 * k
            beam(c, x, h, d, 0.22, "plate", S0, S1)                                    # the trough
            for q in (-1, 1):
                beam(c, x + q * d / 2, h + 0.16, 0.10, 0.34, "accent", S0, S1)
            beam(c, x, h + 2.05, 0.9, 0.10, "truss", S0, S1)
            for q in (-0.28, 0.28):
                beam(c, x + q * d, h + 1.98, 0.14, 0.08, "light", S0, S1)               # its lamps, over the plants
            beam(c, x + 0.42 * d, h - 0.20, 0.12, 0.12, "pipe", S0, S1)
            n = int((S1 - S0) / 0.85)
            kind = int(g.integers(3))
            for i in range(n):
                s = S0 + (i + 0.5) * (S1 - S0) / n + g.uniform(-0.2, 0.2)
                if i % 40 == 0:
                    kind = int(g.integers(3))
                with c.at(*at(s, x + g.uniform(-0.3, 0.3) * d, h)):
                    if kind == 0:                                                       # low heads
                        leaves(c, (0, 0.28, 0), g.uniform(0.26, 0.38), 17, 0.13)
                    elif kind == 1:                                                     # tall rows
                        for q in range(3):
                            leaves(c, (g.uniform(-.2, .2), 0.35 + 0.42 * q, g.uniform(-.2, .2)), 0.30, 9, 0.13)
                    else:                                                               # vines that hang over the edge
                        leaves(c, (0, 0.42, 0), 0.46, 13, 0.14)
                        leaves(c, (np.sign(-x) * 0.52 * d, -0.25 - 0.4 * g.random(), 0), 0.28, 9, 0.11)
        for s in np.arange(S0 + 2, S1, 4.0):
            with c.at(*at(s, x)):
                for q in (-1, 1):
                    c.box((q * d / 2, 0.5 * (2.35 * tall + 0.4), 0), (0.14, 2.35 * tall + 0.4, 0.14), "truss")
    for x in (-8.6, 8.6):                                                               # the channels between them
        beam(c, x, 0.10, 1.5, 0.16, "solar", S0, S1)
        beam(c, x - 0.85, 0.16, 0.14, 0.26, "plate", S0, S1), beam(c, x + 0.85, 0.16, 0.14, 0.26, "plate", S0, S1)
    for x in (-3.6, 3.6):
        beam(c, x, 9.3, 0.3, 0.5, "accent", S0, S1)                                     # the crane's rails
    for x, h, r in ((-13.6, 12.6, 0.5), (13.4, 12.4, 0.7), (-2.2, 12.9, 0.35), (2.0, 12.8, 0.45)):
        a = np.linspace(0, 2 * np.pi, 11)
        strip(c, [(x + r * np.cos(t), h + r * np.sin(t)) for t in a], "pipe", S0, S1)
    for s in np.arange(S0 + 4, S1, 8.0):
        with c.at(*at(s)):
            c.box((0, H - 0.5, 0), (2 * W, 0.8, 0.5), "truss")
            c.box((0, H - 1.05, 4), (1.3, 0.2, 4.6), {"-y": "light", "": "dark"}, fit=1)
            for q in (-1, 1):
                c.struts([(q * 3.6, 9.5, 0)], [(q * 3.6, H - 0.8, 0)], 0.10)
    for s in np.arange(S0 + 30, S1, 58.0):                                              # cranes with their pickers
        with c.at(*at(s + g.uniform(-9, 9))):
            c.box((0, 9.9, 0), (7.8, 0.7, 1.4), {"z": "hazard", "": "accent"}, bevel=0.08)
            q = float(g.choice([-1, 1]))
            c.box((q * 2.6, 9.2, 0), (1.2, 0.9, 1.6), "plate", bevel=0.1)
            c.struts([(q * 2.6, 8.8, 0)], [(q * 2.6, 6.2, 0)], 0.09)
            c.struts([(q * 2.6, 6.2, 0)], [(q * 3.7, 5.2, 0.3)], 0.07)
            c.box((q * 2.6, 6.2, 0), (0.7, 0.5, 0.7), "accent", bevel=0.05)
            c.lamp((q * 2.6, 5.85, 0), 0.22, "white"), c.lamp((0, 10.4, 0.8), 0.3, "amber")
    for i in range(16):                                                                 # carts with what was picked
        with c.at(*at(g.uniform(S0 + 5, S1 - 5), float(g.choice([-1, 1])) * g.uniform(2.6, 3.4), 0, g.uniform(-8, 8))):
            c.box((0, 0.42, 0), (0.9, 0.10, 1.7), "truss"), c.box((0, 0.75, 0), (0.86, 0.56, 1.6), "accent", bevel=0.04)
            leaves(c, (0, 1.02, 0), 0.40, 40, 0.12)
            for a in (-0.7, 0.7):
                for b in (-0.36, 0.36):
                    c.ball((b, 0.18, a), 0.17, "dark", 8)
    for s in (S0 + 2.5, S0 + 107, S0 + 213, S1 - 2.5):
        interiors.arch(c, s, 2 * W, H, 1.6, 1.6)
    crowd(c, 46, S0 + 4, S1 - 4, [(-3.6, -1.6, 0), (1.6, 3.6, 0)])


# ---- pictures ---------------------------------------------------------------------------------------------------------
def boards(out, spec, rng):
    """The bridge's displays, in place of the vanes, the cells and the radiators.  The first four of the wide ones are
    left dark: the scene draws the music in them."""
    rgb, Canvas, text = atlas.rgb, atlas.Canvas, atlas.text_mask
    ink = [rgb(q) for q in ("ffb03a", "6fe0ff", "8dff9e", "ff6a4a", "dfe9ff")]
    c = Canvas(768, 384, (0.010, 0.014, 0.020), 0.18, 0.1)
    for i in range(12):
        x, y, col = (i % 3) * 256, (i // 3) * 96, ink[i % 4]
        c.frame(x + 4, y + 4, 248, 88, 2, col=col * 0.6, emis=0.6)
        if i < 4:
            continue
        c.mask(text(768, 384, [(("HEADING", "TRIM", "BERTH 14", "CARGO", "REACTION", "COMM", "DRIFT", "LANES")[i - 4], x + 12, y + 9, 18)]), col, emis=0.9)
        k = i % 4
        if k == 0:                                           # columns of figures
            c.mask(text(768, 384, [("%04d.%d" % (rng.integers(9999), rng.integers(10)), x + 14 + 62 * (j % 4), y + 34 + 17 * (j // 4), 15) for j in range(12)]), ink[4] * 0.8, emis=0.8)
        elif k == 1:                                         # a plot with its curve
            t = np.arange(228)
            v = 30 + 18 * np.sin(t / 21.0 + i) + 7 * np.sin(t / 6.3)
            for j in range(0, 228, 19):
                c.rect(x + 14 + j, y + 32, 1, 54, col=col * 0.35, emis=0.35)
            for a, b in zip(t, v):
                c.rect(x + 14 + a, y + 32 + 54 - b, 2, 3, col=ink[4], emis=1.0)
        elif k == 2:                                         # bars that stand
            for j in range(18):
                h = int(rng.integers(6, 50))
                c.rect(x + 14 + 13 * j, y + 86 - h, 9, h, col=ink[(j // 6) % 3], emis=0.75)
        else:                                                # a ship from the side, her holds marked
            c.rect(x + 40, y + 56, 170, 6, col=ink[4] * 0.7, emis=0.7)
            for j in range(6):
                c.rect(x + 62 + 21 * j, y + 42, 17, 34, col=ink[2] if rng.random() < 0.7 else ink[3], emis=0.7)
            c.disc(x + 200, y + 59, 24, 21, col=ink[1], emis=0.9)
            c.rect(x + 22, y + 48, 18, 22, col=ink[0], emis=0.8)
    out["vane"] = c

    c = Canvas(768, 512, (0.010, 0.014, 0.020), 0.18, 0.1)
    for i in range(6):
        x, y, col = (i % 3) * 256, (i // 3) * 256, ink[(1, 0, 2, 1, 4, 0)[i]]
        c.frame(x + 5, y + 5, 246, 246, 2, col=col * 0.5, emis=0.5)
        cx, cy = x + 128, y + 128
        if i in (0, 3):                                      # the system's chart
            for r in (22, 41, 63, 88, 112):
                c.disc(cx, cy, r, r - 1.3, col=col * 0.6, emis=0.55)
            c.disc(cx, cy, 7, col=ink[0], emis=1.0)
            for r in (22, 41, 63, 88, 112):
                a = rng.uniform(0, 6.28)
                c.disc(cx + r * np.cos(a), cy + r * np.sin(a), rng.uniform(2.5, 5), col=ink[4], emis=1.0)
            for _ in range(9):
                c.disc(cx + rng.uniform(-100, 100), cy + rng.uniform(-100, 100), 1.8, col=ink[3], emis=1.0)
        elif i in (1, 4):                                    # docking: a cross in rings
            for r in (30, 62, 98):
                c.disc(cx, cy, r, r - 2, col=col * 0.8, emis=0.7)
            c.rect(cx - 110, cy - 1, 220, 2, col=col, emis=0.8), c.rect(cx - 1, cy - 110, 2, 220, col=col, emis=0.8)
            c.disc(cx + 13, cy - 9, 12, 8, col=ink[3], emis=1.0)
            c.mask(text(768, 512, [("%3.1f M/S" % rng.uniform(0.2, 4), x + 16, y + 224, 20), ("%d M" % rng.integers(90, 4000), x + 240, y + 224, 20, "ra")]), ink[4], emis=0.9)
        else:                                                # lists
            for j in range(13):
                c.rect(x + 16, y + 20 + 17 * j, int(rng.integers(50, 150)), 7, col=ink[4] * 0.7, emis=0.65)
                c.rect(x + 196, y + 20 + 17 * j, int(rng.integers(14, 44)), 7, col=ink[int(rng.choice([2, 2, 2, 0, 3]))], emis=0.85)
    out["solar"] = c

    c = Canvas(768, 384, rgb("2a2d33"), 0.5, 0.3)             # boards of keys, 2 x 2
    for i in range(4):
        x, y = (i % 2) * 384, (i // 2) * 192
        c.frame(x + 3, y + 3, 378, 186, 3, mul=1.5, dz=2)
        for yy in range(y + 16, y + 172, 21):
            xx = x + 14
            while xx < x + 360:
                w = int(rng.choice([12, 12, 12, 20, 34]))
                if rng.random() < 0.86:
                    on = rng.random() < 0.42
                    q = ink[int(rng.choice([0, 0, 1, 2, 3, 4]))]
                    c.rect(xx, yy, w, 12, col=q * rng.uniform(0.4, 1.0) if on else (0.13, 0.14, 0.16), emis=rng.uniform(0.35, 0.9) if on else 0.0, dz=2.5, metal=0.0)
                xx += w + 6
        c.rect(x + 250, y + 60, 110, 62, col=(0.012, 0.018, 0.024), emis=0.0, dz=-2)
        t = np.arange(100)
        for a, b in zip(t, 28 + 16 * np.sin(t / (9.0 + 4 * i)) * np.exp(-t / 90.0)):
            c.rect(x + 255 + a, y + 62 + b, 2, 2, col=ink[2], emis=1.0)
    out["rad"] = c
    cloths(out, spec, rng)


def salon(out, spec, rng):
    """The lounge: carpet in place of the ship's name, the bar's shelves, leaves, a warm lamp."""
    spare = dict(out)
    interiors.pictures(spare, spec, rng, "promenade")
    out["solar"], out["rock"] = spare["solar"], spare["rock"]
    rgb = atlas.rgb
    col, acc = rgb("3a2f3f"), rgb(spec["accent"])
    c = atlas.Canvas(1536, 512, col, 0.95, 0.0)
    n = atlas.noise(rng, 512, 1536, 7, 2)
    y, x = np.mgrid[0:512, 0:1536]
    c.a *= (0.72 + 0.55 * n)[..., None]
    for k in range(0, 1537, 128):                             # rings woven into it
        for j in range(0, 513, 128):
            d = np.hypot(x - k, y - j)
            m = np.clip(1.5 - np.abs(d - 58) / 3.0, 0, 1) + np.clip(1.5 - np.abs(d - 30) / 2.0, 0, 1)
            c.mask(np.clip(m, 0, 1), acc * 0.9, alpha=0.7)
    c.z = 2 * n
    out["name"] = c
    cloths(out, dict(spec, clothes=("d8cfc0", "6a2438", "24344f", "a89a86", "2b2b30", "5a6a72", "c99a7a", "7a5240", "1d1712")), rng)


def garden(out, spec, rng):
    """The farm: the hall's floor and leaves, water in the channels, rosy lamps."""
    spare = dict(out)
    interiors.pictures(spare, spec, rng, "promenade")
    out["name"], out["rock"] = spare["name"], spare["rock"]
    c = atlas.Canvas(768, 512, atlas.rgb("1d4a4a"), 0.08, 0.0)
    n = atlas.noise(rng, 512, 768, 30, 4)
    c.a *= (0.6 + 0.8 * n)[..., None]
    c.z = 3 * n
    out["solar"] = c
    c = atlas.Canvas(384, 384, (0, 0, 0), 0.5, 0.0)
    for i, q in enumerate(("ff8fe0", "ffd9b0", "ff4020", "50ff8a", "ffb040", "c070ff")):
        c.rect((i % 3) * 128, (i // 3) * 192, 128, 192, col=atlas.rgb(q), emis=1.0)
    out["light"] = c


CLASSES = {f.__name__: f for f in (bridge_room, lounge, farm_hall)}
LENGTHS = {"bridge_room": FRAME, "lounge": FRAME, "farm_hall": 800.0}
TEXELS = {"bridge_room": FRAME * 90.0, "lounge": FRAME * 80.0, "farm_hall": 800.0 * 46.0}
PICTURES = {"bridge_room": boards, "lounge": salon, "farm_hall": garden}
SHADES = {"bridge_room": lambda c, draft: interiors.shade(c, 20 if draft else 48, 0.16, 4.5), "lounge": lambda c, draft: interiors.shade(c, 20 if draft else 48, 0.2, 6.0),
          "farm_hall": lambda c, draft: interiors.shade(c, 20 if draft else 40, 0.5, 6.0)}
