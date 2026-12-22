#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""What the shipyard's craft are put together from: spine, crew ring, holds, cans, tanks, jump vanes, drives, docks.

The vocabulary follows the starfaring world of C. J. Cherryh's Alliance-Union novels as far as they describe it: ships
that never land and need no streamlining, living quarters that turn for weight, cargo in cans and holds along a frame,
vanes for the jump, a blunt bow with a probe that mates with a station's berth, stations as great wheels with docks at
the rim.  The shapes themselves are this project's own.  None of the craft is armed.
"""
import numpy as np

from core import move, turn, size, ngon, slab, Craft, basis


def around(n, start=0.0):
    """n angles in degrees round the axis."""
    return [start + 360.0 * i / n for i in range(n)]


def frame(c, z, w, h, t, d, reg="truss"):
    """An open square bulkhead: four beams t thick and d deep."""
    c.box((0, h / 2 - t / 2, z), (w, t, d), reg)
    c.box((0, -h / 2 + t / 2, z), (w, t, d), reg)
    c.box((w / 2 - t / 2, 0, z), (t, h - 2 * t, d), reg)
    c.box((-w / 2 + t / 2, 0, z), (t, h - 2 * t, d), reg)


def spine(c, z0, z1, w, bays=None, core=0.2, pipes=4, collars=0):
    """The backbone: a lattice girder round a pressurised trunk, pipes along it, collars where loads hang."""
    L = z1 - z0
    c.truss((0, 0, z0), (0, 0, z1), w, bays=bays or max(int(L / w), 2), r=0.045 * w)
    c.tube((0, 0, z0), (0, 0, z1), core * w, "plate", 14)
    for i in range(pipes):
        a = np.radians(45 + 360 * i / max(pipes, 1))
        r = 0.36 * w
        c.tube((r * np.cos(a), r * np.sin(a), z0), (r * np.cos(a), r * np.sin(a), z1), c.rng.uniform(0.03, 0.06) * w, "pipe", 8)
    n = int(L / w)
    for z in np.linspace(z0, z1, max(n // 2, 2) + 1)[1:-1]:
        s = c.rng.uniform(0.5, 0.62) * w
        c.box((0, 0, z), (s, s, c.rng.uniform(0.2, 0.5) * w), "dark", bevel=0.05 * w)
    for z in np.linspace(z0, z1, collars + 2)[1:-1] if collars else []:
        frame(c, z, 1.14 * w, 1.14 * w, 0.11 * w, 0.16 * w)


def crew_ring(c, z, R, w, d, spokes=4, hub=0.24, trunk=0.13, regs=None, blocks=0, lamps="amber", start=45.0):
    """The living quarters: a turning ring of radius R, w along the ship and d deep, on lift trunks round a hub."""
    k = 0.18 * min(w, d)
    prof = [(-w / 2 + k, R), (w / 2 - k, R), (w / 2, R - k), (w / 2, R - d + k), (w / 2 - k, R - d), (-w / 2 + k, R - d),
            (-w / 2, R - d + k), (-w / 2, R - k)]
    regs = regs or ["plate", "deck", "deck", "plate", "dark", "plate", "deck", "deck"]
    n = 96
    with c.at(move(z=z)):
        c.lathe(prof, n, regs, closed=True)
        for s in (-1, 1):                                    # stiffening bands and a painted line
            c.lathe([(s * 0.30 * w - 0.03 * w, R + 0.03 * d), (s * 0.30 * w + 0.03 * w, R + 0.03 * d)], n, "accent")
            c.lathe([(s * 0.30 * w + 0.03 * w, R + 0.03 * d), (s * 0.30 * w + 0.03 * w, R)], n, "accent")
            c.lathe([(s * 0.30 * w - 0.03 * w, R), (s * 0.30 * w - 0.03 * w, R + 0.03 * d)], n, "accent")
        hr = hub * R
        c.lathe([(-0.62 * w, hr * 0.86), (-0.5 * w, hr), (0.5 * w, hr), (0.62 * w, hr * 0.86)], 48, ["dark", "plate", "dark"])
        for s in (-1, 1):                                    # the bearings
            q = [(-0.05 * w, hr * 1.1), (0.05 * w, hr * 1.1), (0.05 * w, hr * 0.8), (-0.05 * w, hr * 0.8)]
            with c.at(move(z=s * 0.55 * w)):
                c.lathe(q, 48, ["hazard", "dark", None, "dark"], closed=True)
        for a in around(spokes, start):
            with c.at(turn("z", a)):
                t = trunk * R
                c.box(((hr + R - d) / 2, 0, 0), (R - d - hr, t, 0.42 * w), {"y": "deck", "z": "plate", "": "plate"}, bevel=0.1 * t)
                for s in (-1, 1):
                    c.tube((hr, s * t * 0.8, 0), (R - d, s * t * 0.8, 0), 0.10 * t, "pipe", 6)
                    c.struts([(hr, 0, s * 0.42 * w)], [(R - d, 0, s * 0.30 * w)], 0.05 * t)
                c.box((R - d - 0.08 * d, 0, 0), (0.28 * d, 1.7 * t, 0.7 * w), "dark", bevel=0.05 * d)
                c.box((R + 0.06 * d, 0, 0), (0.16 * d, 2.1 * t, 0.5 * w), "dark", bevel=0.04 * d)
                c.lamp((R + 0.16 * d, 0, 0), 0.05 * w, lamps)
        for _ in range(blocks):                              # plant and lockers on the rim and inside it
            a = c.rng.uniform(0, 360)
            with c.at(turn("z", a)):
                out = c.rng.random() < 0.55
                h = c.rng.uniform(0.05, 0.16) * d
                x = R + h / 2 if out else R - d - h / 2
                c.box((x, 0, c.rng.uniform(-0.18, 0.18) * w), (h, c.rng.uniform(0.04, 0.12) * R, c.rng.uniform(0.1, 0.35) * w),
                      str(c.rng.choice(["dark", "plate", "dark", "pipe"])))


def drum(c, z0, z1, R, regs=("plate", "deck", "plate"), bands=2, ends="dark", n=72):
    """A closed cylinder that lives and turns as one piece: decks between plated ends."""
    L = z1 - z0
    e = 0.08 * L
    c.lathe([(z0, R * 0.93), (z0 + e * 0.5, R), (z0 + e, R), (z1 - e, R), (z1 - e * 0.5, R), (z1, R * 0.93)], n,
            [regs[0], regs[0], regs[1], regs[2], regs[2]])
    c.lathe([(z0, 1e-3), (z0, R * 0.93)], n, ends)
    c.lathe([(z1, R * 0.93), (z1, 1e-3)], n, ends)
    for z in np.linspace(z0 + e, z1 - e, bands + 2)[1:-1]:
        q = [(-0.02 * L, R * 1.025), (0.02 * L, R * 1.025), (0.02 * L, R * 0.99), (-0.02 * L, R * 0.99)]
        with c.at(move(z=z)):
            c.lathe(q, n, ["accent", "truss", None, "truss"], closed=True)


def number(c, p, u, v, h, value):
    """A number of two figures, h high, centred at p; u is the reading direction, v up."""
    p, u, v = (np.asarray(q, float) for q in (p, u, v))
    w = 0.60 * h
    for i, k in enumerate("%02d" % (value % 100)):
        o = p + u * w * (i - 1)
        c.face(o - v * h / 2, o + u * w - v * h / 2, o + u * w + v * h / 2, o + v * h / 2, "digit", fit=int(k))


def hold(c, z0, z1, w, h, ribs=6, doors=True, reg="plate", greeble=60, name=False, top="plate"):
    """A boxed cargo hold: ribs round it, doors in the sides, works on its back."""
    L, z = z1 - z0, (z0 + z1) / 2
    b = 0.06 * min(w, h)
    c.box((0, 0, z), (w, h, L), {"x": reg, "y": top, "z": "dark", "e": "plate"}, bevel=b)
    t = 0.016 * w
    d = 0.02 * L if ribs > 4 else 0.03 * L
    zs = np.linspace(z0 + 0.03 * L, z1 - 0.03 * L, ribs + 1)
    for q in zs:
        with c.at(move(z=q)):
            p0, p1 = slab(w, h, b * 1.2), slab(w + 2 * t, h + 2 * t, b * 1.4)
            c.loft([(-d / 2, p1), (d / 2, p1)], "truss", caps=(None, None))
            for zz, s in ((-d / 2, -1), (d / 2, 1)):        # the rib's flanks
                for i in range(8):
                    j = (i + 1) % 8
                    f = [np.r_[p0[i], zz], np.r_[p1[i], zz], np.r_[p1[j], zz], np.r_[p0[j], zz]]
                    c.face(*(f if s > 0 else f[::-1]), "truss")
    if doors:
        for i, (a, b2) in enumerate(zip(zs[:-1], zs[1:])):
            if c.rng.random() < 0.55:
                m, dz = (a + b2) / 2, (b2 - a) * 0.62
                dh = min(h * 0.55, dz)
                for s in (-1, 1):
                    c.box((s * (w / 2 + 0.006 * w), -0.05 * h, m), (0.012 * w, dh, dz), {"x": "dock", "": "truss"}, fit=1, skip="-x" if s > 0 else "+x")
                    number(c, (s * (w / 2 + 0.0135 * w), -0.05 * h, m), (0, 0, -s), (0, 1, 0), 0.42 * min(dh, dz), 2 * i + (s > 0) + 1)
    if name:                                                # the ship's name along both sides
        ln = min(L * 0.90, h * 0.62 * 3)
        for s in (-1, 1):
            x = s * (w / 2 + t * 1.2)
            y0, y1 = -ln / 6, ln / 6
            za, zb = z - s * -ln / 2, z + s * -ln / 2
            c.face((x, y0, za), (x, y0, zb), (x, y1, zb), (x, y1, za), "name", fit="all")
            c.box((s * (w / 2 + t * 0.6), 0, z), (t * 1.15, ln / 3 * 1.05, ln * 1.02), "truss")
    if greeble:
        for y, s in ((h / 2, 1), (-h / 2, -1)):
            a = (-s * w * 0.42, y, z0 + 0.03 * L)
            c.greeble(a, (0, 0, L * 0.94), (s * w * 0.84, 0, 0), 2 * greeble, 0.075 * h, lo=0.012, hi=0.09, pipes=greeble // 10)
        for s in (-1, 1):                                    # small works on the sides, pipes along the edges
            c.greeble((s * w / 2, -s * h * 0.42, z0 + 0.03 * L), (0, s * h * 0.84, 0), (0, 0, L * 0.94), 2 * greeble, 0.022 * w,
                      reg="plate", lo=0.006, hi=0.035)
            for q in (-1, 1):
                for i in range(3):
                    y = q * h * (0.36 + 0.035 * i)
                    c.tube((s * (w / 2 + 0.012 * w), y, z0 + 0.02 * L), (s * (w / 2 + 0.012 * w), y, z1 - 0.02 * L), 0.007 * w, "pipe", 6)


def cans(c, o, n, s, gap=0.08, miss=0.08, axis="z"):
    """A stack of cargo cans: n = (nx, ny, nz) boxes of size s round the origin o; a few places are empty."""
    n, s = np.asarray(n), np.asarray(s, float)
    p = s * (1 + gap)
    for i in np.ndindex(*n):
        if c.rng.random() < miss:
            continue
        q = np.asarray(o, float) + (np.asarray(i) - (n - 1) / 2) * p
        c.box(q, s, "can", fit=int(c.rng.integers(9)))


def can_frame(c, z0, z1, w, h, bays, r):
    """The clamps that hold a stack: a cage of posts and rails round it."""
    zs = np.linspace(z0, z1, bays + 1)
    x, y = w / 2, h / 2
    for a, b in (((x, y), (-x, y)), ((-x, y), (-x, -y)), ((-x, -y), (x, -y)), ((x, -y), (x, y))):
        A = np.array([[*a, z] for z in zs])
        B = np.array([[*b, z] for z in zs])
        c.struts(A, B, r)
        c.struts(A[:-1], A[1:], r)


def tanks(c, z0, z1, R, n, reg="plate", squash=1.0):
    """A row of spherical tanks on a cradle, a band round each."""
    dz = (z1 - z0) / n
    r = min(R, dz * 0.48 / squash)
    for i in range(n):
        z = z0 + (i + 0.5) * dz
        c.ball((0, 0, z), r, reg, 40, squash)
        with c.at(move(z=z)):
            c.lathe([(-0.05 * r, r * 1.02), (0.05 * r, r * 1.02), (0.05 * r, r * 0.98), (-0.05 * r, r * 0.98)], 40,
                    ["accent", "truss", None, "truss"], closed=True)
            with c.at(turn("x", 90)):
                c.lathe([(-0.04 * r, r * 1.02), (0.04 * r, r * 1.02), (0.04 * r, r * 0.98), (-0.04 * r, r * 0.98)], 40, "truss", closed=True)


def vane(c, r0, span, root, tip, sweep=0.0, thick=0.05, cells=3, reg="vane", lamp="blue"):
    """One jump vane, standing out along +X from radius r0: a dark blade in cells between spars, `root` and `tip` long
    along the ship, its tip shifted by `sweep`."""
    t = thick * root
    c.box((r0 + 0.03 * span, 0, 0), (0.14 * span, 2.6 * t, 0.92 * root), "dark", bevel=0.4 * t)
    c.greeble((r0, 1.3 * t, -0.42 * root), (0, 0, 0.84 * root), (0.10 * span, 0, 0), 10, 1.2 * t)

    def edge(f):
        ch = root + (tip - root) * f
        m = sweep * f ** 1.25
        return r0 + 0.08 * span + 0.92 * span * f, m - ch / 2, m + ch / 2, t * (1 - 0.6 * f)
    g = 0.012
    fs = np.linspace(0, 1, cells + 1)
    for f0, f1 in zip(fs[:-1], fs[1:]):
        x0, a0, b0, t0 = edge(f0 + g)
        x1, a1, b1, t1 = edge(f1 - g)
        h0, h1 = t0 / 2, t1 / 2
        c.face((x0, h0, b0), (x1, h1, b1), (x1, h1, a1), (x0, h0, a0), reg)
        c.face((x0, -h0, a0), (x1, -h1, a1), (x1, -h1, b1), (x0, -h0, b0), reg)
        c.face((x0, -h0, b0), (x1, -h1, b1), (x1, h1, b1), (x0, h0, b0), "truss")
        c.face((x1, -h1, a1), (x0, -h0, a0), (x0, h0, a0), (x1, h1, a1), "truss")
        c.face((x1, -h1, b1), (x1, -h1, a1), (x1, h1, a1), (x1, h1, b1), "truss")
        c.face((x0, -h0, a0), (x0, -h0, b0), (x0, h0, b0), (x0, h0, a0), "truss")
    A, B = [], []                                            # spars over the blade's edges and through its middle
    for q in (0.0, 0.5, 1.0):
        for f0, f1 in zip(fs[:-1], fs[1:]):
            for f, dst in ((f0, A), (f1, B)):
                x, a, b, tt = edge(f)
                dst.append((x, 0, a + (b - a) * q))
    c.struts(A, B, [t * (0.62 if i < 2 * cells and i >= cells else 0.5) * (1 - 0.45 * (i % cells) / cells) for i in range(len(A))])
    for f in fs[1:]:
        x, a, b, tt = edge(f)
        c.struts([(x, 0, a)], [(x, 0, b)], tt * 0.7)
    x, a, b, tt = edge(1.0)
    c.lamp((x + tt, 0, b), 1.6 * tt, lamp)
    c.lamp((x + tt, 0, a), 1.6 * tt, lamp)


def vanes(c, z, angles, *a, **k):
    """A set of vanes round the ship at z."""
    for g in angles:
        with c.at(move(z=z), turn("z", g)):
            vane(c, *a, **k)


def bell(c, x, y, z, r, L=None, n=28):
    """A drive: its bell opens astern (-Z) from z, r wide at the lip."""
    L = L or 1.5 * r
    with c.at(move(x, y, z)):
        c.lathe([(-L, r), (-0.7 * L, 0.88 * r), (-0.35 * L, 0.64 * r), (0, 0.42 * r)], n, "dark", smooth=True)
        c.lathe([(-0.12 * L, 0.46 * r), (-0.35 * L, 0.60 * r), (-0.7 * L, 0.83 * r), (-L, 0.95 * r)], n, "truss", smooth=True)
        c.lathe([(-L, 0.95 * r), (-L, r)], n, "truss")
        for f, w in ((0.30, 0.68), (0.58, 0.84), (0.86, 0.97)):
            q = [(-f * L - 0.025 * L, w * r + 0.05 * r), (-f * L + 0.025 * L, w * r + 0.05 * r), (-f * L + 0.025 * L, w * r - 0.04 * r), (-f * L - 0.025 * L, w * r - 0.04 * r)]
            c.lathe(q, n, ["truss", "truss", None, "truss"], closed=True)
        c.cap(ngon(24, 0.50 * r)[::-1], -0.14 * L, "glow", -1, fit="all")
        c.lathe([(0, 0.55 * r), (0.35 * r, 0.55 * r), (0.35 * r, 0.3 * r)], n, ["dark", "truss"])
        a = np.linspace(0, 2 * np.pi, 8, endpoint=False)
        A = np.stack([0.5 * r * np.cos(a), 0.5 * r * np.sin(a), np.full(8, 0.2 * r)], 1)
        B = np.stack([0.84 * r * np.cos(a), 0.84 * r * np.sin(a), np.full(8, -0.6 * L)], 1)
        c.struts(A, B, 0.025 * r, "pipe")


def drive_block(c, z, w, h, L, spots, r, taper=0.8, greeble=70):
    """The stern: a block of machinery behind z, its bells at `spots` ((x, y) in shares of the half sizes)."""
    b = 0.1 * min(w, h)
    c.loft([(z, slab(w, h, b)), (z - 0.55 * L, slab(w, h, b)), (z - L, slab(w * taper, h * taper, b * taper))],
           ["plate", "plate", "dark", "plate", "plate", "plate", "dark", "plate"], caps=("dark", "dark"))
    for q in np.linspace(z - 0.06 * L, z - 0.5 * L, 4):
        frame(c, q, w * 1.05, h * 1.05, 0.05 * w, 0.04 * L)
    for s in (-1, 1):
        c.greeble((s * w / 2, -s * h * 0.4, z - 0.5 * L), (0, s * h * 0.8, 0), (0, 0, 0.45 * L), greeble // 2, 0.07 * w, pipes=greeble // 14)
        c.greeble((-s * w * 0.4, s * h / 2, z - 0.5 * L), (0, 0, 0.45 * L), (s * w * 0.8, 0, 0), greeble, 0.09 * h, pipes=greeble // 14)
    c.greeble((w * taper * 0.45, -h * taper * 0.45, z - L), (-w * taper * 0.9, 0, 0), (0, h * taper * 0.9, 0), greeble, 0.05 * w)
    for x, y in spots:
        bell(c, x * w / 2, y * h / 2, z - L, r)


def bow(c, z, w, h, L, kind="blunt", greeble=40):
    """The bow forward of z: ops decks behind a blunt nose, the probe that mates with a station's berth, tracking
    lights round it."""
    b = 0.16 * min(w, h)
    if kind == "blunt":
        f = [(0, 1.0, 1.0), (0.62, 1.0, 1.0), (0.86, 0.74, 0.78), (1.0, 0.52, 0.5)]
    elif kind == "wedge":
        f = [(0, 1.0, 1.0), (0.35, 0.98, 0.92), (1.0, 0.62, 0.34)]
    else:
        f = [(0, 0.86, 0.86), (0.1, 1.0, 1.0), (0.9, 1.0, 1.0), (1.0, 0.8, 0.8)]
    c.loft([(z + L * q, slab(w * x, h * y, b * min(x, y))) for q, x, y in f],
           ["deck", "plate", "plate", "plate", "deck", "plate", "plate", "plate"], caps=("dark", "plate"))
    x1, y1 = w * f[-1][1], h * f[-1][2]
    r = 0.24 * min(x1, y1)
    p = 0.28 * L
    with c.at(move(z=z + L)):                                # the probe
        c.lathe([(0, 1.5 * r), (0.25 * p, 1.5 * r), (0.32 * p, r), (0.8 * p, r), (0.8 * p, 1.22 * r), (p, 1.22 * r), (p, 0.7 * r), (0.86 * p, 0.6 * r)], 32,
                ["hazard", "dark", "pipe", "truss", "accent", "truss", "dark"])
        c.lathe([(0.86 * p, 0.6 * r), (0.86 * p, 1e-3)], 32, "dark")
        for a in around(6, 30):
            t = np.radians(a)
            c.lamp((1.3 * r * np.cos(t), 1.3 * r * np.sin(t), 0.28 * p), 0.16 * r, "white")
            c.struts([(1.45 * r * np.cos(t), 1.45 * r * np.sin(t), 0)], [(1.05 * r * np.cos(t), 1.05 * r * np.sin(t), 0.8 * p)], 0.07 * r)
    q = f[1][0] * L
    for s in (-1, 1):
        c.greeble((-s * w * 0.4, s * h / 2, z + 0.08 * q), (0, 0, 0.84 * q), (s * w * 0.8, 0, 0), 2 * greeble, 0.10 * h, lo=0.012, hi=0.09, pipes=5)
        c.lamp((s * (w / 2 + 0.01 * w), 0.2 * h, z + 0.7 * q), 0.03 * h, "red" if s > 0 else "green")
    return r


def bridge(c, x, y, z, w, h, L, up=1):
    """An ops tower: stacked window decks standing off the hull."""
    for i, k in enumerate((1.0, 0.8, 0.55)):
        hh = h * (0.45, 0.33, 0.22)[i]
        c.box((x, y + up * (sum((0.45, 0.33, 0.22)[:i]) * h + hh / 2), z), (w * k, hh, L * k), {"x": "deck", "z": "deck", "y": "plate", "e": "plate"}, bevel=0.1 * hh)
    c.struts([(x, y + up * h, z)], [(x, y + up * h * 1.7, z)], 0.012 * h)
    c.lamp((x, y + up * h * 1.72, z), 0.05 * h, "red")


def radiators(c, z0, z1, r0, span, angles, panels=3, tilt=0.0):
    """Flat radiators standing out from the hull."""
    L = z1 - z0
    dz = L / panels
    for a in angles:
        with c.at(turn("z", a)):
            for i in range(panels):
                z = z0 + (i + 0.5) * dz
                with c.at(move(r0, 0, z), turn("x", tilt)):
                    c.box((span * 0.54, 0, 0), (span * 0.92, 0.012 * span, dz * 0.92), {"y": "rad", "": "truss"})
                    c.struts([(0, 0, -dz * 0.36), (0, 0, dz * 0.36)], [(span, 0, -dz * 0.36), (span, 0, dz * 0.36)], 0.014 * span)
            c.tube((r0 + 0.03 * span, 0, z0), (r0 + 0.03 * span, 0, z1), 0.022 * span, "pipe", 8)


def aerials(c, spots, scale):
    """Masts and small dishes."""
    for x, y, z in spots:
        n = np.array([x, y, 0.0])
        n = n / max(np.linalg.norm(n), 1e-6)
        p = np.array([x, y, z], float)
        if c.rng.random() < 0.5:
            c.struts([p], [p + n * scale * c.rng.uniform(0.7, 1.5)], 0.012 * scale)
            c.lamp(p + n * scale * 1.5, 0.03 * scale, "red")
        else:
            c.tube(p, p + n * 0.35 * scale, 0.03 * scale, "truss", 6)
            c.dish(p + n * 0.55 * scale, n + np.array([0, 0, c.rng.uniform(-0.5, 0.9)]), 0.32 * scale)


def berth(c, w, h, d, ship=None, gantry=True, no=None):
    """A station's berth, its mouth facing +Z at z = 0: the collar for the probe, the open bay beside it, control rooms
    over it, a gantry reaching out; a ship may lie nose-in."""
    c.box((0, 0, -d / 2), (w, h, d), {"z": "plate", "x": "deck", "y": "plate"}, bevel=0.05 * h, skip="-z")
    c.box((0, 0, 0.02 * d), (h * 0.62, h * 0.62, 0.10 * d), {"+z": "dock", "": "truss"}, fit=2, skip="-z")
    c.box((-0.34 * w, -0.08 * h, 0.02 * d), (0.26 * w, 0.60 * h, 0.06 * d), {"+z": "dock", "": "truss"}, fit=0, skip="-z")
    c.box((0.34 * w, -0.08 * h, 0.02 * d), (0.26 * w, 0.60 * h, 0.06 * d), {"+z": "dock", "": "truss"}, fit=1, skip="-z")
    c.box((0, 0.42 * h, 0.06 * d), (0.9 * w, 0.14 * h, 0.16 * d), {"z": "deck", "": "plate"}, bevel=0.02 * h)
    number(c, (0.34 * w, -0.08 * h, 0.053 * d), (1, 0, 0), (0, 1, 0), 0.26 * h, int(c.rng.integers(1, 90)) if no is None else no)
    for s in (-1, 1):
        c.lamp((s * 0.2 * w, 0.34 * h, 0.12 * d), 0.035 * h, "white")
        if gantry:
            c.truss((s * 0.20 * w, -0.40 * h, 0), (s * 0.20 * w, -0.40 * h, 1.3 * h), 0.09 * h, r=0.007 * h)
            c.lamp((s * 0.20 * w, -0.40 * h, 1.32 * h), 0.035 * h, "amber")
    if ship is not None:
        c.add(*ship)
