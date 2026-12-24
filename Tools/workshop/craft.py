#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Things made by hand: the smith's, the mason's, the joiner's and the founder's, a candle and a domino."""
import numpy as np

from bench import Field, arc, curve, move, rect, ring, size, turn, unit
from stuff import (bronze, canvas, cloth, decal, fbm, iron, metal, mix, noise, over, paint, pick, rgb, ridge, step, stone, wax, wood)


def sheer(G, x=0.0, y=0.0, z=0.0):
    return G + np.array([x, y, z])


# ---- the smith's ----------------------------------------------------------------------------------------------------
def anvil(b):
    """A smith's anvil -- face, step, horn, heel, waist and feet -- on an oak block bound with iron."""
    f = Field((-0.75, 0.0, -0.30), (0.95, 0.72, 0.30), 230)
    top = 0.62
    f.box((-0.10, top - 0.075, 0), (0.80, 0.15, 0.25), 0.010)
    f.box((-0.05, top - 0.17, 0), (0.62, 0.12, 0.20), 0.02, 0.05)
    f.put(lambda x, y, z: np.maximum.reduce(np.broadcast_arrays(np.abs(z) - 0.125 + 0.10 * np.clip(-0.34 - x, 0, 1), np.abs(y - top + 0.055 + 0.10 * np.clip(x + 0.62, 0, .3) * 0) - 0.055, np.abs(x + 0.44) - 0.20)) * 0.8,
          (-0.64, top - 0.11, -0.13), (-0.24, top, 0.13), 0.02)       # the heel
    f.box((0.34, top - 0.090, 0), (0.16, 0.10, 0.215), 0.012, 0.012)  # the step before the horn
    t = np.linspace(0, 1, 9)
    r = 0.108 * (1 - t) ** 0.62 + 0.010
    P = np.stack([0.40 + 0.47 * t, top - 0.052 - r + 0.030 * t ** 2, 0 * t], 1)
    f.chain(P, r, 0.02, flat=((0, 1, 0), 0.92))
    f.limb((0.36, top - 0.20, 0), (0.62, top - 0.15, 0), 0.075, 0.035, 0.08)
    f.box((0.0, 0.34, 0), (0.30, 0.36, 0.17), 0.04, 0.13)            # the waist
    f.box((0.0, 0.085, 0), (0.62, 0.11, 0.32), 0.03, 0.10)           # the feet
    f.box((0.0, 0.030, 0), (0.66, 0.06, 0.36), 0.02, 0.03)
    f.limb((0, -0.02, -0.4), (0, -0.02, 0.4), 0.085, None, 0.03, cut=True)
    f.box((-0.40, top - 0.03, 0.0), (0.042, 0.20, 0.042), 0.002, 0.0, cut=True)
    f.limb((-0.48, top - 0.10, 0.055), (-0.48, top + 0.1, 0.055), 0.016, cut=True)
    base = iron("3a3a3c", "6f3c20", 0.7, 0.32, 0.5, 0.8)
    c1 = rgb("a9adb1")

    def skin(p):
        q = base(p)
        a = fbm(p.p * 9, 4)
        up = step(0.75, 0.97, p.n[:, 1]) * step(top + 0.55 - 0.09, top + 0.55 - 0.03, p.p[:, 1])
        horn = step(0.40, 0.50, p.p[:, 0]) * step(0.10, 0.75, p.n[:, 1])
        m = np.clip(up + 0.8 * horn, 0, 1) * (0.72 + 0.28 * a)
        q["col"] = mix(q["col"], c1 * (1 + 0.12 * a)[:, None], m)
        q["rough"] = q["rough"] * (1 - m) + (0.24 + 0.10 * a) * m
        q["metal"] = q["metal"] * (1 - m) + m
        q["z"] = q["z"] * (1 - 0.7 * m)
        return q
    with b.at(move(0, 0.55, 0)):
        b.skin(f, skin)
    # the block
    oak = wood("oak", 0.55, 0.7, 0.0, 0.6)

    def bark(p):
        r = oak(p)
        a = np.arctan2(p.q[:, 0], p.q[:, 2])
        k = ridge(np.stack([np.cos(a) * 9, p.q[:, 1] * 3.2, np.sin(a) * 9], 1), 4)
        g = step(0.60, 0.95, k)
        side = step(0.7, 0.3, np.abs(p.n[:, 1]))
        r["col"] = r["col"] * (1 - 0.62 * g * side)[:, None] * (1 - side * 0.12)[:, None]
        r["z"] = r["z"] - 0.012 * g * side
        return r
    b.lathe([(0, 0), (0.415, 0), (0.43, 0.02), (0.405, 0.28), (0.40, 0.52), (0.385, 0.55), (0, 0.55)], bark, 56,
            warp=lambda G: G * (1 + 0.025 * noise(G * 3.1 + 4))[..., None] * (1, 0, 1) + G * (0, 1, 0))
    band = iron("2c2c2e", "7a4322", 0.5, 0.5, 0.6)
    for y in (0.12, 0.43):
        b.lathe([(0.41, y - 0.030), (0.424, y - 0.030), (0.424, y + 0.030), (0.41, y + 0.030)], band, 56)
        for i in range(8):
            a = np.radians(45 * i + 10)
            b.ball((0.424 * np.sin(a), y, 0.424 * np.cos(a)), 0.012, band, 10)
    for sx in (-1, 1):                                           # the staples that hold it down
        with b.at(move(sx * 0.355, 0.55, 0)):
            b.pipe(curve([(0, -0.02, -0.11), (0, 0.055, -0.10), (0, 0.068, 0), (0, 0.055, 0.10), (0, -0.02, 0.11)], 21), 0.012, band, 10)


