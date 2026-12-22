#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Kits: one file that holds many loose pieces, each in a cell of its own of an n x n x n raster.

A scene's vertex stage takes the pieces out of their cells and strews them over space as it likes: every piece has its
own way and its own tumbling, and a few instances of the file give a field of thousands.  The cell of a vertex p of the
file is floor((vec3(-p.x, p.yz) + 0.5) * n) -- the files are mirrored in x (core.Craft.write) -- and its place in the
cell fract() of the same, less a half.
"""
import numpy as np

from core import Craft, move, turn, size, ngon, slab
import atlas
import parts


def kit(c, n, pitch, makers):
    """Fill the cells, x fastest, with what the makers draw round the origin.  What they draw must stay in its cell."""
    c.frame = (np.zeros(3), n * pitch)
    c.marks = []
    for i, f in enumerate(makers):
        at = (np.array([i % n, i // n % n, i // n // n]) - (n - 1) / 2) * pitch
        a = len(c.P)
        with c.at(move(*at)):
            f(c)
        q = np.concatenate(c.P[a:]).reshape(-1, 3) - at
        if np.abs(q).max() >= 0.5 * pitch:
            raise ValueError("piece %d reaches %.1f, its cell ends at %.1f" % (i, np.abs(q).max(), 0.5 * pitch))
        c.marks.append((a, len(c.P)))


def shade(c, draft=False, dirs=48, res=260, points=160000):
    """Every piece is shaded for itself: in the scene the others are elsewhere."""
    out = []
    for a, b in c.marks:
        one = Craft(0, 1, 1)
        one.P, one.N, one.T = c.P[a:b], c.N[a:b], c.T[a:b]
        out.append(one.shade(*((24, 160, 50000) if draft else (dirs, res, points))))
    return np.concatenate(out)


# ---- wreckage ---------------------------------------------------------------------------------------------------------
def shard(c, w, h, L, skin=("plate", "plate", "deck", "plate"), gone=0.42):
    """A length of hull torn off at both ends: plates over ribs and stringers, decks inside, the ends ragged."""
    g = c.rng
    ring = slab(w, h, 0.18 * min(w, h))
    poly, side = [], []
    for i in range(len(ring)):                               # the hull's outline in steps of some ten metres
        a, b = ring[i], ring[(i + 1) % len(ring)]
        k = max(int(round(np.linalg.norm(b - a) / 11.0)), 1)
        for j in range(k):
            poly.append(a + (b - a) * j / k), side.append(i)
    poly = np.array(poly)
    n, m = len(poly), max(int(round(L / 11.0)), 3)
    z = np.linspace(-L / 2, L / 2, m + 1)
    cut = [0.5 + 0.5 * np.clip(np.interp(np.arange(n), np.linspace(0, n, 7), np.r_[q, q[0]]), 0, 1) for q in (g.random(6) * gone * 1.6, g.random(6) * gone * 1.6)]
    keep = np.zeros((n, m), bool)
    for i in range(n):
        lo, hi = int(m * (1 - cut[0][i]) * 0.9), int(np.ceil(m * (1 - (1 - cut[1][i]) * 0.9)))
        keep[i, lo:hi] = True
    keep &= g.random((n, m)) > 0.07
    c2 = poly.mean(0)
    for i in range(n):
        p, q = poly[i], poly[(i + 1) % n]
        r = skin[side[i] % len(skin)]
        for j in range(m):
            if not keep[i, j]:
                continue
            a, b = np.r_[p, z[j]], np.r_[q, z[j]]
            d, e = np.r_[q, z[j + 1]], np.r_[p, z[j + 1]]
            t = 0.985
            s = np.array([t, t, 1.0])
            c.face(e, a, b, d, r)
            c.face(b * s, a * s, e * s, d * s, "dark")
    for j in range(m + 1):                                   # ribs, one bay beyond the plates
        near = keep[:, max(j - 1, 0)] | keep[:, min(j, m - 1)]
        near |= np.roll(near, 1)
        A, B = poly * 0.975, np.roll(poly, -1, 0) * 0.975
        k = np.nonzero(near)[0]
        if len(k):
            c.struts(np.c_[A[k], np.full(len(k), z[j])], np.c_[B[k], np.full(len(k), z[j])], 0.55)
    for i in range(0, n, 2):                                 # stringers sticking out
        on = np.nonzero(keep[i])[0]
        if len(on):
            p = poly[i] * 0.975
            a, b = z[on[0]] - g.uniform(0, 16), z[on[-1] + 1] + g.uniform(0, 16)
            bend = g.normal(0, 1.6, 2)
            c.struts([np.r_[p + bend, max(a, -0.62 * L)], np.r_[p, z[on[0]]]], [np.r_[p, z[on[0]]], np.r_[p, b]], 0.4)
    for f in np.arange(-h * 0.36, h * 0.37, max(h / 5.0, 7.0)):   # decks
        a, b = sorted(g.uniform(-0.5, 0.5, 2) * L * 0.9)
        if b - a > 14:
            c.box((c2[0], f, (a + b) / 2), (w * 0.93, 0.7, b - a), {"y": "dark", "": "truss"})
            for x in np.arange(-w * 0.4, w * 0.41, 14.0):
                if g.random() < 0.55:
                    c.box((x, f + 2.6, g.uniform(a + 5, b - 5)), (0.5, 4.5, g.uniform(6, min(b - a, 30) * 0.9)), "plate")
    for _ in range(9):                                       # lines hanging out of the ends
        s = g.choice([-1, 1])
        p = np.array([g.uniform(-.4, .4) * w, g.uniform(-.4, .4) * h, s * L * 0.30])
        d = np.array([g.normal(0, 0.3), g.normal(0, 0.3), s * 1.0])
        for _ in range(7):
            d += g.normal(0, 0.33, 3)
            q = p + d / np.linalg.norm(d) * 5.5
            c.tube(p, q, 0.35, "pipe", 5)
            p = q


def wreck(c):
    """What is left of ships and a station's wheel in a parking orbit: hull lengths, a piece of a ring, drive bells,
    vanes, tanks, cans and girders.  27 pieces."""
    g = c.rng
    P = 250.0

    def ring(c):
        R, w, d = 150.0, 34.0, 30.0
        with c.at(turn("z", -40), move(-R * 0.90, 0, 0)):
            c.lathe([(-w / 2, R), (w / 2, R), (w / 2, R - d), (-w / 2, R - d)][::-1], 36, ["deck", "plate", "deck", "dark"], arc=(-32, 34), closed=True, ends="dark")
            c.truss((R - d, 0, 0), (R - d - 60, -8, 3), 11)
        c.struts([(30, -70, 0), (20, 74, 8)], [(36, -96, 5), (4, 100, -7)], 0.8)

    def girder(L, w):
        def f(c):
            c.truss((0, 0, -L / 2), (0, 0, L / 6), w, r=0.05 * w)
            c.truss((0, 0, L / 6), (0.2 * L, 0.04 * L, L / 2), w, r=0.05 * w)
        return f

    def tank(c):
        r = g.uniform(17, 24)
        c.ball((0, 0, 0), r, str(g.choice(["plate", "accent"])), 32)
        for q in (-0.3, 0.3):
            c.lathe([(q * r - 1.2, r * 1.0), (q * r + 1.2, r * 1.0), (q * r + 1.2, r * 0.9), (q * r - 1.2, r * 0.9)][::-1], 32, "truss", closed=True)
        c.truss((0, -r, 0), (4, -2.1 * r, 6), 8)

    def drive(c):
        with c.at(move(0, 0, 18)):
            parts.bell(c, 0, 0, 0, 24, 36, 32)
            c.greeble((-17, -17, 1), (34, 0, 0), (0, 34, 0), 40, 14, pipes=6)

    def vane(c):
        with c.at(move(-60, 0, 0)):
            parts.vane(c, 0, 120, 62, 34, sweep=0.3)

    def can(c):
        k = int(g.integers(1, 4))
        for i in range(k):
            with c.at(turn("z", g.uniform(-20, 20)), move(g.normal(0, 2), 9.5 * (i - (k - 1) / 2), g.normal(0, 6)), turn("y", g.uniform(-25, 25))):
                c.box((0, 0, 0), (9, 9, 26), "can", fit=int(g.integers(9)))

    def plates(c):
        for _ in range(3):
            with c.at(move(*g.normal(0, 9, 3)), turn("y", g.uniform(0, 360)), turn("x", g.uniform(0, 360))):
                c.box((0, 0, 0), (g.uniform(9, 26), 0.6, g.uniform(12, 40)), {"+y": "plate", "-y": "dark", "": "truss"})

    def dish(c):
        c.dish((0, 0, 0), (0.2, 0.3, 1), 26)
        c.truss((0, 0, -12), (-6, -8, -52), 5)

    def cells(c):                                            # a torn sun wing
        for i in range(3):
            c.box((34 * i - 34, 2.4 * i * i, 0), (32, 0.5, 60), {"y": "solar", "": "truss"})
        c.tube((-52, 0, 0), (40, 3, 0), 1.2, "pipe", 8)
    big = [lambda c: shard(c, 64, 46, 170), lambda c: shard(c, 46, 60, 130, ("deck", "plate", "deck", "plate")), lambda c: shard(c, 80, 34, 120, ("plate", "accent", "plate", "deck")),
           lambda c: shard(c, 38, 38, 150, ("accent", "plate"), 0.5), lambda c: shard(c, 56, 30, 90), lambda c: shard(c, 30, 44, 80, ("dark", "plate"), 0.6)]
    kit(c, 3, P, [big[0], ring, girder(150, 14), can, big[1], vane, plates, tank, can,
                  big[2], drive, girder(110, 9), plates, big[3], can, dish, cells, vane,
                  big[4], girder(80, 12), can, big[5], plates, drive, tank, can, plates])


# ---- stones -----------------------------------------------------------------------------------------------------------
def ico(level):
    """A sphere of triangles: points and faces."""
    t = (1 + 5 ** 0.5) / 2
    V = np.array([(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)], float)
    F = np.array([(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8),
                  (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)])
    V /= np.linalg.norm(V, axis=1, keepdims=True)
    for _ in range(level):
        E = np.concatenate([F[:, (0, 1)], F[:, (1, 2)], F[:, (2, 0)]])
        k, inv = np.unique(np.sort(E, 1), axis=0, return_inverse=True)
        M = V[k[:, 0]] + V[k[:, 1]]
        M /= np.linalg.norm(M, axis=1, keepdims=True)
        a, b, d = (len(V) + inv.reshape(3, -1))
        V = np.concatenate([V, M])
        F = np.concatenate([np.stack(q, 1) for q in ((F[:, 0], a, d), (F[:, 1], b, a), (F[:, 2], d, b), (a, b, d))])
    return V, F


def stone(c, r, level, cuts=9, soft=0.35, squash=(1, 1, 1)):
    """A lump with broken faces: a sphere cut by a few planes, its edges a little worn.  soft: how round it shades."""
    g = c.rng
    V, F = ico(level)
    d = g.normal(size=(cuts, 3))
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    h = g.uniform(0.55, 0.92, cuts)
    k = V @ d.T
    q = np.where(k > 1e-3, h / np.maximum(k, 1e-3), 9.0)
    f = -np.log(np.exp(-14 * np.minimum(q, 3.0)).sum(1) + np.exp(-14.0)) / 14       # the nearest plane, rounded over
    w = g.normal(0, 1, (12, 3)) * np.repeat([2.2, 5.0], 6)[:, None]
    f = f * (1 + (np.sin(V @ w.T + g.random(12) * 6.28) * np.repeat([0.05, 0.022], 6)).sum(1))
    P = V * f[:, None] * r * np.asarray(squash)
    n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    s = np.zeros_like(P)
    for i in range(3):
        np.add.at(s, F[:, i], n)
    s /= np.maximum(np.linalg.norm(s, axis=1, keepdims=True), 1e-9)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    N = s[F] * soft + n[:, None] * (1 - soft)
    N /= np.linalg.norm(N, axis=2, keepdims=True)
    o, _ = c.spot("rock", 60, 60, len(F))
    T = o[:, None] + np.array([(0, 60), (60, 60), (30, 0)], float)
    i = [0, 1, 2, 2]
    c.quads(P[F][:, i], T[:, i], N[:, i])


def ice(c):
    """The ice of a planet's ring: 125 lumps, a dozen fine ones to pass close by and many small ones."""
    g = c.rng

    def one(i):
        def f(c):
            fine = i % 10 == 0
            stone(c, 10.0 * g.uniform(0.75, 0.95), 3 if fine else 2 if i % 5 == 1 else 1, 12, 0.45, g.uniform(0.6, 1.0, 3))
        return f
    kit(c, 5, 22.0, [one(i) for i in range(125)])


CLASSES = {f.__name__: f for f in (wreck, ice)}
LENGTHS = {"wreck": 750.0, "ice": 110.0}
TEXELS = {"wreck": 750.0 * 6.0, "ice": 110.0 * 40}
SHADES = {k: shade for k in CLASSES}
