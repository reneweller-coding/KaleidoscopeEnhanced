#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""A forest of giant kelp under water, in two pieces: a row of small silver fish, and one plant from root to top.

The fish swim towards +Z, FISH long, and stand side by side along x, SLOT apart, each painted a little differently, so
that a scene can take the row apart and send each its own way.  The plant's stem is the Y axis, its root lies at y = 0.
"""
import numpy as np

from bench import curve, frame_to, move, unit
from machines import lamp
from stuff import fbm, mix, noise, over, rgb, step

FISH, SLOT, ROW = 1.0, 0.8, 24                                   # a fish's length, how far they stand apart, how many
TALL = 36.0                                                      # the plant's height, metres


# ---- the fish -------------------------------------------------------------------------------------------------------
def scales(k):
    """A silver fish's skin: a dark blue-green back, mirrors on the flanks, a pale belly, an eye, a row of lights."""
    g = np.random.default_rng(100 + k)
    back = mix(rgb("14363f"), rgb("1a2c52"), g.random())
    spots, wave = g.uniform(0.0, 6.0), g.uniform(-0.01, 0.01)

    def f(p):
        x, y, z = p.p[:, 0] - k * SLOT, p.p[:, 1], p.p[:, 2]
        n = len(x)
        a = fbm(p.p * 14, 3)
        side = np.abs(p.n[:, 0])
        u, v = z / 0.030, y / 0.022                              # scales in rows, each row shifted by a half
        r = np.floor(v)
        e = np.hypot(np.modf(u + 0.5 * np.mod(r, 2) + 100)[0] - 0.9, np.modf(v + 100)[0] - 0.5)
        rim = step(0.55, 0.75, e) * side
        c = np.broadcast_to(rgb("c4d2d8"), (n, 3)) * (1 - 0.20 * rim + 0.08 * a)[:, None]
        t = step(0.030, 0.070, y + 0.012 * a + wave)
        c = mix(c, back, t)
        c = mix(c, rgb("e8e6da"), step(-0.055, -0.095, y))
        d = np.abs(np.modf(z * 16 + spots + 100)[0] - 0.5)       # dark spots behind the gills
        c = mix(c, rgb("101820"), 0.75 * step(0.30, 0.18, np.hypot(d, (y - 0.035) * 20)) * step(0.30, 0.26, z))
        gill = step(0.008, 0.003, np.abs(z - 0.275 + 1.6 * (y + 0.01) ** 2 * 4)) * step(0.10, 0.08, np.abs(y))
        c = mix(c, rgb("30404a"), 0.8 * gill)
        fine = step(-0.40, -0.44, z) + step(0.125, 0.150, np.abs(y) + 0.0 * z)          # tail and fins: clear, with rays
        c = mix(c, rgb("5d7078") * (0.8 + 0.4 * noise(p.p * (1, 90, 30)))[:, None], np.clip(fine, 0, 1))
        eye = np.hypot(z - 0.385, y - 0.018)
        c = mix(c, rgb("d9c98a"), step(0.036, 0.032, eye) * side)
        c = mix(c, rgb("050607"), step(0.021, 0.018, eye) * side)
        q = np.hypot((np.abs(np.modf(z * 11 + 100)[0] - 0.5)) / 11, y + 0.058)          # the lights
        glow = step(0.0125, 0.009, q) * step(-0.36, -0.33, z) * step(0.27, 0.25, z) * (side > 0.3)
        c = mix(c, rgb("f4f8ff"), glow)
        m = np.clip(0.85 * (1 - t) * step(-0.095, -0.06, y) * (1 - np.clip(fine, 0, 1)), 0, 1) * (1 - glow) * (eye > 0.036)
        return dict(col=c, rough=np.clip(0.24 + 0.08 * a + 0.12 * rim + 0.2 * t, 0.08, 1), metal=m, emis=glow, z=0.0014 * (1 - rim))
    return f


