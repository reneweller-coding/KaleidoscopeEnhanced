#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Wonders by the wayside: a gate that opens on another sky, a drifting medusa, a sphere left by somebody else, the
lanterns of a festival, a great telescope and a lighthouse for ships.

Each has pictures of its own where it needs them (PICTURES).  The scene's shader does the rest: it paints the sky in the
gate, lets the medusa swim, turns the sphere's shells and lets the telescope's mirrors mirror.
"""
import numpy as np

from core import basis, move, turn, size, ngon, slab
import atlas
import grown
import kits
import parts
import ships
from grown import limb, patch, smooth
from stations import UP


# ---- the gate ---------------------------------------------------------------------------------------------------------
GATE = 1240.0                                                 # metres that make one unit of its file
MOUTH = 418.0                                                 # radius of the opening, metres (GateWindow.frag's Mouth)


def gate(c):
    """A ring a kilometre across, its axis along Z.  Its opening is open: what is seen in it is the scene's affair."""
    g = c.rng
    c.frame = (np.zeros(3), GATE)
    c.lathe([(-62, 470), (-44, 520), (44, 520), (62, 470), (50, 436), (-50, 436)], 288, ["plate", "deck", "plate", "dark", "vane", "dark"], closed=True)
    for z in (-54, 54):                                      # two bright hoops along the lips
        c.lathe([(z - 7, 436), (z - 7, 447), (z + 7, 447), (z + 7, 436), (z + 5, MOUTH + 6), (z - 5, MOUTH + 6)], 288, ["dark", "accent", "dark", "truss", "light", "truss"], closed=True)
    for i, a in enumerate(parts.around(24)):                  # the coils: every other one a great one
        with c.at(turn("z", a), move(478, 0, 0)):
            big = i % 2 == 0
            c.box((0, 0, 0), (118 if big else 96, 46 if big else 26, 172 if big else 142), {"y": "plate", "x": "dark", "z": "accent" if big else "plate"}, bevel=9)
            if big:
                for s in (-1, 1):
                    c.greeble((-46, -17, s * 86) if s > 0 else (-46, 17, s * 86), (92, 0, 0), (0, 34 * s, 0), 26, 11, pipes=3)
                    for y in (-14, 14):
                        c.box((0, y, s * 88), (92, 3, 3), {"": "light"}, fit=5)
                parts.radiators(c, -70, 70, 62, 86, (0,), panels=4, tilt=0.0)
                c.lamp((150, 0, 0), 7, "red" if i % 4 else "green")
            else:
                c.greeble((48, -13, -60), (0, 0, 120), (0, 26, 0), 22, 14, pipes=2)
    for i, a in enumerate(parts.around(3, 90)):               # three houses where its keepers live, a berth under each
        with c.at(turn("z", a), move(555, 0, 0), turn("y", 90)):
            c.loft([(0, slab(150, 96, 16)), (26, slab(136, 84, 14)), (58, slab(92, 62, 10))], ["plate", "deck"], caps=("dark", "plate"))
            c.greeble((-40, -26, 58), (80, 0, 0), (0, 52, 0), 40, 14, pipes=5)
            for x in (-62, 62):
                c.truss((x, 0, 10), (x * 1.4, 0, 88), 11)
                c.lamp((x * 1.4, 0, 92), 6, "amber")
            c.dish((18, 8, 62), (0.5, 0.4, 1.0), 20)
    for a in parts.around(6, 15):                             # small craft at work along the rim
        if g.random() < 0.8:
            with c.at(turn("z", a + g.uniform(-8, 8)), move(545, 0, g.uniform(-60, 60)), turn("z", 90), size(0.12)):
                ships.small_ship(c)


# ---- the medusa -------------------------------------------------------------------------------------------------------
def medusa(c):
    """A drifter of the clouds between the stars: a pleated bell, frilled arms and long threads under it.  It swims
    towards +Z; the bell's hem lies at z = 0."""
    g = c.rng
    c.frame = (np.array([0.0, 0.0, -300.0]), 1000.0)
    R, H, k = 190.0, 170.0, 16
    a = np.linspace(0, 2 * np.pi, 16 * 9 + 1)

    def bell(f, r, h, pleat):
        f = np.asarray(f)[:, None]
        t = f * np.pi * 0.56
        s = np.abs(np.cos(0.5 * k * a)) ** 0.6
        rad = r * np.sin(t) ** 0.86 * (1 + pleat * f ** 2 * (s - 0.6))
        z = h * np.cos(t) * 1.02 + h * 0.10 * f ** 6 * (1 - s)
        return np.stack([rad * np.cos(a), rad * np.sin(a), np.broadcast_to(z, rad.shape)], -1)
    f = np.linspace(0.004, 1, 34)
    patch(c, bell(f, R, H, 0.10)[::-1], "accent", 8, 1.0)
    patch(c, bell(f, R * 0.93, H * 0.86, 0.10), "dark", 8, 1.0)
    P = bell(np.array([1.0, 1.0]), R, H, 0.10)
    P[1] = bell(np.array([1.0]), R * 0.93, H * 0.86, 0.10)[0]
    patch(c, P, "plate", 8, 0.2)
    for i in range(k):                                       # a lamp in each notch of the hem, ribs up the bell
        w = 2 * np.pi * (i + 0.5) / k
        p = bell(np.array([0.985]), R, H, 0.10)[0][int(round(w / (2 * np.pi) * 144)) % 144]
        c.lamp(p, 9, "blue" if i % 2 else "white")
        j = int(round(2 * np.pi * i / k / (2 * np.pi) * 144)) % 144
        line = bell(np.linspace(0.10, 0.97, 22), R * 1.004, H * 1.004, 0.10)[:, j]
        limb(c, line, np.linspace(1.2, 3.0, 22), "plate", 6, 1, 3)
        for q in (6, 11, 16):
            c.lamp(line[q] * 1.012, 3.6, "blue" if (i + q) % 3 else "green")
    for i in range(4):                                       # the four rings that shine through the bell
        w = np.radians(45 + 90 * i)
        m = np.array([np.cos(w) * 70, np.sin(w) * 70, 74.0])
        t = np.linspace(0.25, 2 * np.pi - 0.25, 19)
        d = np.array([np.cos(w), np.sin(w), 0.0])
        e = np.array([-np.sin(w), np.cos(w), 0.0])
        limb(c, m + 40 * (np.cos(t)[:, None] * -d + np.sin(t)[:, None] * e), np.full(19, 10.0), "glow", 10, 2, 4)
    c.ball((0, 0, 64), 34, "glow", 24)
    for i in range(6):                                       # frilled arms
        w = 2 * np.pi * i / 6 + g.uniform(-.15, .15)
        L = g.uniform(330, 470)
        d, e = np.array([np.cos(w), np.sin(w), 0.0]), np.array([-np.sin(w), np.cos(w), 0.0])
        s = np.linspace(0, 1, 46)
        mid = smooth([d * 22 + (0, 0, 46), d * 40 + (0, 0, -0.25 * L), d * g.uniform(24, 70) + e * g.uniform(-20, 20) + (0, 0, -0.6 * L), d * g.uniform(10, 90) + e * g.uniform(-40, 40) + (0, 0, -L)], 46)
        v = np.linspace(-1, 1, 11)
        wide = (34 * (1 - s) ** 0.7 + 5)[:, None]
        ruff = np.sin(s[:, None] * 46 + 1.5 * v + i) * 0.55 * np.abs(v) ** 1.5 * wide
        P = mid[:, None] + e * (v * wide)[..., None] + d * ruff[..., None]
        patch(c, P, "accent", 1.0, 3.0), patch(c, P * (1, 1, 1) + d * 0.6, "accent", 1.0, 3.0, flip=True)
        limb(c, mid, np.linspace(7, 1.4, 46), "dark", 8, 1, 5, 0.05)
        for q in (14, 26, 37, 45):
            c.lamp(mid[q], 5.0, "red" if i % 2 else "warm")
    for i in range(32):                                      # threads from the hem
        w = 2 * np.pi * (i + 0.5) / 32
        L = g.uniform(330, 640)
        d, e = np.array([np.cos(w), np.sin(w), 0.0]), np.array([-np.sin(w), np.cos(w), 0.0])
        p0 = d * R * 0.955 + (0, 0, 2)
        q = [p0, p0 * (1.05, 1.05, 1) + (0, 0, -0.2 * L), d * g.uniform(120, 215) + e * g.uniform(-34, 34) + (0, 0, -0.62 * L), d * g.uniform(80, 220) + e * g.uniform(-70, 70) + (0, 0, -L)]
        line = smooth(q, 34)
        limb(c, line, np.linspace(3.1, 0.7, 34), "dark", 6, 1, 6, 0.10)
        for j in (9, 17, 25, 33):
            c.lamp(line[j], 3.2 if j < 33 else 6.0, "blue" if i % 3 else "green")