def big_key(b):
    """An old door key as tall as a man: a bow of pierced scrolls, a turned shank, a bit with its wards."""
    br = bronze("8a6230", "4a7a68", 1.2, 0.35, 0.30, "e0b25c")
    b.lathe(np.array([(0, 0), (0.052, 0), (0.060, 0.012), (0.060, 0.03), (0.052, 0.045), (0.056, 0.10), (0.054, 1.10), (0.075, 1.12), (0.085, 1.145), (0.075, 1.17),
                      (0.058, 1.185), (0.058, 1.22), (0.095, 1.245), (0.105, 1.27), (0.095, 1.295), (0.062, 1.315), (0.050, 1.36), (0.070, 1.40), (0.062, 1.46), (0.040, 1.52), (0.036, 1.74), (0, 1.74)]), br, 40)
    # the bow: three rings in a trefoil, a scroll in each, a rosette in the middle
    c = np.array([0, 1.80])
    for i, a in enumerate((90, 210, 330)):
        a = np.radians(a)
        o = c + 0.235 * np.array([np.cos(a), np.sin(a)])
        q = np.linspace(0, 2 * np.pi, 49)[:-1]
        b.sweep(np.stack([o[0] + 0.205 * np.cos(q), o[1] + 0.205 * np.sin(q), 0 * q], 1), ring(14, 0.036, 0.046), br, closed=True, up=(0, 0, 1), soft=True)
        for s in (-1, 1):
            t = np.linspace(0, 1, 34)
            an = a + np.pi + s * (0.35 + 3.9 * t)
            rr = 0.185 * (1 - t) ** 0.8 + 0.028
            oo = o + 0.035 * t[:, None] * np.array([np.cos(a + s * 1.4), np.sin(a + s * 1.4)])
            b.pipe(np.c_[oo[:, 0] + rr * np.cos(an), oo[:, 1] + rr * np.sin(an), 0 * t], 0.021 * (1 - 0.35 * t), br, 10)
            e = oo[-1] + rr[-1] * np.array([np.cos(an[-1]), np.sin(an[-1])])
            b.ball((e[0], e[1], 0), 0.028, br, 14)
    with b.at(move(c[0], c[1], 0), turn("x", 90)):
        b.lathe([(0, -0.052), (0.06, -0.052), (0.092, -0.03), (0.098, 0), (0.092, 0.03), (0.06, 0.052), (0, 0.052)], br, 32)
    for i in range(8):
        a = np.radians(45 * i)
        for s in (-1, 1):
            b.ball((c[0] + 0.058 * np.cos(a), c[1] + 0.058 * np.sin(a), s * 0.048), (0.026, 0.026, 0.016), br, 12)
    b.ball((c[0], c[1], 0.052), 0.030, br, 16), b.ball((c[0], c[1], -0.052), 0.030, br, 16)
    # the bit
    P = np.array([(0.03, 0.06), (0.40, 0.06), (0.40, 0.155), (0.335, 0.155), (0.335, 0.205), (0.40, 0.205), (0.40, 0.29), (0.27, 0.29), (0.27, 0.235), (0.21, 0.235), (0.21, 0.345),
                  (0.40, 0.345), (0.40, 0.44), (0.03, 0.44)])
    b.plate(P, 0.062, br, [np.array([(0.10, 0.12), (0.22, 0.12), (0.22, 0.165), (0.10, 0.165)]), np.array([(0.09, 0.36), (0.15, 0.36), (0.15, 0.40), (0.09, 0.40)])], 0.007)


def crown(b):
    """A king's crown: a band with stones and pearls, four crosses and four lilies, two arches with their orb, a cap of
    red velvet."""
    gold = metal("e2b244", 0.18, 0.5, "4a2c0c", 0.55, 0.4)
    velvet = cloth("5a0a16", 0.5, 0.006, 0.9)
    pearl = paint("efe9e2", 0.16, 0.3, metal_=0.15)
    gems = [paint(c, 0.06, 0.4, metal_=0.35, dirt=0.2) for c in ("b0122a", "1440b4", "0d8a4a", "6a1e9a")]
    R = 0.50
    b.lathe([(R - 0.022, 0.015), (R, 0.0), (R + 0.014, 0.012), (R + 0.014, 0.034), (R, 0.044), (R, 0.176), (R + 0.014, 0.186), (R + 0.014, 0.208), (R, 0.220), (R - 0.022, 0.206),
             (R - 0.022, 0.015)], gold, 128)
    n = 16
    for i in range(n):                                           # stones, table-cut, in a rubbed setting, pearls between
        with b.at(turn("y", 360 / n * i), move(0, 0.110, R)):
            g = gems[i % 4]
            w, h = (0.050, 0.062) if i % 2 == 0 else (0.040, 0.040)
            o = ring(8, 1.0, start=22.5)
            for k0, k1, z0, z1, m in ((1.28, 1.22, 0.0, 0.020, gold), (1.22, 1.0, 0.020, 0.018, gold), (1.0, 0.62, 0.018, 0.040, g), (0.62, 0.0, 0.040, 0.041, g)):
                A, B = np.c_[o * (w * k0, h * k0), np.full(8, z0)], np.c_[o * (w * k1, h * k1), np.full(8, z1)]
                for j in range(8):
                    q = (j + 1) % 8
                    b.grid([[A[j], A[q]], [B[j], B[q]]], m)
        for y in (0.060, 0.160):
            a = np.radians(360 / n * (i + 0.5))
            b.ball(((R + 0.008) * np.sin(a), y, (R + 0.008) * np.cos(a)), 0.018, pearl, 14)
    lily = lambda: curve([(0, 0.0), (0.035, 0.0), (0.030, 0.045), (0.060, 0.070), (0.105, 0.060), (0.130, 0.095), (0.115, 0.135), (0.080, 0.130), (0.085, 0.105), (0.060, 0.110),
                          (0.042, 0.140), (0.055, 0.190), (0.028, 0.245), (0, 0.290)], 40)
    for i in range(8):
        with b.at(turn("y", 45 * i), move(0, 0.205, R - 0.004), turn("x", 6)):
            if i % 2:
                h = lily()
                o = np.concatenate([h, (h * (-1, 1))[-2:0:-1]])
                b.plate(o, 0.026, gold, bevel=0.007, crease=50)
                b.ball((0, 0.075, 0.016), (0.020, 0.028, 0.012), gems[1], 14)
            else:
                arm = lambda s: np.array([(-0.020, 0.030), (0.020, 0.030), (0.052, 0.110), (0, 0.120), (-0.052, 0.110)]) * s
                for k in range(4):
                    with b.at(move(0, 0.110, 0), turn("z", 90 * k)):
                        b.plate(np.array([(-0.018, 0.018), (0.018, 0.018), (0.056, 0.104), (0.028, 0.114), (0, 0.108), (-0.028, 0.114), (-0.056, 0.104)]), 0.026, gold, bevel=0.007)
                with b.at(move(0, 0.110, 0), turn("x", 90)):
                    b.lathe([(0, -0.016), (0.032, -0.014), (0.032, 0.014), (0.024, 0.020), (0, 0.020)], gold, 20)
                    b.lathe([(0, 0.018), (0.022, 0.018), (0.015, 0.032), (0, 0.034)], gems[0], 12)
    # the arches, pearls along them
    for i in range(4):
        with b.at(turn("y", 90 * i)):
            P = curve([(0, 0.33, R - 0.005), (0, 0.50, R - 0.015), (0, 0.64, 0.42), (0, 0.70, 0.29), (0, 0.675, 0.14), (0, 0.63, 0.03), (0, 0.62, 0.0)], 41)
            b.sweep(P, rect(0.052, 0.018, 0.006), gold, up=(0, 1, 0.3))
            for q in P[3:-4:3]:
                o = unit(q - np.array([0, 0.42, 0]))
                b.ball(q + o * 0.014, 0.0135, pearl, 12)
    b.lathe([(0, 0.60), (0.045, 0.605), (0.055, 0.63), (0.03, 0.655), (0.03, 0.665), (0.062, 0.69), (0.080, 0.735), (0.062, 0.78), (0.02, 0.803), (0, 0.805)], gold, 36, soft=True)
    b.lathe([(0.080, 0.728), (0.086, 0.735), (0.080, 0.742)], gold, 36)
    for k in range(4):
        with b.at(move(0, 0.880, 0), turn("z", 90 * k)):
            b.plate(np.array([(-0.012, 0.0), (0.012, 0.0), (0.034, 0.072), (0, 0.080), (-0.034, 0.072)]), 0.024, gold, bevel=0.005)
    b.ball((0, 0.880, 0.012), 0.017, gems[0], 14)

    def folds(G):                                                # the cap, gathered in soft folds
        a = np.arctan2(G[..., 0], G[..., 2])
        r = np.hypot(G[..., 0], G[..., 2])
        k = 1 + 0.045 * np.cos(a * 8) * np.clip(r / R, 0, 1) + 0.012 * np.cos(a * 24 + 1)
        return G * np.stack([k, 1 + 0 * k, k], -1)
    b.lathe([(R - 0.03, 0.05), (R - 0.03, 0.22), (R - 0.035, 0.34), (0.42, 0.47), (0.32, 0.555), (0.18, 0.590), (0, 0.595)], velvet, 144, soft=True, warp=folds)
    b.lathe([(0, 0.05), (R - 0.03, 0.05)][::-1], velvet, 64)
    fur = lambda p: dict(col=mix(np.broadcast_to(np.float32([0.93, 0.91, 0.87]), p.p.shape) * (0.92 + 0.10 * fbm(p.p * 40, 3))[:, None], np.float32([0.06, 0.05, 0.05]),
                                 step(0.16, 0.10, np.hypot(np.modf(np.arctan2(p.p[:, 0], p.p[:, 2]) / 2 / np.pi * 24 + 50.0)[0] - 0.5, (p.p[:, 1] + 0.045) * 7))),
                         rough=np.full(len(p.p), 0.95), z=0.006 * fbm(p.p * 34, 3))
    b.lathe([(R - 0.05, -0.095), (R + 0.02, -0.10), (R + 0.058, -0.075), (R + 0.066, -0.045), (R + 0.055, -0.012), (R + 0.02, 0.010), (R - 0.05, 0.005), (R - 0.07, -0.045), (R - 0.05, -0.095)], fur, 128, soft=True)


