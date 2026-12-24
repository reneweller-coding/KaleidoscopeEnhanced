#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Statues: a dancer of the nineteen-twenties in bronze and ivory, a seated lion in limestone."""
import numpy as np

from bench import Field, curve, frame_to, move, rect, ring, size, turn, unit
from form import plinth
from stuff import bronze, cells, fbm, marble, metal, mix, noise, rgb, step, stone


# ---- the dancer -----------------------------------------------------------------------------------------------------
def ivory(p):
    """Old ivory: warm, with a fine grain, darker where fingers do not reach."""
    a, w = fbm(p.p * 3, 3), noise(np.stack([p.p[:, 0] * 60 + 2 * fbm(p.p * 5, 2), p.p[:, 1] * 4, p.p[:, 2] * 60], 1))
    c = mix(np.broadcast_to(rgb("ecd9b8"), p.p.shape), rgb("a87a4c"), np.clip(0.45 * step(0.60, 0.20, p.ao) + 0.08 * a + 0.05 * w, 0, 1))
    return dict(col=c, rough=0.34 + 0.05 * w, z=0.0003 * w)


def hand(b, mat, side, curl=0.35, spread=1.0):
    """A hand: wrist at the origin, fingers along +y, the palm towards +z; side = 1 has its thumb at -x."""
    f = Field((-0.075, -0.045, -0.060), (0.075, 0.205, 0.085), 125)
    f.limb((0, -0.05, 0), (0, 0.020, 0), 0.0205, 0.0215, 0, flat=((0, 0, 1), 0.78))
    f.ball((0, 0.052, 0.001), (0.0345, 0.044, 0.0135), 0.018)
    f.ball((-side * 0.021, 0.036, 0.007), (0.014, 0.026, 0.013), 0.012)
    for i, (x, L, r) in enumerate(((-0.0245, 0.074, 0.0079), (-0.0080, 0.083, 0.0082), (0.0085, 0.077, 0.0079), (0.0240, 0.060, 0.0069))):
        x, a = side * x, np.radians(side * (-7.5 + 5.0 * i) * spread)
        c = curl * (0.55 + 0.22 * i)                             # the little finger bends most
        P, d, o = [np.array([x, 0.083 - 0.10 * abs(x), 0.0])], 0.10, np.array([x, 0.083 - 0.10 * abs(x), 0.0])
        for k in (0.45, 0.31, 0.24):
            d += c
            o = o + L * k * np.array([np.sin(a), np.cos(a) * np.cos(d), np.sin(d)])
            P.append(o)
        f.chain(P, r * np.array([1.10, 1.0, 0.90, 0.72]), 0.0055)
    P = np.array([(-0.021, 0.022, 0.006), (-0.043, 0.050, 0.016), (-0.052, 0.076, 0.022), (-0.055, 0.097, 0.024)]) * (side, 1, 1)
    f.chain(P, [0.0125, 0.0105, 0.0090, 0.0068], 0.010)
    b.skin(f, mat, most=9000)


