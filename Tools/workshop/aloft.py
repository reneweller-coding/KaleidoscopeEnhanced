#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Things that float over the clouds, and what stands out of them: a hot-air balloon, a tower of rock.

The balloon's mouth is the origin, its envelope stands on it, the basket hangs below; the scene paints the envelope, the
file holds only its seams and folds.  The rock's foot is y = 0.  Lengths are metres.
"""
import numpy as np
from scipy.interpolate import PchipInterpolator

from bench import Field, curve, rect
from stuff import fbm, metal, mix, noise, paint, rgb, ridge, step

GORES = 24                                                       # cloth panels round the envelope
TALL = 21.5                                                      # from the mouth to the crown


def outline(h):
    """The envelope's radius at a height, 0 the mouth .. 1 the crown."""
    return PchipInterpolator([0, 0.03, 0.10, 0.20, 0.32, 0.45, 0.57, 0.68, 0.78, 0.86, 0.93, 0.975, 1.0],
                             [1.75, 1.95, 2.85, 4.55, 6.45, 8.10, 8.95, 9.10, 8.40, 7.00, 4.85, 2.75, 0.0])(h)


def cloth(p):
    """Ripstop: the seams between the gores and across them, folds that run up from the mouth, all but white."""
    a = np.arctan2(p.p[:, 0], p.p[:, 2]) / (2 * np.pi) * GORES
    y = p.p[:, 1]
    r = np.hypot(p.p[:, 0], p.p[:, 2])
    g = np.abs(np.modf(a + 1000.5)[0] - 0.5) * 2 * np.pi * np.maximum(r, 0.1) / GORES      # metres from the seam
    tape = step(0.075, 0.045, g)
    cross = step(0.035, 0.015, np.abs(np.modf(y / 1.55 + 100.5)[0] - 0.5) * 1.55)
    fold = fbm(np.stack([a * 1.3, y * 0.10, 0 * a], 1), 4) * step(16, 3, y) + 0.5 * fbm(p.p * 1.1, 3)
    c = np.broadcast_to(rgb("e9e6e0"), (len(a), 3)) * (1 - 0.16 * cross - 0.30 * tape + 0.05 * fold)[:, None]
    return dict(col=c, rough=0.52 + 0.12 * fold, z=0.045 * fold + 0.02 * tape - 0.01 * cross)


def wicker(p):
    """Willow woven round upright rods."""
    v = p.p[:, 1]
    s = np.where(np.abs(p.n[:, 0]) > np.abs(p.n[:, 2]), p.p[:, 2], p.p[:, 0])
    k = np.floor(v / 0.045)
    w = 0.5 + 0.5 * np.sin(np.pi * (s / 0.085 + k))
    t = np.abs(np.modf(v / 0.045 + 1000)[0] - 0.5) * 2
    h = np.sqrt(np.maximum(1 - t * t, 0)) * (0.35 + 0.65 * w)
    a = fbm(p.p * 4, 3)
    c = mix(np.broadcast_to(rgb("8a5a2c"), p.p.shape), rgb("3f2410"), np.clip(1 - h + 0.25 * a, 0, 1)) * (1 + 0.12 * noise(np.stack([k, s * 0.7, 0 * s], 1)))[:, None]
    return dict(col=c, rough=0.62 - 0.12 * h, z=0.016 * h)