def _scroll(b, p0, a0, r0, turns, s, mat, w=0.024, end=0.16, n=54, eye=True):
    """A forged scroll: starts at p0 with the heading a0 (degrees), curls to the left (s = 1) or right (s = -1)."""
    t = np.linspace(0, 1, n)
    r = r0 * (end + (1 - end) * (1 - t) ** 1.15)                  # the bending radius closes
    ds = turns * 2 * np.pi / np.sum(1 / r)
    h = np.radians(a0) + s * np.concatenate([[0], np.cumsum(ds / r)[:-1]])
    P = np.asarray(p0) + np.concatenate([[[0, 0]], np.cumsum(np.stack([np.cos(h), np.sin(h)], 1) * ds, 0)[:-1]])
    b.sweep(np.c_[P, 0 * t], rect(w, 0.050, 0.005), mat, np.stack([1 - 0.35 * t, 1 + 0 * t], 1), up=(0, 0, 1))
    if eye:
        b.ball((P[-1, 0], P[-1, 1], 0), (0.030, 0.030, 0.034), mat, 14)
    return P


def grille(b):
    """A wrought-iron grille, the same to the left and to the right: scrolls in pairs, collars where they touch,
    rosettes, a leaf at each end."""
    fe = iron("343437", "6a3b22", 0.7, 0.22, 0.48, 1.0)
    W, H = 1.30, 2.0
    for s in (-1, 1):
        b.box((s * W / 2, H / 2, 0), (0.050, H + 0.10, 0.060), fe, 0.006)
    for y in (0, 0.36, H - 0.36, H):
        b.box((0, y, 0), (W, 0.045, 0.056), fe, 0.006, "x")
    b.box((0, H / 2, 0), (0.036, H, 0.036), fe, 0.004)
    for sx in (-1, 1):
        with b.at(size(sx, 1, 1)):
            # the field: a lyre of S-scrolls about the middle bar, C-scrolls in the corners
            for sy in (-1, 1):
                with b.at(move(0, H / 2, 0), size(1, sy, 1)):
                    for h, k in ((62, 1.0), (242, 0.86)):         # an S from the middle bar to the corner
                        _scroll(b, (0.330, 0.315), h, 0.225 * k, 1.05, 1, fe)
                    _scroll(b, (0.600, 0.03), 96, 0.115, 0.95, 1, fe, w=0.019)
                    _scroll(b, (0.030, 0.33), 84, 0.095, 0.95, -1, fe, w=0.019)
                    _scroll(b, (0.600, 0.36), 88, 0.105, 0.95, 1, fe, w=0.019)
                    _scroll(b, (0.030, 0.04), 40, 0.075, 0.9, 1, fe, w=0.017)
            for y0, sy in ((0.36, -1), (H - 0.36, 1)):           # the friezes above and below
                with b.at(move(0, y0 + sy * 0.18, 0)):
                    for k, x in enumerate((0.165, 0.475)):
                        q = np.linspace(0, 2 * np.pi, 41)[:-1]
                        b.sweep(np.stack([x + 0.125 * np.cos(q), 0.125 * np.sin(q), 0 * q], 1), rect(0.018, 0.044, 0.004), fe, closed=True, up=(0, 0, 1))
                        for m in range(4):
                            with b.at(move(x, 0, 0), turn("z", 45 + 90 * m)):
                                b.plate(curve([(0.012, 0), (0.060, -0.030), (0.112, 0), (0.060, 0.030)], 16, True), 0.014, fe, bevel=0.004, crease=60)
                        b.ball((x, 0, 0), (0.024, 0.024, 0.022), fe, 14)
                    b.box((0.320, 0, 0), (0.030, 0.050, 0.054), fe, 0.006)
            for y in (0.36, H - 0.36):
                b.ball((W / 2, y, 0.034), (0.024, 0.024, 0.014), fe, 14)
                b.ball((W / 2, y, -0.034), (0.024, 0.024, 0.014), fe, 14)
            for y in (0.02, H / 2, H - 0.02):
                b.box((0.030, y, 0), (0.060, 0.045, 0.062), fe, 0.006) if y == H / 2 else None
            # the crest: two scrolls and a ball on the post
            _scroll(b, (0.06, H + 0.035), 62, 0.155, 1.05, -1, fe)
            _scroll(b, (0.61, H + 0.035), 118, 0.120, 1.0, 1, fe, w=0.020)
            b.lathe([(0, 0), (0.030, 0), (0.034, 0.012), (0.016, 0.030), (0.040, 0.065), (0.046, 0.090), (0.036, 0.120), (0.012, 0.150), (0, 0.175)], fe, 24, warp=lambda G: sheer(G, W / 2, H + 0.05))
            b.lathe([(0, 0), (0.036, 0), (0.036, 0.03), (0, 0.03)], fe, 16, warp=lambda G: sheer(G, W / 2, -0.08))
    # the leaf in the middle, a rosette in the heart
    t = np.linspace(0, 1, 15)
    for a, L, w in ((0, 0.42, 0.070), (34, 0.27, 0.050), (-34, 0.27, 0.050)):
        with b.at(move(0, H + 0.03, 0), turn("z", a)):
            u = np.linspace(-1, 1, 7)
            wd = w * np.sin(np.pi * np.clip(t, 0, 1) ** 0.75) + 0.008 * (1 - t)
            for s in (-1, 1):
                G = np.stack([u[None] * wd[:, None], np.repeat(L * t[:, None], 7, 1), s * (0.012 + 0.020 * (1 - np.abs(u[None])) * np.sin(np.pi * t[:, None] * 0.9))], -1)
                b.grid(G, fe, flip=s < 0)
            b.pipe(np.c_[0 * t, L * t * 0.94, 0 * t], 0.016 * (1 - 0.7 * t), fe, 8)
    for s in (-1, 1):
        with b.at(move(0, H / 2, s * 0.026), turn("x", 90 * s)):
            b.lathe([(0, 0), (0.062, 0), (0.070, 0.008), (0.040, 0.016), (0.026, 0.012), (0.022, 0.028), (0, 0.034)], fe, 28)
        for i in range(8):
            a = np.radians(45 * i)
            b.ball((0.080 * np.cos(a), H / 2 + 0.080 * np.sin(a), s * 0.030), (0.030, 0.030, 0.012), fe, 12)


