#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""A grove of giant bamboo: culms with their crowns, and a piece of its floor with ferns, stones and fireflies.

Culms: CULMS of them in one file, SPACE metres apart in X, each with its foot at the origin of its own cell, TALL metres
high; they grow along +Y and lean a little towards +X.  Leaves have the code LEAF in the own light's place of the
material, so the scene knows them; a leaf is one sheet, seen from both sides.
Floor: a flat piece TILE metres square round the origin; the scene bends it into banks.  Fireflies lie FLIES metres off
in Z, STEP apart in X: sheets of eight corners two millimetres wide whose corners' normals say where they belong.
"""
import numpy as np

from bench import curve, move, unit
from fair import PLAIN
from stuff import cells, fbm, mix, noise, rgb, step

CULMS, SPACE, TALL = 3, 12.0, 23.0
TILE, FLIES, STEP, MANY = 6.0, 20.0, 0.5, 40
LEAF = 0.25


def nodes():
    """The heights of a culm's joints: close together at the foot, wide in the middle, close again at the top."""
    y, out = 0.10, []
    while y < TALL - 0.5:
        out.append(y)
        y += float(np.interp(y, [0, 1.5, 5, 13, 21, TALL], [0.20, 0.40, 0.66, 0.62, 0.42, 0.30]))
    return np.array(out)


JOINTS = nodes()


def radius(y):
    """A culm's radius at a height."""
    return np.interp(y, [0, 0.4, 3, 10, 17, TALL], [0.150, 0.132, 0.125, 0.098, 0.052, 0.008])


def skin(fresh, old, sag=0.0):
    """A culm's wall: green to straw, a pale ring of wax under every joint, fine fibres, spots of lichen.  sag: how far
    its top has come down by leaning over."""
    fresh, old = rgb(fresh), rgb(old)

    def f(p):
        y = p.p[:, 1]
        for _ in range(3):                                       # the height along the culm
            y = p.p[:, 1] + sag * np.clip(y / TALL, 0, 1.1) ** 5
        k = np.clip(np.searchsorted(JOINTS, y) - 1, 0, len(JOINTS) - 1)
        up, down = y - JOINTS[k], JOINTS[np.minimum(k + 1, len(JOINTS) - 1)] - y
        near = np.minimum(np.abs(up), np.abs(down))
        w = fbm(p.p * np.float32([5, 0.8, 5]), 4)
        fib = fbm(p.p * np.float32([90, 2.0, 90]), 3)
        c = mix(np.broadcast_to(fresh, p.p.shape), old, np.clip(0.35 + 0.55 * w + 0.35 * step(0.5, 0.0, up), 0, 1)) * (1 + 0.16 * fib)[:, None]
        wax = step(0.13, 0.015, np.abs(down)) * step(-0.5, 0.2, w)
        c = mix(c, rgb("c9cdb4"), 0.55 * wax)
        ring = np.exp(-(near / 0.010) ** 2)
        c = mix(c, rgb("4a3a20"), 0.75 * ring)
        d, _, h = cells(p.p * 9)
        moss = step(0.42, 0.22, d + 0.12 * fib) * (h > 0.72) * step(7.0, 1.0, y)
        c = mix(c, rgb("8f9c78"), 0.7 * moss)
        return dict(col=c, rough=np.clip(0.34 + 0.10 * w + 0.3 * wax + 0.35 * moss + 0.2 * ring, 0.1, 1), z=0.0006 * fib + 0.0015 * moss - 0.003 * ring)
    return f


def leaf(col):
    """One colour of leaves, with the code the scene knows them by."""
    def f(p):
        n = len(p.q)
        return dict(col=np.broadcast_to(rgb(col), (n, 3)).astype(np.float32), rough=np.full(n, 0.42), emis=np.full(n, LEAF, np.float32))
    return f


def sheets(b, P, mat):
    """Triangles (n, 3, 3) of one plain colour: they all share one speck of the picture."""
    P = np.asarray(P, float)
    N = unit(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]))
    U = np.broadcast_to(np.array([[0, 0], [2e-3, 0], [0, 2e-3]]), (len(P), 3, 2))
    b.add(P, np.repeat(N[:, None], 3, 1), U, mat, shift=False)


def blade(at, way, up, long, wide, droop):
    """A leaf: a lancet of four triangles that bends down towards its tip."""
    way, side = unit(way), unit(np.cross(way, up))
    down = np.array([0, -1.0, 0])
    m, e = at + way * long * 0.38 + down * droop * long * 0.10, at + way * long + down * droop * long * 0.55
    k = at + way * long * 0.70 + down * droop * long * 0.27
    a, c, a1, c1 = m - side * wide, m + side * wide, k - side * wide * 0.62, k + side * wide * 0.62
    return [(at, c, a), (a, c, c1), (a, c1, a1), (a1, c1, e)]