def head(b, mat, gold):
    """A face with closed eyes under a waved bob and a band with one stone.  The middle of the head is the origin, the
    face looks along +z; one is a head's height of about 0.23."""
    f = Field((-0.092, -0.190, -0.095), (0.092, 0.135, 0.128), 215)
    f.ball((0, 0.028, -0.010), (0.070, 0.084, 0.086))
    f.ball((0, -0.030, 0.026), (0.052, 0.066, 0.058), 0.030)
    f.ball((0, -0.084, 0.056), (0.019, 0.015, 0.016), 0.028)                                       # the chin
    for s in (-1, 1):
        f.ball((s * 0.034, -0.026, 0.056), (0.019, 0.017, 0.017), 0.022)                           # cheeks
        f.limb((s * 0.050, -0.035, 0.005), (s * 0.018, -0.082, 0.050), 0.016, 0.012, 0.024)        # the jaw's line
        f.ball((s * 0.0300, 0.0085, 0.089), (0.0190, 0.0105, 0.0125), 0.011, cut=True)             # the hollows of the eyes
        f.chain([(s * 0.010, 0.0250, 0.0795), (s * 0.030, 0.0290, 0.0755), (s * 0.050, 0.0215, 0.0580)], [0.0045, 0.0050, 0.0040], 0.010)        # brows
        f.ball((s * 0.0295, 0.0065, 0.0690), (0.0155, 0.0098, 0.0110), 0.0025)                     # the lids
        f.chain([(s * 0.0145, 0.0030, 0.0785), (s * 0.0225, -0.0010, 0.0800), (s * 0.0305, -0.0018, 0.0785), (s * 0.0440, 0.0040, 0.0665)], 0.0016, 0.0010)                      # and their lashes
    f.chain([(0, 0.022, 0.0795), (0, 0.004, 0.0880), (0, -0.0140, 0.0985), (0, -0.0205, 0.1005)], [0.0062, 0.0056, 0.0070, 0.0078], 0.0095)      # the nose
    for s in (-1, 1):
        f.ball((s * 0.0085, -0.0235, 0.0900), (0.0056, 0.0050, 0.0070), 0.0045)
        f.ball((s * 0.0050, -0.0295, 0.0935), (0.0024, 0.0022, 0.0034), 0.0012, cut=True)
    f.chain([(-0.0215, -0.0510, 0.0735), (-0.0090, -0.0468, 0.0835), (0, -0.0482, 0.0855), (0.0090, -0.0468, 0.0835), (0.0215, -0.0510, 0.0735)], [0.0016, 0.0043, 0.0040, 0.0043, 0.0016], 0.0030)
    f.chain([(-0.0165, -0.0545, 0.0755), (0, -0.0578, 0.0840), (0.0165, -0.0545, 0.0755)], [0.0025, 0.0054, 0.0025], 0.0030)
    f.chain([(-0.0225, -0.0522, 0.0760), (-0.0095, -0.0518, 0.0875), (0, -0.0526, 0.0895), (0.0095, -0.0518, 0.0875), (0.0225, -0.0522, 0.0760)], 0.0010, 0.0014, cut=True)
    f.limb((0, -0.045, -0.010), (0, -0.105, -0.018), 0.0395, 0.0385, 0.022)                         # the neck

    def face(p):
        r = mat(p)
        x, y, z = p.q.T
        lips = step(1.0, 0.75, np.hypot(x / 0.0225, (y + 0.0525) / 0.0105)) * step(0.070, 0.074, z)
        r["col"] = mix(r["col"], rgb("8c2f26"), 0.75 * lips)
        lash = step(0.0028, 0.0010, np.abs(y + 0.0018 - 0.0058 * (np.clip(np.abs(x) - 0.0285, -0.02, 0.02) / 0.016) ** 2)) * step(0.017, 0.015, np.abs(np.abs(x) - 0.0295)) * (z > 0.05)
        brow = step(0.0024, 0.0010, np.abs(y - 0.0285 + 0.0085 * ((np.abs(x) - 0.028) / 0.022) ** 2)) * step(0.024, 0.021, np.abs(np.abs(x) - 0.030)) * (z > 0.03)
        r["col"] = mix(r["col"], rgb("3a2418"), np.clip(0.85 * lash + 0.6 * brow, 0, 1))
        r["col"] = mix(r["col"], rgb("c98a72"), 0.30 * step(0.020, 0.004, np.hypot(np.abs(x) - 0.038, y + 0.024)) * (z > 0.03))
        return r
    b.skin(f, face, most=60000)
    h = Field((-0.108, -0.105, -0.125), (0.108, 0.140, 0.105), 170)
    h.ball((0, 0.038, -0.012), (0.0830, 0.0950, 0.1030))
    h.ball((0, -0.020, -0.050), (0.074, 0.062, 0.060), 0.030)
    for s in (-1, 1):
        h.chain([(s * 0.068, 0.030, 0.012), (s * 0.074, -0.010, 0.014), (s * 0.068, -0.045, 0.024), (s * 0.055, -0.056, 0.044)], [0.026, 0.023, 0.018, 0.0085], 0.022)
    h.ball((0, -0.022, 0.092), (0.0555, 0.0790, 0.062), 0.012, cut=True)
    h.box((0, -0.150, 0), (0.3, 0.13, 0.3), 0.01, 0.012, cut=True)
    h.rough(0.0034, 1, fn=lambda q: np.sin((q[:, 1] * 175 + 2.2 * np.sin(np.arctan2(q[:, 0], q[:, 2]) * 3.0))))       # finger waves
    b.skin(h, bronze("5c3a20", "3a6a5a", 0.25, 0.35, 0.30, "b98242"), most=34000)
    q = np.linspace(0, 2 * np.pi, 73)[:-1]
    P = np.stack([0.0850 * np.sin(q), 0.058 + 0.012 * np.cos(q), -0.012 + 0.1045 * np.cos(q)], 1)
    b.sweep(P, rect(0.0045, 0.0165, 0.0015), gold, closed=True, up=np.broadcast_to((0, 1.0, 0), P.shape) * (1, 1, 1))
    b.ball((0, 0.071, 0.0955), (0.0085, 0.0115, 0.0050), lambda p: dict(col=np.broadcast_to(rgb("0e6a5a"), p.p.shape), rough=np.full(len(p.p), 0.06)), 18)
    for s in (-1, 1):                                            # drops at the ears
        b.ball((s * 0.0735, -0.074, 0.018), (0.0048, 0.0085, 0.0048), gold, 12)


