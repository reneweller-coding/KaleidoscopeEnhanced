#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Animals, and what animals build: an anglerfish, a manta, a squid, a jellyfish, a humpback whale, a peacock with its
train spread, a termite mound.  Fish and whale swim towards -z, as the scenes expect them."""
import numpy as np
from scipy.interpolate import PchipInterpolator

from bench import Field, curve, frame_to, move, ring, size, turn, unit
from craft import sheer
from ground import at, boulder, smax
from stuff import cells, fbm, metal, mix, noise, over, paint, rgb, ridge, step, stone


def hit(f, o, d, far=1.5):
    """Where a ray that starts outside a field's body first meets it."""
    o, d = np.asarray(o, float), unit(np.asarray(d, float))
    t = np.arange(0, far, f.h * 0.5)
    s = f.sample(o + d * t[:, None])
    i = np.argmax(s < 0)
    return o + d * t[i] if s[i] < 0 else None


def fin(b, root, tip, mat, rays=12, thick=0.014, bite=0.12, bulge=(0, 0, 0), m=13):
    """A fin: a skin between bony rays, from the line root to the line tip, nicked between the rays."""
    n = rays * 6 + 1
    R, T = curve(root, n), curve(tip, n)
    s, t = np.linspace(0, 1, n), np.linspace(0, 1, m)
    w = np.abs(np.sin(np.pi * rays * s))
    T = R + (T - R) * (1 - bite * w ** 1.5)[:, None]
    G = R[None] + (T - R)[None] * t[:, None, None] + np.asarray(bulge, float) * (np.sin(np.pi * s)[None] * t[:, None] ** 2)[..., None]
    th = thick * (1 - 0.9 * t[:, None]) * (0.22 + 0.78 * (1 - w) ** 2)[None] * np.clip(np.minimum(s, 1 - s) * rays, 0.15, 1)[None]
    b.sheet(G, th, mat)


def wing(b, lead, trail, thick, up, mat, m=20, flip=False, sharp=1.0):
    """A blade with a wing's section: lines of points for its two edges, its thickness along them."""
    n = len(lead)
    a = np.linspace(0, 2 * np.pi, 2 * m + 1)
    c, y = 0.5 - 0.5 * np.cos(a), np.sin(a)
    y = np.sign(y) * np.abs(y) ** 0.9 * (1 - 0.72 * c * sharp)
    G = np.stack([np.asarray(lead[i])[None] * (1 - c)[:, None] + np.asarray(trail[i])[None] * c[:, None] + y[:, None] * thick[i] * 0.62 * np.asarray(up[i])[None] for i in range(n)])
    b.grid(G, mat, flip=flip)


def eyeball(b, c, r, look, iris="c8a040", pupil=0.42, n=28):
    c, look = np.asarray(c, float), unit(look)

    def f(p):
        d = unit(p.q - p.q.mean(0) * 0) @ np.eye(3)
        a = np.arccos(np.clip(p.n @ look, -1, 1))
        w = fbm(p.n * 9, 3)
        col = mix(np.broadcast_to(rgb(iris), p.p.shape) * (1 + 0.35 * w)[:, None], np.float32([0.01, 0.01, 0.012]), step(pupil + 0.03, pupil - 0.03, a))
        col = mix(col, np.float32([0.03, 0.03, 0.04]), step(0.85, 1.0, a))
        return dict(col=col, rough=np.full(len(a), 0.05), z=0 * a)
    b.ball(c, r, f, n)


# ---- the anglerfish -------------------------------------------------------------------------------------------------
LURE = (0.0, 0.84, -1.50)                                        # where its lamp hangs, in the units of angler()