def culm(b, i, g):
    """One culm with its branches and leaves."""
    lean, f1, f2 = g.uniform(0.6, 2.2), g.uniform(0, 6.28), g.uniform(0, 6.28)

    def mid(y):
        """The middle line."""
        y = np.asarray(y, float)
        k = np.maximum(y, 0) / TALL
        return np.stack([lean * k ** 2.4 + 0.10 * k * np.sin(5 * k + f1), y - 0.35 * lean * k ** 5, 0.5 * k * np.sin(2.5 * k + f2) - 0.5 * k * np.sin(f2)], -1)
    prof = []
    for j, y in enumerate(JOINTS):
        r = float(radius(y))
        prof += [(r * 0.985, y - 0.030), (r * 1.10 + 0.002, y), (r * 0.985, y + 0.030)]
    prof = [(float(radius(0)) * 1.12, -0.6)] + prof + [(0.004, TALL)]
    col = [("5f7a34", "a08f4a"), ("4d6e3a", "7f8a48"), ("7a7a38", "b39a55")][i % 3]

    def bend(G):
        return mid(G[..., 1]) + G * np.array([1, 0, 1])
    b.lathe(prof, skin(*col, 0.35 * lean), 11, soft=True, warp=bend)
    twig = skin("6a7c3c", "8f8a4c")
    leaves = [[], [], []]
    a = g.uniform(0, 6.28)
    for j, y in enumerate(JOINTS):
        if y < 5.5 or y > TALL - 0.7:
            continue
        a += np.pi + g.normal(0, 0.35)                           # from side to side
        for s in (-1, 1):
            if g.random() < 0.18 * step(9.0, 5.5, y):
                continue
            q = a + 0.45 * s + g.normal(0, 0.12)
            L = float(np.interp(y, [5.5, 9, 15, TALL], [1.2, 2.3, 1.9, 0.6])) * g.uniform(0.75, 1.15)
            out = np.array([np.cos(q), 0, np.sin(q)])
            c = mid(y)
            line = curve([c + out * radius(y) * 0.6, c + out * L * 0.40 + (0, L * 0.34, 0), c + out * L * 0.80 + (0, L * 0.42, 0), c + out * L * 1.05 + (0, L * 0.24, 0)], 6)
            b.pipe(line, np.linspace(0.013, 0.003, 6), twig, 4, caps=False)
            n = int(np.interp(y, [5.5, 9, 16, TALL], [6, 13, 13, 7]))
            for k in range(n):
                t = 0.30 + 0.70 * (k + g.random()) / n
                p = np.array([np.interp(t, np.linspace(0, 1, 6), line[:, m]) for m in range(3)])
                z = q + (1 if k % 2 else -1) * g.uniform(0.3, 1.0)
                way = np.array([np.cos(z), g.uniform(-0.5, 0.15), np.sin(z)])
                up = np.array([g.normal(0, 0.45), 1.0, g.normal(0, 0.45)])
                leaves[g.integers(3)] += blade(p, way, up, g.uniform(0.26, 0.44), g.uniform(0.018, 0.027), g.uniform(0.3, 1.1))
    for l, c in zip(leaves, ("5d8030", "7d9440", "3f6a2c")):
        sheets(b, l, leaf(c))


def culms(b):
    """The three culms of one file."""
    for i in range(CULMS):
        with b.at(move(SPACE * i, 0, 0)):
            culm(b, i, np.random.default_rng(40 + i))


def earth(p):
    """Wet earth under fallen leaves."""
    q = p.q
    w, f = fbm(q * 0.9, 4), fbm(q * 14, 4)
    c = mix(np.broadcast_to(rgb("2a2118"), q.shape), rgb("3d3a22"), np.clip(0.5 + w, 0, 1)) * (1 + 0.3 * f)[:, None]
    z = 0.012 * w + 0.006 * f
    rough = 0.62 + 0.2 * f
    for i, (s, col) in enumerate(((5.0, "8a7a45"), (6.3, "6f5c34"), (4.4, "a3935a"))):   # three layers of leaves, long and narrow
        a = 0.9 + 2.1 * i + 0.8 * noise(q * 0.7 + 3 * i)
        ca, sa = np.cos(a), np.sin(a)
        u, v = q[:, 0] * ca + q[:, 2] * sa, -q[:, 0] * sa + q[:, 2] * ca
        d, _, h = cells(np.stack([u * s * 0.75, 0 * u + 0.5 + 7 * i, v * s * 3.6], 1), 0.40)
        m = step(0.40, 0.33, d) * (h > 0.40)
        c = mix(c, rgb(col) * (0.55 + 0.75 * h)[:, None], 0.85 * m)
        z = np.where(m > 0.5, 0.010 + 0.006 * i + 0.010 * (0.4 - d), z)
        rough = np.where(m > 0.5, 0.48, rough)
    return dict(col=c, rough=np.clip(rough, 0.2, 1), z=z)