def balloon(b):
    """The balloon: envelope with its lining, crown ring, skirt, lines, burners in their frame, a wicker basket."""
    steel, dark = metal("b4babf", 0.26, 0.5, grime=0.4), paint("26282c", 0.5, 0.5)
    hide, line = paint("4a2614", 0.45, 0.6), paint("c9c4b6", 0.6, 0.3)
    h = np.concatenate([np.linspace(0, 0.9, 27), [0.93, 0.955, 0.975, 0.99, 1.0]])
    prof = np.stack([outline(h), h * TALL], 1)
    a = np.linspace(0, 2 * np.pi, GORES * 5 + 1)
    puff = 0.032 * np.abs(np.sin(a * GORES / 2)) ** 0.8          # every gore bellies out between its tapes
    for inside, n in ((False, 1), (True, 2)):
        P = prof[::n] if inside else prof
        A, F = (a[::5], 0 * a[::5]) if inside else (a, puff)
        R = P[:, :1] * (1 + F * np.sin(np.pi * np.clip(P[:, 1:] / TALL, 0, 1)) ** 0.5) * (0.985 if inside else 1.0)
        G = np.stack([R * np.sin(A), np.repeat(P[:, 1:], len(A), 1) * (0.992 if inside else 1.0), R * np.cos(A)], -1)
        with b.part(fine=0.45 if inside else 1.0):
            b.grid(G, cloth, flip=inside, shift=False)
    b.lathe([(0.42, TALL - 0.02), (0.46, TALL + 0.06), (0.38, TALL + 0.12), (0.30, TALL + 0.05)], steel, 20)       # the crown ring
    b.lathe([(1.72, 0.0), (1.80, -0.02), (1.80, 0.10), (1.74, 0.12)], dark, 48)
    # the skirt: a short scoop of dark cloth below the mouth, open in front
    s = np.radians(np.linspace(60, 300, 30))
    G = np.stack([np.stack([r * np.sin(s), np.full(30, y), r * np.cos(s)], 1) for r, y in ((1.42, -1.75), (1.60, -0.9), (1.75, 0.02))])
    b.sheet(G, 0.03, paint("2b2f38", 0.6, 1.0))
    # the burners' frame, two burners, the lines
    F, B = -2.6, -5.35                                           # the frame's height, the basket's floor
    c = np.array([(-0.62, -0.62), (0.62, -0.62), (0.62, 0.62), (-0.62, 0.62)])
    for i in range(4):
        p, q = c[i], c[(i + 1) % 4]
        b.tube((p[0], F, p[1]), (q[0], F, q[1]), 0.035, steel, n=8)
        b.tube((p[0], F, p[1]), (p[0] * 1.12, B + 1.15, p[1] * 1.0), 0.045, hide, n=8)       # the uprights, padded
    for x in (-0.24, 0.24):
        b.tube((x, F - 0.05, -0.62), (x, F - 0.05, 0.62), 0.02, steel, n=6)
        b.lathe([(0.10, 0), (0.15, 0.02), (0.17, 0.30), (0.165, 0.42), (0.13, 0.42), (0.12, 0.10), (0, 0.08)], steel, 18, warp=lambda G, x=x: G + (x, F, 0))
        t = np.linspace(0, 5 * 2 * np.pi, 50)                    # the coil that warms the gas
        b.pipe(np.stack([x + 0.145 * np.cos(t), F + 0.10 + 0.30 * t / t[-1], 0.145 * np.sin(t)], 1), 0.012, steel, 5, caps=False)
        b.tube((x, F - 0.3, 0), (x, F, 0), 0.05, dark, n=8)
    for i in range(16):
        w = (i + 0.5) / 16 * 2 * np.pi
        k = int(((i + 0.5) / 16 * 4 + 0.5) % 4)
        e = c[[2, 1, 0, 3][k]]
        b.tube((e[0], F, e[1]), (1.74 * np.sin(w), 0.02, 1.74 * np.cos(w)), 0.011, line, n=4, caps=False)
    # the basket
    o = rect(1.55, 1.25, 0.14, 4)
    with b.part(fine=2.2):
        rows = np.stack([np.stack([x[:, 0] * k, np.full(len(x), y), -x[:, 1] * k], 1) for x, y, k in ((np.concatenate([o, o[:1]]), B, 0.94), (np.concatenate([o, o[:1]]), B + 0.55, 0.985), (np.concatenate([o, o[:1]]), B + 1.10, 1.0))])
        b.grid(rows, wicker, shift=False)
        b.grid(rows * (0.95, 1, 0.95), wicker, flip=True, shift=False)
    b.flat(o * 0.94, wicker, y=B + 0.03)
    b.flat(o * 0.94, hide, y=B, down=True)
    R = np.stack([o[:, 0], np.full(len(o), B + 1.14), -o[:, 1]], 1)
    b.pipe(R, 0.055, hide, 8, closed=True)
    b.pipe(R * (0.95, 1, 0.95) - (0, 1.12, 0), 0.045, hide, 8, closed=True)
    for x in (-0.66, 0.66):                                      # bottles in the corners
        b.lathe([(0, 0), (0.13, 0.02), (0.14, 0.10), (0.14, 0.78), (0.09, 0.90), (0.04, 0.92), (0.04, 0.99), (0, 0.99)], steel, 14, warp=lambda G, x=x: G + (x * 0.86, B + 0.05, 0.42))