def shoal(b):
    """The row of fish: a body in ten rings, a forked tail, fins above, below and at the sides."""
    z = np.array([-0.415, -0.36, -0.27, -0.15, 0.0, 0.14, 0.26, 0.36, 0.44, 0.485, 0.50])
    h = np.array([0.026, 0.028, 0.050, 0.085, 0.112, 0.118, 0.108, 0.085, 0.052, 0.022, 0.004])
    w = np.array([0.010, 0.014, 0.024, 0.040, 0.054, 0.058, 0.056, 0.046, 0.030, 0.014, 0.003])
    a = np.linspace(0, 2 * np.pi, 11)
    for k in range(ROW):
        g = np.random.default_rng(k)
        fat = g.uniform(0.92, 1.10)
        m = scales(k)
        with b.at(move(k * SLOT, 0, 0)):
            G = np.stack([np.stack([w * fat * np.cos(t), h * fat * np.sin(t) - 0.010 * np.cos(np.pi * z), z], 1) for t in a], 1)
            b.grid(G, m, flip=True, shift=False)

            def blade(P, thick=0.003):
                b.sheet(np.array(P, float), thick, m)
            blade([[(0, 0.024, -0.40), (0, 0.075, -0.445), (0, 0.145, -0.50)], [(0, 0.0, -0.41), (0, 0.030, -0.445), (0, 0.080, -0.485)]])
            blade([[(0, 0.0, -0.41), (0, -0.030, -0.445), (0, -0.080, -0.485)], [(0, -0.024, -0.40), (0, -0.075, -0.445), (0, -0.145, -0.50)]])
            blade([[(0, 0.10, 0.10), (0, 0.100, 0.02), (0, 0.082, -0.10)], [(0, 0.175, 0.04), (0, 0.145, -0.04), (0, 0.10, -0.13)]])
            blade([[(0, -0.092, -0.04), (0, -0.075, -0.12), (0, -0.055, -0.20)], [(0, -0.145, -0.09), (0, -0.115, -0.16), (0, -0.07, -0.23)]])
            for s in (-1, 1):
                blade([[(s * 0.052, -0.030, 0.23), (s * 0.052, -0.055, 0.20)], [(s * 0.115, -0.070, 0.11), (s * 0.095, -0.085, 0.10)]])


# ---- the plant ------------------------------------------------------------------------------------------------------
def bark(seed):
    """The stem's skin and the roots': olive to golden brown, small encrusted spots."""
    def f(p):
        a, w = fbm(p.p * 0.9 + seed, 3), fbm(p.p * (9, 9, 9), 3)
        c = mix(np.broadcast_to(rgb("5a5416"), p.p.shape), rgb("9a7a22"), np.clip(0.5 + 0.9 * a, 0, 1)) * (1 + 0.25 * w)[:, None]
        spot = step(0.55, 0.75, noise(p.p * 11 + 5))
        c = mix(c, rgb("c8c4a4"), 0.45 * spot)
        r = np.sin(38 * p.p[:, 1] + 6 * w)
        return dict(col=c, rough=np.clip(0.34 + 0.12 * w + 0.3 * spot, 0, 1), z=0.004 * r + 0.004 * w)
    return f


def leaf(seed):
    """A blade of kelp; its pattern's place is (from the float 0 to the tip 1, from rim -1 to rim 1, its length): a
    midrib, wrinkles that run from it slantwise to the rims, the rims pale and thin, the tip brown."""
    def f(p):
        u, v, size = p.q[:, 0], p.q[:, 1], p.q[:, 2]
        e = np.abs(v)
        a, w = fbm(p.p * 0.9 + seed, 3), fbm(p.p * 9, 3)
        c = mix(np.broadcast_to(rgb("5a5416"), p.p.shape), rgb("9a7a22"), np.clip(0.5 + 0.9 * a, 0, 1))
        c = mix(c, rgb("a98a34"), 0.55 * step(0.55, 1.0, e + 0.12 * w))
        c = mix(c, rgb("5b3512"), 0.7 * step(0.70, 1.0, u + 0.25 * w))
        ripple = np.sin(30 * u * size - 5.0 * e + 3.0 * w + seed) * step(0.05, 0.30, e) * step(1.0, 0.75, e)
        rib = step(0.13, 0.03, e) * step(1.0, 0.80, u)
        c = c * (1 + 0.22 * w + 0.13 * ripple)[:, None]
        c = mix(c, rgb("b39a48"), 0.45 * rib)
        spot = step(0.55, 0.75, noise(p.p * 11 + 5))
        c = mix(c, rgb("c8c4a4"), 0.45 * spot)
        return dict(col=c, rough=np.clip(0.34 + 0.12 * w + 0.3 * spot, 0, 1), z=0.0045 * ripple + 0.007 * rib + 0.003 * w)
    return f


