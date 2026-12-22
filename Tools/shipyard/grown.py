#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Ships nobody built: two craft of another kind of life, grown and not put together.

leviathan is a long swimmer: overlapping plates down its back, two pairs of veined wings, a crown of petals round an open
throat, arms trailing astern.  nautilus is a coiled shell with chambers, its arms spread before the mouth.

Their pictures are their own (pictures(), in place of a hull's plates and decks): plate the shell's scales, deck the
rows of pores that shine, accent the wings' skin, dark the flesh, name the shell's flames, glow and light what they
shine with.  A scene's vertex stage may let them swim: +Z is forward, the wings lie along X.
"""
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

from core import move, turn
import atlas


def tri(x):
    """A triangle wave 0..1..0 of period 2."""
    return 1 - np.abs(x % 2 - 1)


def patch(c, P, reg, ru, rv, flip=False, u=None, v=None):
    """A surface from a grid of points (rows, columns, 3), its normals from the grid itself.  The picture of the region
    runs over it and back again, ru times along the rows and rv times along the columns, so it has no seam."""
    m, n = P.shape[0] - 1, P.shape[1] - 1
    du, dv = np.gradient(P, axis=1), np.gradient(P, axis=0)
    if np.linalg.norm(P[:, 0] - P[:, -1], axis=1).max() < 1e-6:       # closed round: the same normal on both sides
        du[:, 0] = du[:, -1] = 0.5 * (P[:, 1] - P[:, -2])
    N = np.cross(du, dv)
    N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-9)
    x, y, w, h = c.window(reg)
    x, y, w, h = x + 6, y + 6, w - 12, h - 12
    u = np.linspace(0, 1, n + 1) if u is None else u
    v = np.linspace(0, 1, m + 1) if v is None else v
    U, V = np.meshgrid(tri(u * ru), tri(v * rv))
    T = np.stack([x + U * w, y + V * h], -1)
    if flip:
        P, T, N = P[:, ::-1], T[:, ::-1], -N[:, ::-1]
    c.grid(P, T, N)


def smooth(p, n):
    """A line through a few points, as n points of a soft curve."""
    p = np.asarray(p, float)
    t = np.linspace(0, 1, len(p))
    s = np.linspace(0, 1, n)
    q = np.stack([np.interp(s, t, p[:, i]) for i in range(p.shape[1])], 1)
    return ndimage.gaussian_filter1d(q, n / (len(p) * 2.2), axis=0, mode="nearest")


def limb(c, line, r, reg="dark", n=10, ru=2, rv=4, knob=0.0):
    """A tapering limb along a line of points; r its radius at each; knob: how much it is ringed."""
    line = np.asarray(line, float)
    d = np.gradient(line, axis=0)
    d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    s = np.cross(np.array([0.31, 0.93, 0.21]), d[0])
    F = []
    for q in d:                                              # carried along, so it does not twist
        s = s - q * (s @ q)
        s /= np.linalg.norm(s)
        F.append((s, np.cross(q, s)))
    a = np.linspace(0, 2 * np.pi, n + 1)
    k = np.asarray(r) * (1 + knob * np.sin(np.arange(len(line)) * np.pi / 2))
    P = np.stack([p + (np.cos(a)[:, None] * e + np.sin(a)[:, None] * f) * q for p, (e, f), q in zip(line, F, k)])
    patch(c, P, reg, ru, rv)
    return F


def leviathan(c):
    """The long swimmer: some thirteen hundred metres from the petals of its throat to the tips of its arms."""
    g = c.rng
    n = 72
    a = np.linspace(0, 2 * np.pi, n + 1)
    zs = np.array([-430, -380, -250, -80, 90, 230, 330, 390])
    ws = np.array([10, 34, 82, 128, 138, 112, 78, 62]) * g.uniform(0.92, 1.08)
    hs = np.array([8, 28, 62, 92, 100, 88, 66, 56]) * g.uniform(0.92, 1.08)
    from scipy.interpolate import PchipInterpolator
    fw, fh = PchipInterpolator(zs, ws), PchipInterpolator(zs, hs)
    bend = lambda z: 26 * np.sin(z / 260.0) - 10             # its back is a little arched

    def ring(z, k, lift=0.0):
        ridge = 1 + 0.05 * np.abs(np.cos(2.5 * a)) ** 6 + 0.10 * np.exp(-((a - np.pi / 2 + np.pi) % (2 * np.pi) - np.pi) ** 2 / 0.02)
        return np.stack([np.cos(a) * fw(z) * k * ridge, np.sin(a) * fh(z) * k * ridge + bend(z) + lift, z + 0 * a], 1)
    m = 26                                                    # plates like a lobster's, each over the one astern of it
    e = np.linspace(385, -425, m + 1)
    for i in range(m):
        z0, z1 = e[i], e[i + 1]
        t = np.linspace(0, 1, 6)
        rows = []
        for f in t:
            z = z0 + (z1 - z0) * 1.30 * f
            k = 0.97 + 0.085 * f ** 1.6
            q = ring(np.clip(z, -429, 389), k)
            q[:, 2] = z - 9 * f * np.abs(np.cos(2.5 * a)) ** 0.8 * np.sign(1)      # a scalloped hem
            rows.append(q)
        rows.append(ring(np.clip(z1 - 0.1 * (z0 - z1), -429, 389), 0.965))
        patch(c, np.array(rows)[::-1], "plate", 6, 0.34, v=np.linspace(0, 1, 7) + g.uniform(0, 1))
        if i % 2 == 0 and 2 < i < m - 3:                      # a row of lit pores under each second hem
            for s in np.linspace(0.12, 2 * np.pi - 0.12, 30):
                j = int(s / (2 * np.pi) * n)
                p = ring(z0 - 2, 1.0)[j]
                q = np.array([p[0], p[1] - bend(z0), 0])
                c.lamp(p + q / np.linalg.norm(q) * 1.0, g.uniform(2.0, 5.5), "blue" if g.random() < 0.7 else "green")
    # the throat: petals round it, a glow far down
    b = np.linspace(0, 1, 9)
    for ringno, (count, L, open_) in enumerate(((7, 190, 0.62), (7, 140, 0.30))):
        for i in range(count):
            w0 = 2 * np.pi * (i + 0.5 * ringno) / count + 0.2
            v = np.linspace(-1, 1, 9)
            rows = []
            for f in b:
                half = (0.52 * np.sin(np.pi * min(0.18 + 0.82 * f, 1.0)) ** 0.7 + 0.02) * (2 * np.pi / count) * 0.95
                r = 60 * (1 - 0.10 * ringno) + open_ * L * f ** 1.5
                ang = w0 + v * half * (62.0 / r) ** 0.35
                cup = 1 - 0.10 * v * v
                rows.append(np.stack([np.cos(ang) * r * cup, np.sin(ang) * r * 0.9 * cup + bend(385), 372 + L * f - 16 * v * v * f], 1))
            P = np.array(rows)
            patch(c, P, "accent", 1, 1.0), patch(c, P * (0.985, 0.985, 1.0) - (0, -0.015 * bend(385), 3.0), "dark", 1, 1.0, flip=True)
            c.lamp(P[-1, 4] + (0, 0, 2), 7.0, "blue")
    with c.at(move(0, bend(385), 0)):
        c.lathe([(300, 6), (330, 34), (365, 52), (392, 58)][::-1], 48, "dark", smooth=True)
        c.ball((0, 0, 318), 26, "glow", 24)
    # the wings: two pairs, their skin stretched between fingers
    for s in (-1, 1):
        for zc, chord, span, dih in ((130, 250, 430, 0.16), (-190, 170, 270, 0.05)):
            u, v = np.linspace(0, 1, 23), np.linspace(0, 1, 13)
            U, V = np.meshgrid(u, v)
            lead = zc + 0.5 * chord - 0.60 * chord * U ** 1.7
            trail = zc - 0.5 * chord - 0.95 * chord * U ** 1.4 + 0.06 * chord * np.cos(U * np.pi * 10) * U
            Z = trail + (lead - trail) * V
            X = fw(np.clip(zc, -400, 380)) * 0.86 + span * U
            Y = bend(zc) + dih * span * U ** 1.5 + 0.05 * span * np.sin(np.pi * V) * (1 - U) + 7 * np.cos(U * np.pi * 10) * V * (1 - V) * 4 * U
            for sg, reg in ((1, "accent"), (-1, "accent")):
                P = np.stack([s * X, Y + sg * 1.1 * (1 - 0.8 * U), Z], -1)
                patch(c, P, reg, 1.0, 1.0, flip=(sg * s > 0))
            for f in np.linspace(0, 1, 11)[1:]:              # fingers
                k = int(round(f * 22))
                line = np.stack([s * X[:, k], Y[:, k], Z[:, k]], 1)
                limb(c, line, np.linspace(1.0, 3.4, 13) * (1.4 - f), "dark", 6, 1, 1)
            line = np.stack([s * X[-1], Y[-1], Z[-1]], 1)
            limb(c, line, np.linspace(11, 1.5, 23), "plate", 10, 1, 3, 0.06)
            c.lamp(line[-1], 8, "blue")
    # spines along the back, arms astern
    for z in np.arange(-300, 300, 46.0):
        h = 46 * np.exp(-((z - 60) / 190) ** 2) + 12
        y = fh(z) * 1.12 + bend(z)
        limb(c, smooth([(0, y - 8, z), (0, y + 0.6 * h, z - 0.3 * h), (0, y + h, z - 1.0 * h)], 9), np.linspace(6.5, 0.6, 9) * (0.5 + h / 60), "plate", 8, 1, 1)
        c.lamp((0, y + h, z - 1.0 * h), 3.6, "green")
    for i in range(13):
        w = 2 * np.pi * i / 13 + g.uniform(-.2, .2)
        L = g.uniform(260, 520)
        p0 = np.array([np.cos(w) * 22, np.sin(w) * 16 + bend(-400), -392])
        out = np.array([np.cos(w), np.sin(w), 0])
        q = [p0, p0 + out * 18 + (0, 0, -0.25 * L), p0 + out * g.uniform(10, 60) + g.normal(0, 14, 3) + (0, 0, -0.6 * L), p0 + out * g.uniform(30, 110) + g.normal(0, 26, 3) + (0, 0, -L)]
        line = smooth(q, 34)
        limb(c, line, np.linspace(9.5, 1.0, 34) * g.uniform(0.7, 1.1), "dark", 9, 1, 6, 0.07)
        for k in (12, 18, 24, 29, 33):
            c.lamp(line[k], 3.0 if k < 33 else 7.5, "blue" if i % 3 else "green")


def nautilus(c):
    """The coiled one: a shell nine hundred metres across, its arms before the mouth."""
    g = c.rng
    turns, grow = 2.65, 0.178                                 # radius e^(grow * angle)
    n, m = 40, 300
    th = np.linspace(0, turns * 2 * np.pi, m + 1)
    a = np.linspace(0, 2 * np.pi, n + 1)
    k = 235.0 / np.exp(grow * th[-1])                          # the tube's radius at the mouth
    rows = []
    for t in th:
        r = k * np.exp(grow * t)
        ribs = 1 + 0.014 * np.sin(t * 26) + 0.018 * np.sin(t * 9.0)
        d = r * 1.02                                          # the coil's middle line
        rad = d + np.cos(a) * r * ribs * (1.0 - 0.06 * np.cos(a))
        side = np.sin(a) * r * 0.80 * ribs * (1 + 0.10 * np.cos(a))
        w = t - th[-1] - 0.35
        rows.append(np.stack([side, rad * np.cos(w), rad * np.sin(w)], 1))
    P = np.array(rows)
    with c.at(move(0, 0, -60)):
        # the flames of the shell run across the tube: the picture lies along it
        x, y, w, h = c.window("name")
        u = tri(th / th[-1] * 6.0)
        v = tri(np.linspace(0, 2, n + 1))
        T = np.stack(np.broadcast_arrays(x + 6 + u[:, None] * (w - 12), y + 6 + v[None] * (h - 12)), -1)
        du, dv = np.gradient(P, axis=1), np.gradient(P, axis=0)
        du[:, 0] = du[:, -1] = 0.5 * (P[:, 1] - P[:, -2])
        N = np.cross(dv, du)
        N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-9)
        c.grid(P[:, ::-1], T[:, ::-1], N[:, ::-1])
        mouth = P[-1]
        mid = mouth.mean(0)
        ahead = np.cross(mouth[0] - mid, mouth[n // 4] - mid)
        ahead /= -np.linalg.norm(ahead)
        if ahead[2] < 0:
            ahead = -ahead
        # a lip, the hood, the dark of the mouth and the light in it
        L = [mouth * 1.0, mid + (mouth - mid) * 1.07 + ahead * 10, mid + (mouth - mid) * 1.03 + ahead * 22, mid + (mouth - mid) * 0.90 + ahead * 10, mid + (mouth - mid) * 0.80 - ahead * 40]
        patch(c, np.array(L)[:, ::-1], "plate", 6, 0.5)
        H = [mid + (mouth - mid) * f + ahead * q for f, q in ((0.82, -36), (0.74, 14), (0.60, 52), (0.42, 78), (0.22, 92), (0.02, 96))]
        patch(c, np.array(H)[:, ::-1], "dark", 4, 1.0)
        for i in range(n):                                   # pores round the lip
            c.lamp(mid + (mouth[i] - mid) * 1.09 + ahead * 9, 6.0 if i % 2 else 3.5, "amber" if i % 4 else "warm")
        for i in range(0, m, 5):                             # and along the keel of the last turn
            if th[i] > th[-1] - 2 * np.pi * 0.86:
                r = k * np.exp(grow * th[i])
                w = th[i] - th[-1] - 0.35
                q = np.array([0, np.cos(w), np.sin(w)]) * (r * 2.0)
                c.lamp(q, 5.0, "amber")
                for s in (-1, 1):
                    q = np.array([s * r * 0.80, np.cos(w) * r * 1.02, np.sin(w) * r * 1.02])
                    c.lamp(q, 3.4, "warm")
        e1 = mouth[0] - mid
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(ahead, e1)
        for i in range(26):                                  # the arms, curling out of the hood
            w = 2 * np.pi * i / 26 + g.uniform(-.1, .1)
            o = np.cos(w) * e1 + np.sin(w) * e2 * 0.8
            r0 = g.uniform(60, 128)
            L = g.uniform(220, 430)
            p0 = mid + o * r0 + ahead * (60 - 0.1 * r0)
            q = [p0, p0 + ahead * 0.3 * L + o * 0.10 * L, p0 + ahead * 0.66 * L + o * g.uniform(0.15, 0.45) * L + g.normal(0, 16, 3), p0 + ahead * g.uniform(0.7, 1.0) * L + o * g.uniform(0.35, 0.8) * L + g.normal(0, 24, 3)]
            line = smooth(q, 30)
            limb(c, line, np.linspace(13, 1.3, 30) * g.uniform(0.7, 1.1), "dark", 9, 1, 5, 0.08)
            for j in (12, 18, 24, 29):
                c.lamp(line[j], 3.2 if j < 29 else 7.0, "amber" if i % 3 else "red")
        for s in (-1, 1):                                    # eyes
            p = mid + e1 * 30 * 0 + np.cross(e1, ahead) * s * 128 + ahead * 40
            c.ball(p, 24, "dark", 24)
            c.ball(p + np.cross(e1, ahead) * s * 9 + ahead * 5, 17, "glow", 20)


def cells(rng, w, h, step, stretch=1.0, jitter=0.42):
    """A field of grown cells: distance to the nearest seed and to the border between the two nearest, and which."""
    gy, gx = np.mgrid[-1:h // step + 2, -1:int(w / (step * stretch)) + 2]
    off = np.where(gy % 2 == 0, 0.0, 0.5)
    p = np.stack([(gx + off + rng.uniform(-jitter, jitter, gx.shape) * 0.6) * step, (gy + rng.uniform(-jitter, jitter, gy.shape) * 0.6) * step], -1).reshape(-1, 2)
    yy, xx = np.mgrid[0:h, 0:w]
    d, i = cKDTree(p).query(np.stack([xx.ravel() / stretch, yy.ravel()], 1), k=2)
    return (d[:, 0] / step).reshape(h, w), ((d[:, 1] - d[:, 0]) / step).reshape(h, w), i[:, 0].reshape(h, w)


def pictures(out, spec, rng):
    """The sheet of a grown ship (atlas.make): shell for plates, pores for decks, skin with veins, flesh."""
    rgb, Canvas, noise = atlas.rgb, atlas.Canvas, atlas.noise
    shell, skin, flesh, glow = rgb(spec["hull"]), rgb(spec["accent"]), rgb(spec["dark"]), rgb(spec.get("bloom", "58e8ff"))

    def tone(c, i, k):
        c.a *= (1 - k + 2 * k * np.random.default_rng(5).random(i.max() + 1)[i])[..., None]
    c = Canvas(1536, 1536, shell, 0.34, 0.35)                 # scales: a pearl's sheen over growth lines
    d, b, i = cells(rng, 1536, 1536, 56, 1.35)
    n, f = noise(rng, 1536, 1536, 260, 4), noise(rng, 1536, 1536, 22, 3)
    lines = 0.5 + 0.5 * np.sin(d * 34 + 6 * n)
    c.z = 9 * np.clip(1 - d * 1.1, 0, 1) + 0.9 * lines - 7 * np.exp(-b * 9)
    pearl = np.stack([0.94 + 0.10 * np.sin(7 * n + 0.0), 0.94 + 0.10 * np.sin(7 * n + 2.1), 0.96 + 0.12 * np.sin(7 * n + 4.2)], -1)
    c.a = c.a * pearl * (0.62 + 0.55 * n)[..., None] * (0.90 + 0.12 * lines)[..., None]
    tone(c, i, 0.13)
    c.a *= (1 - 0.55 * np.exp(-b * 9))[..., None]
    c.a = c.a * (1 - 0.35 * np.clip(f - 0.55, 0, 1)[..., None]) + skin * 0.35 * np.clip(f - 0.55, 0, 1)[..., None]
    c.r = np.clip(0.26 + 0.30 * f + 0.3 * np.exp(-b * 9), 0.15, 0.9)
    out["plate"] = c

    c = Canvas(1536, 768, shell * 0.8, 0.4, 0.3)              # pores in rows, lit from inside
    c.a *= (0.6 + 0.6 * noise(rng, 768, 1536, 90, 4))[..., None]
    for y in range(16, 768, 48):
        for x in range(12, 1536, 26):
            r = rng.uniform(3, 8)
            c.disc(x + rng.uniform(-4, 4), y + rng.uniform(-6, 6), r + 3, mul=0.5, dz=-3)
            if rng.random() < 0.7:
                c.disc(x, y, r, col=glow * rng.uniform(0.5, 1.0), emis=rng.uniform(0.4, 1.0), metal=0.0)
    out["deck"] = c

    c = Canvas(768, 768, skin, 0.45, 0.05)                    # the wings' skin: veins that branch from one edge
    v = np.zeros((768, 768))
    todo = [(x, 0.0, np.pi / 2 + rng.uniform(-0.15, 0.15), 5.0) for x in np.arange(40, 768, 78)]
    while todo:
        x, y, a, w = todo.pop()
        while w > 0.6 and 0 <= y < 768:
            xi, yi, r = int(x) % 768, int(y), int(np.ceil(w))
            v[max(yi - r, 0):yi + r + 1, max(xi - r, 0):xi + r + 1] = np.maximum(v[max(yi - r, 0):yi + r + 1, max(xi - r, 0):xi + r + 1], min(w / 4, 1))
            x, y, a, w = x + 3 * np.cos(a), y + 3 * np.sin(a), a + rng.normal(0, 0.05) + 0.02 * (np.pi / 2 - a), w * 0.9945
            if rng.random() < 0.022:
                todo.append((x, y, a + rng.choice([-1, 1]) * rng.uniform(0.4, 0.8), w * 0.7))
    v = ndimage.gaussian_filter(v, 1.0)
    d, b, i = cells(rng, 768, 768, 22)
    c.a *= (0.55 + 0.7 * noise(rng, 768, 768, 110, 4))[..., None] * (1 - 0.3 * np.exp(-b * 8))[..., None]
    c.z = 6 * v + 1.5 * (1 - d)
    c.a = c.a * (1 - 0.7 * v[..., None]) + glow * 0.75 * 0.7 * v[..., None]
    c.e = 0.55 * np.clip(v * 1.3 - 0.1, 0, 1)
    out["accent"] = c

    c = Canvas(1536, 768, flesh, 0.30, 0.0)                   # flesh: folds and suckers
    n = noise(rng, 768, 1536, 60, 4)
    d, b, i = cells(rng, 1536, 768, 30, 1.0)
    c.a *= (0.5 + 0.9 * n)[..., None]
    c.z = 8 * n + 3 * np.clip(0.5 - d, 0, 1) - 3 * np.exp(-b * 7)
    c.r = np.clip(0.20 + 0.4 * n, 0.12, 0.8)
    k = np.clip(0.18 - d, 0, 1) * 5 * (np.random.default_rng(4).random(i.max() + 1)[i] > 0.90)
    c.a = c.a * (1 - np.clip(k, 0, 1))[..., None] + glow * np.clip(k, 0, 1)[..., None]
    c.e = np.clip(k, 0, 0.8)
    out["dark"] = c

    c = Canvas(1536, 512, shell, 0.28, 0.25)                  # the coiled shell's flames: broad on the back, gone below
    x = np.arange(1536) / 1536.0
    yy = np.linspace(0, 1, 512)[:, None]
    n, f = noise(rng, 512, 1536, 120, 4), noise(rng, 512, 1536, 18, 3)
    edge = 0.5 + 0.5 * np.sin(2 * np.pi * (x * 16 + 0.55 * np.abs(yy - 0.0) + 0.5 * (n - 0.5)))
    flame = np.clip((edge - 0.42 - 0.55 * yy) * 9, 0, 1)
    grow = 0.5 + 0.5 * np.sin(2 * np.pi * (x * 150 + 2.0 * n))
    c.a = (shell * (1 - flame[..., None]) + skin * 0.8 * flame[..., None]) * (0.72 + 0.34 * n + 0.10 * grow)[..., None]
    c.z = 1.6 * grow + 3 * f
    c.r = np.clip(0.22 + 0.25 * f, 0.12, 0.8)
    out["name"] = c

    c = Canvas(384, 384, glow, 0.3, 0.0)
    y, x = np.mgrid[0:384, 0:384]
    d = np.hypot(x - 191.5, y - 191.5) / 192
    an = np.arctan2(y - 191.5, x - 191.5)
    c.a = np.clip((glow * (0.7 + 0.3 * np.cos(an * 13 + 9 * d))[..., None]) + 0.5 * np.clip(1 - 1.6 * d, 0, 1)[..., None], 0, 1)
    c.e = np.clip(1.1 - 0.8 * d, 0.2, 1)
    out["glow"] = c

    c = Canvas(384, 384, (0, 0, 0), 0.5, 0.0)
    for i, q in enumerate(spec.get("lamps", ("d8fbff", "ffd9a0", "ff5a6a", "7dffb0", "ffb45a", "58c8ff"))):
        c.rect((i % 3) * 128, (i // 3) * 192, 128, 192, col=rgb(q), emis=1.0)
    out["light"] = c


CLASSES = {f.__name__: f for f in (leviathan, nautilus)}
LENGTHS = {"leviathan": 1350.0, "nautilus": 1200.0}
PICTURES = {k: pictures for k in CLASSES}
