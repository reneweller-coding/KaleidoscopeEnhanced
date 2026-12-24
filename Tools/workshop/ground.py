#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Rock: a table mountain, a mountain ridge carved by its own streams, a tilted wedge of slate, a split standing
stone."""
import numpy as np
from scipy import ndimage

from bench import Field, unit
from stuff import cells, fbm, mix, noise, rgb, ridge, step, stone


def at(*q):
    """Noise coordinates from arrays that only broadcast together."""
    return np.stack(np.broadcast_arrays(*q), -1)


def smax(a, b, k):
    h = np.clip(0.5 + 0.5 * (a - b) / k, 0, 1)
    return b + (a - b) * h + k * h * (1 - h)


def boulder(f, c, r, seed, k=0.02):
    """A rounded block with flat faces."""
    g = np.random.default_rng(seed)
    n = unit(g.normal(0, 1, (11, 3)))
    w = g.uniform(0.72, 1.0, 11) * r

    def fn(x, y, z):
        x, y, z = x - c[0], y - c[1], z - c[2]
        d = -9.0
        for q, e in zip(n, w):
            d = smax(np.asarray(d, np.float32), x * q[0] + y * q[1] + z * q[2] - e, 0.16 * r)
        return d + 0.05 * r * noise(at(x / r * 2.1 + seed, y / r * 2.1, z / r * 2.1))
    return f.put(fn, np.subtract(c, r * 1.1), np.add(c, r * 1.1), k)


# ---- the table mountain ---------------------------------------------------------------------------------------------
def table_mountain(b):
    """A table mountain of red sandstone: hard beds jut out, soft ones fall back, columns split off the walls, its
    rubble lies round the foot."""
    f = Field((-1.45, -0.09, -1.15), (1.45, 1.12, 1.15), 215)

    def rock(x, y, z):
        a, r = np.arctan2(z * 1.32, x), np.hypot(x, z * 1.32)
        ca, sa = np.cos(a), np.sin(a)
        R = 0.70 + 0.20 * noise(at(ca * 1.3 + 4, sa * 1.3, 0 * a)) + 0.09 * noise(at(ca * 3.1, sa * 3.1 + 7, 0 * a))
        col = np.abs(noise(at(ca * 9 * R + 2, sa * 9 * R, 0.6 * y)))            # columns, split by clefts
        R = R + 0.075 * np.sqrt(col) - 0.045
        w = y + 0.03 * noise(at(x * 1.7, 0 * x, z * 1.7 + 3))
        bed = np.interp(w, [0.0, 0.36, 0.40, 0.42, 0.55, 0.57, 0.63, 0.645, 0.80, 0.82, 0.86, 0.88, 1.2],
                        [0.02, 0.0, 0.0, 0.075, 0.055, 0.0, 0.0, 0.055, 0.035, -0.045, -0.045, 0.0, -0.02])
        R = R + bed
        rub = np.clip((0.44 + 0.07 * noise(at(ca * 4, sa * 4, 9 + 0 * a)) - y) / 0.44, 0, 1)
        foot = R + 0.52 * rub ** 1.45 + 0.03 * noise(at(x * 9, y * 9, z * 9)) * rub
        top = y - 1.0 - 0.025 * noise(at(x * 2.2, 0 * x, z * 2.2)) - 0.012 * noise(at(x * 8, 0 * x, z * 8))
        return smax((r - np.where(rub > 0, foot, R)) * 0.62, top, 0.03)
    f.put(rock, (-1.42, -0.05, -1.1), (1.42, 1.08, 1.1))
    f.put(lambda x, y, z: np.maximum(np.maximum(np.hypot(x, z * 1.27) - 1.38, y - 0.015 * noise(at(x * 5, 0 * x, z * 5))), -0.07 - y) * 0.9, (-1.4, -0.08, -1.1), (1.4, 0.04, 1.1), 0.05)
    g = np.random.default_rng(5)
    for i in range(46):
        a, d = g.uniform(0, 2 * np.pi), g.uniform(0.98, 1.27)
        r = g.uniform(0.018, 0.060) * (1.45 - 0.5 * d)
        boulder(f, (d * np.cos(a), 0.10 * np.clip(1.25 - d, 0, 1) + r * 0.4, d * np.sin(a) / 1.27), r, i, 0.006)
    st = stone("c2714a", "7a3a26", 0.9, 0.012, 7.0, 0.5, None, 0.92, 0.9)
    sand, varnish, pale = rgb("c79468"), rgb("3a211b"), rgb("e0b48c")

    def skin(p):
        q = st(p)
        x, y, z = p.p.T
        up = p.n[:, 1]
        a = np.arctan2(z * 1.32, x)
        q["col"] = mix(q["col"], pale, 0.55 * step(0.35, 0.8, noise(np.stack([y * 11 + 0.3 * noise(p.p * 2), 0 * y, 0 * y], 1))))
        run = noise(np.stack([a * 34, y * 1.1, 0 * a], 1)) + 0.6 * noise(np.stack([a * 90, y * 1.6, 0 * a + 4], 1))
        q["col"] = mix(q["col"], varnish, 0.55 * step(0.25, 0.9, run) * step(0.4, 0.1, np.abs(up)) * step(0.30, 0.45, y))
        s = step(0.45, 0.85, up + 0.2 * fbm(p.p * 7, 3)) * step(0.5, 0.38, y) + step(0.8, 0.95, up) * step(0.9, 0.97, y) * 0.6
        q["col"] = mix(q["col"], sand * (1 + 0.12 * fbm(p.p * 30, 3))[:, None], np.clip(s, 0, 1) * 0.85)
        bush = step(0.34, 0.24, cells(p.p * np.float32([13, 0.5, 13]) + 0.5)[0]) * step(0.6, 0.85, up) * step(0.1, 0.5, noise(p.p * 2.4 + 2))
        q["col"] = mix(q["col"], rgb("4f5a35") * (1 + 0.3 * fbm(p.p * 60, 2))[:, None], bush * 0.9)
        q["z"] = q["z"] + 0.012 * bush
        return q
    b.skin(f, skin)


# ---- the ridge ------------------------------------------------------------------------------------------------------
def carve(U, h, steps, K, m=0.45, dx=1.0, creep=0.3):
    """Streams carve a rising land (stream power, solved from the mouths upward): every step each point drains to its
    steepest neighbour, the water adds up down the slope, and cuts by its amount."""
    ny, nx = h.shape
    pad = np.arange(nx * ny).reshape(ny, nx)
    nb = [(-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)]
    rim = np.ones_like(h, bool)
    rim[1:-1, 1:-1] = False
    for _ in range(steps):
        h = h + U
        h[rim] = 0.0
        best, rec, dist = np.zeros_like(h), pad.copy(), np.ones_like(h)
        for a, c in nb:
            L = np.hypot(a, c) * dx
            q = np.full_like(h, np.inf)
            i = np.full_like(pad, 0)
            ys, xs = slice(max(0, -a), ny - max(0, a)), slice(max(0, -c), nx - max(0, c))
            yt, xt = slice(max(0, a), ny - max(0, -a)), slice(max(0, c), nx - max(0, -c))
            q[ys, xs], i[ys, xs] = h[yt, xt], pad[yt, xt]
            s = (h - q) / L
            o = s > best
            best[o], rec[o], dist[o] = s[o], i[o], L
        order = np.argsort(h.ravel(), kind="stable")
        r, H = rec.ravel().tolist(), h.ravel().tolist()
        A = [1.0] * (nx * ny)
        o = order.tolist()
        for i in reversed(o):
            if r[i] != i:
                A[r[i]] += A[i]
        F = (K * np.asarray(A) ** m / dist.ravel()).tolist()
        for i in o:
            if r[i] != i:
                H[i] = (H[i] + F[i] * H[r[i]]) / (1 + F[i])
        h = np.asarray(H).reshape(ny, nx)
        h = h + creep * (ndimage.uniform_filter(h, 3) - h)       # scree creeps
    return h, np.asarray(A).reshape(ny, nx)


def ridge_block(b):
    """A piece of a mountain range, cut out like a model: crests, gullies and valleys worked out by running water, snow
    above, meadows below, the beds of rock on the cut faces."""
    nx, ny = 210, 126
    W, D = 2.0, 1.2
    x, z = np.linspace(-W / 2, W / 2, nx), np.linspace(-D / 2, D / 2, ny)
    X, Z = np.meshgrid(x, z)
    crest = 0.12 * np.sin(X * 2.4 + 0.6) + 0.05 * np.sin(X * 6.1)
    U = np.exp(-((Z - crest) / 0.30) ** 2) * (0.75 + 0.35 * np.sin(X * 3.3 + 1.0) + 0.25 * np.sin(X * 7.7)) + 0.10
    U = np.clip(U, 0.05, None) * (1 + 0.35 * noise(at(X * 6, 0 * X, Z * 6)))
    h, A = carve(U, 0.5 * np.random.default_rng(2).random(X.shape), 58, 0.16)
    h = (h / h.max()) ** 0.92 * 0.58
    k = 1.75
    n2, m2 = int(nx * k), int(ny * k)
    big = lambda q, o=3: ndimage.map_coordinates(q, np.meshgrid(np.linspace(0, ny - 1, m2), np.linspace(0, nx - 1, n2), indexing="ij"), order=o, mode="nearest")
    H, Fl = big(h), big(np.log(A), 1)
    X, Z = np.meshgrid(np.linspace(-W / 2, W / 2, n2), np.linspace(-D / 2, D / 2, m2))
    H = H + 0.010 * (ridge(at(X * 13, 0 * X, Z * 13), 4) - 0.6) * np.clip(H * 4, 0.2, 1) + 0.30
    G = np.stack([X, H, Z], -1)[::-1]
    fl = ndimage.gaussian_filter(Fl, 1.0)
    lookup = lambda p: ndimage.map_coordinates(fl, [(p[:, 2] / D + 0.5) * (m2 - 1), (p[:, 0] / W + 0.5) * (n2 - 1)], order=1, mode="nearest")
    rock, grass, snow, scree = rgb("6f6a66"), rgb("5d6a38"), rgb("eef2f6"), rgb("a0968a")

    def land(p):
        up, y = p.n[:, 1], p.p[:, 1] - 0.30
        a, w = fbm(p.p * 5, 4), fbm(p.p * 38, 4)
        beds = noise(np.stack([(y + 0.25 * p.p[:, 0]) * 46 + a, 0 * y, 0 * y], 1))
        c = rock * (1 + 0.18 * a + 0.16 * w + 0.13 * beds)[:, None]
        c = mix(c, scree * (1 + 0.15 * w)[:, None], step(0.62, 0.80, up + 0.06 * w) * 0.8)
        c = mix(c, grass * (1 + 0.25 * a + 0.18 * w)[:, None], step(0.60, 0.78, up + 0.08 * w) * step(0.26, 0.10, y + 0.06 * a))
        sn = step(0.42, 0.56, up + 0.12 * w + 0.35 * step(0.30, 0.55, y)) * step(0.20, 0.34, y + 0.07 * a)
        sn = np.clip(sn, 0, 1)
        c = mix(c, snow, sn)
        f = lookup(p.p)
        c = mix(c, rgb("3f6f86"), step(5.6, 6.6, f) * step(0.3, 0.2, y) * 0.9)
        return dict(col=c, rough=0.92 - 0.35 * sn, z=(0.004 * w + 0.004 * beds) * (1 - 0.8 * sn))
    b.grid(G, land)

    def cut(p):
        y = p.p[:, 1]
        a = fbm(p.p * np.float32([2, 2, 2]), 3)
        u = (y - 0.30 * np.sin(p.p[:, 0] * 1.6 + p.p[:, 2]) * 0.5 + 0.05 * a) * 26
        t = noise(np.stack([u, 0 * u, 0 * u], 1))
        c = mix(mix(np.broadcast_to(rgb("8a7560"), p.p.shape), rgb("5a4a42"), step(-0.2, 0.3, t)), rgb("b59a78"), step(0.35, 0.6, t))
        return dict(col=c * (1 + 0.12 * fbm(p.p * 40, 3))[:, None], rough=np.full(len(y), 0.95), z=0.006 * t)
    lo = lambda q: q * (1, 0, 1)
    for e in (G[0], G[-1][::-1], G[:, -1], G[:, 0][::-1]):
        t = np.linspace(0, 1, 5)[:, None, None]
        b.grid(lo(e)[None] * (1 - t) + e[None] * t, cut)
    b.grid(np.stack([[(-W / 2, 0, -D / 2), (W / 2, 0, -D / 2)], [(-W / 2, 0, D / 2), (W / 2, 0, D / 2)]]).astype(float), cut)


# ---- the wedge ------------------------------------------------------------------------------------------------------
def slate_wedge(b):
    """A wedge of slate that stands out of the ground at a slant: split along its beds, broken off at the end, moss and
    lichen on it, its own shards round it."""
    f = Field((-1.35, -0.09, -0.85), (1.35, 1.25, 0.85), 215)
    n = unit((-0.52, 0.86, 0.06))                                # across the beds
    P = [(n, 0.40), (-n, 0.26), (unit((0.93, 0.36, 0.10)), 0.90), (unit((-0.95, 0.10, 0.28)), 1.02), (unit((0.18, 0.10, 1.0)), 0.52), (unit((0.05, 0.06, -1.0)), 0.50),
         (unit((0.62, 0.25, 0.74)), 0.80), (unit((0.66, 0.30, -0.70)), 0.78)]

    def rock(x, y, z):
        w = noise(at(x * 1.6, y * 1.6, z * 1.6))
        s = x * n[0] + y * n[1] + z * n[2] + 0.012 * w
        beds = np.floor(s / 0.052)
        jut = 0.055 * noise(at(beds * 3.7, beds * 0 + 1, beds * 0)) + 0.030 * noise(at(beds * 3.7 + 9, x * 1.5 + z, 0 * x))
        d = np.float32(-9)
        for i, (q, e) in enumerate(P):
            d = smax(np.asarray(d, np.float32), x * q[0] + y * q[1] + z * q[2] - e + (jut if i > 1 else 0) + 0.03 * noise(at(x * 2.3 + i, y * 2.3, z * 2.3)), 0.025)
        gap = 0.013 * np.clip(noise(at(beds, x * 1.3, z * 1.3)) + 0.25, 0, 1) - np.abs(s / 0.052 - beds) * 0.052
        return np.maximum(d + 0.006 * noise(at(x * 14, y * 14, z * 14)), np.minimum(gap, d + 0.055))
    f.put(rock, (-1.3, -0.05, -0.75), (1.3, 1.2, 0.75))
    f.put(lambda x, y, z: np.maximum(y - 0.05 - 0.05 * noise(at(x * 1.8, 0 * x, z * 1.8)) + 0.16 * np.clip(np.hypot(x / 1.3, z / 0.8), 0, 1.2) ** 3,
                                     np.maximum(np.hypot(x / 1.3, z / 0.8) * 0.8 - 0.8, -0.07 - y)) * 0.9, (-1.32, -0.08, -0.82), (1.32, 0.12, 0.82), 0.03)
    g = np.random.default_rng(8)
    for i in range(26):
        a, d = g.uniform(0, 2 * np.pi), g.uniform(0.62, 0.93)
        r = g.uniform(0.03, 0.10) * (1.4 - d)
        boulder(f, (1.25 * d * np.cos(a), 0.045 - 0.16 * d ** 3 + r * 0.25, 0.76 * d * np.sin(a)), r, 40 + i, 0.008)
    st = stone("8b929a", "43484f", 0.7, 0.012, 0, 0.3, "5b6b2c", 0.82, 0.8)

    def skin(p):
        q = st(p)
        s = p.p @ np.float32(n)
        t = noise(np.stack([s * 60, p.p[:, 0] * 2, p.p[:, 2] * 2], 1))
        side = step(0.9, 0.5, np.abs(p.n @ np.float32(n)))
        q["col"] = q["col"] * (1 + 0.20 * t * side)[:, None]
        q["z"] = q["z"] + 0.008 * t * side
        li = step(0.30, 0.18, cells(p.p * 8 + 0.4 * fbm(p.p * 20, 2)[:, None])[0]) * step(0.15, 0.6, fbm(p.p * 1.7 + 6, 3))
        q["col"] = mix(q["col"], rgb("c9b878") * (1 + 0.2 * fbm(p.p * 60, 2))[:, None], 0.75 * li)
        gr = step(0.10, 0.04, p.p[:, 1] + 0.03 * fbm(p.p * 9, 3)) * step(0.5, 0.75, p.n[:, 1])
        q["col"] = mix(q["col"], mix(rgb("56702f"), rgb("8a8446"), 0.5 + 0.5 * fbm(p.p * 12, 3)) * (1 + 0.35 * fbm(p.p * 90, 2))[:, None], gr)
        q["z"] = q["z"] + gr * 0.010 * fbm(p.p * 90, 2)
        return q
    b.skin(f, skin)


# ---- the standing stone ---------------------------------------------------------------------------------------------
def split_menhir(b):
    """A tall standing stone the frost has split: a cleft runs down from the top, a slab has slid a hand's breadth, one
    piece lies at the foot."""
    f = Field((-0.85, -0.09, -0.85), (0.85, 2.18, 0.85), 250)
    P = [(unit((1, 0.10, 0.12)), 0.35), (unit((-1, 0.09, 0.25)), 0.36), (unit((0.10, 0.08, 1)), 0.27), (unit((-0.16, 0.10, -1)), 0.27), (unit((0.72, 0.10, 0.70)), 0.40),
         (unit((-0.70, 0.12, -0.74)), 0.40), (unit((0.34, 0.92, 0.10)), 1.88), (unit((-0.75, 0.62, 0.2)), 1.42)]
    s1, s2 = unit((0.55, 0.80, -0.15)), unit((0.97, -0.18, 0.12))

    def body(x, y, z):
        d = np.float32(-9)
        for i, (q, e) in enumerate(P):
            d = smax(np.asarray(d, np.float32), x * q[0] + y * q[1] + z * q[2] - e, 0.045)
        return d + 0.050 * noise(at(x * 2.0, y * 1.5, z * 2.0 + 5)) + 0.022 * noise(at(x * 5.3, y * 4.1, z * 5.3)) + 0.007 * noise(at(x * 17, y * 15, z * 17))

    def rock(x, y, z):
        w = 0.05 * noise(at(x * 2.6, y * 2.6, z * 2.6)) + 0.012 * noise(at(x * 11, y * 11, z * 11))
        e1 = x * s1[0] + y * s1[1] + z * s1[2] - 1.02 + w         # the slanting break, the top slid along it
        lo = np.maximum(body(x, y, z), e1 + 0.010)
        o = (0.085, -0.055, 0.030)
        hi = np.maximum(body(x - o[0], y - o[1], z - o[2]), -e1 + 0.010)
        e2 = x * s2[0] + y * s2[1] + z * s2[2] + 0.10 + 1.4 * w   # the cleft from the top, closing downwards
        hi = np.maximum(hi, 0.004 + 0.034 * np.clip((y - 1.0) / 0.9, 0, 1) - np.abs(e2))
        e3 = -x * 0.25 + y * 0.96 + z * 0.10 - 0.52 + w
        lo = np.maximum(lo, 0.009 - np.abs(e3) + 0.02 * np.clip(noise(at(x * 2, y * 2, z * 2 + 8)), 0, 1))
        return np.minimum(lo, hi)
    f.put(rock, (-0.6, -0.05, -0.6), (0.6, 2.12, 0.6))
    f.put(lambda x, y, z: np.maximum(np.maximum(y - 0.07 - 0.03 * noise(at(x * 3, 0 * x, z * 3)) + 0.22 * np.clip(np.hypot(x, z) / 0.8, 0, 1.1) ** 3, np.hypot(x, z) - 0.82), -0.07 - y) * 0.85,
          (-0.83, -0.08, -0.83), (0.83, 0.14, 0.83), 0.05)
    boulder(f, (0.51, 0.08, 0.28), 0.17, 71, 0.01), boulder(f, (-0.46, 0.05, 0.36), 0.11, 72, 0.01), boulder(f, (0.30, 0.02, -0.54), 0.09, 73, 0.01)
    boulder(f, (0.64, -0.01, 0.02), 0.07, 74, 0.01), boulder(f, (-0.60, 0.0, -0.12), 0.07, 75, 0.01)
    st = stone("a39c90", "544f49", 0.8, 0.014, 0, 0.6, "62702f", 0.9, 0.9)

    def skin(p):
        q = st(p)
        run = noise(np.stack([p.p[:, 0] * 16, p.p[:, 1] * 0.8, p.p[:, 2] * 16], 1))
        q["col"] = q["col"] * (1 - 0.22 * step(0.1, 0.8, run) * step(0.5, 0.2, np.abs(p.n[:, 1])))[:, None]
        for s, c, k in ((7, "c7b36a", 0.65), (11, "b9c0b2", 0.6)):
            li = step(0.33, 0.20, cells(p.p * s + 0.4 * fbm(p.p * 24, 2)[:, None] + s)[0]) * step(0.1, 0.5, fbm(p.p * 1.5 + s, 3))
            q["col"] = mix(q["col"], rgb(c) * (1 + 0.2 * fbm(p.p * 60, 2))[:, None], k * li)
        gr = step(0.11, 0.05, p.p[:, 1] + 0.03 * fbm(p.p * 9, 3)) * step(0.5, 0.75, p.n[:, 1])
        q["col"] = mix(q["col"], mix(rgb("56702f"), rgb("8a8446"), 0.5 + 0.5 * fbm(p.p * 12, 3)) * (1 + 0.35 * fbm(p.p * 90, 2))[:, None], gr)
        q["z"] = q["z"] + gr * 0.010 * fbm(p.p * 90, 2)
        return q
    b.skin(f, skin)


THINGS = {"TableMountain": (table_mountain, 3072), "RidgeBlock": (ridge_block, 3072), "SlateWedge": (slate_wedge, 3072), "SplitMenhir": (split_menhir, 3072)}