def angler(b):
    """A deep-sea anglerfish: a round body that is mostly mouth, glass teeth, a small tail -- and the rod that grows from
    its forehead, with the lamp at the end."""
    f = Field((-0.80, -0.92, -1.62), (0.80, 1.18, 1.25), 235)
    f.ball((0, 0, -0.08), (0.60, 0.68, 0.82))
    f.ball((0, 0.24, 0.16), (0.42, 0.48, 0.66), 0.22)
    f.chain([(0, 0.02, 0.45), (0, 0.04, 0.78), (0, 0.06, 1.06)], [0.36, 0.19, 0.12], 0.22, flat=((1, 0, 0), 0.72))
    f.ball((0, -0.42, -0.60), (0.52, 0.22, 0.52), 0.14)          # the lower jaw, thrust forward
    f.ball((0, 0.34, -0.55), (0.46, 0.24, 0.42), 0.14)
    M = np.array([0, -0.02, -0.98])
    f.ball(M, (0.46, 0.33, 0.66), 0.05, cut=True)                # the mouth
    for s in (-1, 1):
        f.ball((s * 0.34, 0.50, -0.52), 0.115, 0.07)             # brows, eyes under them
        f.ball((s * 0.385, 0.49, -0.585), 0.066, 0.02, cut=True)
        f.chain([(s * 0.50, 0.05, -0.62), (s * 0.55, -0.12, -0.45), (s * 0.52, -0.36, -0.50)], [0.05, 0.075, 0.05], 0.07)   # the hinge of the jaw
        f.limb((s * 0.56, -0.12, 0.22), (s * 0.66, -0.13, 0.36), 0.09, 0.06, 0.08)
        f.ball((s * 0.60, 0.02, 0.12), (0.03, 0.10, 0.05), 0.03, cut=True)
    rod = curve([(0, 0.62, -0.34), (0, 0.92, -0.42), (0, 1.09, -0.72), (0, 1.09, -1.08), (0, 1.00, -1.36), (0, 0.92, -1.47)], 22)
    f.chain(rod, np.linspace(0.052, 0.017, 22), 0.05)
    f.rough(0.010, 5.5, 4), f.rough(0.004, 22, 2, 3)
    c0, c1, red = rgb("4a372f"), rgb("1c1512"), rgb("5c1c1a")

    def hide(p):
        x, y, z = p.p.T
        a, w = fbm(p.p * 3, 4), fbm(p.p * 17, 4)
        d, _, _ = cells(p.p * 15)
        wart = step(0.34, 0.05, d)
        c = mix(np.broadcast_to(c0, p.p.shape), c1, np.clip(0.45 + 0.55 * a - 0.25 * y, 0, 1)) * (1 + 0.20 * w)[:, None]
        c = mix(c, rgb("7a6252"), 0.5 * wart)
        c = mix(c, rgb("8a7466"), 0.45 * step(-0.25, -0.75, y) * (0.6 + 0.4 * w))
        k = np.linalg.norm((p.p - M) / np.float32([0.46, 0.33, 0.66]), axis=1)
        inm = step(1.09, 0.99, k)
        c = mix(c, red * (0.75 + 0.35 * w)[:, None] * step(-1.9, -0.3, -np.abs(z + 0.9))[:, None], inm)
        # a row of small lights along the flank, and one under it
        l = np.zeros(len(x), np.float32)
        for y0, bow, r in ((0.12, 0.22, 0.017), (-0.30, -0.10, 0.013)):
            u = np.modf(z / 0.085 + 40)[0] - 0.5
            v = y - y0 - bow * np.cos(z * 1.4)
            l = np.maximum(l, step(r, 0.45 * r, np.hypot(u * 0.085, v)) * (np.abs(x) > 0.12) * step(-0.35, -0.2, z) * step(0.98, 0.9, z))
        c = mix(c, rgb("8fe8ff"), l)
        return dict(col=c, rough=np.clip(0.42 + 0.18 * w - 0.22 * inm, 0.12, 0.9), z=0.010 * wart + 0.005 * w, emis=0.9 * l)
    b.skin(f, hide)
    tooth = lambda p: dict(col=mix(rgb("d8d2bc"), rgb("f4f2e8"), step(0.0, 0.5, fbm(p.p * 9, 2))), rough=np.full(len(p.p), 0.12), z=np.zeros(len(p.p)))
    g = b.rng
    for up, n in ((1, 15), (-1, 17)):                            # teeth: long and short by turns, leaning inward
        for i in range(n):
            t = np.radians(-84 + 168 * i / (n - 1))
            x, q = 0.385 * np.sin(t), None
            for z in np.arange(-1.35, -0.45, 0.02):              # the first place, seen from the front, where there is a lip
                q = hit(f, (x, M[1], z), (0, up, 0), 0.60)
                if q is not None and abs(q[1] - M[1]) > 0.05:
                    break
            if q is None:
                continue
            q = q + (0, 0, 0.035)
            L = (0.30 if i % 2 else 0.17) * g.uniform(0.8, 1.15) * (0.65 + 0.35 * np.cos(t))
            d = np.array([-0.16 * np.sin(t), -up, 0.18])
            P = np.stack([q - d * 0.04, q + d * L * 0.5 + (0, 0, -0.03), q + d * L + (0, 0, 0.02)])
            b.pipe(curve(P, 8), 0.021 * (0.7 + L) * np.array([1, .95, .85, .72, .57, .40, .22, .03]), tooth, 8)
    for s in (-1, 1):
        eyeball(b, (s * 0.375, 0.485, -0.565), 0.060, (s * 0.75, 0.15, -0.65), "9fc4c8", 0.55)
    skin = paint("2c211d", 0.5, 0.4, dirt=0.4)

    def web(p):
        r = skin(p)
        r["col"] = mix(r["col"], rgb("6a4a3c"), 0.6 * step(0.5, 0.95, p.ao) * (0.5 + 0.5 * fbm(p.p * 14, 3)))
        return r
    for s in (-1, 1):
        fin(b, [(s * 0.63, -0.04, 0.33), (s * 0.67, -0.13, 0.37), (s * 0.63, -0.21, 0.33)], [(s * 0.86, 0.22, 0.62), (s * 1.02, -0.10, 0.78), (s * 0.86, -0.42, 0.62)], web, 11, 0.024, bulge=(s * -0.05, 0, 0))
    fin(b, [(0, 0.60, 0.42), (0, 0.44, 0.66), (0, 0.22, 0.90)], [(0, 0.90, 0.62), (0, 0.86, 0.96), (0, 0.50, 1.22)], web, 8, 0.026)
    fin(b, [(0, -0.46, 0.50), (0, -0.28, 0.70), (0, -0.10, 0.92)], [(0, -0.76, 0.72), (0, -0.70, 1.00), (0, -0.36, 1.22)], web, 7, 0.026)
    fin(b, [(0, 0.16, 1.00), (0, 0.06, 1.06), (0, -0.04, 1.00)], [(0, 0.50, 1.48), (0, 0.06, 1.66), (0, -0.40, 1.48)], web, 9, 0.030)
    # the lamp and its threads
    e = np.asarray(LURE)

    def lamp(p):
        k = step(0.2, 0.9, noise(p.p * 21) * 0.25 + 0.75)
        return dict(col=mix(rgb("7fd8ff"), rgb("f2ffff"), k), rough=np.full(len(k), 0.25), emis=np.full(len(k), 1.0))
    b.ball(e, (0.085, 0.10, 0.085), lamp, 26)
    for i in range(7):
        a = 2 * np.pi * i / 7
        d = np.array([np.cos(a), 0, np.sin(a)])
        b.pipe(curve([e + d * 0.05 + (0, -0.05, 0), e + d * 0.11 + (0, -0.15, 0), e + d * 0.09 + (0, -0.27, 0), e + d * 0.14 + (0, -0.36, 0)], 13), np.linspace(0.010, 0.004, 13), web, 6)
        b.ball(e + d * 0.14 + (0, -0.365, 0), 0.014, lamp, 10)