# ---- the mason's ----------------------------------------------------------------------------------------------------
MOULD = np.array([(0.5, -0.50), (0.5, 0.06), (0.36, 0.20), (0.24, 0.24), (0.16, 0.50), (-0.16, 0.50), (-0.24, 0.24), (-0.36, 0.20), (-0.5, 0.06), (-0.5, -0.50)])


def _foil(cx, cy, R, n, rot=90.0, m=9):
    """The outline of a foiled circle: n round lobes meeting in cusps, inside a circle of radius R."""
    a = np.pi / n
    r = R * np.sin(a) / (1 + np.sin(a)) * 1.10
    d = R - r
    out = []
    # two neighbouring lobes meet where their circles cross
    half = np.pi - np.arccos(np.clip(d * np.sin(a) / r, -1, 1)) + 0 * a
    half = np.arcsin(np.clip(d * np.sin(a) / r, -1, 1))
    reach = np.pi - half + a
    for i in range(n):
        w = np.radians(rot) + 2 * np.pi * i / n
        t = np.linspace(-1, 1, m) * (reach - 0.02)
        c = np.array([cx + d * np.cos(w), cy + d * np.sin(w)])
        out.append(np.stack([c[0] + r * np.cos(w + t), c[1] + r * np.sin(w + t)], 1))
    return np.concatenate(out)


def _bar(b, P, w, mat, d=None, closed=True, k=1.0):
    """A moulded stone bar along a line in the x-y plane, the same before and behind."""
    d = d or w * 1.5
    sec = MOULD * (w, d / 1.0)
    P = np.c_[P, np.zeros(len(P))]
    front = np.array([(0.5, 0.0), (0.5, 0.16), (0.40, 0.30), (0.24, 0.33), (0.15, 0.50), (-0.15, 0.50), (-0.24, 0.33), (-0.40, 0.30), (-0.5, 0.16), (-0.5, 0.0)])
    back = front[::-1] * (1, -1)
    sec = np.concatenate([front[:-1], back[:-1]]) * (w, d)
    b.sweep(P, sec, mat, up=(0, 0, 1), closed=closed)


def _circle(cx, cy, r, n=72):
    a = np.arange(n) * 2 * np.pi / n
    return np.stack([cx + r * np.cos(a), cy + r * np.sin(a)], 1)


def medallion(b):
    """A Gothic tracery medallion in sandstone: a ring, six foiled circles round a seventh, leaf bosses where they meet."""
    st = stone("c9b48c", "7d6a48", 0.9, 0.010, 0, 0.35, None, 0.85, 0.6)
    _bar(b, _circle(0, 0, 1.0, 128), 0.17, st, 0.30)
    _bar(b, _circle(0, 0, 0.875, 128), 0.055, st, 0.20)
    r = 0.285
    for i in range(6):
        a = np.radians(60 * i + 30)
        c = np.array([np.cos(a), np.sin(a)]) * 0.565
        _bar(b, _circle(c[0], c[1], r, 60), 0.060, st, 0.20)
        _bar(b, _foil(c[0], c[1], r - 0.012, 4 if i % 2 else 3, 90 + 0 * 60 * i if not i % 2 else 45, 13), 0.040, st, 0.13)
    _bar(b, _circle(0, 0, 0.275, 60), 0.066, st, 0.22)
    _bar(b, _foil(0, 0, 0.262, 6, 0, 11), 0.042, st, 0.14)
    for i in range(6):                                           # mouchettes: three-cornered eyes at the rim
        a = np.radians(60 * i)
        c = np.array([np.cos(a), np.sin(a)])
        _bar(b, _foil(c[0] * 0.742, c[1] * 0.742, 0.105, 3, 60 * i, 9), 0.030, st, 0.12)
        for s in (-1, 1):                                        # a boss of four leaves between two circles
            with b.at(move(c[0] * 0.49, c[1] * 0.49, s * 0.085)):
                for k in range(4):
                    q = np.radians(60 * i + 90 * k)
                    b.ball((0.026 * np.cos(q), 0.026 * np.sin(q), 0), (0.030, 0.030, 0.022), st, 14)
                b.ball((0, 0, s * 0.012), (0.016, 0.016, 0.018), st, 12)