def spire(b):
    """A tower of limestone that rain has fluted, with ledges, an overhang, green on whatever lies flat."""
    g = b.rng
    f = Field((-48, -2, -48), (48, 152, 48), 100)
    P = curve([(0, -4, 0), (3, 30, -2), (-2, 62, 1), (2, 95, 3), (0, 126, 0), (2, 143, 1)], 13)
    f.chain(P, np.array([33, 31, 28, 27, 25, 23, 23, 21, 19, 17, 14, 10, 5.0]) * 0.92, 6.0)
    f.chain(curve([(20, -4, 9), (23, 30, 12), (21, 60, 9), (19, 84, 8)], 8), np.array([15, 14, 13, 12, 10, 9, 7, 4.0]), 4.0)
    f.chain(curve([(-20, -4, -12), (-24, 22, -13), (-22, 46, -11)], 6), np.array([14, 13, 11, 9, 7, 4.0]), 4.0)

    def carve(q):
        return 4.6 * ridge(q * (0.11, 0.016, 0.11), 4) + 2.3 * fbm(q * (0.03, 0.12, 0.03) + 9, 4) + 1.0 * fbm(q * 0.13, 3)
    f.rough(1.0, 1.0, fn=carve)
    c0, c1, c2 = rgb("a39a88"), rgb("5a5348"), rgb("c9bda3")
    g0, g1 = rgb("33431c"), rgb("1c2a12")

    def rock(p):
        q = p.p
        a, k = fbm(q * 0.12, 5), fbm(q * 0.9, 4)
        run = fbm(np.stack([q[:, 0] * 0.35, q[:, 1] * 0.02, q[:, 2] * 0.35], 1), 4)
        bed = fbm(np.stack([q[:, 0] * 0.01, q[:, 1] * 0.45, q[:, 2] * 0.01], 1), 3)
        c = mix(np.broadcast_to(c0, q.shape), c1, np.clip(0.45 + 0.5 * a + 0.45 * run + 0.2 * bed, 0, 1))
        c = mix(c, c2, 0.5 * step(0.25, 0.8, bed + 0.4 * k))
        m = step(0.20, 0.55, p.n[:, 1] + 0.22 * k + 0.18 * a)    # whatever lies flat is green
        leaf = fbm(q * 2.6, 3)
        c = mix(c, mix(np.broadcast_to(g0, q.shape), g1, np.clip(0.5 + leaf, 0, 1)), 0.92 * m)
        return dict(col=c, rough=0.86 + 0.1 * m, z=0.35 * k + 0.12 * fbm(q * 3.1, 3) + 0.5 * m * leaf)
    b.skin(f, rock, 0.33, 13000)
    # bushes and crooked trees on the ledges: clumps of leaves
    T = np.concatenate([p[0] for p in b.parts])
    n, o = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), T.mean(1)
    ar = np.linalg.norm(n, axis=1)
    n = n / np.maximum(ar, 1e-9)[:, None]
    ok = np.nonzero((n[:, 1] > 0.45) & (o[:, 1] > 22))[0]

    def leaves(p):
        k, l = fbm(p.p * 1.7, 3), noise(p.p * 6.0)
        c = mix(np.broadcast_to(rgb("3a4a1e"), p.p.shape), rgb("141d0c"), np.clip(0.5 + 0.7 * k + 0.4 * l, 0, 1))
        return dict(col=c, rough=np.full(len(k), 0.9), z=0.25 * l)
    for i in g.choice(ok, min(48, len(ok)), p=ar[ok] / ar[ok].sum(), replace=False):
        s = g.uniform(0.9, 2.4)
        q = o[i] + (0, 0.9 * s, 0)
        for _ in range(2):
            b.ball(q + g.normal(0, 0.55, 3) * s * (1, 0.6, 1), s * g.uniform(0.6, 1.1) * np.array([1, g.uniform(0.6, 1.0), 1]), leaves, 6)


THINGS = {"HotAirBalloon": (balloon, 2048), "KarstTower": (spire, 2048)}