# ---- the manta ------------------------------------------------------------------------------------------------------
def manta(b):
    """A manta ray: pointed wings swept back, the two horn-shaped lobes at the mouth, gills below, a whip of a tail."""
    u0 = [0, 0.08, 0.13, 0.20, 0.32, 0.50, 0.70, 0.86, 0.96, 1.0]
    F = lambda v: PchipInterpolator(u0, v)
    zl, zt = F([-0.47, -0.46, -0.44, -0.37, -0.27, -0.13, 0.04, 0.19, 0.30, 0.345]), F([0.60, 0.52, 0.45, 0.40, 0.33, 0.265, 0.25, 0.275, 0.325, 0.350])
    th, dy = F([0.27, 0.265, 0.25, 0.215, 0.15, 0.085, 0.048, 0.026, 0.012, 0.003]), F([0, 0, 0.002, 0.01, 0.035, 0.085, 0.16, 0.235, 0.285, 0.300])
    S = 1.25
    s = np.linspace(-1, 1, 173)
    u = np.abs(s)
    a = np.linspace(0, 2 * np.pi, 89)
    c, y = 0.5 - 0.5 * np.cos(a), np.sin(a)
    y = np.where(y > 0, 0.60, 0.40) * np.sign(y) * np.abs(y) ** 0.72 * (1 - 0.80 * c ** 1.4)
    G = np.empty((len(s), len(a), 3))
    G[..., 0] = s[:, None] * S
    G[..., 2] = zl(u)[:, None] * (1 - c) + zt(u)[:, None] * c
    G[..., 1] = dy(u)[:, None] + y[None] * th(u)[:, None] - 0.015 * np.clip(u - 0.1, 0, 1)[:, None] * c * 2
    top, low, shoulder = rgb("20262e"), rgb("e9e8e2"), rgb("c9ccca")

    def hide(p):
        x, yy, z = p.p.T
        k = np.abs(x) / S
        a, w = fbm(p.p * 3.2, 4), fbm(p.p * 26, 3)
        up = p.n[:, 1]
        c = np.broadcast_to(top, p.p.shape) * (1 + 0.28 * a + 0.12 * w)[:, None]
        sh = step(0.120, 0.060, np.abs(z + 0.22 - 0.50 * np.abs(x) + 0.04 * a)) * step(0.05, 0.11, np.abs(x) + 0.02 * w) * step(0.62, 0.42, np.abs(x) + 0.05 * a)
        c = mix(c, shoulder * 1.05, 0.95 * sh)
        be = np.broadcast_to(low, p.p.shape) * (1 + 0.05 * a)[:, None]
        be = mix(be, rgb("5a5f66"), 0.85 * step(0.10, -0.02, zt(np.clip(k, 0, 1)).astype(np.float32) - z + 0.03 * a) * step(0.08, 0.3, k) + 0.6 * step(0.80, 0.97, k + 0.05 * a))
        d, _, h = cells(p.p * np.float32([9, 0.1, 9]) + 3)
        be = mix(be, rgb("23272c"), step(0.30, 0.24, d + 0.05 * w) * (h > 0.62) * step(-0.12, 0.02, z) * step(0.62, 0.4, k))
        g = np.zeros(len(x), np.float32)
        for i in range(5):                                       # the gills
            zz = -0.17 + 0.075 * i - 0.55 * (np.abs(x) - 0.13) ** 2 * 10 * 0.2
            g = np.maximum(g, step(0.013, 0.006, np.abs(z - zz)) * step(0.052, 0.040, np.abs(np.abs(x) - 0.135 + 0.008 * i)))
        be = mix(be, rgb("1a1214"), g)
        c = mix(be, c, step(-0.25, 0.10, up + 0.10 * a))
        mouth = step(0.036, 0.024, np.abs(yy + 0.012)) * step(0.150, 0.138, np.abs(x)) * step(-0.36, -0.42, z)
        c = mix(c, rgb("0b0a0c"), mouth)
        return dict(col=c, rough=np.clip(0.34 + 0.10 * w + 0.4 * mouth, 0, 1), z=0.0015 * w - 0.012 * np.maximum(g, mouth))
    b.grid(G, hide, flip=True)
    for q in (-1, 1):
        # the horn lobes: rolled forward and in
        P = curve([(q * 0.170, 0.0, -0.36), (q * 0.198, 0.0, -0.47), (q * 0.200, -0.015, -0.58), (q * 0.165, -0.045, -0.67), (q * 0.115, -0.070, -0.70)], 25)
        t = np.linspace(0, 1, 25)
        b.sweep(P, ring(18, 0.017, 0.062), hide, (1.25 - 0.65 * t ** 2) * np.clip((1.02 - t) * 6, 0.12, 1) ** 0.5, up=np.broadcast_to((0, 1.0, 0.0), P.shape), soft=True, twist=q * np.linspace(0, 40, 25))
        eyeball(b, (q * 0.206, 0.012, -0.385), 0.024, (q, 0.05, -0.25), "2a2420", 0.7, 18)
        b.ball((q * 0.196, 0.012, -0.385), (0.030, 0.036, 0.045), hide, 18)
    fin(b, [(0, 0.075, 0.42), (0, 0.055, 0.50), (0, 0.03, 0.57)], [(0, 0.155, 0.53), (0, 0.150, 0.575), (0, 0.105, 0.62)], hide, 3, 0.026, 0.0)
    t = np.linspace(0, 1, 40)
    b.pipe(np.stack([0.025 * np.sin(t * 5), 0.012 + 0.02 * np.sin(t * 4), 0.52 + 1.12 * t], 1), 0.030 * (1 - t) ** 0.75 + 0.0028, hide, 10)


# ---- the squid ------------------------------------------------------------------------------------------------------
def squid(b):
    """A squid that hangs head down: the mantle with its two fins above, big eyes, eight arms and two long tentacles with
    their suckers below."""
    c0, c1, c2 = rgb("e3b9a4"), rgb("a8402c"), rgb("5a1a1c")

    def hide(p):
        y = p.p[:, 1]
        a, w = fbm(p.p * 3, 4), fbm(p.p * 22, 3)
        c = np.broadcast_to(c0, p.p.shape) * (1 + 0.06 * w)[:, None]
        for s, k, t in ((17, c1, 0.42), (38, c2, 0.36)):         # the colour cells of its skin, open and shut
            d, _, h = cells(p.p * s)
            c = mix(c, k, step(t * (0.55 + 0.75 * h) + 0.08, t * (0.55 + 0.75 * h) - 0.06, d) * np.clip(0.75 + 0.6 * a, 0, 1))
        back = step(-0.2, 0.6, noise(p.p * 1.2) * 0.5 - p.n[:, 2] * 0.6 + 0.3)
        c = mix(c, c1 * 0.75, 0.55 * back)
        return dict(col=c, rough=0.22 + 0.10 * w, z=0.0015 * w)
    b.lathe([(0.245, 0.030), (0.268, 0.020), (0.285, 0.055), (0.292, 0.20), (0.282, 0.42), (0.250, 0.68), (0.195, 0.93), (0.125, 1.14), (0.060, 1.27), (0.018, 1.335), (0, 1.345)], hide, 56, soft=True,
            warp=lambda G: G * np.stack([1 + 0 * G[..., 0], 1 + 0 * G[..., 0], 0.92 + 0 * G[..., 0]], -1))
    b.lathe([(0.0, 0.20), (0.20, 0.16), (0.235, 0.09), (0.245, 0.030)], paint("3a1514", 0.4), 40, warp=lambda G: G * (1, 1, 0.92))
    for s in (-1, 1):
        fin(b, [(s * 0.245, 0.62, 0), (s * 0.18, 0.90, 0), (s * 0.02, 1.30, 0)], [(s * 0.52, 0.80, -0.03), (s * 0.60, 0.98, 0.0), (s * 0.18, 1.335, 0.03)], hide, 9, 0.034, 0.03, (0, 0, 0.07))
    f = Field((-0.34, -0.52, -0.34), (0.34, 0.16, 0.34), 120)
    f.ball((0, -0.10, 0), (0.185, 0.20, 0.175))
    f.limb((0, -0.20, 0), (0, -0.36, 0), 0.155, 0.125, 0.06)
    for s in (-1, 1):
        f.ball((s * 0.150, -0.13, 0.0), (0.085, 0.105, 0.105), 0.03)
        f.ball((s * 0.232, -0.13, 0.0), 0.062, 0.012, cut=True)
    f.limb((0, 0.02, 0.17), (0, -0.16, 0.225), 0.070, 0.045, 0.03)                               # the funnel
    f.limb((0, -0.12, 0.215), (0, -0.24, 0.245), 0.028, 0.032, 0.01, cut=True)
    A = [2 * np.pi * (i + 0.5) / 8 for i in range(8)]
    for a in A:
        f.limb((0.09 * np.cos(a), -0.28, 0.09 * np.sin(a)), (0.115 * np.cos(a), -0.42, 0.115 * np.sin(a)), 0.055, 0.048, 0.03)
    b.skin(f, hide)
    for s in (-1, 1):
        eyeball(b, (s * 0.192, -0.13, 0.0), 0.076, (s, 0.0, 0.12), "d9b45a", 0.50)
    g = b.rng
    cup = paint("f0ddd2", 0.3, 0.3)

    def arm(P, r, inward, rows, first=0.10, big=0.42):
        """An arm along P with its suckers on the side that looks inward."""
        b.pipe(P, r, hide, 12)
        d = unit(np.gradient(P, axis=0))
        i = first * len(P)
        while i < len(P) - 2:
            k = int(i)
            q = max(r[k] * big, 0.0035)
            n = unit(inward[k] - d[k] * (inward[k] @ d[k]))
            e = np.cross(d[k], n)
            for s in rows:
                o = P[k] + (n * 0.90 + e * s * 0.45) * r[k]
                with b.at(move(*o), frame_to((0, 1, 0), unit(n + 0.5 * s * e))):
                    b.lathe([(q, -0.3 * q), (q, 0.35 * q), (0.72 * q, 0.55 * q), (0.5 * q, 0.30 * q), (0, 0.18 * q)], cup, 8, soft=True)
            step_ = np.linalg.norm(P[min(k + 1, len(P) - 1)] - P[k])
            i += 2.5 * q / max(step_, 1e-6)
    for j, a in enumerate(A):
        n = 60
        t = np.linspace(0, 1, n)
        L = g.uniform(0.80, 0.98)
        w = a + 0.35 * np.sin(2.2 * t + j) * t + g.uniform(-0.1, 0.1) * t
        r = 0.112 + 0.10 * np.sin(np.pi * np.clip(t * 1.1, 0, 1)) + (0.05 + 0.12 * (j % 3 == 0)) * t ** 2 * np.sin(6 * t + 2 * j)
        P = np.stack([r * np.cos(w), -0.40 - L * t + 0.10 * (j % 2) * np.clip(t - 0.75, 0, 1) ** 1.2 * 5 * 0.5, r * np.sin(w)], 1)
        arm(P, 0.047 * (1 - t) ** 0.8 + 0.004, -np.stack([np.cos(w), 0 * w, np.sin(w)], 1), (-1, 1))
    for s in (-1, 1):                                            # the two long ones
        n = 90
        t = np.linspace(0, 1, n)
        P = curve([(s * 0.075, -0.40, 0.05), (s * 0.12, -0.80, 0.12), (s * 0.20, -1.20, 0.05), (s * 0.13, -1.55, -0.03), (s * 0.20, -1.86, 0.05), (s * 0.33, -2.00, 0.10)], n)
        r = 0.021 + 0.024 * np.exp(-((t - 0.88) / 0.075) ** 2) - 0.016 * step(0.93, 1.0, t)
        arm(P, r, np.broadcast_to(np.array([-s * 0.4, 0, 1.0]), P.shape), (-1, 0, 1), 0.78, 0.36)