def rose_window(b):
    """A rose window: twelve pointed lights round a foiled eye, twelve foiled circles in the outer ring, a moulded rim of
    voussoirs."""
    st = stone("bdb6a6", "6c6558", 1.1, 0.010, 0, 0.45, None, 0.88, 0.6)
    n = 12
    _bar(b, _circle(0, 0, 1.0, 144), 0.13, st, 0.30)
    b.lathe([(1.05, -0.17), (1.16, -0.17), (1.18, -0.15), (1.18, 0.15), (1.16, 0.17), (1.05, 0.17)], st, 144, warp=lambda G: np.stack([G[..., 0], G[..., 2], -G[..., 1]], -1))
    joint = paint("4b463d", 0.95)
    for i in range(48):
        with b.at(turn("z", 7.5 * i)):
            # Two boxes, for the rim's edges are broken: one alone stood out at them, and the shadow play showed thorns.
            b.box((1.1155, 0, 0), (0.133, 0.007, 0.300), joint)
            b.box((1.1045, 0, 0), (0.111, 0.007, 0.344), joint)
    _bar(b, _circle(0, 0, 0.255, 72), 0.060, st, 0.22)
    _bar(b, _foil(0, 0, 0.240, 8, 0, 9), 0.034, st, 0.13)
    for i in range(n):
        a = 360 / n * i
        with b.at(turn("z", a)):
            _bar(b, np.array([(0.27, 0.0), (0.45, 0.0), (0.62, 0.0)]), 0.042, st, 0.20, closed=False)          # a colonnette with its capital
            for x, w in ((0.285, 0.062), (0.615, 0.066)):
                b.box((x, 0, 0), (0.032, w, 0.16), st, 0.010)
        with b.at(turn("z", a + 180 / n)):
            h = 0.62 * np.tan(np.radians(180 / n))
            # the pointed arch between two of them, and the cusps in it
            p = np.concatenate([curve([(0.62, -h), (0.70, -h * 0.94), (0.77, -h * 0.55), (0.815, 0)], 14), curve([(0.815, 0), (0.77, h * 0.55), (0.70, h * 0.94), (0.62, h)], 14)[1:]])
            _bar(b, p, 0.040, st, 0.18, closed=False)
            q = _foil(0.665, 0, 0.128, 3, 0, 9)
            _bar(b, q, 0.024, st, 0.10)
        with b.at(turn("z", a)):
            _bar(b, _circle(0.845, 0, 0.098, 40), 0.034, st, 0.16)
            _bar(b, _foil(0.845, 0, 0.090, 4, 45, 8), 0.022, st, 0.10)


# ---- the joiner's and the builder's ----------------------------------------------------------------------------------
def iron_arch(b):
    """An iron arch of the railway age: two curved lattice ribs, riveted, tied to each other, on cast shoes."""
    fe = iron("4a5a58", "84492a", 1.0, 0.36, 0.55, 0.5)
    stn = stone("a9a294", "5f594e", 0.6, 0.012, 0, 0.6, None)
    R0, R1, D = 1.0, 1.22, 0.30
    n = 28
    a = np.radians(np.linspace(0, 180, n + 1))
    leg = 0.55
    line = lambda r: np.concatenate([[(r, 0.0)], [(r, leg * 0.5)], np.stack([r * np.cos(a), leg + r * np.sin(a)], 1), [(-r, leg * 0.5)], [(-r, 0.0)]])
    lo, hi = line(R0), line(R1)
    tee = np.array([(0.035, -0.008), (0.035, 0.008), (0.006, 0.008), (0.006, 0.040), (-0.006, 0.040), (-0.006, 0.008), (-0.035, 0.008), (-0.035, -0.008)])
    for z in (-D / 2, D / 2):
        for P, s in ((lo, 1), (hi, -1)):
            N = np.stack([np.gradient(P[:, 1]), -np.gradient(P[:, 0])], 1)
            Q = np.c_[P, np.full(len(P), z)]
            b.sweep(Q, tee * (1, 1), fe, up=np.c_[unit(np.where(P[:, 1:] > leg, P - (0, leg), P * (1, 0)) + 1e-9) * s, np.zeros(len(P))])
        for i in range(len(lo) - 1):
            p, q = (lo[i], hi[i + 1]) if i % 2 else (hi[i], lo[i + 1])
            for u, v, o in ((p, q, 0.008), (hi[i] if i % 2 else lo[i], lo[i + 1] if i % 2 else hi[i + 1], -0.008)):
                b.sweep([(u[0], u[1], z + o), (v[0], v[1], z + o)], rect(0.030, 0.008), fe, up=(0, 0, 1))
        for i in range(0, len(lo)):
            for P, k in ((lo, 1), (hi, -1)):
                c = P[i]
                for s in (-1, 1):
                    b.ball((c[0], c[1], z + s * 0.013), 0.011, fe, 8)
    for i in range(0, len(lo)):                                  # the ties between the two ribs
        for P in (lo, hi):
            if i % 2 == 0:
                b.box((P[i][0], P[i][1], 0), (0.022, 0.022, D), fe, 0.0, "z")
        if i % 2 == 0 and i + 2 < len(lo):
            for P in (hi,):
                b.sweep([(P[i][0], P[i][1], -D / 2), (P[i + 2][0], P[i + 2][1], D / 2)], ring(6, 0.007), fe)
                b.sweep([(P[i][0], P[i][1], D / 2), (P[i + 2][0], P[i + 2][1], -D / 2)], ring(6, 0.007), fe)
    for s in (-1, 1):
        x = s * (R0 + R1) / 2
        b.box((x, -0.030, 0), (0.42, 0.06, 0.50), fe, 0.012, "x")
        b.box((x, -0.18, 0), (0.56, 0.24, 0.66), stn, 0.02, "x")
        for u in (-1, 1):
            for v in (-1, 1):
                b.lathe([(0, 0), (0.024, 0), (0.024, 0.018), (0.012, 0.020), (0.012, 0.034), (0, 0.036)], fe, 6, warp=lambda G, u=u, v=v: sheer(G, x + u * 0.165, 0, v * 0.205))
    # the keystone plate: a wreath with a star
    for s in (-1, 1):
        with b.at(move(0, leg + (R0 + R1) / 2, s * (D / 2 + 0.02))):
            b.sweep(np.c_[_circle(0, 0, 0.105, 40), np.zeros(40)], ring(10, 0.014), fe, closed=True, up=(0, 0, 1), soft=True)
            q = np.concatenate([[(0.085 * np.cos(t), 0.085 * np.sin(t)), (0.036 * np.cos(t + np.pi / 5), 0.036 * np.sin(t + np.pi / 5))] for t in np.radians(90 + 72 * np.arange(5))]).reshape(-1, 2)
            b.plate(q, 0.018, fe, bevel=0.004)