def boulder(p):
    """Granite with moss on top."""
    w, f = fbm(p.p * 2.2, 4), fbm(p.p * 26, 3)
    c = mix(np.broadcast_to(rgb("4b4d4c"), p.p.shape), rgb("75756e"), np.clip(0.5 + w + 0.3 * f, 0, 1))
    m = step(0.35, 0.75, p.n[:, 1] + 0.5 * w)
    c = mix(c, rgb("4f6326") * (1 + 0.4 * f)[:, None], 0.9 * m)
    return dict(col=c, rough=np.clip(0.55 + 0.35 * m + 0.1 * f, 0, 1), z=0.004 * f + 0.012 * m * (0.6 + f))


def fern(P, at, size, g):
    """A fern's fronds: triangles added to the lists P (light, dark)."""
    n = g.integers(8, 12)
    for i in range(n):
        q = 2 * np.pi * (i + g.uniform(-0.3, 0.3)) / n
        out, L = np.array([np.cos(q), 0, np.sin(q)]), size * g.uniform(0.8, 1.15)
        line = curve([at, at + out * L * 0.30 + (0, L * 0.50, 0), at + out * L * 0.72 + (0, L * 0.58, 0), at + out * L * 1.08 + (0, L * 0.30, 0)], 15)
        side = np.cross(out, (0, 1.0, 0))
        for k in range(1, 14):
            w = L * 0.24 * np.sin(np.pi * (0.10 + 0.88 * k / 14)) ** 0.8
            fw = unit(line[k + 1] - line[k - 1]) if k < 14 else out
            for s in (-1, 1):
                e = line[k] + side * s * w + fw * w * 0.35 - (0, w * 0.22, 0)
                P[k % 2].append((line[k] - fw * L * 0.018, line[k] + fw * L * 0.030, e))
                P[k % 2].append((line[k] + fw * L * 0.030, line[k] + 0.55 * (e - line[k]) + fw * L * 0.034, e))


def floor(b):
    """The piece of floor."""
    g = np.random.default_rng(9)
    s = np.linspace(-TILE / 2, TILE / 2, 25)
    X, Z = np.meshgrid(s, s)
    b.grid(np.stack([X, 0 * X, Z], -1), earth, np.broadcast_to((0.0, 1.0, 0.0), X.shape + (3,)), flip=True)
    for x, z, r in ((-1.9, 1.2, 0.42), (-1.4, 1.75, 0.24), (1.7, -1.9, 0.33), (2.3, 0.9, 0.20), (0.2, 2.4, 0.16), (-2.5, -1.4, 0.18)):
        q = g.uniform(0, 6.28)
        with b.at(move(x, r * 0.15, z)):
            b.ball((0, 0, 0), (r * 1.25, r * 0.80, r * (0.8 + 0.3 * np.sin(q))), boulder, 14)
    P = [[], []]
    for x, z, size in ((-0.6, -1.1, 0.75), (1.1, 1.5, 0.95), (-2.2, 2.5, 0.60), (2.5, -0.5, 0.70), (-1.6, -2.3, 0.85)):
        fern(P, np.array([x, 0.02, z]), size, g)
    for l, c in zip(P, ("56752f", "476a2b")):
        sheets(b, l, leaf(c))
    a = np.arange(9) * 2 * np.pi / 8
    d = np.stack([np.cos(a), np.sin(a), 0 * a], 1)
    for i in range(MANY):
        c = np.array([STEP * i, 0, FLIES])
        P = np.stack([np.broadcast_to(c, (8, 3)), c + d[:-1] * 2e-3, c + d[1:] * 2e-3], 1)
        N = np.stack([np.broadcast_to((0.0, 0.0, 1.0), (8, 3)), d[:-1], d[1:]], 1)
        b.add(P, N, P[..., :2] - c[:2], PLAIN, shift=False)


THINGS = {"GroveCulms": (culms, 3072), "GroveFloor": (floor, 2048)}