# ---- the jellyfish --------------------------------------------------------------------------------------------------
def jellyfish(b):
    """A jellyfish: the bell with its sixteen painted rays and its lobed rim, four frilled arms, a curtain of fine
    threads."""
    c0, c1, c2 = rgb("dfe6f4"), rgb("b05a86"), rgb("7a9fe0")
    lob = lambda G: G * np.stack([1 + 0.035 * np.cos(np.arctan2(G[..., 0], G[..., 2]) * 32) * np.clip((0.16 - G[..., 1]) / 0.2, 0, 1)] * 3, -1) * np.where(np.arange(3) == 1, 1, 1) \
        + np.stack([0 * G[..., 0], 0.022 * np.cos(np.arctan2(G[..., 0], G[..., 2]) * 32 + np.pi) * np.clip((0.12 - G[..., 1]) / 0.14, 0, 1), 0 * G[..., 0]], -1)

    def bell(p):
        x, y, z = p.p.T
        r, a = np.hypot(x, z), np.arctan2(x, z)
        w, f = fbm(p.p * 4, 4), fbm(p.p * 24, 3)
        k = np.abs(np.modf(a / (2 * np.pi) * 16 + 32.5)[0] - 0.5) * 2        # 0 on a ray
        ray = step(0.55, 0.30, k + 0.35 * (0.55 - r) + 0.12 * w) * step(0.10, 0.22, r)
        c = mix(np.broadcast_to(c0, p.p.shape) * (0.90 + 0.10 * f)[:, None], c1, 0.80 * ray)
        c = mix(c, c2, 0.55 * step(0.42, 0.62, r))
        # the four horseshoes that show through the top
        u = np.stack([np.abs(x), np.abs(z)], 1) - 0.165
        h = np.abs(np.hypot(u[:, 0], u[:, 1]) - 0.075)
        g = step(0.034, 0.014, h) * step(0.30, 0.40, y) * step(-0.055, -0.02, u.sum(1) + 0.03)
        c = mix(c, rgb("f0a0c0"), 0.85 * g)
        e = 0.10 + 0.20 * step(0.50, 0.60, r) + 0.25 * g
        return dict(col=c, rough=0.10 + 0.05 * f, z=0.004 * ray + 0.0015 * f, emis=e)
    b.lathe([(0.500, 0.010), (0.560, 0.030), (0.592, 0.100), (0.590, 0.200), (0.545, 0.330), (0.450, 0.450), (0.310, 0.545), (0.150, 0.595), (0, 0.608)], bell, 160, soft=True, warp=lob)
    under = paint("8a6a9a", 0.25, 0.5, dirt=0.3)
    b.lathe([(0, 0.400), (0.150, 0.395), (0.300, 0.350), (0.410, 0.260), (0.470, 0.150), (0.490, 0.060), (0.500, 0.010)], under, 160, soft=True, warp=lob)
    frill = lambda p: dict(col=mix(np.broadcast_to(rgb("f1d9e2"), p.p.shape), c1, np.clip(0.30 + 0.5 * fbm(p.p * 7, 4), 0, 1)), rough=np.full(len(p.p), 0.22), z=0.003 * fbm(p.p * 40, 3), emis=np.full(len(p.p), 0.12))
    b.lathe([(0.03, 0.0), (0.075, 0.12), (0.12, 0.26), (0.20, 0.38)], frill, 24, soft=True)
    b.lathe([(0, -0.01), (0.03, 0.0)], frill, 24, soft=True)
    n, m = 150, 11
    t, v = np.linspace(0, 1, n), np.linspace(-1, 1, m)
    for j in range(4):
        a = np.pi / 4 + j * np.pi / 2
        q = a + 0.8 * t + 0.25 * np.sin(5 * t + j)
        r = 0.045 + 0.13 * t + 0.045 * np.sin(6 * t + 1.7 * j)
        C = np.stack([r * np.cos(q), 0.10 - (1.30 + 0.12 * (j % 2)) * t, r * np.sin(q)], 1)
        d = unit(np.gradient(C, axis=0))
        e = unit(np.cross(d, np.stack([-np.sin(q), 0 * q, np.cos(q)], 1)))
        nn = np.cross(d, e)
        w = 0.105 * np.sin(np.pi * np.clip(t * 0.93 + 0.07, 0, 1)) ** 0.6 * (1 - 0.45 * t) + 0.004
        ruff = 0.050 * np.abs(v)[None] ** 1.5 * (np.sin(75 * t + 2.0 * np.sign(1) + j)[:, None] + 0.6 * np.sin(131 * t + j)[:, None] * np.sign(v)[None]) * (w / 0.105)[:, None]
        G = C[:, None] + e[:, None] * (v[None] * w[:, None])[..., None] + nn[:, None] * ruff[..., None]
        b.sheet(G, 0.012 * (1.1 - np.abs(v))[None] + 0 * t[:, None], frill)
    thread = lambda p: dict(col=mix(np.broadcast_to(rgb("e8d3ea"), p.p.shape), c2, step(0, -1.1, p.p[:, 1])), rough=np.full(len(p.p), 0.2), emis=np.full(len(p.p), 0.18))
    g = b.rng
    for i in range(48):
        a = 2 * np.pi * (i + 0.5) / 48
        L = g.uniform(0.85, 1.55)
        t = np.linspace(0, 1, 34)
        f1, f2 = g.uniform(0, 6.28, 2)
        r = 0.525 - 0.10 * t + 0.045 * t * np.sin(9 * t + f1)
        q = a + 0.10 * t * np.sin(7 * t + f2)
        b.pipe(np.stack([r * np.cos(q), 0.045 - L * t, r * np.sin(q)], 1), 0.0068 * (1 - 0.72 * t), thread, 5, caps=False)