def woven_tower(b):
    """A tower woven of ash laths: two sets of straight laths leaning against each other on a waisted ring stack."""
    ash, ring_ = wood("oak", 0.7, 0.55, 0.1, 0.4), wood("walnut", 0.7, 0.5, 0.2, 0.4)
    H, R0, R1 = 2.2, 0.62, 0.52
    n, tw = 20, 118.0
    rad = lambda t: np.linalg.norm(np.stack([R0 * (1 - t) + R1 * t * np.cos(np.radians(tw)), R1 * t * np.sin(np.radians(tw))]), axis=0)
    for s in (-1, 1):
        for i in range(n):
            a = np.radians(360 / n * i)
            o = 0.016 * s
            p = np.array([(R0 + o) * np.cos(a), 0.04, (R0 + o) * np.sin(a)])
            e = a + s * np.radians(tw)
            q = np.array([(R1 + o) * np.cos(e), H, (R1 + o) * np.sin(e)])
            t = np.linspace(-0.03, 1.03, 9)[:, None]
            P = p + (q - p) * t
            up = np.c_[P[:, 0], 0 * P[:, 0], P[:, 2]]
            b.sweep(P, rect(0.046, 0.020, 0.004), ash, up=unit(up))
    for t in (0.0, 0.13, 0.30, 0.5, 0.70, 0.87, 1.0):
        r, y = float(rad(np.array(t))), 0.04 + (H - 0.04) * t
        for o in ((-0.044, 0.044) if t not in (0.0, 1.0) else (0.0,)):
            h, w = (0.020, 0.022) if t not in (0.0, 1.0) else (0.040, 0.075)
            b.lathe([(r + o - w / 2, y - h), (r + o + w / 2, y - h), (r + o + w / 2, y + h), (r + o - w / 2, y + h), (r + o - w / 2, y - h)], ring_, 96)
    # a round floor below, a crown of short laths above
    b.lathe([(0, -0.07), (0.80, -0.07), (0.82, -0.05), (0.82, -0.02), (0.78, 0.0), (0, 0.0)], ring_, 96)
    for i in range(n * 2):
        a = np.radians(180 / n * i)
        r = R1
        with b.at(turn("y", np.degrees(a)), move(0, H + 0.02, r), turn("x", 24)):
            b.plate(np.array([(-0.018, 0), (0.018, 0), (0.018, 0.20 if i % 2 else 0.30), (0, 0.235 if i % 2 else 0.335), (-0.018, 0.20 if i % 2 else 0.30)]), 0.016, ash, bevel=0.003)


# ---- the founder's --------------------------------------------------------------------------------------------------
def ladle(b):
    """A foundry ladle on its crane: a steel pan lined with fire clay, a spout to the right, pins in a yoke, the hook and
    its chain above.  The pan turns about the pins (y = 0.62); the yoke and the chain do not."""
    fe = iron("3b3a3a", "8a4a24", 0.8, 0.45, 0.6, 1.2)
    clay = stone("8c7f70", "3b322b", 0.35, 0.010, 0, 0.8, None, 0.95)
    R0, R1, H = 0.36, 0.45, 0.95

    def spout(G):                                                # the rim runs out into a lip at +x
        a = np.arctan2(G[..., 2], G[..., 0])
        k = np.exp(-(a / 0.30) ** 2) * step(0.66, H, G[..., 1])
        d = np.stack([k * 0.16, -0.020 * k, 0 * k], -1)
        return G + d
    b.lathe([(0, 0.02), (R0 - 0.05, 0), (R0, 0.03), (R0 + 0.005, 0.06), (R1 - 0.02, 0.66), (R1 - 0.008, 0.80), (R1, H - 0.03), (R1, H)], fe, 96, warp=spout)
    b.lathe([(R1, H), (R1 - 0.012, H + 0.014), (R1 - 0.055, H + 0.010), (R1 - 0.068, H - 0.02), (R1 - 0.09, 0.62), (R1 - 0.10, 0.50)], clay, 96, warp=spout)
    b.lathe([(R1 - 0.09, 0.66), (0, 0.66)], paint("5a1f0a", 0.9), 48)   # the skin of the melt, dull until it pours
    for y, r in ((0.10, 0.374), (0.42, 0.421), (0.76, 0.460)):
        b.lathe([(r - 0.012, y - 0.028), (r + 0.012, y - 0.028), (r + 0.012, y + 0.028), (r - 0.012, y + 0.028)], fe, 72)
        for i in range(16):
            a = np.radians(22.5 * i + 11)
            b.ball(((r + 0.012) * np.cos(a), y, (r + 0.012) * np.sin(a)), 0.012, fe, 8)
    Y = 0.62
    for s in (-1, 1):
        b.box((0, Y, s * 0.455), (0.20, 0.20, 0.035), fe, 0.01)
        b.tube((0, Y, s * 0.44), (0, Y, s * 0.60), 0.042, fe, n=20)
        # the yoke's arm hangs outside, z beyond 0.50
        b.sweep([(0, 0.50, s * 0.545), (0, 1.42, s * 0.545)], rect(0.110, 0.034, 0.006), fe, up=(0, 0, 1))
        with b.at(move(0, Y, s * 0.565), turn("x", 90 * s)):
            b.lathe([(0.045, 0), (0.085, 0), (0.085, 0.022), (0.045, 0.022)], fe, 24)
            b.lathe([(0, 0.030), (0.056, 0.030), (0.056, 0.048), (0.04, 0.056), (0, 0.056)], fe, 20)
    b.box((0, 1.44, 0), (0.12, 0.10, 1.16), fe, 0.015, "z")
    # the tilting wheel on the front pin
    with b.at(move(0, Y, 0.70), turn("x", 90)):
        q = _circle(0, 0, 0.20, 40)
        b.pipe(np.c_[q[:, 0], np.zeros(40), q[:, 1]], 0.016, fe, 10, closed=True)
        for i in range(3):
            a = np.radians(60 * i)
            b.tube((0.20 * np.cos(a), 0, 0.20 * np.sin(a)), (-0.20 * np.cos(a), 0, -0.20 * np.sin(a)), 0.011, fe, n=8)
        b.tube((0, -0.11, 0), (0, 0.02, 0), 0.030, fe, n=16)
    # hook and chain
    b.pipe(curve([(0, 1.80, 0), (0, 1.70, 0), (0.075, 1.62, 0), (0.095, 1.51, 0), (0.02, 1.415, 0), (-0.085, 1.45, 0), (-0.11, 1.55, 0)], 33), np.interp(np.linspace(0, 1, 33), [0, 0.5, 1], [0.030, 0.040, 0.016]), fe, 14)
    b.lathe([(0, 1.78), (0.06, 1.78), (0.07, 1.80), (0.07, 1.90), (0.05, 1.93), (0, 1.93)], fe, 20)
    for i in range(15):
        y = 2.0 + 0.155 * i
        q = np.linspace(0, 2 * np.pi, 25)[:-1]
        x, h = 0.050 * np.cos(q), 0.062 * np.sin(q) + 0.040 * np.sign(np.round(np.sin(q), 6))
        P = np.stack([x, y + h, 0 * q], 1) if i % 2 else np.stack([0 * q, y + h, x], 1)
        b.pipe(P, 0.019, fe, 8, closed=True)