def kelp(b):
    """The plant: a holdfast of forking roots, a stem in a slow twist, a hundred blades, each on its own float."""
    g = np.random.default_rng(7)
    skin = bark(3.0)
    t = np.linspace(0, 1, 46)
    y = TALL * t
    stem = np.stack([0.10 * np.sin(1.1 * y), y, 0.10 * np.cos(0.9 * y)], 1) 
    b.pipe(stem, 0.075 - 0.035 * t, skin, 9)
    for i in range(11):                                          # the roots, holding a stone
        a = 2 * np.pi * i / 11 + g.uniform(-0.2, 0.2)
        d = np.array([np.cos(a), 0, np.sin(a)])
        r = g.uniform(0.5, 0.85)
        P = curve([(0, 0.55, 0), d * 0.22 * r + (0, 0.42, 0), d * 0.55 * r + (0, 0.18, 0), d * r + (0, -0.06, 0)], 7)
        b.pipe(P, np.linspace(0.055, 0.018, 7), skin, 6)
    for i in range(108):
        s = (i + 1.5) / 109.5
        h = TALL * s ** 0.93
        a = i * 2.39996 + g.uniform(-0.3, 0.3)
        o = np.array([0.10 * np.sin(1.1 * h), h, 0.10 * np.cos(0.9 * h)])
        d, up = np.array([np.cos(a), 0, np.sin(a)]), np.array([0, 1.0, 0])
        side = np.cross(d, up)
        n = 0.24 * g.uniform(0.85, 1.2)
        # the float: a pear of gas, by which the blade rises
        root = o + d * 0.05
        ax = d * 0.80 + up * 0.60
        end = root + ax * n
        k = n / 0.24
        with b.at(frame_to(root, end)):
            b.lathe([(0.013 * k, 0), (0.030 * k, 0.12 * n), (0.060 * k, 0.36 * n), (0.075 * k, 0.60 * n), (0.066 * k, 0.80 * n),
                     (0.036 * k, 0.94 * n), (0.012 * k, n)], lamp("d9b44a"), 8, soft=True)
        long = g.uniform(1.1, 1.9) * (0.75 + 0.5 * np.sin(np.pi * s))
        wide = long * g.uniform(0.085, 0.125)
        fall = g.uniform(0.3, 0.9)
        ph = g.uniform(0, 6)
        u = np.linspace(0, 1, 18) ** 1.15                        # a little closer together at the round end
        mid = end + np.outer(u, d) * long * 0.92 + np.outer(0.42 * u - fall * u ** 2, up) * long
        along = unit(np.gradient(mid, u, axis=0))
        tw = 0.9 * np.sin(2.2 * u + ph)[:, None]
        across = np.cos(tw) * side + np.sin(tw) * np.cross(side, along)
        face = np.cross(across, along)
        ww = wide * (np.sin(np.pi * np.clip(u, 0.001, 0.999) ** 0.62) ** 0.85 + 0.07 * (1 - u) + 0.015)
        G = []
        for v in (-1.0, -0.55, 0.0, 0.55, 1.0):                  # the rims are longer than the middle, so they wave
            q = 11 * u + ph + (1.9 if v > 0 else 0.0)
            wave = 0.30 * np.abs(v) ** 1.6 * np.sin(q) * step(0.0, 0.2, u) + 0.16 * v * v
            G.append(mid + across * (v * ww * (1 + 0.07 * np.sin(1.1 * q + 1.0)))[:, None] + face * (wave * ww)[:, None])
        Q = [np.stack([u, np.full(18, v), np.full(18, long)], 1) for v in (-1.0, -0.55, 0.0, 0.55, 1.0)]
        b.grid(np.stack(G, 1), leaf(float(i % 7)), Q=np.stack(Q, 1), shift=False)


THINGS = {"SilverFishRow": (shoal, 2048), "GiantKelp": (kelp, 2048)}