# ---- the humpback ---------------------------------------------------------------------------------------------------
def whale(b):
    """A humpback whale: the long flat head with its knobs, the pleated throat, flippers a third of its length, the
    flukes with their notch."""
    t0 = [0, 0.012, 0.05, 0.12, 0.20, 0.30, 0.42, 0.55, 0.68, 0.80, 0.90, 0.97, 1.0]
    F = lambda v: PchipInterpolator(t0, v)
    wd = F([0.004, 0.055, 0.110, 0.165, 0.215, 0.275, 0.300, 0.265, 0.190, 0.115, 0.062, 0.040, 0.030])
    hu = F([0.004, 0.026, 0.050, 0.080, 0.125, 0.185, 0.215, 0.205, 0.170, 0.125, 0.085, 0.052, 0.024])
    hd = F([0.004, 0.060, 0.120, 0.180, 0.235, 0.285, 0.285, 0.240, 0.175, 0.120, 0.080, 0.048, 0.022])
    yc = F([0, 0, 0, 0, 0, 0, 0, 0.01, 0.025, 0.045, 0.060, 0.070, 0.072])
    Lz = 2.72
    zz = lambda t: -1.5 + Lz * np.asarray(t)
    jaw = PchipInterpolator([0, 0.05, 0.14, 0.20, 0.235, 1.0], [88, 88, 91, 97, 108, 108])                  # the mouth's line, degrees from the back

    def surf(t, a, out=0.0):
        """A point of the skin: how far along, the angle from the back (radians)."""
        t, a = np.asarray(t, float), np.asarray(a, float)
        s, c = np.sin(a), np.cos(a)
        x = wd(t) * np.sign(s) * np.abs(s) ** 0.92
        y = yc(t) + np.where(c > 0, hu(t), hd(t)) * np.sign(c) * np.abs(c) ** 0.92
        n = unit(np.stack([s / np.maximum(wd(t), 0.02), c / np.maximum(np.where(c > 0, hu(t), hd(t)), 0.02), 0 * s], -1))
        return np.stack([x, y, zz(t)], -1) + n * np.asarray(out)[..., None]
    n, m = 230, 224
    t = np.linspace(0, 1, n) ** 1.12
    a = np.linspace(-np.pi, np.pi, m + 1)
    T, A = np.meshgrid(t, a, indexing="ij")
    deg = np.degrees(np.abs(A))
    ple = step(112, 124, deg) * step(0.60, 0.50, T + 0.12 * step(150, 115, deg)) * step(0.015, 0.05, T)      # the pleats
    groove = 0.5 + 0.5 * np.cos(np.radians(deg - 180) * 26)
    J = jaw(T)
    lip = step(0.25, 0.225, T)
    d = -0.017 * ple * (1 - groove) ** 1.6 + 0.012 * lip * step(-1.0, 3.0, deg - J) * step(38, 10, deg - J) - 0.010 * lip * np.exp(-((deg - J) / 2.6) ** 2)
    d = d + 0.010 * np.exp(-(deg / 9) ** 2) * step(0.62, 0.70, T) * step(1.0, 0.9, T)                          # the knuckles of the tail
    G = surf(T, A, d * np.clip(T * 20, 0, 1))
    dark, pale = rgb("2b3138"), rgb("d5d3cc")

    def hide(p):
        x, y, z = p.p.T
        w, f = fbm(p.p * 2.6, 4), fbm(p.p * 21, 4)
        tt = np.clip((z + 1.5) / Lz, 0, 1).astype(np.float64)
        rel = (y - yc(tt)) / hd(tt)
        be = step(-0.42, -0.72, rel + 0.28 * w) * step(0.72, 0.50, tt + 0.06 * w) * (np.abs(x) < 0.36)
        c = np.broadcast_to(dark, p.p.shape) * (1 + 0.20 * w + 0.10 * f)[:, None]
        c = mix(c, pale * (0.95 + 0.08 * f)[:, None], be.astype(np.float32) * 0.92)
        s = np.abs(noise(np.stack([x * 7 + 3 * w, y * 7, z * 1.6], 1)))
        c = mix(c, rgb("8d949a"), 0.35 * step(0.035, 0.0, s) * step(0.1, 0.5, w + 0.3))                         # old scratches
        d_, _, h = cells(p.p * 26)
        bar = step(0.36, 0.26, d_) * (h > 0.45) * step(0.30, 0.55, fbm(p.p * 3.4 + 5, 2) + 0.55 * step(-1.05, -1.45, z)) * step(-0.8, -1.1, z)
        c = mix(c, rgb("cfc8b4"), 0.8 * bar)
        return dict(col=c, rough=np.clip(0.36 + 0.12 * f + 0.4 * bar, 0, 1), z=0.002 * f + 0.008 * bar)
    b.grid(G, hide, flip=True)
    knob = lambda t, a_, r: b.ball(surf(np.array(t), np.radians(a_)), (r, r * 0.75, r), hide, 12)
    for s in (-1, 1):
        for i in range(9):
            knob(0.022 + 0.019 * i, s * (66 + 6 * (i % 2)), 0.0125)
            if i < 8:
                knob(0.030 + 0.021 * i, s * 34, 0.0115)
            if i < 7:
                knob(0.030 + 0.022 * i, s * float(jaw(0.03 + 0.022 * i) + 13), 0.0120)
        eyeball(b, surf(np.array(0.232), np.radians(s * 101), 0.002), 0.017, (s, 0, -0.1), "2a2420", 0.7, 16)
        b.ball(surf(np.array(0.232), np.radians(s * 101), -0.012), (0.024, 0.030, 0.042), hide, 16)
        # the flipper: knobbed in front, white below
        n = 72
        k = np.linspace(0, 1, n)
        root, e1, tip = np.array([s * 0.225, -0.110, zz(0.285)]), np.array([s * 0.62, -0.30, zz(0.385)]), np.array([s * 0.93, -0.37, zz(0.60)])
        C = curve([root, e1, tip], n)
        ch = np.interp(k, [0, 0.15, 0.4, 0.7, 0.92, 1], [0.170, 0.205, 0.190, 0.140, 0.070, 0.010])
        bump = 0.016 * np.abs(np.sin(np.pi * 9 * k)) ** 0.7 * step(1.0, 0.9, k)
        fw = unit(np.array([s * 0.30, 0.02, -1.0]))
        up = np.broadcast_to(unit(np.array([s * 0.30, 0.95, 0.10])), (n, 3))
        nick = 0.010 * np.abs(np.sin(np.pi * 15 * k))

        def flip(p, h=hide):
            r = h(p)
            w = fbm(p.p * 6, 4)
            m_ = step(0.25, -0.15, p.n[:, 1] + 0.35 * w) + 0.75 * step(0.30, 0.55, w + 0.35 * step(0.5, 0.9, np.abs(p.p[:, 0])))
            r["col"] = mix(r["col"], pale * (0.96 + 0.06 * w)[:, None], np.clip(m_, 0, 1) * 0.92)
            return r
        wing(b, C + fw * (ch * 0.42 + bump)[:, None], C - fw * (ch * 0.58 - nick)[:, None], 0.060 * (1 - k) ** 0.5 + 0.004, up, flip, 16, flip=s < 0)
        # the fluke
        n = 80
        k = np.linspace(0, 1, n)
        x = 0.004 + 0.50 * k
        zl = zz(0.95) + 0.02 + 0.235 * k ** 1.25 + 0.03 * k ** 6
        zt = zz(1.0) + 0.050 + 0.115 * np.sin(np.pi * np.clip(k * 1.15, 0, 1)) ** 0.7 + 0.215 * k ** 2.4 - 0.055 * np.exp(-(k / 0.05) ** 2)
        zt = np.maximum(zt + 0.007 * np.abs(np.sin(np.pi * 17 * k)) * step(0.02, 0.1, k), zl + 0.002)
        y = 0.070 + 0.050 * k ** 1.5
        wing(b, np.stack([s * x, y, zl], 1), np.stack([s * x, y - 0.005, zt], 1), 0.062 * (1 - k) ** 0.7 + 0.003, np.broadcast_to((0, 1.0, 0), (n, 3)), flip, 14, flip=s < 0)
    # the low fin on its hump
    n = 24
    k = np.linspace(0, 1, n)
    y0 = float(yc(0.66) + hu(0.66))
    zl, zt = zz(0.60) + 0.215 * k ** 0.8, zz(0.72) + 0.02 * k - 0.03 * np.sin(np.pi * k)
    wing(b, np.stack([0 * k, y0 - 0.030 + 0.115 * k, zl], 1), np.stack([0 * k, y0 - 0.055 + 0.140 * k, np.maximum(zt, zl + 0.002)], 1), 0.050 * (1 - k) ** 0.6 + 0.003, np.broadcast_to((1.0, 0, 0), (n, 3)), hide, 12, flip=True)
    for s in (-1, 1):                                            # the blowholes
        b.ball((s * 0.020, float(hu(0.205)) + 0.002, zz(0.205)), (0.016, 0.012, 0.045), hide, 14)