def sand_mould(b):
    """A founder's flask: two iron frames pinned together, rammed full of sand, a pouring cup towards the front and two
    risers on top, handles at the ends."""
    fe = iron("4a4442", "8c4c26", 1.0, 0.55, 0.62, 1.0)
    W, D, H = 1.70, 1.10, 0.42
    s0, s1 = rgb("6d5238"), rgb("2f2118")

    def sand(p):
        a, w = fbm(p.p * 2.6, 4), fbm(p.p * 46, 3)
        burnt = step(0.42, 0.08, np.hypot(p.p[:, 0], p.p[:, 2] - 0.11))
        c = mix(np.broadcast_to(s0, p.p.shape) * (1 + 0.16 * a + 0.16 * w)[:, None], s1, 0.75 * burnt)
        return dict(col=c, rough=np.full(len(a), 0.97), z=0.010 * a + 0.0045 * w)
    for k in range(2):
        y = 0.12 + (H + 0.03) * k
        for s in (-1, 1):
            for q, sz, g in (((0, y + H / 2, s * D / 2), (W, H, 0.055), "x"), ((s * W / 2, y + H / 2, 0), (0.055, H, D + 0.055), "z")):
                b.box(q, sz, fe, 0.010, g)
            for yy in (y + 0.028, y + H - 0.028):
                b.box((0, yy, s * (D / 2 + 0.040)), (W + 0.16, 0.050, 0.055), fe, 0.010, "x")
                b.box((s * (W / 2 + 0.040), yy, 0), (0.055, 0.050, D + 0.16), fe, 0.010, "z")
            for x in np.linspace(-0.62, 0.62, 5):
                b.box((x, y + H / 2, s * (D / 2 + 0.038)), (0.034, H - 0.10, 0.045), fe, 0.006)
        for s in (-1, 1):                                        # handles
            b.pipe(curve([(s * (W / 2 + 0.02), y + H / 2, -0.20), (s * (W / 2 + 0.18), y + H / 2, -0.19), (s * (W / 2 + 0.20), y + H / 2, 0), (s * (W / 2 + 0.18), y + H / 2, 0.19), (s * (W / 2 + 0.02), y + H / 2, 0.20)], 29), 0.022, fe, 10)
    top = 0.12 + 2 * H + 0.03
    for s in (-1, 1):                                            # the pins and wedges that hold the halves
        for z in (-0.30, 0.30):
            b.lathe([(0, 0), (0.030, 0), (0.034, 0.02), (0.030, 0.20), (0.016, 0.22), (0, 0.22)], fe, 14, warp=lambda G, s=s, z=z: sheer(G, s * (W / 2 + 0.075), 0.12 + H - 0.09, z))
    n = 90                                                       # the sand's surface: struck off level, hollowed round the holes
    x, z = np.linspace(-W / 2 + 0.02, W / 2 - 0.02, n), np.linspace(D / 2 - 0.02, -D / 2 + 0.02, 60)
    X, Z = np.meshgrid(x, z)
    Yy = top - 0.035 + 0.012 * noise(np.stack([X * 3, 0 * X, Z * 3], -1).reshape(-1, 3)).reshape(X.shape)
    holes = ((0.0, 0.11, 0.17, 0.30), (-0.52, -0.12, 0.085, 0.30), (0.52, -0.12, 0.085, 0.30))
    for hx, hz, r, d in holes:
        q = np.hypot(X - hx, Z - hz)
        Yy = Yy + 0.030 * np.exp(-((q - r * 1.35) / (r * 0.35)) ** 2) - d * step(r, r * 0.62, q)
    b.grid(np.stack([X, Yy, Z], -1), sand)
    b.box((0, 0.12 + H + 0.015, 0), (W - 0.03, 0.034, D - 0.03), paint("241a12", 0.95), 0.0, "x")
    for s in (-1, 1):
        b.box((s * 0.62, 0.06, 0), (0.16, 0.12, D + 0.22), wood("grey", 0.8, 0.8), 0.012, "z")


def armillary(b):
    """An armillary sphere: the earth in the middle of the brass circles of the sky -- meridian, horizon, equator,
    tropics, the slanting zodiac -- on a turned walnut foot."""
    br = metal("c99b45", 0.24, 0.6, "3a2510", 0.6, 0.4)
    wal = wood("walnut", 0.6, 0.35, 0.6)
    C = np.array([0, 1.38, 0])
    marks, d = canvas(4096, 128, "c99b45", 0)
    ink = (52, 34, 14, 235)
    d.line([(0, 6), (4096, 6)], fill=ink, width=4), d.line([(0, 122), (4096, 122)], fill=ink, width=4)
    for i in range(360):
        x = i * 4096 / 360
        L = 60 if i % 30 == 0 else 40 if i % 10 == 0 else 24 if i % 5 == 0 else 14
        d.line([(x, 6), (x, 6 + L)], fill=ink, width=3)
    im = np.asarray(marks, np.float32) / 255.0

    def engraved(p):
        """Degrees cut into the ring's faces (q: the ring lies about Y)."""
        r = br(p)
        a = np.modf(np.arctan2(p.q[:, 0], p.q[:, 2]) / 2 / np.pi + 1.5)[0]
        rad = np.hypot(p.q[:, 0], p.q[:, 2])
        lo, hi = rad.min(), rad.max()
        v = np.clip((rad - lo) / max(hi - lo, 1e-6), 0, 1)
        k = im[(v * 127).astype(int), (a * 4095).astype(int), 3] * (np.abs(p.n[:, 1]) * 0 + 1)
        r["col"] = r["col"] * (1 - 0.72 * k)[:, None]
        r["z"] = r["z"] - 0.0025 * k
        return r

    def hoop(r, w, h, mat=br, y=0.0, n=128):
        b.lathe([(r - w / 2, y - h / 2), (r + w / 2, y - h / 2), (r + w / 2, y + h / 2), (r - w / 2, y + h / 2), (r - w / 2, y - h / 2)], mat, n)
    with b.at(move(*C)):
        with b.at(turn("x", 90)):
            hoop(0.92, 0.075, 0.030, engraved)                   # the meridian stands upright
        hoop(1.02, 0.115, 0.026, engraved)                       # the horizon lies
        with b.at(turn("z", -38)):                               # everything else leans with the axis
            b.tube((0, -0.99, 0), (0, 0.99, 0), 0.011, br, n=12)
            for s in (-1, 1):
                b.ball((0, s * 0.985, 0), 0.030, br, 18)
                hoop(np.cos(np.radians(23.5)) * 0.83, 0.022, 0.034, br, s * np.sin(np.radians(23.5)) * 0.83)
                hoop(np.cos(np.radians(66.5)) * 0.83, 0.022, 0.030, br, s * np.sin(np.radians(66.5)) * 0.83)
            hoop(0.83, 0.024, 0.052)
            with b.at(turn("x", 90)):
                hoop(0.80, 0.020, 0.036)
            with b.at(turn("z", 90)):
                hoop(0.80, 0.020, 0.036)
            with b.at(turn("x", 23.5)):
                hoop(0.862, 0.014, 0.135, br)
                for i in range(12):                              # the signs, a stud for each month
                    a = np.radians(30 * i + 15)
                    b.ball((0.870 * np.sin(a), 0, 0.870 * np.cos(a)), (0.020, 0.020, 0.020), br, 12)
                    with b.at(turn("y", 30 * i), move(0, 0, 0.868)):
                        b.box((0, 0, 0), (0.008, 0.130, 0.008), br)

            def earth(p):
                q = p.n
                w = np.stack([fbm(q * 1.4 + 3 * i, 3) for i in range(3)], 1)
                h = fbm(q * 1.5 + 0.35 * w + 2.2, 5)
                land = step(0.02, 0.06, h)
                sea = mix(rgb("1d4a66"), rgb("0f2b45"), 0.5 + 0.5 * w[:, 0])
                c = mix(sea, mix(rgb("b89a5a"), rgb("6f7a42"), 0.5 + 0.8 * w[:, 1]), land)
                c = mix(c, np.float32([0.9, 0.88, 0.82]), step(0.90, 0.95, np.abs(q[:, 1]) + 0.05 * w[:, 2]))
                return dict(col=c, rough=0.35 + 0.25 * land, z=0.006 * land)
            b.ball((0, 0, 0), 0.215, earth, 56)
    # the foot
    b.lathe([(0, 0), (0.46, 0), (0.48, 0.015), (0.48, 0.045), (0.44, 0.065), (0.40, 0.07), (0.36, 0.10), (0.20, 0.13), (0.10, 0.17), (0.075, 0.21), (0.11, 0.235), (0.11, 0.255), (0.06, 0.28),
             (0.058, 0.31), (0.10, 0.35), (0.105, 0.38), (0.07, 0.42), (0.05, 0.45), (0, 0.45)], wal, 64)
    b.lathe([(0.085, 0.215), (0.122, 0.235), (0.122, 0.255), (0.085, 0.272)], br, 40)
    for i in range(4):                                           # four arms carry the horizon
        with b.at(turn("y", 90 * i + 45)):
            P = curve([(0, 0.40, 0.03), (0, 0.44, 0.22), (0, 0.60, 0.55), (0, 0.90, 0.86), (0, 1.20, 1.00), (0, 1.365, 1.02)], 41)
            b.pipe(P, np.linspace(0.026, 0.015, 41), br, 12)
            b.ball((0, 1.36, 1.02), 0.030, br, 14)
    b.box((0, 0.455, 0), (0.07, 0.05, 0.10), br, 0.01)