def dancer(b):
    """A dancer of the nineteen-twenties on the ball of one foot, the other leg drawn up behind her, a scarf from hand to
    hand; dress, scarf and shoes of bronze, the skin of ivory.  Two arms, two legs."""
    dress = bronze("6a4726", "3b7466", 0.45, 0.45, 0.30, "c8924a")
    gold = metal("d8aa4c", 0.22, 0.2, "3a240c", 0.6, 0.3)
    V = lambda *q: np.array(q, float)
    pel, wai, che, neck = V(0.010, 0.985, 0.0), V(0.004, 1.105, 0.018), V(-0.004, 1.255, 0.012), V(-0.002, 1.408, -0.022)
    # the standing leg (hers left, +x), the free leg behind
    legs = [(V(0.078, 0.940, 0.0), V(0.060, 0.525, 0.030), V(0.036, 0.135, -0.020), V(0.034, 0.030, 0.068)),
            (V(-0.082, 0.940, -0.010), V(-0.130, 0.560, 0.105), V(-0.115, 0.500, -0.290), V(-0.105, 0.470, -0.420))]
    f = Field((-0.69, 0.0, -0.47), (0.40, 1.86, 0.22), 370)
    f.ball(pel, (0.142, 0.115, 0.098)), f.ball(pel + (0, -0.050, -0.030), (0.132, 0.090, 0.085), 0.05)
    f.limb(pel + (0, 0.05, 0), wai, 0.100, 0.090, 0.06, flat=((0, 0, 1), 0.80))
    f.limb(wai, che, 0.088, 0.112, 0.05, flat=((0, 0, 1), 0.78))
    f.ball(che + (0, 0.020, -0.005), (0.128, 0.120, 0.088), 0.05)
    for s in (-1, 1):
        f.ball(che + (s * 0.052, 0.008, 0.066), (0.050, 0.052, 0.038), 0.035)
        f.limb(neck + (s * 0.020, -0.020, 0.0), V(s * 0.150, 1.372, -0.016), 0.038, 0.040, 0.045)
    f.limb(neck + (0, -0.05, 0.004), neck + (0.004, 0.118, 0.024), 0.050, 0.0415, 0.030)
    for h, k, a, t in legs:
        f.limb(h, k, 0.082, 0.052, 0.05)
        f.limb(k, k + (a - k) * 0.30, 0.050, 0.054, 0.02), f.limb(k + (a - k) * 0.30, a, 0.054, 0.0300, 0.02)
        d = unit(a - k)
        back = unit(np.cross(np.cross(d, t - a), d)) * -1.0
        f.ball(k + (a - k) * 0.27 + back * 0.014, 0.047, 0.03)   # the calf
    L, K, A, T = (np.array(q) for q in zip(*legs))
    for a, t in zip(A, T):                                       # the feet, pointed
        d = unit(t - a)
        f.limb(a - d * 0.010 + (0, -0.012, 0) * np.array(1.0), a + d * 0.045, 0.031, 0.030, 0.02)
        f.limb(a + d * 0.030, t, 0.029, 0.023, 0.02)
        f.ball(t + d * 0.018, (0.030, 0.019, 0.034) if t[1] < 0.1 else (0.028, 0.022, 0.036), 0.02)
    shoe = lambda q: np.minimum(*(np.maximum(((q - a) @ unit(a - k)) * -1.0 + 0.004, np.linalg.norm(q - a - np.clip(((q - a) @ (t - a)) / ((t - a) @ (t - a)), 0, 1.4)[:, None] * (t - a), axis=1) - 0.06) for _, k, a, t in legs))

    def skin(p):
        r, g = ivory(p), dress(p)
        x, y, z = p.p.T
        neckline = 1.330 - 0.055 * np.exp(-(x / 0.075) ** 2) * (z > 0) - 0.13 * step(0.0, -0.03, z)
        strap = step(0.018, 0.015, np.abs(np.abs(x) - 0.082 + 0.10 * (y - 1.33))) * (y > 1.25)
        side = step(0.150, 0.146, np.abs(x) * (y > 1.20) + 0.55 * np.clip(y - 1.27, 0, 1))                     # the armholes
        m = np.maximum(step(0.002, -0.002, y - neckline) * step(0.60, 0.66, y) * side, strap * (y < 1.42))
        foot = (shoe(p.p.astype(float)) < 0).astype(np.float32)
        m = np.maximum(m, foot)
        for k_ in ("col",):
            r[k_] = mix(r[k_], g[k_], m)
        r["rough"] = r["rough"] * (1 - m) + g["rough"] * m
        r["metal"] = g["metal"] * m
        hem = np.exp(-((y - neckline) / 0.006) ** 2) * side
        r["z"] = r["z"] * (1 - m) + (g["z"] + 0.004) * m + 0.003 * hem
        return r
    # the arms: hers left lifted over the head, hers right held out
    arms = [(1, V(0.158, 1.372, -0.016), V(0.330, 1.560, 0.050), V(0.270, 1.800, 0.030), unit(V(-0.55, 0.80, -0.10)), V(-0.3, -0.5, 1.0)),
            (-1, V(-0.158, 1.372, -0.016), V(-0.395, 1.290, 0.055), V(-0.625, 1.385, 0.110), unit(V(-0.95, 0.12, 0.10)), V(0.1, 0.9, 0.5))]
    for s, S, E, W, d, palm in arms:
        f.ball(S + (-s * 0.006, 0.0, 0.0), 0.0475, 0.035), f.limb(S, E, 0.0415, 0.0310, 0.030)
        f.limb(E, E + (W - E) * 0.28, 0.0315, 0.0335, 0.012), f.limb(E + (W - E) * 0.28, W, 0.0335, 0.0205, 0.012)
        z = unit(palm - d * (palm @ d))
        M = np.eye(4)
        M[:3, :3] = np.stack([np.cross(d, z), d, z], 1)
        M[:3, 3] = W + d * 0.012
        with b.at(M):
            hand(b, ivory, s if s > 0 else -1, 0.30, 1.1)
        u = unit(E - W)
        for o in (0.030, 0.046):                                 # bangles
            q = np.linspace(0, 2 * np.pi, 41)[:-1]
            e1 = unit(np.cross(u, (0.2, 0.3, 0.9)))
            e2 = np.cross(u, e1)
            b.pipe(W + u * o + 0.0262 * (np.cos(q)[:, None] * e1 + np.sin(q)[:, None] * e2), 0.0042, gold, 8, closed=True)
    b.skin(f, skin, most=90000)
    # the skirt: from the hips, flying out behind over the lifted leg
    n, m = 241, 46
    a, t = np.linspace(0, 2 * np.pi, n), np.linspace(0, 1, m)
    ca, sa = np.cos(a), np.sin(a)                                # a = 0 to the front
    rear = 0.5 - 0.5 * ca
    out = (0.060 + 0.255 * rear ** 1.3 + 0.060 * np.abs(sa))[None] * (t[:, None] ** 1.35) * 1.15
    rx, rz = 0.137 + 0.012 * np.sin(np.pi * t), 0.100 + 0.010 * np.sin(np.pi * t)
    fold = (0.030 * np.cos(11 * a + 0.7) + 0.016 * np.cos(19 * a + 2.0) + 0.012 * np.cos(5 * a))[None] * t[:, None] ** 1.5
    r = out + fold
    drop = (0.400 - 0.120 * rear ** 1.5 + 0.022 * np.cos(11 * a + 1.6) - 0.03 * np.cos(2 * a + 0.8))[None] * t[:, None] ** 0.92
    fw = 0.055 * np.exp(-((a[None] - 2 * np.pi * (a[None] > np.pi) + 0.35) / 0.55) ** 2) * np.sin(np.pi * np.clip(t, 0, 1))[:, None]      # the lifted thigh under the cloth
    G = np.stack([(rx[:, None] + r) * sa[None] + 0.008, 1.035 - drop, (rz[:, None] + r + fw) * ca[None] - 0.004 - 0.05 * rear[None] * t[:, None]], -1)
    b.sheet(G, 0.0045, dress)
    q = np.linspace(0, 2 * np.pi, 73)[:-1]                       # the sash, its bow at one side
    P = np.stack([0.010 + 0.1440 * np.sin(q), 1.038 + 0.008 * np.sin(q), -0.002 + 0.1055 * np.cos(q)], 1)
    b.sweep(P, rect(0.010, 0.036, 0.004), gold, closed=True, up=np.broadcast_to((0, 1.0, 0), P.shape))
    for k, (x1, y1) in enumerate(((0.255, 1.075), (0.235, 0.985))):
        P = curve([(0.150, 1.040, 0.030), (0.5 * (0.15 + x1), y1 + 0.012, 0.055), (x1, y1, 0.050)], 12)
        w = np.interp(np.linspace(0, 1, 12), [0, 0.6, 1], [0.012, 0.040, 0.030])
        b.sheet(P[:, None] + np.linspace(-1, 1, 5)[None, :, None] * w[:, None, None] * np.array([0.2, 0.9, 0.3]), 0.004, gold)
    P = curve([(0.150, 1.035, 0.030), (0.185, 0.90, 0.060), (0.180, 0.76, 0.045), (0.215, 0.62, 0.075)], 26)
    b.sheet(P[:, None] + np.linspace(-1, 1, 4)[None, :, None] * 0.015 * np.array([0.4, 0.1, 0.9]), 0.003, gold)
    # the head, turned up towards the raised hand
    with b.at(move(0.004, 1.560, 0.010), turn("y", 24), turn("x", -11), turn("z", -7)):
        head(b, ivory, gold)
    # a string of pearls
    q = np.linspace(0, 2 * np.pi, 200)[:-1]
    P = np.stack([0.080 * np.sin(q), 1.400 - 0.052 * (0.5 + 0.5 * np.cos(q)) ** 1.6 * 1.2 + 0.010 * np.abs(np.sin(q)), -0.022 + 0.085 * np.cos(q)], 1)
    for _ in range(12):
        P = P - 0.7 * f.sample(P)[:, None] * f.slope(P)          # laid on the skin
    for c, o in zip(curve(P, 53, True)[:-1], f.slope(curve(P, 53, True)[:-1])):
        b.ball(c + o * 0.003, 0.0060, lambda p: dict(col=np.broadcast_to(rgb("f2ece2"), p.p.shape), rough=np.full(len(p.p), 0.16)), 8)
    # the scarf
    P = curve([(-1.02, 0.985, -0.060), (-0.920, 1.180, 0.060), (-0.800, 1.360, 0.105), (-0.690, 1.420, 0.130), (-0.560, 1.470, 0.010), (-0.330, 1.700, -0.190), (-0.050, 1.930, -0.170),
               (0.130, 1.960, -0.020), (0.215, 1.880, 0.030), (0.350, 1.870, 0.000), (0.520, 1.700, -0.100), (0.600, 1.450, -0.060), (0.720, 1.240, -0.140), (0.790, 1.000, -0.080)], 190)
    s = np.linspace(0, 1, 190)
    d = unit(np.gradient(P, axis=0))
    wd = 0.092 * np.minimum(1, 0.16 + np.minimum(np.abs(s - 0.305), np.abs(s - 0.645)) / 0.085) * np.interp(s, [0, 0.02, 0.98, 1], [0.95, 1, 1, 0.95])
    e = unit(np.cross(d, unit(np.stack([0.5 * np.sin(4 * s), np.cos(3 * s), 0.9 + 0 * s], 1))))
    e = unit(np.cross(e, d) * 0.85 + 0.45 * e)
    nn = np.cross(d, e)
    v = np.linspace(-1, 1, 17)
    rip = 0.014 * np.sin(v[None] * 7.0 + 18 * s[:, None]) * (wd / 0.092)[:, None] + 0.010 * np.sin(v[None] * 3 - 31 * s[:, None])
    G = P[:, None] + e[:, None] * (v[None] * wd[:, None])[..., None] + nn[:, None] * rip[..., None]
    b.sheet(G, 0.004, dress)
    for k in (0, -1):                                            # its fringe
        for j in range(17):
            o = G[k, j]
            b.pipe([o, o + (0.006 * np.sin(j * 2.0), -0.035, 0.004), o + (0.010 * np.sin(j * 1.3), -0.075, 0.0)], [0.0032, 0.0028, 0.0016], gold, 5)
    # what she stands on
    b.lathe([(0, -0.155), (0.175, -0.155), (0.185, -0.145), (0.185, -0.100), (0.150, -0.088), (0.150, -0.040), (0.140, -0.030), (0.105, -0.022), (0.100, -0.002), (0, 0.004)], marble("1d2a26", "8fae9c", 0.25, 0.14, 1.0), 8, crease=20,
            warp=lambda G: G + (0.030, 0, 0.055))
    b.box((0.030, -0.190, 0.055), (0.46, 0.070, 0.46), marble("151617", "6a6d72", 0.3, 0.14, 0.8), 0.008, "x")