# ---- the peacock ----------------------------------------------------------------------------------------------------
def peacock(b):
    """A peacock with its train spread: some hundred and sixty feathers in seven rows, each with its eye; the blue neck,
    the crown of small fans, two legs; on a mossy stone."""
    H = np.array([0, 0.62, -0.13])                               # the train springs from here
    col = {k: rgb(v) for k, v in dict(barb="4d7a34", gold="a8863a", bronze="7c5a26", copper="b5702c", teal="0fa6b4", blue="1238b8", heart="0c0f4a", shaft="d8cfa8").items()}

    def plume(p):
        u, v = p.q[:, 0], p.q[:, 1]                              # across, and up from the eye's middle
        e = np.hypot(u / 0.036, (v + 0.004) / 0.043)
        barb = noise(np.stack([(v - np.abs(u) * 1.5) * 260, np.abs(u) * 14 + p.q[:, 2] * 7, 0 * u], 1))
        g = fbm(np.stack([u * 14, v * 7, p.q[:, 2] * 3.1], 1), 3)
        c = mix(np.broadcast_to(col["barb"], p.p.shape), col["gold"], np.clip(0.35 + 0.55 * g + 0.25 * step(-0.2, -0.7, v), 0, 1)) * (0.92 + 0.28 * barb)[:, None]
        c = mix(c, col["gold"] * 1.15, step(1.65, 1.50, e))
        c = mix(c, col["barb"] * 0.8, step(1.46, 1.36, e))
        c = mix(c, col["copper"] * (1 + 0.12 * barb)[:, None], step(1.26, 1.16, e))
        c = mix(c, col["teal"], step(0.84, 0.76, e))
        h = np.hypot(u / 0.0215, (v - 0.004) / 0.0225)
        notch = step(0.0, 0.010, v - 0.010 + 0.0 * u) * step(0.0075, 0.003, np.abs(u))
        c = mix(c, col["blue"] * 0.55 + col["heart"] * 0.45, step(1.06, 0.94, h) * (1 - notch))
        s = step(0.0036, 0.0016, np.abs(u)) * step(-0.02, -0.06, v)
        c = mix(c, col["shaft"], s)
        return dict(col=c, rough=0.42 + 0.12 * barb - 0.10 * step(1.3, 1.1, e), metal=0.35 * step(1.7, 1.0, e), z=0.0016 * barb * (1 - s) + 0.002 * s)

    def rear(p):
        u, v = p.q[:, 0], p.q[:, 1]
        barb = noise(np.stack([(v - np.abs(u) * 1.5) * 260, np.abs(u) * 14 + p.q[:, 2] * 7, 0 * u], 1))
        c = mix(np.broadcast_to(rgb("6a5c48"), p.p.shape) * (1 + 0.22 * barb)[:, None], col["shaft"], step(0.0045, 0.002, np.abs(u)))
        c = mix(c, rgb("3a4a3a"), 0.5 * step(1.3, 1.1, np.hypot(u / 0.036, v / 0.043)))
        return dict(col=c, rough=np.full(len(u), 0.7), z=0.0016 * barb)
    g = b.rng
    nv, nu = 17, 4
    k = np.linspace(0, 1, nv)
    e = np.linspace(-1, 1, nu + 1)
    row = [(1.16, 35, 0.075), (1.045, 33, 0.074), (0.92, 30, 0.073), (0.79, 26, 0.072), (0.655, 22, 0.068), (0.52, 17, 0.062), (0.39, 12, 0.055)]
    fid = 0
    for r, (L, n, half) in enumerate(row):
        for i in range(n):
            fid += 1
            a = np.radians(-107 + 214 * (i + (0.5 if r % 2 else 0.0)) / (n - (0 if r % 2 else 1)) + g.uniform(-0.7, 0.7))
            l = L * g.uniform(0.985, 1.012) * (1 - 0.06 * (abs(a) / 1.87) ** 2)
            v = k * l
            w = half * np.interp(v - (l - 0.075), [-1.2, -0.45, -0.16, -0.04, 0.02, 0.048, 0.066, 0.075], [0.22, 0.36, 0.66, 0.98, 0.95, 0.72, 0.42, 0.06])
            vv = np.r_[np.linspace(0.10, l - 0.13, nv - 8), l - 0.075 + np.array([-0.035, -0.012, 0.012, 0.032, 0.050, 0.062, 0.070, 0.075])]
            w = half * np.interp(vv - (l - 0.075), [-1.2, -0.45, -0.16, -0.04, 0.02, 0.048, 0.066, 0.075], [0.22, 0.36, 0.66, 0.98, 0.95, 0.72, 0.42, 0.06])
            U, V = e[None] * w[:, None], np.repeat(vv[:, None], nu + 1, 1)
            z = 0.013 * r + 0.0042 * (i % 3) + 0.15 * (V / 1.16) ** 2 - 0.10 * np.abs(U) + 0.10 * (r / 6) * (V / 1.16)
            G = np.stack([U * np.cos(a) + V * np.sin(a), V * np.cos(a) - U * np.sin(a), z], -1) + H
            Q = np.stack([U, V - (l - 0.075), 0 * U + fid], -1)
            b.grid(G, plume, Q=Q, shift=False)
            if r < 3:
                b.grid(G - (0, 0, 0.0025), rear, Q=Q, shift=False, flip=True)
    # the short brown tail that holds the fan up, seen from behind
    brown = lambda p: dict(col=np.broadcast_to(rgb("6b5038"), p.p.shape) * (1 + 0.25 * noise(np.stack([(p.q[:, 1] - np.abs(p.q[:, 0]) * 1.5) * 220, 0 * p.q[:, 0], p.q[:, 2]], 1)))[:, None], rough=np.full(len(p.p), 0.75))
    for i in range(19):
        a = np.radians(-88 + 176 * i / 18)
        vv = np.linspace(0.02, 0.60, 9)
        w = 0.052 * np.interp(vv, [0, 0.3, 0.52, 0.60], [0.35, 0.9, 1.0, 0.35])
        U, V = np.linspace(1, -1, 5)[None] * w[:, None], np.repeat(vv[:, None], 5, 1)
        z = -0.030 - 0.004 * (i % 2) + 0.05 * V ** 2
        b.sheet(np.stack([U * np.cos(a) + V * np.sin(a), V * np.cos(a) - U * np.sin(a), z], -1) + H, 0.003, brown)
    # the bird
    f = Field((-0.26, 0.28, -0.36), (0.26, 1.20, 0.46), 200)
    f.ball((0, 0.62, 0.05), (0.150, 0.165, 0.245), 0, turn("x", 18)[:3, :3])
    f.ball((0, 0.62, -0.14), (0.115, 0.115, 0.17), 0.08)
    f.chain(curve([(0, 0.68, 0.16), (0, 0.78, 0.245), (0, 0.89, 0.262), (0, 0.98, 0.248), (0, 1.045, 0.262)], 14), np.linspace(0.108, 0.036, 14) ** 1.0, 0.06)
    f.ball((0, 1.070, 0.285), (0.037, 0.038, 0.050), 0.03)
    for s in (-1, 1):
        f.limb((s * 0.070, 0.54, 0.05), (s * 0.075, 0.385, 0.030), 0.072, 0.030, 0.05)
    c0, c1 = rgb("1330a8"), rgb("0b7f9c")

    def down(p):
        x, y, z = p.p.T
        d, _, h = cells(p.p * np.float32([58, 46, 58]))
        s = step(0.62, 0.15, d)
        back = step(0.02, -0.12, z)
        c = mix(np.broadcast_to(c0, p.p.shape), c1, np.clip(0.30 + 0.45 * p.n[:, 0] * np.sign(x) + 0.35 * fbm(p.p * 6, 3), 0, 1))
        c = mix(c, mix(rgb("2f7a3c"), rgb("b08a3a"), s), back)
        c = mix(c, rgb("14304a"), step(0.50, 0.44, y) * (1 - back))
        c = c * (0.78 + 0.30 * s)[:, None]
        m = step(0.017, 0.012, np.minimum(np.hypot((y - 1.092) * 1.0, (z - 0.300) * 0.55), np.hypot((y - 1.050) * 1.1, (z - 0.300) * 0.6)))      # white above and below the eye
        c = mix(c, rgb("eeeae0"), m * (np.abs(x) > 0.014))
        return dict(col=c, rough=0.55 - 0.08 * s, metal=0.25 * (1 - m), z=0.002 * s)
    b.skin(f, down)
    for s in (-1, 1):
        eyeball(b, (s * 0.0315, 1.071, 0.302), 0.0088, (s, 0, 0.25), "5a3420", 0.75, 14)
        # the wing, drooping, rust-coloured
        for i in range(9):
            q = i / 8
            r0, r1 = np.array([s * 0.140, 0.66 - 0.050 * q, 0.06 - 0.11 * q]), np.array([s * (0.225 + 0.05 * q), 0.40 - 0.075 * q, -0.02 - 0.20 * q])
            t = np.linspace(0, 1, 8)
            u = np.linspace(-1, 1, 5)
            d = unit(r1 - r0)
            side = unit(np.cross(d, (s, 0.2, 0.1)))
            w = 0.034 * np.interp(t, [0, 0.5, 0.85, 1], [0.7, 1, 0.9, 0.2])
            G = r0 + (r1 - r0) * t[:, None, None] + side * (u[None] * w[:, None])[..., None] + np.array([s, 0, 0]) * (0.006 * i * 0.6 + 0.012 * np.sin(np.pi * t))[:, None, None]
            b.sheet(G, 0.004, paint("9a5a30" if i > 2 else "c9b89a", 0.6, 0.12, dirt=0.4), flip=s > 0)
        # the leg
        leg = paint("8a7a62", 0.55, 0.05, dirt=0.5)
        foot = np.array([s * 0.080, 0.192, 0.055])
        b.pipe([(s * 0.075, 0.42, 0.030), (s * 0.078, 0.335, 0.005), foot], [0.024, 0.0155, 0.0135], leg, 10)
        for a, L in ((-32, 0.085), (0, 0.100), (32, 0.085), (180, 0.050)):
            a = np.radians(a)
            d = np.array([np.sin(a), 0, np.cos(a)])
            b.pipe(curve([foot, foot + d * L * 0.5 + (0, 0.006, 0), foot + d * L + (0, -0.010, 0)], 9), np.linspace(0.0115, 0.0045, 9), leg, 8)
    horn = paint("a39a86", 0.35, 0.05)
    b.pipe(curve([(0, 1.066, 0.322), (0, 1.063, 0.347), (0, 1.052, 0.368)], 9), np.array([.0145, .0135, .012, .0105, .009, .0072, .0052, .003, .001]), horn, 10)
    crest = paint("1a4fc0", 0.4, 0.05, metal_=0.3)
    for i in range(13):
        a = np.radians(-42 + 7 * i)
        d = np.array([np.sin(a) * 0.55, np.cos(a), -0.22 + 0.10 * np.cos(a)])
        o = np.array([0, 1.100, 0.272])
        b.pipe([o, o + d * 0.070], 0.0016, horn, 5)
        with b.at(move(*(o + d * 0.074)), turn("z", -np.degrees(a) * 0.7)):
            b.plate(np.array([(-0.003, -0.006), (0.003, -0.006), (0.0085, 0.006), (0.005, 0.013), (0, 0.015), (-0.005, 0.013), (-0.0085, 0.006)]), 0.004, crest)
    # the stone it stands on
    r = Field((-0.42, -0.03, -0.42), (0.42, 0.25, 0.45), 110)
    boulder(r, (0, -0.02, 0.03), 0.225, 12), boulder(r, (0.21, -0.02, -0.08), 0.15, 13, 0.02), boulder(r, (-0.22, -0.03, 0.05), 0.14, 14, 0.02), boulder(r, (-0.05, -0.03, 0.27), 0.11, 15, 0.02)
    r.box((0, -0.10, 0), (0.9, 0.2, 0.9), cut=True)
    b.skin(r, stone("8f8b82", "4c4a45", 0.35, 0.012, 0, 0.5, "5c7030", 0.9, 0.7))