# ---- small things in great numbers ----------------------------------------------------------------------------------
def candle(b):
    """A thick candle in its brass saucer, wax run down one side, the flame alight (the scene lights the top eighth)."""
    w, br = wax("eadcb8"), metal("a8843c", 0.35, 0.3, grime=0.6)

    def drip(G):
        a = np.arctan2(G[..., 0], G[..., 2])
        y = G[..., 1]
        k = 0
        for a0, wd, L in ((0.4, 0.17, 0.62), (1.0, 0.12, 0.35), (2.7, 0.15, 0.50), (-1.6, 0.13, 0.42), (-2.3, 0.10, 0.25)):
            d = np.angle(np.exp(1j * (a - a0)))
            k = k + np.exp(-(d / wd) ** 2) * step(0.84 - L - 0.05, 0.84 - L + 0.05, y) * (1 + 0.5 * np.exp(-((y - 0.84 + L) / 0.07) ** 2)) * step(0.86, 0.80, y)
        r = 1 + 0.10 * k + 0.012 * np.cos(3 * a + 5 * y)
        return G * np.stack([r, 1 + 0 * r, r], -1) + np.stack([0 * r, 0.02 * np.cos(a - 1.2) * step(0.7, 0.85, y), 0 * r], -1)
    b.lathe([(0.205, 0.035), (0.205, 0.10), (0.20, 0.25), (0.20, 0.42), (0.20, 0.58), (0.20, 0.72), (0.198, 0.80), (0.185, 0.835), (0.165, 0.832), (0.14, 0.80), (0.0, 0.79)], w, 28, soft=False, crease=70, warp=drip)
    b.lathe([(0, 0), (0.16, 0), (0.20, 0.006), (0.30, 0.040), (0.318, 0.062), (0.310, 0.066), (0.285, 0.050), (0.20, 0.022), (0, 0.020)], br, 28)
    b.tube((0, 0.78, 0), (0.006, 0.885, 0), 0.007, paint("1a1410", 0.9), n=6)
    flame = lambda p: dict(col=mix(np.broadcast_to(rgb("ffb648"), p.p.shape), rgb("fff2cc"), step(0.99, 0.90, p.p[:, 1])), rough=np.full(len(p.p), 0.5), emis=np.full(len(p.p), 1.0))
    b.lathe([(0, 0.865), (0.018, 0.872), (0.030, 0.892), (0.031, 0.912), (0.022, 0.945), (0.010, 0.980), (0, 1.0)], flame, 14, soft=True)


def domino(b):
    """A domino of ebony and bone: six over five, the pips sunk, a brass pin in the middle; plain ebony behind."""
    W, H, T = 0.50, 1.0, 0.15
    bone, eb = paint("ece2cb", 0.32, 0.6, dirt=0.5), wood("ebony", 0.5, 0.3, 0.7, 0.2)
    pips = [(x, 0.25 + y) for x in (-0.13, 0.13) for y in (-0.14, 0.0, 0.14)] + [(x, -0.25 + y) for x in (-0.13, 0.13) for y in (-0.13, 0.13)] + [(0, -0.25)]
    P = np.array(pips)

    def face(p):
        r = bone(p)
        d = np.sqrt(((p.p[:, None, :2] - P[None]) ** 2).sum(-1)).min(1)
        k = step(0.044, 0.040, d) * (p.n[:, 2] > 0.5)
        bar = step(0.007, 0.004, np.abs(p.p[:, 1])) * step(0.205, 0.200, np.abs(p.p[:, 0])) * (p.n[:, 2] > 0.5)
        q = np.maximum(k, bar)
        r["col"] = mix(r["col"], np.float32([0.035, 0.03, 0.03]), q)
        r["z"] = r["z"] - 0.020 * step(0.046, 0.0, d) * k - 0.006 * bar
        return r
    with b.at(move(0, 0, T * 0.24)):
        b.plate(rect(W, H, 0.045, 3), T * 0.52, face, bevel=0.018)
    with b.at(move(0, 0, -T * 0.26)):
        b.plate(rect(W, H, 0.045, 3), T * 0.48, eb, bevel=0.018)
    with b.at(move(0, 0, T * 0.5), turn("x", 90)):
        b.lathe([(0, 0), (0.026, 0), (0.020, 0.012), (0, 0.016)], metal("d2a548", 0.22, 0.3), 12)


THINGS = {
    "SmithsAnvil": (anvil, 3072), "BaroqueKey": (big_key, 3072), "RoyalCrown": (crown, 3072), "WroughtGrille": (grille, 3072), "TraceryMedallion": (medallion, 3072),
    "RoseWindow": (rose_window, 3072), "IronArch": (iron_arch, 3072), "WovenTower": (woven_tower, 3072), "CraneLadle": (ladle, 2048), "FoundryFlask": (sand_mould, 3072),
    "ArmillarySphere": (armillary, 3072), "Candle": (candle, 1024), "Domino": (domino, 1024)}