# ---- the lion -------------------------------------------------------------------------------------------------------
def lion(b):
    """A seated lion of limestone, as it guards a flight of steps: two forelegs, two haunches, a curled mane, the tail
    laid round its side."""
    f = Field((-0.56, -0.02, -0.80), (0.56, 1.50, 0.62), 190)
    f.ball((0, 0.340, -0.380), (0.245, 0.310, 0.290))
    f.limb((0, 0.440, -0.330), (0, 0.840, 0.020), 0.222, 0.225, 0.14)
    f.chain([(0, 0.560, -0.600), (0, 0.760, -0.400), (0, 0.960, -0.180)], [0.030, 0.036, 0.040], 0.10)      # the spine
    f.ball((0, 0.820, 0.085), (0.250, 0.320, 0.225), 0.12)
    for s in (-1, 1):
        # foreleg
        f.ball((s * 0.170, 0.800, 0.110), (0.125, 0.190, 0.150), 0.09)
        f.chain([(s * 0.178, 0.660, 0.160), (s * 0.178, 0.450, 0.195), (s * 0.172, 0.180, 0.235), (s * 0.172, 0.095, 0.270)], [0.112, 0.084, 0.066, 0.072], 0.05)
        f.ball((s * 0.174, 0.450, 0.140), (0.055, 0.080, 0.060), 0.05)
        f.limb((s * 0.120, 0.990, -0.080), (s * 0.205, 0.720, 0.060), 0.060, 0.085, 0.08)          # the shoulder blade
        f.ball((s * 0.174, 0.062, 0.335), (0.094, 0.064, 0.125), 0.04)
        # haunch
        f.ball((s * 0.275, 0.310, -0.200), (0.128, 0.255, 0.270), 0.08, turn("x", 20)[:3, :3])
        f.chain([(s * 0.310, 0.090, -0.300), (s * 0.315, 0.062, -0.060), (s * 0.315, 0.062, 0.080)], [0.075, 0.066, 0.066], 0.05)
        f.ball((s * 0.318, 0.060, 0.125), (0.092, 0.062, 0.115), 0.04)
        for x0, z0 in ((0.174, 0.435), (0.318, 0.220)):          # four toes a paw
            for i in range(4):
                x = s * x0 + (i - 1.5) * 0.045
                z = z0 - 0.016 * abs(i - 1.5) ** 1.5
                f.limb((x, 0.066, z - 0.075), (x, 0.040, z), 0.031, 0.029, 0.010)
                f.limb((x, 0.034, z + 0.022), (x, 0.012, z + 0.040), 0.0095, 0.004, 0.005)
    f.chain(curve([(0.02, 0.120, -0.660), (0.260, 0.070, -0.665), (0.420, 0.062, -0.500), (0.462, 0.058, -0.250), (0.470, 0.058, -0.020)], 24), np.linspace(0.052, 0.036, 24), 0.03)
    f.ball((0.470, 0.066, 0.075), (0.062, 0.062, 0.110), 0.03)
    for i in range(5):
        a = np.radians(-50 + 25 * i)
        f.limb((0.470 + 0.02 * np.sin(a), 0.070 + 0.02 * np.cos(a), 0.080), (0.470 + 0.052 * np.sin(a), 0.060 + 0.045 * np.cos(a), 0.200 - 0.02 * abs(i - 2)), 0.026, 0.008, 0.012)
    st = stone("d6c9ab", "9a8a6a", 0.55, 0.010, 0, 0.30, "77804e", 0.88, 0.32)

    def lime(p):
        r = st(p)
        run = noise(np.stack([p.p[:, 0] * 22, p.p[:, 1] * 1.6, p.p[:, 2] * 22], 1))
        r["col"] = r["col"] * (1 - 0.20 * step(0.1, 0.8, run) * step(0.6, 0.2, np.abs(p.n[:, 1])) - 0.35 * step(0.55, 0.2, p.ao))[:, None]
        li = step(0.30, 0.18, cells(p.p * 13 + 0.4 * fbm(p.p * 30, 2)[:, None])[0]) * step(0.2, 0.6, fbm(p.p * 2.6 + 3, 3))
        r["col"] = mix(r["col"], rgb("c9b56a"), 0.55 * li)
        return r
    b.skin(f, lime, most=80000)
    # head and mane, finer
    H = np.array([0, 1.165, 0.200])
    h = Field((-0.47, 0.56, -0.40), (0.47, 1.50, 0.56), 235)
    C, A = np.array([0, 1.070, 0.050]), np.array([0.250, 0.322, 0.235])
    h.ball(C, A)
    h.ball((0, 0.850, 0.170), (0.190, 0.200, 0.150), 0.08)
    h.ball((0, 1.000, 0.205), (0.150, 0.130, 0.120), 0.06)
    h.ball(H + (0, 0.020, 0.0), (0.150, 0.158, 0.165), 0.03)
    g = np.random.default_rng(6)
    n = 250                                                      # the mane: locks like shingles, away from the face, then down
    i = np.arange(n) + 0.5
    ph, yy = i * np.pi * (3 - np.sqrt(5)), 1 - 2 * i / n
    S = np.stack([np.sqrt(1 - yy * yy) * np.cos(ph), yy, np.sqrt(1 - yy * yy) * np.sin(ph)], 1)
    S = S[np.argsort(S[:, 1])]                                   # the upper ones lie on the lower
    for v in S:
        o = C + v * A
        if (v[2] > 0.72 and v[1] > -0.35) or o[1] < 0.80 or (v[2] > 0.70 and v[1] < -0.60):
            continue
        nn = unit(v / A)
        away, down = np.array([0, 0.25, -1.0]), np.array([0, -1.0, 0])
        away, down = away - nn * (away @ nn), down - nn * (down @ nn)
        w = step(0.05, 0.75, v[2] + 0.35 * v[1])
        t = unit(unit(away) * w + unit(down + 1e-6) * (1.15 - w))
        u = np.cross(nn, t) * g.choice([-1, 1])
        l = g.uniform(0.125, 0.170)
        P = [o - nn * 0.006, o + t * l * 0.35 + nn * 0.010 + u * 0.010, o + t * l * 0.72 - nn * 0.002 - u * 0.012, o + t * l - nn * 0.012 + u * 0.016]
        h.chain(curve(P, 7), 0.037 * np.array([0.80, 1.0, 1.0, 0.88, 0.68, 0.44, 0.18]), 0.007)
    for r_ in range(5):                                          # and down the breast
        n = 6 - (r_ > 2) - (r_ > 3)
        for i in range(n):
            x = (i - (n - 1) / 2) * 0.054 + g.uniform(-0.008, 0.008)
            o = np.array([x, 0.965 - 0.062 * r_, 0.318 - 0.012 * r_ - 1.6 * x * x])
            P = curve([o, o + (0.010, -0.050, 0.016), o + (-0.012, -0.100, 0.002), o + (0.010, -0.135, -0.022)], 7)
            h.chain(P, 0.034 * np.array([0.8, 1.0, 1.0, 0.86, 0.66, 0.42, 0.15]), 0.008)
    # the collar: locks that hang from the mane over neck and shoulders, each laid on the body
    for r_ in range(5):
        for k in range(34):
            a = np.radians((k + 0.5 * (r_ % 2)) * 360 / 34 + g.uniform(-2, 2))
            back = 0.5 - 0.5 * np.cos(a)                         # 0 in front, 1 behind
            if back < 0.10 or r_ > 4 - 1.8 * back:
                continue
            d, y = np.array([np.sin(a), 0, np.cos(a)]), 0.985 - 0.062 * r_ + 0.020 * back
            P = np.array([[0, y - q, 0.060] + d * 0.30 for q in (0.0, 0.045, 0.095, 0.140)])
            for _ in range(10):
                P = P - 0.8 * f.sample(P)[:, None] * f.slope(P)
            P = P + f.slope(P) * np.array([0.016, 0.022, 0.012, -0.004])[:, None] + np.outer([0, 0.010, -0.010, 0.012], np.cross(d, [0, 1.0, 0])) * g.choice([-1, 1])
            h.chain(curve(P, 7), 0.036 * np.array([0.8, 1.0, 1.0, 0.88, 0.68, 0.44, 0.18]), 0.008)
    # the face, on top of the locks
    h.ball(H + (0, 0.030, 0.060), (0.128, 0.128, 0.130), 0.02)
    h.limb(H + (0, 0.045, 0.150), H + (0, -0.020, 0.235), 0.044, 0.040, 0.040, flat=((0, 0, 1), 0.85))      # the bridge of the nose
    h.ball(H + (0, -0.050, 0.190), (0.078, 0.058, 0.070), 0.030)
    h.limb(H + (0, -0.120, 0.120), (0, 0.915, 0.235), 0.070, 0.110, 0.05)                           # the throat, left full for strength
    for s in (-1, 1):
        h.ball(H + (s * 0.041, -0.050, 0.225), (0.048, 0.041, 0.042), 0.012)                       # the whisker pads
        h.ball(H + (s * 0.088, -0.020, 0.115), (0.050, 0.060, 0.055), 0.030)
        h.ball(H + (s * 0.064, 0.036, 0.176), (0.026, 0.018, 0.022), 0.014, cut=True)
        h.chain([H + (s * 0.026, 0.056, 0.182), H + (s * 0.062, 0.070, 0.166), H + (s * 0.100, 0.050, 0.128)], [0.013, 0.017, 0.012], 0.014)
        h.ball(H + (s * 0.062, 0.034, 0.1555), 0.0245, 0.002)
        h.chain([H + (s * 0.040, 0.028, 0.178), H + (s * 0.062, 0.052, 0.176), H + (s * 0.085, 0.036, 0.160)], 0.0060, 0.003)       # the lids
        h.chain([H + (s * 0.040, 0.026, 0.178), H + (s * 0.062, 0.016, 0.176), H + (s * 0.085, 0.034, 0.160)], 0.0050, 0.003)
        h.ball(H + (s * 0.060, 0.034, 0.1815), 0.0052, 0.001, cut=True)
        M = np.array([[1, 0, 0], [0, 1, 0], [0, 0, 1.0]]) @ turn("z", -s * 32)[:3, :3]
        h.ball(H + (s * 0.135, 0.145, 0.060), (0.046, 0.060, 0.024), 0.014, M)                     # the ears
        h.ball(H + (s * 0.137, 0.146, 0.086), (0.029, 0.041, 0.020), 0.008, M, cut=True)
        h.ball(H + (s * 0.014, -0.022, 0.262), (0.0075, 0.0055, 0.012), 0.004, cut=True)
        h.chain([H + (0, -0.072, 0.272), H + (s * 0.035, -0.092, 0.258), H + (s * 0.070, -0.084, 0.215), H + (s * 0.088, -0.066, 0.170)], 0.0055, 0.006, cut=True)     # the mouth
        for i in range(3):
            for j in range(3):
                h.ball(H + (s * (0.030 + 0.015 * j), -0.040 - 0.012 * i, 0.262 - 0.007 * j), 0.0028, 0.002, cut=True)
    h.ball(H + (0, -0.014, 0.246), (0.030, 0.019, 0.020), 0.008)
    h.limb(H + (0, -0.030, 0.272), H + (0, -0.074, 0.272), 0.0042, 0.0042, 0.005, cut=True)
    h.ball(H + (0, -0.112, 0.195), (0.046, 0.034, 0.048), 0.020)                                    # the chin and its beard
    for i in range(5):
        x = (i - 2) * 0.020
        P = curve([H + (x, -0.122, 0.196 - 8 * x * x), H + (x * 1.1, -0.150, 0.192 - 8 * x * x), H + (x * 0.9, -0.180 + 6 * x * x, 0.160)], 6)
        h.chain(P, [0.017, 0.018, 0.016, 0.012, 0.007, 0.003], 0.006)
    b.skin(h, lime, most=170000)
    b.box((0, -0.055, -0.090), (1.18, 0.130, 1.42), lime, 0.018, "x")
    b.box((0, -0.150, -0.090), (1.30, 0.080, 1.54), lime, 0.018, "x")


THINGS = {"ScarfDancer": (dancer, 3072), "SeatedLion": (lion, 3072)}