# ---- the sphere somebody left ----------------------------------------------------------------------------------------
RELIC = 2300.0
SHELLS = (1000.0, 800.0, 590.0)                               # outer radii of its shells, metres


def tile(c, n, U, V, rect, r0, r1, reg, inset=0.012, m=None):
    """A stone of a shell: a curved block over a rectangle of a cube's face blown up to a sphere, r0 to r1 deep."""
    u0, u1, v0, v1 = rect
    m = m or max(int(np.ceil(max(u1 - u0, v1 - v0) * 9)), 2)

    def on(u, v, r):
        t = lambda q: np.tan(np.asarray(q) * np.pi / 4)
        q = n + t(u)[..., None] * U + t(v)[..., None] * V
        return q / np.linalg.norm(q, axis=-1, keepdims=True) * r
    a, b = np.meshgrid(np.linspace(u0 + 2 * inset, u1 - 2 * inset, m + 1), np.linspace(v0 + 2 * inset, v1 - 2 * inset, m + 1))
    w, h = (u1 - u0) * r1 * 0.78 * c.ppm, (v1 - v0) * r1 * 0.78 * c.ppm
    for r, sg, q in ((r1, 1, reg), (r0, -1, "dark")):
        o, k = c.spot(q, w, h)
        P = on(a, b, r)
        T = np.stack([o[0, 0] + (a - u0) / (u1 - u0) * w * k, o[0, 1] + (1 - (b - v0) / (v1 - v0)) * h * k], -1)
        N = P / np.linalg.norm(P, axis=-1, keepdims=True) * sg
        c.grid(P if sg > 0 else P[:, ::-1], T if sg > 0 else T[:, ::-1], N if sg > 0 else N[:, ::-1])
    s = np.linspace(0, 1, m + 1)
    E = [((u0, v0), (u1, v0)), ((u1, v0), (u1, v1)), ((u1, v1), (u0, v1)), ((u0, v1), (u0, v0))]
    for (p, q) in E:                                         # its sides, the upper edge chamfered
        x, y = p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s
        cx, cy = (u0 + u1) / 2, (v0 + v1) / 2
        k1x, k1y = 1 - 2 * inset / (u1 - u0), 1 - 2 * inset / (v1 - v0)
        k2x, k2y = 1 - 4 * inset / (u1 - u0), 1 - 4 * inset / (v1 - v0)
        rows = np.stack([on(cx + (x - cx) * k1x, cy + (y - cy) * k1y, r0), on(cx + (x - cx) * k1x, cy + (y - cy) * k1y, r1 - 0.012 * r1), on(cx + (x - cx) * k2x, cy + (y - cy) * k2y, r1)])
        o, k = c.spot("truss", 30, 30)
        T = np.broadcast_to(o[0] + 10.0, rows.shape[:2] + (2,)).copy()
        T[..., 0] += np.linspace(0, 20, m + 1)
        T[..., 1] += np.array([0.0, 12.0, 16.0])[:, None]
        for i in range(2):
            c.grid(rows[i:i + 2], T[i:i + 2])