# ---- the mound ------------------------------------------------------------------------------------------------------
def termite_mound(b):
    """A cathedral of termites: columns of red earth leaning together, fluted by the rain, open chimneys, dry grass at
    the foot."""
    f = Field((-0.92, -0.06, -0.92), (0.92, 2.12, 0.92), 225)
    g = np.random.default_rng(4)
    C = [(0.0, 0.0, 1.98, 0.36, 0.085)]
    for i in range(7):
        a = 2 * np.pi * i / 7 + g.uniform(-0.2, 0.2)
        r = g.uniform(0.30, 0.42)
        C.append((r * np.cos(a), r * np.sin(a), g.uniform(1.05, 1.62), g.uniform(0.21, 0.27), g.uniform(0.045, 0.07)))
    for i in range(9):
        a = 2 * np.pi * i / 9 + 0.3 + g.uniform(-0.2, 0.2)
        r = g.uniform(0.52, 0.66)
        C.append((r * np.cos(a), r * np.sin(a), g.uniform(0.40, 0.92), g.uniform(0.13, 0.19), g.uniform(0.035, 0.05)))
    tops = []
    for x, z, h, r0, r1 in C:
        k = np.linspace(0, 1, 6)
        w = np.cumsum(g.normal(0, 0.020, (6, 2)), 0)
        P = np.stack([x * (1 - 0.36 * k * h / 1.7) + w[:, 0], -0.03 + h * k, z * (1 - 0.36 * k * h / 1.7) + w[:, 1]], 1)
        f.chain(P, r1 + (r0 - r1) * (1 - k) ** 0.85, 0.075)
        tops.append((P[-1], r1, unit(P[-1] - P[-2])))
    X = lambda q: q * np.float32([7.5, 1.5, 7.5])
    f.rough(0.062, 1, fn=lambda q: 0.55 - 1.15 * np.abs(noise(X(q) + 0.35 * noise(q * 4)[:, None])))      # the flutes
    f.rough(0.022, 7, 3), f.rough(0.007, 24, 2, 5)
    for p, r, d in tops:                                         # the open tops
        f.limb(p - d * 0.13, p + d * (r + 0.10), r * 0.52, r * 0.70, 0.012, cut=True)
    f.put(lambda x, y, z: np.maximum(np.maximum(y - 0.05 - 0.02 * noise(at(x * 4, 0 * x, z * 4)) + 0.13 * np.clip(np.hypot(x, z) / 0.88, 0, 1.1) ** 4, np.hypot(x, z) - 0.90), -0.04 - y) * 0.85,
          (-0.91, -0.05, -0.91), (0.91, 0.10, 0.91), 0.07)
    c0, c1, c2 = rgb("a85a34"), rgb("6b3320"), rgb("cf8a58")

    def earth(p):
        y = p.p[:, 1]
        a, w, h = fbm(p.p * 2.2, 4), fbm(p.p * 13, 4), fbm(p.p * 55, 3)
        c = mix(mix(np.broadcast_to(c0, p.p.shape), c1, np.clip(0.5 * step(0.9, 0.35, p.ao + 0.1 * w) + 0.35 * a, 0, 1)), c2, step(0.30, 0.95, 0.5 * w + 0.6 * p.n[:, 1] + 0.3 * a) * 0.65)
        d, _, _ = cells(p.p * 27)
        pel = step(0.55, 0.1, d)
        hole = step(0.16, 0.10, cells(p.p * 8 + 5)[0]) * step(0.05, 0.4, noise(p.p * 3 + 8))
        c = mix(c * (0.93 + 0.13 * h + 0.10 * pel)[:, None], rgb("24120c"), 0.9 * hole)
        c = mix(c, rgb("b99a62"), 0.55 * step(0.09, 0.03, y + 0.03 * w) * step(0.5, 0.8, p.n[:, 1]))
        return dict(col=c, rough=np.full(len(y), 0.96), z=0.006 * pel + 0.010 * w - 0.02 * hole)
    b.skin(f, earth)
    for i in range(34):
        a, r = g.uniform(0, 2 * np.pi), g.uniform(0.64, 0.85)
        o = np.array([r * np.cos(a), 0.0, r * np.sin(a)])
        straw = paint(str(g.choice(["b79a56", "a3883f", "8f8a48", "c9b274"])), 0.8, 0.1, dirt=0.5)
        for j in range(9):
            q, L = g.uniform(0, 2 * np.pi), g.uniform(0.10, 0.23)
            d = np.array([np.cos(q), 0, np.sin(q)]) * g.uniform(0.15, 0.6)
            b.pipe(curve([o + d * 0.03, o + d * L * 0.5 + (0, L * 0.65, 0), o + d * L * 1.15 + (0, L * 0.95, 0)], 5), [0.0050, 0.0045, 0.0036, 0.0024, 0.0008], straw, 3, caps=False)


THINGS = {"AbyssAngler": (angler, 3072), "MantaBirostris": (manta, 3072), "DeepSquid": (squid, 3072), "CompassJelly": (jellyfish, 2048), "HumpbackCow": (whale, 3072), "TrainPeacock": (peacock, 3072),
          "TermiteCathedral": (termite_mound, 3072)}
