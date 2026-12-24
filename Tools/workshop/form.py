#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Free forms, for the scenes that show a sculpture: a ring of saddles, a breaking wave, the crown of a drop, an endless
band, a knot of rope, a radiolarian."""
import numpy as np
from scipy.spatial import cKDTree

from bench import Field, curve, move, rect, ring, size, turn, unit
from craft import sheer
from stuff import bronze, fbm, marble, metal, mix, noise, paint, rgb, step, stone


def plinth(b, w, h, d, y=0.0, col="23252a", vein="5d6470"):
    """A polished block to stand on; its top lies at y."""
    b.box((0, y - h / 2, 0), (w, h, d), marble(col, vein, 0.8, 0.16, 0.6), 0.015, "x")


def saddle_ring(b):
    """Seven saddles in a ring: a minimal surface with two families of holes, bent round and twisted, cast in bronze."""
    n, R, s = 7, 1.0, 0.36
    f = Field((-1.62, -1.62, -0.75), (1.62, 1.62, 0.75), 195)

    def scherk(x, y, z):
        r = np.sqrt(x * x + y * y)
        a = np.arctan2(y, x)
        u, v = r - R, np.broadcast_to(z, np.broadcast(x, y, z).shape)
        w = a * 0.5                                              # a quarter turn too few would not close: half does
        p, q = (u * np.cos(w) + v * np.sin(w)) / s * 1.55, (v * np.cos(w) - u * np.sin(w)) / s * 1.55
        g = np.sinh(p) * np.sinh(q) - np.sin(a * n)
        e = np.sqrt((np.cosh(p) * np.sinh(q)) ** 2 + (np.sinh(p) * np.cosh(q)) ** 2 + (np.cos(a * n)) ** 2 * 1.1) / s * 1.55
        shell = np.abs(g) / np.maximum(e, 1.2) - 0.030
        tube = np.sqrt(u * u + v * v) - 0.50                     # cut off by a round tube
        k = 0.03
        h = np.clip(0.5 - 0.5 * (tube - shell) / k, 0, 1)
        return tube + (shell - tube) * h + k * h * (1 - h)
    f.put(scherk, (-1.6, -1.6, -0.7), (1.6, 1.6, 0.7))
    with b.at(move(0, 1.56, 0)):
        b.skin(f, bronze("7d532c", "3a7a68", 1.6, 0.55, 0.24, "d2a05c"))
    b.tube((0, 0.0, 0), (0, 0.14, 0), 0.07, metal("2a2a2c", 0.4), n=24)
    plinth(b, 1.5, 0.30, 0.95)


def breaking_wave(b):
    """A wave at the moment it breaks, in glazed stoneware: it rises at one end and has curled over at the other."""
    c0, c1, c2 = rgb("0e4f63"), rgb("5fb7b2"), rgb("eef4ef")
    m, n = 120, 140

    def outline(c):
        """The closed outline of the wave, c = 0 a swell .. 1 a barrel."""
        h = 0.34 + 0.66 * c ** 0.8
        back = curve([(-1.35, 0.0), (-1.15, 0.05 + 0.05 * h), (-0.75, 0.42 * h), (-0.35, 0.86 * h), (-0.02 + 0.05 * c, 1.0 * h),
                      (0.22 + 0.16 * c, (0.98 - 0.02 * c) * h), (0.36 + 0.30 * c, (0.90 - 0.20 * c) * h), (0.42 + 0.33 * c, (0.80 - 0.40 * c) * h)], 70)
        tip = back[-1]
        inner = curve([tip, tip + (-0.05 - 0.02 * c, 0.02 * h), (0.28 + 0.22 * c, (0.72 + 0.03 * c) * h), (0.10 + 0.08 * c, (0.74 + 0.08 * c) * h), (-0.12 - 0.02 * c, (0.62 + 0.02 * c) * h),
                       (-0.22 + 0.02 * c, (0.40 - 0.02 * c) * h), (-0.12, 0.20 * h), (0.15, 0.09 * h), (0.55, 0.045), (1.05, 0.03), (1.35, 0.0)], m + 1 - 70)
        return np.concatenate([back, inner[1:]])
    z = np.linspace(-1.15, 1.15, n)
    c = step(-1.25, 0.65, z) * (1 - 0.25 * step(0.85, 1.25, z))
    G = np.stack([np.c_[outline(k), np.full(m, w)] for k, w in zip(c, z)])
    s = np.linspace(0, 1, m)[None]
    lip = np.exp(-((s - 69 / m) / 0.055) ** 2)                   # the lip breaks into fingers
    f = noise(np.stack([z * 7.0, 0 * z, 0 * z], 1)) + 0.6 * noise(np.stack([z * 17.0, 0 * z + 4, 0 * z], 1))
    G[..., 0] += lip * (0.10 * f[:, None] + 0.03) * c[:, None]
    G[..., 1] -= lip * (0.09 * f[:, None] + 0.02) * c[:, None]
    rib = noise(np.stack(np.broadcast_arrays(z[:, None] * 5 + 1.2 * s, s * 2.5, 0 * s + 0.5), -1))
    d = np.gradient(G, axis=1)
    nn = unit(np.stack([d[..., 1], -d[..., 0], 0 * d[..., 0]], -1))
    G = G - nn * (0.020 * rib * np.sin(np.pi * s) ** 0.5)[..., None]

    def glaze(p):
        a, w = fbm(p.p * np.float32([1.5, 1.5, 3.0]), 4), fbm(p.p * 12, 4)
        y = p.p[:, 1]
        streak = noise(np.stack([p.p[:, 2] * 26 + 2 * a, p.p[:, 0] * 2.2, y * 2.2], 1))
        crest = step(0.55, 0.98, y + 0.10 * w + 0.10 * a) * step(-0.05, 0.45, p.p[:, 0] + 0.1 * a)
        foam = np.clip(crest * (0.75 + 0.6 * w) + 0.8 * step(0.35, 0.8, w) * step(0.10, 0.03, y) * step(0.1, 0.5, p.p[:, 0]), 0, 1)
        col = mix(mix(np.broadcast_to(c0, p.p.shape), c1, np.clip(0.45 * y + 0.22 * a + 0.16 * streak + 0.15, 0, 1)), c2, foam)
        return dict(col=col, rough=0.12 + 0.35 * foam, z=0.004 * streak * (1 - foam) + 0.012 * foam * w)
    b.grid(G, glaze, flip=True)
    for i, sg in ((0, -1), (-1, 1)):                             # the two cut ends
        from bench import earclip
        T, P = earclip(G[i][:, :2])
        P3 = np.c_[P, np.full(len(P), z[i])]
        T = T if sg > 0 else T[:, ::-1]
        b.add(P3[T], np.broadcast_to((0.0, 0.0, float(sg)), (len(T), 3, 3)), P[T], glaze, shift=False)
    for i in range(26):                                          # drops thrown off the lip
        k = int(b.rng.integers(60, n - 6))
        p = G[k, 69] + b.rng.normal(0, 1, 3) * (0.05, 0.05, 0.03) + (0.05 + 0.10 * b.rng.random(), 0.02, 0)
        b.ball(p, 0.010 + 0.020 * b.rng.random() ** 2, paint("e6f0ec", 0.12, 0.3), 12)
    plinth(b, 2.95, 0.16, 2.5, 0.002)


def drop_crown(b):
    """The crown a drop throws up when it falls into milk: a thin wall running out into fingers, beads leaving them, a
    ring of ripples below."""
    g = b.rng
    f = Field((-1.55, -0.22, -1.55), (1.55, 1.45, 1.55), 215)
    n = 13
    an = np.sort((np.arange(n) + g.uniform(-0.24, 0.24, n)) * 2 * np.pi / n)
    ht = g.uniform(0.75, 1.1, n)

    def bowl(x, y, z):
        r, a = np.sqrt(x * x + z * z), np.arctan2(z, x)
        top = np.full(r.shape, 0.42)
        for q, h in zip(an, ht):
            top = top + 0.13 * h * np.exp(-(np.angle(np.exp(1j * (a - q))) / 0.15) ** 2)
        yy = np.maximum(y, 0)
        R = 0.62 + 0.22 * yy + 0.24 * yy ** 2 + 0.12 * np.exp(-yy / 0.07)
        t = 0.030 + 0.045 * np.exp(-yy / 0.10) + 0.016 * step(-0.14, 0.0, y - top)
        w = (np.abs(r - R) / np.sqrt(1 + (0.22 + 0.48 * yy) ** 2)) - t
        k = 0.05
        c = y - top
        h = np.clip(0.5 - 0.5 * (c - w) / k, 0, 1)
        return c + (w - c) * h + k * h * (1 - h)
    f.put(bowl, (-1.35, -0.02, -1.35), (1.35, 0.75, 1.35))
    for q, h in zip(an, ht):
        d = np.array([np.cos(q), 0, np.sin(q)])
        P = np.array([d * 0.79 + (0, 0.46, 0), d * 0.88 + (0, 0.62 * h + 0.05, 0), d * 1.00 + (0, 0.80 * h + 0.04, 0), d * 1.10 + (0, 0.92 * h + 0.04, 0)])
        f.chain(P, [0.050, 0.036, 0.026, 0.030], 0.05)
        f.ball(P[-1] + d * 0.02, 0.062 * (0.8 + 0.4 * g.random()), 0.03)
        if g.random() < 0.75:
            e = P[-1] + d * g.uniform(0.10, 0.20) + (0, g.uniform(0.10, 0.26), 0)
            f.ball(e, g.uniform(0.026, 0.055))
    f.chain([(0, -0.04, 0), (0.0, 0.10, 0.0), (0.01, 0.30, 0), (0.0, 0.46, 0.01)], [0.20, 0.085, 0.045, 0.050], 0.12)   # the jet in the middle
    f.ball((0, 0.52, 0.01), 0.085, 0.04), f.ball((0.02, 0.78, 0), 0.055), f.ball((-0.01, 1.02, 0.01), 0.075)

    def pool(x, y, z):
        r = np.sqrt(x * x + z * z)
        s = 0.030 * np.exp(-((r - 1.12) / 0.07) ** 2) + 0.018 * np.exp(-((r - 1.34) / 0.06) ** 2) - 0.05 * np.exp(-(r / 0.45) ** 2)
        return np.maximum(np.maximum(y - s, -0.13 - y), r - 1.46) * 0.9
    f.put(pool, (-1.48, -0.14, -1.48), (1.48, 0.06, 1.48), 0.07)
    milk = lambda p: dict(col=np.broadcast_to(np.float32([0.93, 0.92, 0.88]), p.p.shape) * (0.98 + 0.02 * noise(p.p * 3))[:, None] * mix(np.float32([1, 1, 1]) + 0 * p.p, np.float32([0.80, 0.84, 0.92]), step(0.8, 0.2, p.ao)),
                          rough=np.full(len(p.p), 0.10))
    b.skin(f, milk)


def endless_band(b):
    """An endless band: a figure of eight, one full turn in the ribbon, of brushed gold on a dark stone."""
    n = 320
    t = np.arange(n) * 2 * np.pi / n
    d = 1 + 0.55 * np.sin(t) ** 2
    P = np.stack([1.30 * np.cos(t) / d, 0.98 * np.sin(2 * t) / d * 0.62, 0.30 * np.sin(t)], 1)
    P = np.stack([P[:, 0], P[:, 1] + 0.02 * np.cos(3 * t), P[:, 2]], 1)
    au = metal("ddae4c", 0.22, 1.0, "3a240c", 0.45, 0.15)

    def brushed(p):
        r = au(p)
        h = noise(np.stack([p.q[:, 0] * 150, p.q[:, 1] * 1.5, p.q[:, 2] * 150], 1))
        r["col"] = r["col"] * (1 + 0.07 * h)[:, None]
        r["z"] = r["z"] + 0.0010 * h
        return r
    with b.at(move(0, 0.86, 0)):
        b.sweep(P, rect(0.062, 0.46, 0.022, 3), brushed, closed=True, twist=np.linspace(0, 360, n, endpoint=False), up=(0, 0, 1))
    for x in (-0.86, 0.86):
        b.lathe([(0, 0), (0.12, 0), (0.12, 0.02), (0.05, 0.035), (0.028, 0.08), (0.028, 0.46), (0, 0.46)], metal("2b2b2e", 0.35), 24, warp=lambda G, x=x: sheer(G, x, 0, 0))
    plinth(b, 2.5, 0.20, 0.9)


def rope_knot(b):
    """A knot that has no ends: a five-lobed torus knot laid of three polished strands."""
    n = 720
    t = np.arange(n) * 2 * np.pi / n
    p, q, o = 2, 5, np.radians(-18)                              # o: one lobe points down
    r = 0.86 + 0.34 * np.cos(q * t)
    L = np.stack([r * np.cos(p * t + o), r * np.sin(p * t + o), 0.40 * np.sin(q * t)], 1)
    d = unit(np.roll(L, -1, 0) - np.roll(L, 1, 0))
    s = np.empty_like(L)
    s[0] = unit(np.cross((0.3, 0.9, 0.2), d[0]))
    for i in range(1, n):
        s[i] = unit(s[i - 1] - d[i] * (s[i - 1] @ d[i]))
    v = np.cross(d, s)
    e = unit(s[-1] - d[0] * (s[-1] @ d[0]))
    miss = np.arctan2(e @ v[0], e @ s[0])
    lay = 2 * np.pi * 24
    tones = (metal("c9793f", 0.18, 0.8, "2c130a", 0.55, 0.2), metal("cfd4d8", 0.14, 0.8, "15171b", 0.55, 0.2), metal("d9ab4a", 0.18, 0.8, "3a240c", 0.55, 0.2))
    with b.at(move(0, 1.395, 0)):
        for k in range(3):
            w = (lay - miss) * t / (2 * np.pi) + 2 * np.pi * k / 3
            b.pipe(L + 0.080 * (np.cos(w)[:, None] * s + np.sin(w)[:, None] * v), 0.078, tones[k], 16, closed=True)
    plinth(b, 1.1, 0.22, 0.95)
    for a in np.radians((58, 122, 238, 302)):                    # four claws hold it
        b.pipe(curve([(0.36 * np.cos(a), -0.01, 0.30 * np.sin(a)), (0.34 * np.cos(a), 0.12, 0.245 * np.sin(a)), (0.30 * np.cos(a), 0.27, 0.165 * np.sin(a))], 15), np.linspace(0.030, 0.018, 15), metal("2b2b2e", 0.35), 12)


def radiolarian(b):
    """A radiolarian, enlarged some thousand times: a glassy shell of round windows, a smaller one within it, bars
    between them, long three-edged spines."""
    g = b.rng
    f = Field((-1.18, -1.18, -1.18), (1.18, 1.18, 1.18), 215)
    N = 150
    i = np.arange(N) + 0.5
    ph, y = i * np.pi * (3 - np.sqrt(5)), 1 - 2 * i / N
    S = np.stack([np.sqrt(1 - y * y) * np.cos(ph), y, np.sqrt(1 - y * y) * np.sin(ph)], 1)
    S = unit(S + g.normal(0, 0.012, S.shape))

    def lattice_shell(R, t, w, seeds):
        tree = cKDTree(seeds)

        def fn(x, y, z):
            X = np.stack(np.broadcast_arrays(x, y, z), -1).reshape(-1, 3)
            r = np.linalg.norm(X, axis=1)
            out = np.abs(r - R) - t
            near = np.abs(out) < 4 * t + 4 * f.h
            d, _ = tree.query(X[near] / r[near][:, None], k=3)
            hole = (d[:, 1] ** 2 - d[:, 0] ** 2) / 2 / np.maximum(np.sqrt(d[:, 0] * d[:, 1]) + 0.02, 0.05) * 1.1
            rad = 0.155 * np.sqrt(150 / len(seeds)) - d[:, 0]     # round windows: how far from a window's middle
            q = np.minimum(rad * R - w, 9)
            u = np.stack([out[near], -q - 0.0 * hole], 1)
            k = 0.030
            h = np.clip(0.5 - 0.5 * (u[:, 1] * -1 * -1 - u[:, 0]) / k, 0, 1)
            v = u[:, 1] + (u[:, 0] - u[:, 1]) * h + k * h * (1 - h)
            res = np.maximum(out, 0.02)
            res[near] = np.maximum(v, out[near])
            res[near] = np.where(rad * R > w, np.maximum(out[near], rad * R - w), out[near])
            return res.reshape(np.broadcast(x, y, z).shape)
        return fn
    f.put(lattice_shell(0.62, 0.028, 0.026, S), (-0.70,) * 3, (0.70,) * 3)
    S2 = S[::3][:44]
    j = np.arange(44) + 0.5
    ph, y = j * np.pi * (3 - np.sqrt(5)), 1 - 2 * j / 44
    S2 = np.stack([np.sqrt(1 - y * y) * np.cos(ph), y, np.sqrt(1 - y * y) * np.sin(ph)], 1)
    f.put(lattice_shell(0.30, 0.020, 0.020, S2), (-0.36,) * 3, (0.36,) * 3)
    f.ball((0, 0, 0), 0.115)
    q = (1 + np.sqrt(5)) / 2                                     # twenty spines, to the corners of a dodecahedron
    V = [(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    for s in (-1, 1):
        for t in (-1, 1):
            V += [(0, s / q, t * q), (s / q, t * q, 0), (s * q, 0, t / q)]
    c = np.radians(11)
    Rm = np.array([[np.cos(c), -np.sin(c), 0], [np.sin(c), np.cos(c), 0], [0, 0, 1]])
    for v in unit(np.array(V)) @ Rm.T:
        L = 1.15 if g.random() < 0.6 else 0.98
        f.limb(v * 0.10, v * 0.60, 0.012, 0.022, 0.02)
        f.limb(v * 0.60, v * L, 0.046, 0.004, 0.035)
        u = unit(np.cross(v, (0.3, 0.8, 0.52)))
        w = np.cross(v, u)
        for k in range(3):
            o = u * np.cos(k * 2.0944) + w * np.sin(k * 2.0944)
            f.limb(v * 0.62 + o * 0.044, v * (0.62 + (L - 0.62) * 0.75) + o * 0.006, 0.016, 0.004, 0.012)
    for v in S[::4]:                                             # and a thorn on many a bar
        w = unit(v + g.normal(0, 0.05, 3))
        f.limb(w * 0.62, w * g.uniform(0.70, 0.78), 0.015, 0.004, 0.02)
    c0, c1, c2 = rgb("e8dcc4"), rgb("c98f5a"), rgb("8fc6c0")

    def glass(p):
        r = np.linalg.norm(p.p, axis=1)
        a = fbm(p.p * 5, 4)
        col = mix(mix(np.broadcast_to(c1, p.p.shape), c0, step(0.25, 0.62, r + 0.06 * a)), c2, step(0.70, 1.12, r + 0.05 * a) * 0.8)
        return dict(col=col * (1 + 0.07 * a)[:, None], rough=0.16 + 0.06 * a, z=0.002 * fbm(p.p * 26, 3))
    b.skin(f, glass)


THINGS = {"SaddleRing": (saddle_ring, 3072), "BreakingWave": (breaking_wave, 3072), "DropCrown": (drop_crown, 2048), "EndlessBand": (endless_band, 3072), "RopeKnot": (rope_knot, 3072),
          "Radiolarian": (radiolarian, 3072)}