def relic(c):
    """A sphere two kilometres across that was here before anyone: three shells of carved stones one in the other, whole
    fields of them gone, and in the middle something that still shines."""
    g = c.rng
    c.frame = (np.zeros(3), RELIC)
    F = [np.roll(np.eye(3) * s, i, 0) for i in range(3) for s in (1, -1)]

    def split(q, d, least, out):                             # halved again and again, not always in the middle
        u0, u1, v0, v1 = q
        w, h = u1 - u0, v1 - v0
        if d == 0 or min(w, h) < least or (d < 3 and g.random() < 0.16):
            out.append(q)
            return
        t = float(g.choice([0.5, 0.5, 1 / 3, 2 / 3]))
        if w > h * g.uniform(0.75, 1.35):
            m = u0 + w * t
            split((u0, m, v0, v1), d - 1, least, out), split((m, u1, v0, v1), d - 1, least, out)
        else:
            m = v0 + h * t
            split((u0, u1, v0, m), d - 1, least, out), split((u0, u1, m, v1), d - 1, least, out)
    gaps = [(np.array(p) / np.linalg.norm(p), s) for p, s in (((0.75, 0.35, 0.65), 0.52), ((-0.8, -0.2, 0.5), 0.36), ((0.1, -0.9, -0.5), 0.40), ((-0.2, 0.5, -0.9), 0.44))]
    for j, (R, deep, d, least, spare) in enumerate(((SHELLS[0], 62.0, 6, 0.16, 0.05), (SHELLS[1], 44.0, 5, 0.20, 0.30), (SHELLS[2], 40.0, 4, 0.26, 0.22))):
        for M in F:
            n = M[0]
            U = np.array([n[1], n[2], n[0]]) * 1.0
            V = np.cross(n, U)
            todo = []
            split((-1.0, 1.0, -1.0, 1.0), d, least, todo)
            for q in todo:
                mid = n + np.tan((q[0] + q[1]) * np.pi / 8) * U + np.tan((q[2] + q[3]) * np.pi / 8) * V
                mid /= np.linalg.norm(mid)
                if g.random() < spare:
                    continue
                if j == 0 and any(np.arccos(np.clip(mid @ p, -1, 1)) < s * g.uniform(0.75, 1.15) for p, s in gaps):
                    continue
                if j == 2 and abs(mid[1]) > 0.80:             # the innermost is open at its poles
                    continue
                up = float(g.choice([0.0, 0.0, 14.0, 26.0, -18.0])) * R / 1000.0
                tile(c, n, U, V, q, R - deep, R + up, "plate" if g.random() < 0.8 else "accent", inset=0.007 + 0.002 * j)
    for p, s in gaps:                                        # what broke out of the gaps drifts before them
        for _ in range(9):
            q = p + g.normal(0, 0.30, 3)
            q /= np.linalg.norm(q)
            r = g.uniform(1025, 1110)
            A, B = basis(q, g.normal(0, 1, 3))
            M = np.eye(4)
            M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = A, B, q, q * r
            with c.at(M, turn("x", g.uniform(-50, 50)), turn("y", g.uniform(-50, 50))):
                w = g.uniform(14, 52)
                c.box((0, 0, 0), (w, w * g.uniform(0.5, 1.3), w * 0.45), {"z": "plate", "": "dark"}, bevel=0.06 * w)
    c.ball((0, 0, 0), 300, "glow", 64)
    for i, (w, r, t) in enumerate(((34, 372, 20), (22, 440, 14), (16, 486, 12))):    # hoops round the light, each about its own axis
        with c.at(turn("x", 24 + 47 * i), turn("y", 31 * i)):
            c.lathe([(-w / 2, r), (w / 2, r), (w / 2, r - t), (-w / 2, r - t)], 144, ["accent", "dark", "plate", "dark"], closed=True)
            for a in parts.around(12, 7 * i):
                with c.at(turn("z", a), move(r, 0, 0)):
                    c.box((0, 0, 0), (t * 1.5, 34, w * 1.3), "accent", bevel=4)


def glyphs(out, spec, rng):
    """The sphere's stones: dark, worn, cut with a script of rings, combs and paths that shines a little."""
    rgb, Canvas, noise = atlas.rgb, atlas.Canvas, atlas.noise
    stone, brass, glow = rgb(spec["hull"]), rgb(spec["accent"]), rgb(spec.get("bloom", "ffc060"))
    for reg, (w, h), base, metal in (("plate", (1536, 1536), stone, 0.25), ("accent", (768, 768), brass, 0.85)):
        c = Canvas(w, h, base, 0.5, metal)
        n, f = noise(rng, h, w, 200, 5), noise(rng, h, w, 16, 3)
        c.a *= (0.55 + 0.75 * n)[..., None] * (0.86 + 0.28 * f)[..., None]
        c.z = 5 * n + 2.0 * f
        c.r = np.clip(0.30 + 0.4 * f, 0.15, 0.9)
        cell = 96

        def cut(x, y, a, b, lit):
            c.rect(x, y, a, b, col=glow * (0.9 if lit else 0.25), emis=0.85 if lit else 0.0, dz=-7, metal=0.0)
        for y in range(0, h, cell):
            for x in range(0, w, cell):
                lit = rng.random() < 0.34
                q = int(rng.integers(8))
                m = cell // 2
                k = 5
                if q == 0:                                    # rings
                    for r in (34, 22, 9):
                        c.disc(x + m, y + m, r, r - k, col=glow * (0.9 if lit else 0.25), emis=0.85 if lit else 0.0, dz=-7)
                elif q == 1:                                  # a comb
                    cut(x + 14, y + 18, 68, k, lit)
                    for i in range(5):
                        cut(x + 14 + 16 * i, y + 18, k, int(rng.integers(20, 58)), lit)
                elif q == 2:                                  # a path that turns
                    cut(x + 14, y + 14, k, 68, lit), cut(x + 14, y + 78, 40, k, lit), cut(x + 50, y + 38, k, 44, lit), cut(x + 50, y + 38, 32, k, lit)
                elif q == 3:                                  # points
                    for i in range(3):
                        for j in range(3):
                            if rng.random() < 0.7:
                                c.disc(x + 24 + 24 * i, y + 24 + 24 * j, 6, col=glow * (0.9 if lit else 0.25), emis=0.85 if lit else 0.0, dz=-6)
                elif q == 4:                                  # half a ring and a stroke
                    c.disc(x + m, y + m, 34, 28, col=glow * (0.9 if lit else 0.25), emis=0.85 if lit else 0.0, dz=-7)
                    c.rect(x + 4, y + m, cell - 8, m, col=base * 0.7, emis=0.0)
                    cut(x + m - 2, y + 20, k, 62, lit)
                elif q == 5:                                  # ladders
                    for i in range(6):
                        cut(x + 20 + 5 * (i % 2), y + 14 + 12 * i, 46, k - 1, lit)
        for x in range(0, w, 4 * cell):                       # broad joints
            c.rect(x, 0, 7, h, mul=0.4, dz=-6)
        for y in range(0, h, 4 * cell):
            c.rect(0, y, w, 7, mul=0.4, dz=-6)
        for _ in range(26 if w > 800 else 9):                 # cracks
            x, y, a = rng.uniform(0, w), rng.uniform(0, h), rng.uniform(0, 6.28)
            for _ in range(int(rng.integers(30, 130))):
                c.rect(x, y, 3, 3, mul=0.35, dz=-5, emis=0.0)
                a += rng.normal(0, 0.25)
                x, y = x + 3 * np.cos(a), y + 3 * np.sin(a)
        out[reg] = c
    c = Canvas(384, 384, glow, 0.3, 0.0)
    n = noise(rng, 384, 384, 60, 5)
    c.a *= (0.55 + 0.75 * n)[..., None]
    c.a = np.clip(c.a + 0.35 * np.clip(n - 0.5, 0, 1)[..., None], 0, 1)
    c.e[:] = 1.0
    out["glow"] = c


# ---- the lanterns -----------------------------------------------------------------------------------------------------
def paper(c, prof, n, cell, ribs=True, squash=1.0):
    """A body of paper round Y from a profile (y, r): a lit picture over it, thin hoops, a wooden foot and lid."""
    p = np.asarray(prof, float)
    x, y, w, h = c.window("can", cell)
    a = np.linspace(0, 2 * np.pi, n + 1)
    P = np.stack([p[:, 1:] * np.cos(a), np.repeat(p[:, :1], n + 1, 1), p[:, 1:] * np.sin(a) * squash], -1)
    U = grown.tri(np.linspace(0, 4, n + 1))
    V = (p[:, 0] - p[0, 0]) / (p[-1, 0] - p[0, 0])
    T = np.stack(np.broadcast_arrays(x + 4 + U * (w - 8), (y + h - 4 - V * (h - 8))[:, None]), -1)
    du, dv = np.gradient(P, axis=1), np.gradient(P, axis=0)
    du[:, 0] = du[:, -1] = 0.5 * (P[:, 1] - P[:, -2])
    N = np.cross(dv, du)
    N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-9)
    c.grid(P[:, ::-1], T[:, ::-1], N[:, ::-1])
    with c.at(UP):
        if ribs:
            for q in p[2:-2:3]:
                c.lathe([(q[0] - 0.03, q[1] + 0.005), (q[0] + 0.03, q[1] + 0.02)], n, "truss")
        for q, s in ((p[0], -1), (p[-1], 1)):
            c.lathe([(q[0] - 0.08, 0.02), (q[0] - 0.08, q[1] * 1.08), (q[0] + 0.08, q[1] * 1.08), (q[0] + 0.08, 0.02)], n // 2, "accent")


def box_lantern(c, n, r, h, cell, twist=0.0):
    """A lantern of flat panes between slender posts."""
    for i in range(n):
        a0, a1 = 2 * np.pi * i / n, 2 * np.pi * (i + 1) / n
        p, q = np.array([np.cos(a0), np.sin(a0)]) * r, np.array([np.cos(a1), np.sin(a1)]) * r
        t = np.radians(twist)
        R = np.array([[np.cos(t), -np.sin(t)], [np.sin(t), np.cos(t)]])
        u, v = R @ p, R @ q
        c.face((q[0], -h / 2, q[1]), (p[0], -h / 2, p[1]), (u[0], h / 2, u[1]), (v[0], h / 2, v[1]), "can", fit=cell)
        c.struts([(p[0], -h / 2 - .08, p[1])], [(u[0], h / 2 + .08, u[1])], 0.045, "accent")
        for y, s, e in ((-h / 2, p, q), (h / 2, u, v)):
            c.struts([(s[0], y, s[1])], [(e[0], y, e[1])], 0.05, "accent")
    with c.at(UP):
        c.lathe([(h / 2 - 0.01, 0.02), (h / 2, r * 1.12), (h / 2 + 0.28 * r, r * 0.45), (h / 2 + 0.40 * r, 0.02)], n, "accent")
        c.lathe([(-h / 2 - 0.06, 0.02), (-h / 2 - 0.06, r), (-h / 2, r)], n, "accent")


def lanterns(c):
    """A festival's lanterns: 27 of paper on frames of wood, no two alike, two to three metres high.  In the cells of a
    kit (kits.py), +Y up."""
    g = c.rng
    t = np.linspace(0, 1, 9)
    e = np.linspace(-1, 1, 9)

    def globe(cell, sq=1.0):
        return lambda c: paper(c, np.stack([np.sin(e * 1.35) * sq, np.cos(e * 1.35)], 1), 16, cell)

    def drum_(cell, r, h, belly):
        return lambda c: paper(c, np.stack([(t - 0.5) * h, r * (1 + belly * np.sin(np.pi * t))], 1), 16, cell)

    def gourd(cell):
        return lambda c: paper(c, np.stack([(t - 0.5) * 2.6, 0.34 + 0.62 * np.exp(-((t - 0.28) / 0.17) ** 2) + 0.38 * np.exp(-((t - 0.76) / 0.12) ** 2)], 1), 16, cell)

    def flat(cell):
        return lambda c: box_lantern(c, 4, 0.95, 1.9, cell)

    def many(n, r, h, cell, w=0.0):
        return lambda c: box_lantern(c, n, r, h, cell, w)

    def star(n, cell):
        def f(c):
            for s in (-1, 1):
                for i in range(2 * n):
                    a0, a1 = np.pi * i / n + np.pi / 2, np.pi * (i + 1) / n + np.pi / 2
                    r0, r1 = (1.35, 0.56) if i % 2 == 0 else (0.56, 1.35)
                    p, q = (r0 * np.cos(a0), r0 * np.sin(a0), 0), (r1 * np.cos(a1), r1 * np.sin(a1), 0)
                    m = (0, 0, 0.46 * s)
                    x, y, w, h = c.window("can", cell)
                    T = np.array([[(x + w * .5, y + h * .5), (x + w * .1, y + h * .9), (x + w * .9, y + h * .9), (x + w * .5, y + h * .5)]])
                    P = [m, p, q, m] if s > 0 else [m, q, p, m]
                    c.quads([P], T)
                    c.struts([p], [q], 0.03, "accent"), c.struts([p], [m], 0.022, "accent")
        return f

    def fish(cell):
        def f(c):
            z = np.linspace(-1.35, 1.35, 11)
            r = 0.62 * np.sin(np.pi * np.clip((z + 1.5) / 2.95, 0, 1)) ** 0.8 + 0.03
            with c.at(turn("x", -90), turn("z", 0)):
                paper(c, np.stack([z, r], 1), 14, cell, squash=1.35)
            for s in (-1, 1):
                x, y, w, h = c.window("can", cell)
                T = [[(x + 10, y + 10), (x + w - 10, y + 10), (x + w - 10, y + h - 10), (x + 10, y + h - 10)]]
                for P in ([(0.02 * s, 0, 1.25), (0.02 * s, 0.75, 1.85), (0.02 * s, 0.1, 1.60), (0.02 * s, -0.75, 1.85)], [(0.02 * s, 0.70, -0.5), (0.02 * s, 1.15, 0.25), (0.02 * s, 0.95, 0.5), (0.02 * s, 0.65, 0.55)]):
                    c.quads([P if s > 0 else P[::-1]], T if s > 0 else [T[0][::-1]])
                c.ball((0.50 * s, 0.28, -0.95), 0.12, "dark", 10)
        return f

    def boat(cell):
        def f(c):
            z = np.linspace(-1.5, 1.5, 9)
            b = 0.62 * (1 - np.abs(z / 1.55) ** 2.4)
            y = -0.55 + 0.45 * np.abs(z / 1.5) ** 2.2
            for s in (-1, 1):
                P = np.stack([np.stack([s * b * k, y + 0.62 * k ** 1.6 * (1 - 0.2 * np.abs(z / 1.5)), z], 1) for k in np.linspace(0.02, 1, 4)])
                patch(c, P, "accent", 1.0, 1.0, flip=s < 0), patch(c, P * (0.95, 1, 1) + (0, 0.02, 0), "accent", 1.0, 1.0, flip=s > 0)
            c.face((-0.5, -0.12, 1.0), (0.5, -0.12, 1.0), (0.5, -0.12, -1.0), (-0.5, -0.12, -1.0), "accent")
            with c.at(move(0, 0.58, 0), size(0.62)):
                box_lantern(c, 4, 0.9, 1.9, cell)
            c.lamp((0, 0.55, 1.42), 0.16, "warm"), c.lamp((0, 0.55, -1.42), 0.16, "warm")
        return f

    def lotus(cell):
        def f(c):
            for q, (n, L, op) in enumerate(((8, 1.35, 1.10), (8, 1.15, 0.72), (6, 0.95, 0.36))):
                for i in range(n):
                    w0 = 2 * np.pi * (i + 0.5 * q) / n
                    v, s = np.linspace(-1, 1, 4), np.linspace(0, 1, 6)
                    half = 0.42 * np.sin(np.pi * np.clip(0.10 + 0.88 * s, 0, 1)) ** 0.7
                    out_, up = L * np.sin(op * (0.55 + 0.5 * s)) * s, L * np.cos(op * (0.55 + 0.5 * s)) * s
                    d, e = np.array([np.cos(w0), 0, np.sin(w0)]), np.array([-np.sin(w0), 0, np.cos(w0)])
                    P = np.stack([d * (o + 0.12) + np.array([0, u - 0.6, 0]) + e * (v * h)[:, None] + np.array([0, 0.18, 0]) * (v * v * h)[:, None] for o, u, h in zip(out_, up, half)])
                    x, y, ww, hh = c.window("can", cell)
                    U, V = np.meshgrid(0.5 + 0.5 * v, s)
                    T = np.stack([x + 5 + U * (ww - 10), y + hh - 5 - V * (hh - 10)], -1)
                    c.grid(P, T)
            c.ball((0, -0.25, 0), 0.24, "glow", 14)
            with c.at(UP):
                c.lathe([(-0.72, 0.02), (-0.72, 0.6), (-0.60, 0.72)], 16, "accent")
        return f

    def wheel(cell):                                          # home, in paper: a ring with six spokes
        def f(c):
            with c.at(turn("x", 24)):
                a = np.linspace(0, 2 * np.pi, 25)
                b = np.linspace(0, 2 * np.pi, 7)
                P = np.stack([(1.1 + 0.26 * np.cos(b))[:, None] * np.cos(a), np.repeat(0.26 * np.sin(b)[:, None], 25, 1), (1.1 + 0.26 * np.cos(b))[:, None] * np.sin(a)], -1)
                x, y, w, h = c.window("can", cell)
                T = np.stack(np.broadcast_arrays(x + 5 + grown.tri(np.linspace(0, 8, 25)) * (w - 10), (y + 5 + grown.tri(np.linspace(0, 2, 7)) * (h - 10))[:, None]), -1)
                N = np.stack([np.cos(b)[:, None] * np.cos(a), np.repeat(np.sin(b)[:, None], 25, 1), np.cos(b)[:, None] * np.sin(a)], -1)
                c.grid(P[:, ::-1], T[:, ::-1], N[:, ::-1])
                k = np.radians(parts.around(6))
                c.struts(np.zeros((6, 3)), np.stack([np.cos(k), 0 * k, np.sin(k)], 1) * 0.9, 0.05, "accent")
                with c.at(size(0.34)):
                    globe(cell)(c)
        return f

    def ship(cell):                                           # and a ship: a spindle with vanes of paper
        def f(c):
            z = np.linspace(-1.5, 1.5, 11)
            with c.at(turn("x", -90)):
                paper(c, np.stack([z, 0.10 + 0.34 * np.exp(-((z - 0.6) / 0.5) ** 2) + 0.26 * np.exp(-((z + 0.9) / 0.35) ** 2)], 1), 12, cell)
            for a in parts.around(4, 45):
                with c.at(turn("z", a)):
                    x, y, w, h = c.window("can", cell)
                    P = [(0.15, 0, 1.1), (1.05, 0, 1.45), (1.05, 0, 0.95), (0.15, 0, 0.35)]
                    T = [(x + 9, y + 9), (x + w - 9, y + 9), (x + w - 9, y + h - 9), (x + 9, y + h - 9)]
                    c.quads([P, [(p[0], 0.02, p[2]) for p in P][::-1]], [T, T[::-1]])
                    c.struts([(0.1, 0.01, 1.1)], [(1.05, 0.01, 1.45)], 0.03, "accent")
        return f
    kits.kit(c, 3, 4.2, [
        globe(0), drum_(1, 0.62, 2.3, 0.25), many(6, 0.85, 1.7, 2), star(5, 3), fish(4), boat(5), lotus(6), wheel(7), ship(8),
        drum_(3, 0.80, 1.6, 0.18), gourd(0), many(4, 0.95, 1.9, 7), star(8, 6), globe(5, 0.72), boat(1), lotus(3), many(8, 0.95, 1.2, 4, 22), drum_(8, 0.45, 2.7, 0.55),
        globe(2, 1.25), many(3, 1.05, 1.8, 6, 30), fish(3), star(6, 0), gourd(6), drum_(4, 0.95, 1.0, 0.10), wheel(1), ship(5), many(5, 0.9, 2.1, 0, 36)])


def papers(out, spec, rng):
    """Nine lit papers in place of the cans, brighter towards their feet, where the light sits.  They are all but white:
    a lantern's colour comes from the scene."""
    Canvas, noise = atlas.Canvas, atlas.noise
    c = Canvas(768, 768, (1.0, 1.0, 1.0), 0.9, 0.0)
    c.e[:] = 0.8
    y, x = np.mgrid[0:256, 0:256]
    for i in range(9):
        s = (slice((i // 3) * 256, (i // 3) * 256 + 256), slice((i % 3) * 256, (i % 3) * 256 + 256))
        k = np.zeros((256, 256))                              # 1 where the dark figure is
        if i == 0:                                            # slats
            k = (np.abs((x % 32) - 16) > 12.5) * 1.0
        elif i == 1:                                          # waves
            for q in range(0, 300, 32):
                k = np.maximum(k, np.clip(1.6 - np.abs(y - q - 10 * np.sin(x / 256 * 2 * np.pi * 3 + q)) / 3.0, 0, 1))
        elif i == 2:                                          # a lattice
            k = np.maximum((np.abs((x % 64) - 32) > 28) * 1.0, (np.abs((y % 64) - 32) > 28) * 1.0)
        elif i == 3:                                          # flowers
            for cx, cy, r in ((70, 80, 46), (185, 170, 56), (190, 50, 30), (60, 200, 34)):
                a = np.arctan2(y - cy, x - cx)
                d = np.hypot(x - cx, y - cy) / (r * (0.72 + 0.28 * np.cos(5 * a)))
                k = np.maximum(k, 0.65 * (d < 1) * (d > 0.28))
        elif i == 4:                                          # scales
            for q in range(-1, 9):
                for p in range(-1, 9):
                    d = np.hypot(x - p * 32 - 16 * (q % 2), y - q * 32) / 24.0
                    k = np.maximum(k, np.clip(1 - np.abs(d - 0.95) * 9, 0, 1) * (y > q * 32 - 3))
        elif i == 5:                                          # stars
            for _ in range(26):
                cx, cy, r = rng.uniform(8, 248), rng.uniform(8, 248), rng.uniform(5, 15)
                a = np.arctan2(y - cy, x - cx)
                k = np.maximum(k, (np.hypot(x - cx, y - cy) < r * (0.65 + 0.35 * np.cos(4 * a))) * 0.8)
        elif i == 6:                                          # veins from the foot
            for q in range(-5, 6):
                k = np.maximum(k, 0.7 * np.clip(1.4 - np.abs(x - 128 - q * 24 * ((255 - y) / 255.0) ** 0.7) / 1.8, 0, 1))
        elif i == 7:                                          # bands and points
            k = np.maximum((np.abs((y % 86) - 43) > 38) * 0.9, (np.hypot((x % 43) - 21, (y % 86) - 43) < 9) * 0.8)
        else:                                                 # writing
            t = atlas.text_mask(256, 256, [(w, 128, 40 + 58 * j, 46, "mm") for j, w in enumerate(("SAFE HOME", "LONG WAY", "GOOD AIR", "ALL WELL"))])
            k = 0.85 * t
        n = noise(rng, 256, 256, 14, 3)
        v = (0.52 + 0.48 * (y / 255.0) ** 0.8) * (0.86 + 0.28 * n)
        c.a[s] = np.clip(v * (1 - 0.86 * k), 0, 1)[..., None]
        c.e[s] = np.clip(v * (1 - 0.80 * k), 0.05, 1)
        c.z[s] = 1.5 * n
    out["can"] = c
    wood = Canvas(768, 768, atlas.rgb(spec["accent"]), 0.7, 0.0)
    n = noise(rng, 768, 768, 90, 4)
    grain = 0.5 + 0.5 * np.sin(np.mgrid[0:768, 0:768][0] / 3.1 + 9 * n)
    wood.a *= (0.6 + 0.5 * n + 0.2 * grain)[..., None]
    wood.z = 2 * grain
    out["accent"] = wood
    g = Canvas(384, 384, (1.0, 0.86, 0.62), 0.3, 0.0)
    g.e[:] = 1.0
    out["glow"] = g


# ---- the telescope ----------------------------------------------------------------------------------------------------
def telescope(c):
    """A telescope with a mirror of sixty golden segments, sixty metres across, looking along +Z; under it a shade of
    five sheets of foil, and beneath that, in the sun, everything that is warm."""
    g = c.rng
    c.frame = (np.zeros(3), 184.0)                             # the origin is the mirror's middle
    s, F = 7.4, 74.0                                           # across the flats of a segment, focal length (metres)
    bowl = lambda x, y: (x * x + y * y) / (4 * F)
    hexes = []
    for q in range(-4, 5):
        for r in range(max(-4, -q - 4), min(4, -q + 4) + 1):
            if (q, r) != (0, 0):
                hexes.append((s * (q * 0.8660254), s * (r + q / 2.0)))
    x0, y0, w, h = c.window("solar", 0)
    for i, (x, y) in enumerate(hexes):
        k = ngon(6, s / 2 * 1.1547 * 0.970)
        P = np.array([[x + a, y + b, bowl(x + a, y + b)] for a, b in k])
        m = np.array([x, y, bowl(x, y)])
        X, Y = (i % 3), (i // 3) % 2
        o = np.array([x0 + X * 256 + 128.0, y0 + Y * 256 + 128.0])
        for a in range(6):
            b = (a + 1) % 6
            T = np.array([o, o + k[a] / s * 190, o + k[b] / s * 190, o])
            nn = lambda p: np.array([-p[0] / (2 * F), -p[1] / (2 * F), 1.0]) / np.linalg.norm([p[0] / (2 * F), p[1] / (2 * F), 1.0])
            c.quads([[m, P[a], P[b], m]], [T], [[nn(m), nn(P[a]), nn(P[b]), nn(m)]])
            c.face(P[b], P[a], P[a] - (0, 0, 0.55), P[b] - (0, 0, 0.55), "truss")
        c.box(m - (0, 0, 1.2), (s * 0.5, s * 0.5, 1.3), "dark", bevel=0.2)
        c.struts(P[::2] * 0.92 + m * 0.08 - (0, 0, 0.6), np.repeat([m - (0, 0, 3.4)], 3, 0), 0.12)
    A, B = [], []
    for x, y in hexes:                                        # the backplane: a net of bars
        for a in (0, 60, 120):
            u, v = x + s * np.sin(np.radians(a)), y + s * np.cos(np.radians(a))
            if min(np.hypot(u - p, v - q) for p, q in hexes) < 0.5:
                A.append((x, y, bowl(x, y) - 3.6)), B.append((u, v, bowl(u, v) - 3.6))
                A.append((x, y, bowl(x, y) - 3.6)), B.append(((x + u) / 2, (y + v) / 2, bowl(x, y) - 6.6))
    c.struts(A, B, 0.20)
    f = np.array([0, 0, 66.0])                                # the second mirror on its three legs
    for a in (90, 210, 330):
        p = np.array([31.0 * np.cos(np.radians(a)), 31.0 * np.sin(np.radians(a)), 3.5])
        c.truss(p, f + (p * (1, 1, 0)) * 0.10, 1.1, r=0.09)
    with c.at(move(*f)):
        c.lathe([(-1.4, 4.4), (0.6, 4.4), (2.2, 2.2), (2.6, 0.02)], 48, "plate")
        t = np.linspace(0.001, 1, 9)
        c.lathe(np.stack([-1.4 - 1.3 * (1 - t ** 2), 4.2 * t], 1), 48, "accent", smooth=True)
        c.greeble((-2, -2, 2.0), (4, 0, 0), (0, 4, 0), 18, 1.4)
    with c.at(move(0, 0, -1.5)):                              # the chamber behind the mirror and the dark tube before it
        c.lathe([(0, 3.1), (15, 2.4)], 40, "dark")
        c.lathe([(0, 2.9), (15, 2.2)], 40, "dark")
        c.box((0, 0, -9.5), (20, 20, 11), {"z": "dark", "": "plate"}, bevel=1.4)
        c.greeble((9, -9, -15), (-18, 0, 0), (0, 18, 0), 60, 3.0, pipes=8)
        for sx in (-1, 1):
            c.box((sx * 12.5, 0, -9), (4, 15, 8), "accent", bevel=0.6)
            c.lamp((sx * 14.8, 0, -9), 0.8, "green" if sx > 0 else "red")
    for sx in (-1, 1):                                        # the neck
        c.truss((sx * 6, -8, -10), (sx * 5, -43, -3), 3.4, r=0.22)
    c.tube((0, -8, -8), (0, -43, -2), 1.3, "pipe", 14)
    # the shade: five kites of foil, each a little smaller and higher than the last
    K = np.array([(0, 92), (30, 66), (46, 14), (34, -52), (0, -86), (-34, -52), (-46, 14), (-30, 66)], float)
    for i in range(5):
        k, y = 1.0 - 0.035 * i, -58.0 + 3.1 * i
        n = 14
        poly = []
        for a, b in zip(K, np.roll(K, -1, 0)):                # hems hollowed between the booms
            for t in np.linspace(0, 1, 7)[:-1]:
                p = a + (b - a) * t
                poly.append(p * (1 - 0.10 * np.sin(np.pi * t)) * k)
        poly = np.array(poly)
        r = np.linspace(0, 1, n + 1)[:, None, None]
        Q = np.concatenate([poly, poly[:1]])[None] * r
        sag = 1.5 * np.sin(6.0 * np.arctan2(Q[..., 1], Q[..., 0]) + i) * r[..., 0] ** 2 + 2.2 * r[..., 0] ** 2
        P = np.stack([Q[..., 0], y + sag, Q[..., 1]], -1)
        for up in (True, False):
            patch(c, P if up else P - (0, 0.10, 0), "rad", 6, 1.0, flip=up)
    for a in K:                                               # booms
        c.struts([(0, -60, 0)], [(a[0] * 1.01, -57.5, a[1] * 1.01)], 0.42, "truss")
        c.lamp((a[0] * 1.02, -56, a[1] * 1.02), 1.0, "amber")
    # the warm side: works, tanks, cells, the dish that talks to home
    with c.at(move(0, -68, 0)):
        c.box((0, 0, 0), (22, 12, 26), {"y": "dark", "": "plate"}, bevel=1.6)
        c.greeble((-10, -6, -12), (20, 0, 0), (0, 0, 24), 60, 4.0, pipes=8)
        for sx in (-1, 1):
            c.ball((sx * 15, -1, 8), 5.0, "accent", 24)
            c.ball((sx * 15, -1, -6), 5.0, "plate", 24)
            c.box((sx * 40, -4, 0), (44, 0.5, 14), {"-y": "vane", "+y": "dark", "": "truss"})
            c.struts([(sx * 11, -3, 0)], [(sx * 62, -3.6, 0)], 0.4)
            c.lamp((sx * 62.5, -4, 0), 1.0, "red")
        c.dish((0, -11, 4), (0.25, -1.0, 0.35), 8)
        c.box((0, -2, 15), (12, 7, 5), {"+z": "deck", "": "plate"}, bevel=0.8)
        with c.at(move(0, -2, 17.6)):
            c.lathe([(0, 2.4), (2.2, 2.0), (2.2, 1.2)], 24, ["dark", "hazard"])
        with c.at(move(0, -2, 20)):                           # a tender berthed there
            c.lathe([(0, 1.2), (2.0, 2.6), (9, 2.6), (11, 1.6)], 24, ["dark", "plate", "deck"])
            c.box((0, 0, 13), (6, 3.4, 5), {"z": "dark", "": "accent"}, bevel=0.5)
            c.lamp((0, 2.9, 5), 0.6, "white")


def mirrors(out, spec, rng):
    """Gold for the segments (its figure all but perfect), foil for the shade in place of radiators."""
    rgb, Canvas, noise = atlas.rgb, atlas.Canvas, atlas.noise
    c = Canvas(768, 512, rgb("f2c35a"), 0.05, 1.0)
    for i in range(6):
        s = (slice((i // 3) * 256, (i // 3) * 256 + 256), slice((i % 3) * 256, (i % 3) * 256 + 256))
        c.a[s] *= 0.95 + 0.02 * i
    out["solar"] = c
    c = Canvas(768, 384, rgb("d9c7ea"), 0.22, 0.95)
    n, f = noise(rng, 384, 768, 34, 4), noise(rng, 384, 768, 9, 3)
    c.z = 13 * np.abs(n - 0.5) * 2 + 5 * f
    c.a *= (0.70 + 0.45 * n)[..., None]
    for x in range(0, 768, 96):
        c.rect(x, 0, 3, 384, mul=0.6)
    for y in range(0, 384, 96):
        c.rect(0, y, 768, 3, mul=0.6)
    out["rad"] = c


# ---- the lighthouse ---------------------------------------------------------------------------------------------------
LENS = 196.0                                                  # height of the light over the middle of the frame, metres


def lens(c, R, h):
    """The great lens: a belt of glass, prisms above and below it that throw everything outwards."""
    m = 11
    with c.at(UP):
        for i in range(-m, m + 1):
            z0, z1 = h * (i - 0.46) / (2 * m + 1), h * (i + 0.46) / (2 * m + 1)
            r = R * np.sqrt(max(1 - (i / (m * 1.45)) ** 2, 0.05))
            k = 0.05 * R
            if i == 0:
                p = [(z0 * 3, r - k), (z0 * 2, r + 0.5 * k), (0, r + k), (z1 * 2, r + 0.5 * k), (z1 * 3, r - k)]
            elif abs(i) == 1:
                continue
            else:
                p = [(z0, r - k), (z0 if i > 0 else z1, r + 0.6 * k), (z1, r - k)]
            c.lathe(p, 72, "glow", smooth=i == 0)
        for a in parts.around(12):                            # its ribs
            t = np.linspace(-1, 1, 13)
            r = R * np.sqrt(1 - (t / 1.42) ** 2) + 0.055 * R
            q = np.stack([r * np.cos(np.radians(a)), r * np.sin(np.radians(a)), t * h / 2], 1)
            c.struts(q[:-1], q[1:], 0.018 * R, "accent")
        for z in (-h / 2, h / 2):
            c.lathe([(z - 0.03 * R, R * 0.4), (z - 0.03 * R, R * 0.80), (z + 0.03 * R, R * 0.80), (z + 0.03 * R, R * 0.4)], 72, "accent")


def beacon(c):
    """A lighthouse where three lanes cross: a lens forty metres across under a roof, a gallery, the keepers' drum, a
    long mast and the reactor far down at its foot.  Its light turns; the tower does not."""
    g = c.rng
    c.frame = (np.zeros(3), 640.0)
    with c.at(move(0, LENS, 0)):
        lens(c, 25, 48)
    with c.at(UP):
        c.lathe([(LENS + 27, 12), (LENS + 27, 37), (LENS + 31, 37), (LENS + 45, 24), (LENS + 58, 9), (LENS + 62, 9), (LENS + 66, 0.1)], 96, ["dark", "plate", "accent", "plate", "accent", "truss", "accent"])
        c.lathe([(LENS - 34, 16), (LENS - 34, 46), (LENS - 30, 48), (LENS - 27, 48), (LENS - 27, 12)], 96, ["plate", "plate", "hazard", "accent"])
        for a in parts.around(8, 22.5):                       # posts that carry the roof
            p = np.array([np.cos(np.radians(a)), np.sin(np.radians(a))]) * 33
            c.struts([np.r_[p, LENS - 27]], [np.r_[p, LENS + 28]], 0.9, "truss")
        n = 48
        k = np.radians(parts.around(n))
        ring = lambda r, z: np.stack([r * np.cos(k), r * np.sin(k), np.full(n, z)], 1)
        c.struts(ring(47, LENS - 27), ring(47, LENS - 23), 0.16)
        for z in (LENS - 25, LENS - 23):
            c.struts(ring(47, z), np.roll(ring(47, z), -1, 0), 0.18, "accent")
        # the keepers' house
        c.lathe([(LENS - 78, 20), (LENS - 72, 34), (LENS - 40, 36), (LENS - 34, 30)], 96, ["plate", "deck", "plate"])
        for z in (LENS - 66, LENS - 46):
            c.lathe([(z - 1.5, 35.4), (z - 1.5, 38), (z + 1.5, 38), (z + 1.5, 35.4)], 96, "accent", closed=False)
        # the mast: a closed trunk in a cage that widens towards the foot
        c.lathe([(-196, 11), (LENS - 76, 9)], 40, "deck")
    zs = np.linspace(LENS - 78, -190, 15)
    w = 17 + 17 * ((LENS - 78 - zs) / (LENS + 112)) ** 1.6
    for sx, sz in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
        q = np.stack([sx * w, zs, sz * w], 1)
        c.struts(q[:-1], q[1:], 1.5)
        o = np.stack([(sx * w) if sx == sz else (-sx * w), zs, (-sz * w) if sx == sz else (sz * w)], 1)
        c.struts(q, o, 0.9), c.struts(q[:-1], o[1:], 0.55), c.struts(o[:-1], q[1:], 0.55)
    for y in (70, -20, -110):                                 # platforms with stores, tanks, aerials
        r = np.interp(-y, -zs, w) * 1.5
        with c.at(UP):
            c.lathe([(y - 2, 11), (y - 2, r + 9), (y + 2, r + 9), (y + 2, 11)], 48, ["dark", "hazard", "plate"])
        for a in parts.around(5, g.uniform(0, 70)):
            with c.at(turn("y", a), move(r * 0.95, y + 2, 0)):
                q = int(g.integers(4))
                if q == 0:
                    c.ball((0, 8, 0), 7.5, "plate", 24)
                elif q == 1:
                    c.box((0, 6, 0), (12, 12, 16), "can", bevel=0.5, fit=int(g.integers(9)))
                elif q == 2:
                    c.dish((0, 9, 0), (1, 0.4, g.uniform(-.6, .6)), 9), c.struts([(0, 0, 0)], [(0, 7, 0)], 0.6)
                else:
                    c.box((0, 5, 0), (13, 10, 13), {"y": "dark", "": "deck"}, bevel=1.0)
        for a in parts.around(12):
            c.lamp((np.cos(np.radians(a)) * (r + 10), y, np.sin(np.radians(a)) * (r + 10)), 1.6, "amber")
    with c.at(UP):                                            # the reactor, its radiators, the berth
        c.lathe([(-306, 0.1), (-300, 20), (-268, 40), (-214, 40), (-196, 26)], 72, ["dark", "accent", "plate", "dark"])
        for a in parts.around(6, 30):
            with c.at(turn("z", a)):
                parts.radiators(c, -292, -206, 42, 78, (0,), panels=4)
        c.greeble((-20, -20, -198), (40, 0, 0), (0, 40, 0), 60, 14, pipes=10)
    c.lamp((0, -310, 0), 7, "red")
    for sx in (-1, 1):
        with c.at(move(sx * 62, 24, 0), turn("y", 90 * sx)):
            c.truss((0, 0, -40), (0, 0, 22), 9)
            c.box((0, 0, 28), (22, 18, 14), {"+z": "dock", "": "plate"}, bevel=1.5, fit=None)
            c.lamp((0, 13, 28), 3, "green" if sx > 0 else "red")
    with c.at(move(-62 - 92, 24, 0), turn("y", 90), size(0.55)):   # the supply boat
        ships.small_ship(c)


CLASSES = {f.__name__: f for f in (gate, medusa, relic, lanterns, telescope, beacon)}
LENGTHS = {"gate": GATE, "medusa": 1000.0, "relic": RELIC, "lanterns": 4.0, "telescope": 184.0, "beacon": 640.0}
TEXELS = {"relic": 5600.0, "lanterns": 900.0, "gate": 5200.0}
PICTURES = {"medusa": grown.pictures, "relic": glyphs, "lanterns": papers, "telescope": mirrors}
SHADES = {"lanterns": kits.shade}
