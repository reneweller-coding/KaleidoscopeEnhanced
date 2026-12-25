#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""A particle detector that stands open at the end of a cavern: one of its twelve sectors, and one bay of the cavern.

The collision point is the origin of both.  +Z looks out of the detector into the cavern, Y is up; the sector's middle
line runs along +Y.  A scene draws the sector twelve times, each time turned by thirty degrees about Z, and the bay as
often as it wants the cavern long.  Lengths are metres.

The detector is a bowl round the point: every surface looks at it.  From the middle outwards: the beam's pipe, five
rings of silicon petals, a ring of crystals, the calorimeter's brass cells, the coil's vessel, three rings of red iron
with two rings of chambers between them, the lamp ring at the wall.
"""
import numpy as np

import stuff
from bench import curve, move, rect, turn, unit
from machines import fins, grating, ladder, lamp, railing, weather
from stuff import canvas, cells, decal, fbm, metal, mix, noise, over, paint, rgb, step

T15 = np.tan(np.radians(15.0))
SPHERE = 3.55                                                    # the calorimeter's faces lie this far from the point
ROWS, COLS = 6, 5                                                # its cells in a sector
TH0, TH1 = 33.6, 67.6                                            # from this angle off the beam to that one
CR_ROWS, CR_COLS, CR0, CR1, CR_R = 6, 10, 21.0, 33.0, 3.42       # the crystals' ring
WALL = 60.0                                                      # the end wall lies this far off in the bay's file
TRACKS, RIBBON = 12, 1.4                                         # ribbons for tracks in the sector's file, the plane they lie in


# ---- pictures and materials ----------------------------------------------------------------------------------------
def board(seed, w=512, h=256, col="1f5a36"):
    """A circuit board: tracks, chips, rows of small parts, connectors, a few lamps.  Returns the picture and where it
    shines."""
    g = np.random.default_rng(seed)
    im, d = canvas(w, h, col, 255)
    c = np.array(rgb(col)) * 255
    for _ in range(150):                                         # tracks
        x, y = g.integers(0, w), g.integers(0, h)
        l = int(g.integers(20, 140))
        q = tuple(int(v) for v in np.clip(c * g.uniform(1.2, 1.7), 0, 255)) + (255,)
        if g.random() < 0.6:
            d.line([(x, y), (x + l, y), (x + l + 14, y + 14)], fill=q, width=2)
        else:
            d.line([(x, y), (x, y + l // 2)], fill=q, width=2)
    x = 14
    while x < w - 60:                                            # chips
        a, b_ = int(g.integers(26, 74)), int(g.integers(26, 84))
        y = int(g.integers(12, max(h - b_ - 40, 13)))
        for k in range(0, a, 6):
            d.rectangle([x + k, y - 5, x + k + 2, y + b_ + 5], fill=(190, 190, 186, 255))
        d.rectangle([x, y, x + a, y + b_], fill=(24, 25, 28, 255), outline=(60, 62, 66, 255))
        d.ellipse([x + 4, y + 4, x + 9, y + 9], fill=(70, 72, 76, 255))
        x += a + int(g.integers(12, 34))
    for _ in range(90):                                          # small parts
        x, y = int(g.integers(4, w - 10)), int(g.integers(4, h - 26))
        d.rectangle([x, y, x + 6, y + 3], fill=[(196, 160, 96, 255), (40, 40, 42, 255), (150, 150, 146, 255)][int(g.integers(3))])
    for k in range(int(w / 86)):                                 # connectors along the lower edge
        x = 10 + 86 * k
        d.rectangle([x, h - 24, x + 66, h - 4], fill=(210, 206, 190, 255) if g.random() < 0.5 else (30, 60, 110, 255))
        for i in range(8):
            d.rectangle([x + 5 + 8 * i, h - 18, x + 8 + 8 * i, h - 10], fill=(222, 184, 90, 255))
    lit = canvas(w, h, "000000", 0)[0]
    from PIL import ImageDraw
    e = ImageDraw.Draw(lit)
    for _ in range(9):
        x, y = int(g.integers(8, w - 12)), int(g.integers(6, 40))
        q = [(90, 255, 140, 255), (80, 190, 255, 255), (255, 190, 70, 255)][int(g.integers(3))]
        for D in (d, e):
            D.rectangle([x, y, x + 6, y + 6], fill=q)
    return im, lit


def pcb(seed, lo, hi, axes=(0, 1), frame="q", base="1f5a36"):
    """A board's picture laid over a face; its lamps shine."""
    im, lit = board(seed, col=base)
    m = decal(paint(base, 0.45, 0.5, dirt=0.3), im, lo, hi, axes, frame, rough=0.45, metal=0.15)
    a = np.asarray(lit, np.float32)[..., 3] / 255.0

    def f(p):
        r = m(p)
        x = getattr(p, frame)
        u, v = (x[:, axes[0]] - lo[0]) / (hi[0] - lo[0]), (x[:, axes[1]] - lo[1]) / (hi[1] - lo[1])
        ok = (u > 0) & (u < 1) & (v > 0) & (v < 1)
        e = np.zeros(len(u), np.float32)
        e[ok] = a[np.clip(((1 - v[ok]) * a.shape[0]).astype(int), 0, a.shape[0] - 1), np.clip((u[ok] * a.shape[1]).astype(int), 0, a.shape[1] - 1)]
        r["emis"] = 0.55 * e
        return r
    return f


def iron_red(s=0.9):
    """The yoke's iron: thick red paint, chipped where things knocked against it, seams of weld, grease run down it."""
    base = weather(paint("8f1f17", 0.34, s, 0.0, dirt=0.8, orange=3.0), "160f0d", 0.55, lines=0.0)
    bare = rgb("55504c")

    def f(p):
        r = base(p)
        a, b_ = fbm(p.p * 5.5, 4), fbm(p.p * 31, 3)
        chip = step(0.80, 0.86, 0.62 * a + 0.42 * b_ + 0.30 * step(0.80, 1.0, p.ao))
        r["col"] = mix(r["col"] * (1 + 0.10 * a)[:, None], bare * (0.8 + 0.3 * b_[:, None]), chip)
        r["rough"] = np.clip(r["rough"] + 0.10 * a + 0.15 * chip, 0.1, 0.9)
        r["metal"] = 0.7 * chip
        r["z"] = r["z"] - 0.0012 * chip
        return r
    return f


def loom(cols, pitch=0.026, axis=0, along=1):
    """A tray's floor packed with cables side by side, some crossing over: colour and relief of each."""
    pal = np.array([rgb(c) for c in cols])

    def f(p):
        u, v = p.q[:, axis], p.q[:, along]
        w = u + 0.35 * pitch * np.sin(v * 3.1 + 7 * noise(np.stack([np.floor(u / pitch / 5), v * 0.7, 0 * u], 1)))
        k = np.floor(w / pitch)
        t = (w / pitch - k) * 2 - 1
        h = np.modf(np.abs(np.sin(k * 12.9898 + 4.1) * 43758.5453))[0]
        up = np.sqrt(np.maximum(1 - t * t, 0))
        c = pal[(h * len(pal)).astype(int) % len(pal)] * (0.30 + 0.75 * up)[:, None]
        return dict(col=c, rough=np.full(len(u), 0.45), z=0.5 * pitch * up)
    return f


def shining(col, rough=0.18, s=1.0):
    """A metal that is kept clean."""
    return metal(col, rough, s, "16120e", 0.45, 0.35, metal_=1.0)


def cellmat(kind, k):
    """The housing of a calorimeter cell."""
    c = {0: "b98a35", 1: "8d6b2c", 2: "74787c", 3: "3f4347"}[kind]
    return metal(c, [0.26, 0.34, 0.30, 0.40][kind], 0.35, "120e08", 0.8, 0.6, metal_=1.0)


def tile(p):
    """The window of a cell: milky plastic that shines when something has hit it."""
    a = fbm(p.p * 9, 3)
    n = len(a)
    return dict(col=np.float32([0.175, 0.235, 0.270]) * (1 + 0.16 * a)[:, None], rough=0.34 + 0.10 * a, metal=np.zeros(n), emis=np.full(n, 1.0), z=0.0015 * a)


def crystal(p):
    """A crystal's face: dark clear blue, its edges bright, a glint inside; it can shine."""
    a, b = fbm(p.p * 14, 3), cells(p.p * 34, k=2)[1]
    n = len(a)
    c = mix(np.broadcast_to(np.float32([0.050, 0.120, 0.200]), (n, 3)), np.float32([0.22, 0.48, 0.62]), 0.35 * step(0.2, 0.9, a) + 0.45 * step(0.10, 0.02, b))
    return dict(col=c, rough=0.10 + 0.05 * a, metal=np.full(n, 0.25), emis=np.full(n, 0.80), z=0.002 * a)


def silicon(p):
    """A sensor: a dark mirror with strips finer than one sees, bonded along its edge."""
    a = fbm(p.p * 3, 2)
    n = len(a)
    s = np.abs(np.modf(p.q[:, 0] / 0.012 + 500)[0] - 0.5) * 2
    c = mix(np.broadcast_to(np.float32([0.085, 0.070, 0.130]), (n, 3)), np.float32([0.20, 0.15, 0.24]), 0.5 * step(0.7, 0.95, s) + 0.2 * a)
    return dict(col=c, rough=0.12 + 0.03 * a, metal=np.full(n, 0.9))


# ---- the sector -----------------------------------------------------------------------------------------------------
def wedge(y0, y1, gap, lift=0.0):
    """The outline of a sector's plate between two heights, its sides a gap from the sector's borders."""
    a, c = y0 * T15 - gap, y1 * T15 - gap
    return np.array([(-a, y0 - lift), (a, y0 - lift), (c, y1 - lift), (-c, y1 - lift)])


def at_cell(theta, phi, R):
    """The frame on the bowl: x along the ring, y away from the beam, z towards the point."""
    m = np.eye(4)
    t = np.radians(theta)
    m[:3, 1] = (0, np.cos(t), np.sin(t))
    m[:3, 2] = (0, -np.sin(t), np.cos(t))
    m[:3, 3] = (0, R * np.sin(t), -R * np.cos(t))
    return turn("z", -phi) @ m


def bolt(b, x, y, z, r, mat, h=None):
    """A hexagon bolt on a washer, standing up along z."""
    with b.at(move(x, y, z), turn("x", 90)):
        b.lathe([(r * 1.55, 0), (r * 1.55, r * 0.18), (r * 0.9, r * 0.18)], mat, 8)
        b.lathe([(r, r * 0.15), (r, h or r * 0.95), (0, h or r * 0.95)], mat, 6)


def iron(b, y0, y1, z0, z1, red, steel, dark, seed):
    """One plate of the yoke, its face leaning to the point: y0, z0 its inner edge, y1, z1 the outer one."""
    g = np.random.default_rng(seed)
    a = np.degrees(np.arctan2(z1 - z0, y1 - y0))
    L = float(np.hypot(z1 - z0, y1 - y0))
    gap = 0.17
    w0, w1 = y0 * T15 - gap, y1 * T15 - gap
    with b.at(move(0, y0, z0), turn("x", a)):
        o = np.array([(-w0, 0), (w0, 0), (w1, L), (-w1, L)])
        with b.at(move(0, 0, -0.60)):
            b.plate(o, 1.2, red, bevel=0.035)
        # a wear strip along both edges, bolted
        for y, w in ((0.085, w0 + 0.085 * (w1 - w0) / L), (L - 0.085, w1 - 0.085 * (w1 - w0) / L)):
            b.box((0, y, 0.012), (2 * w - 0.10, 0.085, 0.030), steel, 0.006, "x")
            n = max(int(2 * w / 0.26), 3)
            for i in range(n):
                bolt(b, (i + 0.5) / n * (2 * w - 0.14) - w + 0.07, y, 0.027, 0.020, steel)
        # bolts as thick as an arm that hold it to its neighbours, a seam of weld
        for sx in (-1, 1):
            for y, w in ((0.24, w0), (L - 0.24, w1)):
                bolt(b, sx * (w - 0.13), y, 0.0, 0.034, steel)
        b.pipe(np.stack([np.linspace(-w0 * 0.55, w0 * 0.55, 15), L * 0.5 + 0 * np.linspace(0, 1, 15), np.full(15, 0.002)], 1), 0.010, red, 5, caps=False)
        # what is screwed to its face: junction boxes, a duct, a handle
        n = int(round(2 * w1 / 0.75))
        for i in range(n):
            x = ((i + 0.5) / n - 0.5) * 2 * (w0 - 0.10) + g.uniform(-0.05, 0.05)
            k = g.integers(4)
            y = L / 2 + g.uniform(-0.05, 0.05)
            if k == 0:                                           # a box with sockets
                b.box((x, y, 0.07), (0.34, 0.22, 0.14), dark, 0.012, "x")
                for j in range(4):
                    b.tube((x - 0.12 + 0.08 * j, y, 0.14), (x - 0.12 + 0.08 * j, y, 0.165), 0.024, steel, n=8)
            elif k == 1:                                         # a bright box with a lid
                b.box((x, y, 0.05), (0.26, 0.26, 0.10), paint("c9ccc8", 0.4, 0.5), 0.012)
                b.box((x, y, 0.105), (0.20, 0.20, 0.014), steel, 0.004)
            elif k == 2:                                         # a lifting eye
                b.box((x, y, 0.02), (0.20, 0.20, 0.04), steel, 0.008)
                a_ = np.linspace(0, np.pi, 9)
                b.pipe(np.stack([x + 0.055 * np.cos(a_), np.full(9, y), 0.04 + 0.085 * np.sin(a_)], 1), 0.018, steel, 7)
            else:                                                # valves on a pipe
                b.tube((x - 0.18, y - 0.05, 0.05), (x + 0.18, y - 0.05, 0.05), 0.020, steel, n=8)
                for j in (-1, 1):
                    with b.at(move(x + 0.09 * j, y - 0.05, 0.05), turn("x", 90)):
                        b.lathe([(0.030, -0.025), (0.030, 0.025), (0, 0.025)], steel, 8)
                        b.lathe([(0.008, 0.02), (0.008, 0.050), (0.040, 0.050), (0.040, 0.064), (0, 0.064)], paint("c4941c", 0.4, 0.3), 12)


def chamber(b, y0, y1, zf, alu, dark, steel, white, seed):
    """A muon chamber between two plates of iron: its ends full of boards and cables, a lamp along it."""
    g = np.random.default_rng(seed)
    ym, h = (y0 + y1) / 2, y1 - y0
    w = ym * T15 - 0.20
    with b.part(fine=0.6):
        b.box((0, ym, zf - 0.45), (2 * w, h - 0.035, 0.90), alu, 0.012, "x")
    b.box((0, y0 + 0.055, zf + 0.02), (2 * w - 0.03, 0.05, 0.045), alu, 0.006, "x")
    b.box((0, y1 - 0.055, zf + 0.02), (2 * w - 0.03, 0.05, 0.045), alu, 0.006, "x")
    # boards standing in a row, between them the lamp
    n = max(int(round(2 * w / 0.40)), 3)
    for i in range(n):
        x = ((i + 0.5) / n - 0.5) * 2 * (w - 0.05)
        s = 2 * (w - 0.05) / n
        if i == n // 2 and n % 2 == 1:
            continue
        with b.at(move(x, ym + 0.055, zf + 0.055), turn("x", -12)):
            c = str(g.choice(["1f5a36", "1f5a36", "1c4a63", "2a2d33"]))
            b.box((0, 0, 0), (s * 0.84, h * 0.46, 0.012), pcb(int(g.integers(1 << 30)), (-s * 0.42, -h * 0.23), (s * 0.42, h * 0.23), base=c), 0.0)
            b.box((s * 0.18, h * 0.05, 0.020), (s * 0.24, h * 0.15, 0.030), fins("8a8f94", "17181a", 0.016, 0), 0.0)
    b.box((0, y0 + 0.115, zf + 0.055), (2 * w * 0.80, 0.030, 0.030), steel, 0.004, "x")
    b.box((0, y0 + 0.115, zf + 0.074), (2 * w * 0.78, 0.022, 0.014), white, 0.004, "x")
    # ribbon cables that loop over to the border's tray
    for i in range(5):
        x0 = g.uniform(-w * 0.8, w * 0.75)
        c = str(g.choice(["b9bcc0", "8f949a", "c06a2a", "3a5f9c", "5a5e64"]))
        P = curve([(x0, ym + 0.06, zf + 0.09), (x0 + 0.05, ym - 0.02, zf + g.uniform(0.15, 0.22)), (0.5 * (x0 + w), ym - 0.05 + g.uniform(-0.04, 0.04), zf + g.uniform(0.12, 0.18)),
                   (w + 0.02, ym - 0.02 + g.uniform(-0.05, 0.05), zf + 0.13), (w + 0.17, ym + 0.02, zf + 0.10)], 13)
        b.sweep(P, rect(0.050, 0.007), paint(c, 0.5, 0.2), up=(0, 0.5, 1.0), caps=False)


def bundle(b, line, n, r, spread, rng, cols, steel, clamp=0.55, dark=None):
    """A bundle of cables laid along a line of points, held by clamps."""
    P = curve(line, 40)
    d = unit(np.gradient(P, axis=0))
    s = unit(np.cross(d, np.array([0.0, 0.0, 1.0])))
    u = np.cross(s, d)
    for i in range(n):
        o, h = rng.uniform(-1, 1) * spread, abs(rng.normal(0, 0.5)) * spread * 0.7
        t = np.linspace(0, 1, len(P))
        w = 0.35 * spread * np.sin(t * rng.uniform(5, 14) + rng.uniform(0, 6))
        q = P + s * (o + w)[:, None] + u * (h + 0.3 * w)[:, None]
        b.pipe(q[::3], r * rng.uniform(0.7, 1.35), paint(str(rng.choice(cols)), 0.42, 0.15, dirt=0.6), 6, caps=False)
    if clamp:
        L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
        for l in np.arange(clamp * 0.6, L[-1], clamp):
            i = int(np.searchsorted(L, l))
            m = np.eye(4)
            m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = s[i], d[i], np.cross(s[i], d[i]), P[i]
            with b.at(m):
                k = np.sign(m[:3, 2] @ u[i]) or 1.0
                b.box((0, 0, k * (spread * 0.95 + r)), (2 * spread + 5 * r, 0.05, 0.016), steel, 0.004, "x")
                for x in (-1, 1):
                    b.box((x * (spread + 2.4 * r), 0, k * spread * 0.4), (0.014, 0.05, spread * 1.2 + 2 * r), steel, 0.0, "z")


def sector(b):
    """One twelfth of the detector."""
    g = b.rng
    red = iron_red()
    steel, alu = metal("9ea3a8", 0.34, 0.8, grime=0.6), metal("b9bfc4", 0.40, 0.9, grime=0.65, metal_=0.85)
    dark, black = paint("24272b", 0.5, 0.6), paint("101114", 0.7, 0.6)
    chrome = shining("c6ccd2", 0.16, 1.2)
    copper = shining("b0683a", 0.26, 0.5)
    white = lamp("fff2dc")
    CABLE = ["a8521c", "1b3f78", "141518", "24513a", "5d6166", "141518", "1d1f23", "8a8f94", "7c1f1a", "2a2d32", "b08a2c"]
    with b.at(move(0, 0, -1.72)), b.part(fine=0.2):              # what one sees between the plates: darkness
        b.plate(wedge(3.60, 7.30, 0.0), 0.05, black, back=False)
    # three rings of iron, two of chambers between them
    iron(b, 6.05, 6.95, 0.00, 0.36, red, steel, dark, 11)
    iron(b, 4.98, 5.65, -0.62, -0.35, red, steel, dark, 23)
    iron(b, 4.00, 4.55, -1.17, -0.95, red, steel, dark, 37)
    chamber(b, 5.67, 6.03, -0.42, alu, dark, steel, white, 5)
    chamber(b, 4.57, 4.96, -1.02, alu, dark, steel, white, 6)
    # the coil's vessel: bright steel, a flange with bolts, pipes
    with b.at(turn("x", 90)):
        b.lathe([(3.94, -2.4), (3.94, -1.58), (3.89, -1.42), (3.80, -1.31), (3.68, -1.26), (3.56, -1.29), (3.46, -1.38), (3.41, -1.55), (3.41, -2.4)], shining("8b9197", 0.30, 1.6), 15, arc=(165, 195), crease=50)
        b.lathe([(3.965, -1.92), (3.965, -1.72), (3.94, -1.70)], steel, 15, arc=(165, 195))
        b.lathe([(3.755, -1.262), (3.745, -1.235), (3.615, -1.235), (3.605, -1.262)], steel, 15, arc=(165, 195), crease=20)
    for i in range(10):
        with b.at(turn("z", -(i - 4.5) * 3.0)):
            bolt(b, 0, 3.68, -1.235, 0.021, chrome)
    for r, y in ((0.030, 3.985), (0.022, 4.045)):
        P = np.array([(y * np.sin(t), y * np.cos(t), -1.30 + 0.0 * t) for t in np.radians(np.linspace(-15, 15, 9))])
        b.pipe(P, r, copper, 8, caps=False)
    # the calorimeter: cells of brass and steel round milky windows
    with b.at(turn("x", 90)):
        t = np.radians(np.linspace(TH1 + 1.2, TH0 - 0.6, 9))
        b.lathe(np.stack([(SPHERE + 0.10) * np.sin(t), -(SPHERE + 0.10) * np.cos(t)], 1), black, 12, arc=(165, 195), soft=True)
    with b.part(fine=1.35):
        dt, dp = (TH1 - TH0) / ROWS, 30.0 / COLS
        for i in range(ROWS):
            th = TH0 + (i + 0.5) * dt
            for j in range(COLS):
                ph = (j + 0.5) * dp - 15.0
                hi, lo = np.radians(th + dt / 2), np.radians(th - dt / 2)
                h = SPHERE * np.radians(dt) / 2 - 0.010
                w1, w0 = SPHERE * np.sin(hi) * np.radians(dp) / 2 - 0.010, SPHERE * np.sin(lo) * np.radians(dp) / 2 - 0.010
                k = int(g.choice([0, 0, 0, 1, 2, 2, 3]))
                up = float(g.choice([0.0, 0.0, 0.025, 0.05]))
                with b.at(at_cell(th, ph, SPHERE - up), turn("x", g.uniform(-1.6, 1.6)), turn("y", g.uniform(-1.6, 1.6))):
                    o = np.array([(-w0, -h), (w0, -h), (w1, h), (-w1, h)])
                    m = 0.62
                    q = o * m + (0, 0.004)
                    with b.at(move(0, 0, -0.10)):
                        b.plate(o, 0.20, cellmat(k, g), (q,), 0.013, back=False)
                    with b.at(move(0, 0, -0.030)):
                        b.plate(q * 1.02, 0.02, tile, back=False)
                    if g.random() < 0.55:                            # a screw at each corner, or a cap with a cable
                        for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                            x = sx * (w0 if sy < 0 else w1) * 0.82
                            with b.at(move(x, sy * h * 0.84, 0), turn("x", 90)):
                                b.lathe([(0.011, 0), (0.011, 0.006), (0, 0.006)], chrome, 6)
                    else:
                        with b.at(move(0, h * 0.80, 0.0), turn("x", 90)):
                            b.lathe([(0.022, 0), (0.022, 0.03), (0.012, 0.034), (0, 0.034)], black, 8)
    # the ring of crystals, and the groove with pipes between it and the brass
    with b.at(turn("x", 90)):
        t = np.radians(np.linspace(CR1 + 0.9, CR0 - 0.9, 5))
        b.lathe(np.stack([(CR_R + 0.07) * np.sin(t), -(CR_R + 0.07) * np.cos(t)], 1), black, 12, arc=(165, 195), soft=True)
        for th, w in ((CR1 + 0.9, 0.034), (CR0 - 0.8, 0.028)):
            t = np.radians(th)
            r, z = CR_R * np.sin(t), -CR_R * np.cos(t)
            b.lathe([(r + w, z - 0.05), (r + w, z + 0.045), (r - w, z + 0.045), (r - w, z - 0.05)], shining("c9a04a", 0.24, 0.5), 15, arc=(165, 195))
    with b.part(fine=1.8):
        dt, dp = (CR1 - CR0) / CR_ROWS, 30.0 / CR_COLS
        for i in range(CR_ROWS):
            th = CR0 + (i + 0.5) * dt
            for j in range(CR_COLS):
                ph = (j + 0.5) * dp - 15.0
                h = CR_R * np.radians(dt) / 2 - 0.0045
                w1, w0 = (CR_R * np.sin(np.radians(th + s * dt / 2)) * np.radians(dp) / 2 - 0.0045 for s in (1, -1))
                with b.at(at_cell(th, ph, CR_R - float(g.uniform(0, 0.022))), turn("x", g.uniform(-2, 2)), turn("y", g.uniform(-2, 2)), move(0, 0, -0.05)):
                    b.plate(np.array([(-w0, -h), (w0, -h), (w1, h), (-w1, h)]), 0.10, crystal, bevel=0.007, back=False)
    # five rings of silicon petals, each over the next like the blades of a fan
    with b.part(fine=1.4):
        for r0, r1, z, n, tilt in ((0.93, 1.20, -3.36, 4, 16), (0.70, 0.96, -3.46, 3, 16), (0.49, 0.73, -3.55, 3, 15), (0.31, 0.52, -3.63, 2, 15), (0.17, 0.34, -3.70, 2, 14)):
            for j in range(n):
                ph = (j + 0.5) * 30.0 / n - 15.0
                w = np.tan(np.radians(15.0 / n)) * 1.22
                lean = np.degrees(np.arctan2(0.5 * (r0 + r1), 3.5))
                with b.at(turn("z", -ph), move(0, (r0 + r1) / 2, z), turn("x", lean), turn("y", tilt)):
                    y0, y1 = r0 - (r0 + r1) / 2, r1 - (r0 + r1) / 2
                    b.plate(np.array([(-r0 * w, y0), (r0 * w, y0), (r1 * w, y1), (-r1 * w, y1)]), 0.010, silicon, bevel=0.002)
                    b.box((0, y1 - 0.030, 0.008), (r1 * w * 1.84, 0.040, 0.007), pcb(int(g.integers(1 << 30)), (-r1 * w, -0.02), (r1 * w, 0.02), base="7a5a1c"), 0.0, "z")
                    b.box((0, y0 + 0.012, 0.007), (r0 * w * 1.7, 0.014, 0.005), shining("d0a040", 0.25, 0.3), 0.0)
    with b.at(turn("x", 90)):
        b.lathe([(1.30, -3.42), (0.75, -3.68), (0.12, -3.86)], black, 12, arc=(165, 195), soft=True)
        b.lathe([(0.155, -3.80), (0.155, -3.62), (0.120, -3.60), (0.120, -3.36), (0.150, -3.34), (0.150, -3.28), (0.070, -3.28), (0.062, -3.34), (0.062, -3.90)], chrome, 6, arc=(165, 195), crease=30)
    for i in range(2):
        with b.at(turn("z", 7.5 - 15 * i)):
            bolt(b, 0, 0.122, -3.28, 0.009, steel)
    # the lamp ring at the wall
    with b.at(turn("x", 90)), b.part(fine=0.7):
        b.lathe([(7.80, -0.6), (7.80, 0.62), (7.74, 0.70), (7.46, 0.70), (7.40, 0.64), (7.40, 0.46), (7.02, 0.40), (7.02, -0.5)], weather(paint("3a3e43", 0.42, 1.6, 0.35, "8a8d90"), "14120f", 0.5, lines=0.0), 15, arc=(165, 195), crease=30)
        b.lathe([(7.40, 0.470), (7.33, 0.452), (7.24, 0.438), (7.24, 0.425)], white, 15, arc=(165, 195), crease=80)
    for i in range(6):
        with b.at(turn("z", -(i - 2.5) * 5.0)):
            bolt(b, 0, 7.60, 0.70, 0.034, steel)
    # the border: a tray full of cables, more of them loose on top, from behind the coil to the wall
    with b.at(turn("z", -15.0)):
        P = np.array([(0, 3.80, -2.05), (0, 3.90, -1.45), (0, 4.12, -1.10), (0, 4.6, -0.90), (0, 5.3, -0.48), (0, 6.0, -0.02), (0, 7.0, 0.42), (0, 7.42, 0.74), (0, 7.75, 0.82), (0, 8.3, 0.72)])
        Q = curve(P - (0, 0, 0.16), 16)
        b.sweep(Q, rect(0.30, 0.03), loom(CABLE, 0.024), up=(0, 0.3, 1.0), caps=False)
        for s in (-1, 1):                                        # the tray's sides
            b.sweep(Q + (s * 0.158, 0, 0.045), rect(0.012, 0.13), steel, up=(0, 0.3, 1.0), caps=False)
        bundle(b, P + (0, 0, -0.055), 13, 0.0135, 0.085, g, CABLE, steel, 0.62)
        for s in (-1, 1):                                        # hoses beside them
            b.pipe(curve(P[1:-1] + (s * 0.20, 0, -0.10), 18), 0.018, copper if s < 0 else chrome, 7, caps=False)
    # ribbons for a scene to bend into the tracks of a collision: flat strips in the plane z = RIBBON, x from -1.5 to 1.5
    with b.part(fine=0.02, casts=False, group=1):
        for j in range(TRACKS):
            y = 1.0 + 0.5 * j
            x = np.linspace(-1.5, 1.5, 41)
            G = np.stack([np.stack([x, np.full(41, y + e), np.full(41, RIBBON)], 1) for e in (-0.05, 0.05)])
            b.grid(G, black, Q=G, shift=False)
    # painted light: the strips in the chambers, the ring at the wall; how much of the collision's glow a place sees
    b.near = {0: [(0, turn("z", 30.0)), (0, turn("z", -30.0))]}
    lamps = []
    for y, z, w, n, p in ((5.785, -0.26, 1.20, 7, 0.016), (4.685, -0.86, 0.92, 6, 0.016), (7.30, 0.56, 1.80, 9, 0.10)):
        for x in (np.arange(n) + 0.5) / n * 2 * w - w:
            for a in (-30.0, 0.0, 30.0):
                t = np.radians(-a)
                lamps.append(((x * np.cos(t) - y * np.sin(t), x * np.sin(t) + y * np.cos(t), z), None, p, 0.004))
    b.lamps = {0: lamps}
    i = np.arange(20) + 0.5
    ph, c = i * np.pi * (3 - np.sqrt(5)), 1 - 2 * i / 20
    b.eyes = {0: 0.20 * np.stack([np.sqrt(1 - c * c) * np.cos(ph), np.sqrt(1 - c * c) * np.sin(ph), c], 1)}


# ---- the cavern -----------------------------------------------------------------------------------------------------
FLOOR, HALF, SPRING, CROWN = -9.2, 13.0, 3.6, 14.4               # the floor, half the width, where the vault begins, its top
BAY = 6.0                                                        # a bay's length
DECKS = (-5.4, -1.9, 1.6)                                        # the galleries' floors


def section(n=26, inset=0.0):
    """The cavern's outline from the foot of its left wall over the vault to the foot of the right one."""
    a = np.radians(np.linspace(180, 0, n))
    v = np.stack([(HALF - inset) * np.cos(a), SPRING + (CROWN - SPRING - inset) * np.sin(a)], 1)
    return np.concatenate([[(-HALF + inset, FLOOR)], v, [(HALF - inset, FLOOR)]])


def lining(p):
    """Concrete panels: joints, the holes of their anchors, water that ran down, soot."""
    u, v = p.q[:, 0], p.q[:, 1]
    a, b_, run = fbm(p.p * 0.35, 4), fbm(p.p * 3.1, 4), fbm(np.stack([p.p[:, 2] * 1.6, p.p[:, 1] * 0.12, p.p[:, 0] * 0.2], 1) + 5, 4)
    c = mix(np.broadcast_to(rgb("8a867e"), p.p.shape), rgb("5c574f"), np.clip(0.42 + 0.34 * a + 0.22 * b_, 0, 1))
    c = mix(c, rgb("3a3631"), 0.55 * step(0.15, 0.8, run))
    ju, jv = (np.abs(np.modf(x / w + 1000.5)[0] - 0.5) * w for x, w in ((u, 2.2), (v, 3.0)))
    j = np.maximum(step(0.035, 0.015, ju), step(0.035, 0.015, jv))
    hu, hv = (np.modf(x / w + 1000)[0] * w - w / 2 for x, w in ((u + 0.6, 1.1), (v + 0.5, 1.0)))
    o = step(0.055, 0.035, np.hypot(hu, hv))
    c = c * (1 - 0.55 * j - 0.45 * o)[:, None]
    return dict(col=c, rough=np.clip(0.80 + 0.12 * b_ - 0.35 * step(0.35, 0.8, run), 0.2, 1), z=0.010 * b_ - 0.022 * j - 0.018 * o)


def paving(p):
    """The floor: ground concrete, worn paint, rails let into it, plates over the trench, a wet shine."""
    x, z = p.p[:, 0], p.p[:, 2]
    a, b_ = fbm(p.p * 0.6, 4), fbm(p.p * 5.5, 4)
    n = len(x)
    c = mix(np.broadcast_to(rgb("6f6d69"), (n, 3)), rgb("403e3b"), np.clip(0.45 + 0.35 * a + 0.25 * b_, 0, 1))
    rough, metal_, h = 0.46 + 0.20 * b_ + 0.18 * a, np.zeros(n), 0.004 * b_
    wear = step(0.55, 0.0, b_ + 0.5 * a)
    for x0, w, col in ((7.7, 0.075, "c79a1e"), (4.05, 0.05, "c79a1e")):
        t = step(w + 0.012, w - 0.012, np.abs(np.abs(x) - x0)) * (0.35 + 0.65 * wear)
        c = mix(c, rgb(col), t)
        rough = rough - 0.10 * t
    for x0 in (2.55, 3.45):                                      # rails
        d = np.abs(np.abs(x) - x0)
        t, slot = step(0.050, 0.044, d), step(0.085, 0.078, d)
        c = mix(mix(c, rgb("15140f"), slot), rgb("a5a8ab"), t)
        rough, metal_, h = rough * (1 - t) + 0.22 * t, metal_ + t, h - 0.03 * slot * (1 - t)
    d = np.abs(x)                                                # the trench's chequered plates
    t = step(0.72, 0.70, d)
    s = np.maximum(step(0.03, 0.012, np.abs(np.modf(z / 1.0 + 100.5)[0] - 0.5)), step(0.66, 0.68, d))
    k1, k2 = (np.abs(np.modf((x + q * z) / 0.11 + 500)[0] - 0.5) * 2 for q in (1, -1))
    dia = np.maximum(step(0.80, 0.92, k1) * step(0.55, 0.3, k2), step(0.80, 0.92, k2) * step(0.55, 0.3, k1))
    c = mix(c, rgb("4d5054") * (1 - 0.6 * s + 0.5 * dia)[:, None], t)
    rough, metal_, h = rough * (1 - t) + t * (0.42 - 0.15 * dia), metal_ + 0.8 * t, h + t * (0.004 * dia - 0.01 * s)
    j = step(0.02, 0.008, np.abs(np.modf(z / BAY + 100.5)[0] - 0.5) * BAY) * (1 - t)
    return dict(col=c * (1 - 0.5 * j)[:, None], rough=np.clip(rough, 0.16, 0.95), metal=metal_, z=h - 0.008 * j)


def cabinet(seed):
    """The picture of an electronics rack's front, and where it shines."""
    from PIL import ImageDraw
    g = np.random.default_rng(seed)
    w, h = 288, 756
    im, d = canvas(w, h, "15171a", 255)
    li, e = canvas(w, h, "000000", 0)
    y = 16
    while y < h - 40:
        k, u = str(g.choice(["crate", "crate", "unit", "unit", "fan", "blank", "panel"])), int(g.choice([36, 72, 108]))
        u = {"unit": 36, "blank": 36, "fan": 54, "panel": 54, "crate": 126}[k]
        u = min(u, h - 20 - y)
        d.rectangle([12, y, w - 12, y + u - 4], fill=(44, 47, 52, 255) if k != "blank" else (26, 28, 31, 255), outline=(10, 10, 12, 255))
        if k == "crate":                                         # a crate of cards, each with its own lamps and plugs
            for i in range(20):
                x = 18 + i * 12.6
                f = int(g.integers(34, 74))
                d.rectangle([x, y + 4, x + 10, y + u - 9], fill=(f, f, f + 3, 255) if g.random() < 0.8 else (24, 44, 74, 255))
                for q in range(int(g.integers(1, 7))):
                    yy = y + 9 + q * 9
                    col = [(70, 255, 130, 255), (70, 255, 130, 255), (80, 180, 255, 255), (255, 170, 50, 255)][int(g.integers(4))]
                    for D in (d, e):
                        D.rectangle([x + 3, yy, x + 7, yy + 4], fill=col)
                for q in range(int(g.integers(0, 4))):
                    yy = y + u - 22 - q * 14
                    d.ellipse([x + 1, yy, x + 9, yy + 8], fill=(16, 16, 18, 255))
        elif k == "unit":
            for i in range(8):
                d.line([(26 + 13 * i, y + 8), (26 + 13 * i, y + u - 12)], fill=(12, 12, 14, 255), width=5)
            t = (150, 230, 255, 255) if g.random() < 0.6 else (255, 190, 90, 255)
            if g.random() < 0.6:
                for D in (d, e):
                    D.rectangle([148, y + 9, 148 + int(g.integers(26, 62)), y + u - 14], fill=t)
            for i in range(4):
                if g.random() < 0.7:
                    for D in (d, e):
                        D.rectangle([228 + 10 * i, y + 12, 233 + 10 * i, y + 17], fill=(70, 255, 130, 255))
        elif k == "fan":
            for i in range(5):
                d.ellipse([22 + 50 * i, y + 5, 62 + 50 * i, y + 45], fill=(14, 15, 17, 255), outline=(90, 94, 98, 255), width=2)
                d.ellipse([37 + 50 * i, y + 20, 47 + 50 * i, y + 30], fill=(60, 63, 67, 255))
        elif k == "panel":
            for i in range(12):
                for q in range(2):
                    d.ellipse([22 + 21 * i, y + 7 + 20 * q, 34 + 21 * i, y + 19 + 20 * q], fill=(110, 112, 112, 255) if g.random() < 0.8 else (170, 50, 34, 255))
        y += u
    return im, li


def rack(b, x, y, z, s, seed, body):
    """A rack that stands at the wall on side s and looks into the cavern."""
    im, li = cabinet(seed)
    a = np.asarray(li, np.float32) / 255.0
    base = decal(paint("22252a", 0.5, 0.8), im, (-0.36, 0.05), (0.36, 1.98), frame="q", rough=0.45)

    def face(p):
        r = base(p)
        u, v = (p.q[:, 0] + 0.36) / 0.72, (p.q[:, 1] - 0.05) / 1.93
        ok = (u > 0) & (u < 1) & (v > 0) & (v < 1) & (p.q[:, 2] > 0.3)
        e = np.zeros(len(u), np.float32)
        q = a[np.clip(((1 - v[ok]) * a.shape[0]).astype(int), 0, a.shape[0] - 1), np.clip((u[ok] * a.shape[1]).astype(int), 0, a.shape[1] - 1)]
        e[ok] = q[:, 3] * 0.8
        r["emis"] = e
        return r
    with b.at(move(x, y, z), turn("y", -90 * s)):
        with b.part(fine=0.5):
            b.box((0, 1.02, 0), (0.80, 2.04, 0.84), body, 0.0)
        P = np.array([[(-0.38, 0.03, 0.425), (0.38, 0.03, 0.425)], [(-0.38, 2.0, 0.425), (0.38, 2.0, 0.425)]])
        with b.part(fine=2.3):
            b.grid(P, face, Q=P, shift=False)
        b.box((0.385, 1.0, 0.45), (0.02, 0.9, 0.05), metal("9a9ea2", 0.35, 0.3), 0.0)


def bay(b):
    """One bay of the cavern, and beside it, WALL metres off, the end wall the detector stands in."""
    g = b.rng
    dark, black = paint("2b2e33", 0.5, 1.5, dirt=0.6), paint("121316", 0.7, 1.0)
    steel, rib = metal("8f9499", 0.42, 2.0, grime=0.7, metal_=0.85), weather(paint("4a5057", 0.45, 2.0, 0.2, "7a4a2c"), "17130f", 0.55, lines=0.0)
    yellow, grate = weather(paint("c6951c", 0.42, 1.0, 0.25, "4a3a28"), "3a2a14", 0.5, lines=0.0), grating("6a6e73", 0.06)
    cool, warm = lamp("eaf4ff"), lamp("ffd9a0")
    TRAY = ["1b1c20", "26292e", "1b3f78", "7a4a1c", "5d6166", "24513a", "141518", "8a8f94"]
    # the lining, a rib at the bay's border
    S = section(26)
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(S, axis=0), axis=1))])
    Z = np.linspace(0, BAY, 4)
    G = np.stack([np.concatenate([S, np.full((len(S), 1), z)], 1) for z in Z])
    Q = np.stack([np.stack([L, np.full(len(S), z), 0 * L], 1) for z in Z])
    with b.part(fine=0.62, casts=False):
        b.grid(G, lining, Q=Q, shift=False)
    P = np.concatenate([section(26, 0.30), np.full((28, 1), 0.45)], 1)
    b.sweep(P, rect(0.62, 0.70), rib, up=(0, 0, 1), caps=False)
    b.sweep(np.concatenate([section(26, 0.62), np.full((28, 1), 0.45)], 1), rect(0.05, 0.95), rib, up=(0, 0, 1), caps=False)
    # the floor
    X = np.array([-HALF, -8.0, -4.5, -1.0, 1.0, 4.5, 8.0, HALF])
    G = np.array([[(x, FLOOR, z) for x in X] for z in (BAY, 0.0)])
    with b.part(fine=1.35, casts=False):
        b.grid(G, paving, Q=G, shift=False)
    for s in (-1, 1):
        for z in (1.5, 4.5):                                     # small lamps let into the floor along the way
            b.box((s * 4.55, FLOOR + 0.02, z), (0.10, 0.05, 0.70), steel, 0.0, "z")
            b.box((s * 4.55, FLOOR + 0.05, z), (0.06, 0.03, 0.62), warm, 0.0, "z")
        # galleries
        for x, w in ((8.95, 0.20), (12.7, 0.16)):
            b.box((s * x, (FLOOR + DECKS[-1]) / 2, 1.05), (w, DECKS[-1] - FLOOR, w), rib, 0.0)
        for i, y in enumerate(DECKS):
            with b.part(fine=0.8):
                b.box((s * 10.85, y, 3.0), (3.9, 0.05, BAY), grate, 0.0, "z")
            b.box((s * 8.93, y - 0.16, 3.0), (0.09, 0.32, BAY), rib, 0.0, "z")
            b.box((s * 12.0, y - 0.13, 3.0), (0.12, 0.22, BAY), rib, 0.0, "z")
            for z in (1.05, 4.05):
                b.box((s * 10.85, y - 0.13, z), (3.8, 0.20, 0.10), rib, 0.0, "x")
            b.box((s * 8.90, y + 0.10, 3.0), (0.015, 0.16, BAY), yellow, 0.0, "z")
            railing(b, [(s * 8.92, y + 0.02, 0.0), (s * 8.92, y + 0.02, BAY)], yellow, 1.12, 0.026, 1.5, mid=(0.42, 0.77))
            for z in (1.7, 4.4):                                 # tubes of light under the deck
                b.box((s * 9.9, y - 0.26, z), (0.16, 0.07, 1.55), steel, 0.0, "z")
                b.box((s * 9.9, y - 0.305, z), (0.09, 0.035, 1.45), cool, 0.0, "z")
            b.box((s * 11.35, y - 0.42, 3.0), (0.60, 0.04, BAY), loom(TRAY, 0.05, 0, 1), 0.0, "z")
        for i, y in enumerate(DECKS):                            # racks shoulder to shoulder, a gap to walk through
            gap = 2 + (i + (s > 0)) % 3
            for j in range(6):
                if j != gap:
                    rack(b, s * 12.38, y + 0.03, 1.22 + j * 0.815, s, int(g.integers(1 << 30)), dark)
        if s < 0:                                                # on the ground a vessel for cold gas on its saddles
            with b.at(move(s * 10.7, FLOOR + 1.62, 3.2), turn("x", 90)):
                b.lathe([(0, -2.25), (0.45, -2.22), (0.82, -2.08), (1.02, -1.82), (1.06, -1.6), (1.06, 1.6), (1.02, 1.82), (0.82, 2.08), (0.45, 2.22), (0, 2.25)], weather(paint("8d949a", 0.36, 2.0, 0.1), "1d1812", 0.55, lines=0.0), 26)
                for v in (-1.62, -0.5, 0.5, 1.62):
                    b.lathe([(1.08, v - 0.05), (1.10, v - 0.03), (1.10, v + 0.03), (1.08, v + 0.05)], steel, 26)
            for v in (-1.2, 1.2):
                b.box((s * 10.7, FLOOR + 0.42, 3.2 + v), (1.7, 0.84, 0.22), rib, 0.0)
            b.pipe(curve([(s * 10.7, FLOOR + 2.6, 2.2), (s * 10.7, FLOOR + 3.1, 2.2), (s * 11.1, FLOOR + 3.35, 2.2), (s * 12.6, FLOOR + 3.4, 2.2)], 14), 0.09, metal("b9bfc4", 0.25, 0.6, metal_=1.0), 9)
            with b.at(move(s * 10.7, FLOOR + 2.66, 4.1)):
                b.lathe([(0.16, 0), (0.16, 0.05), (0.06, 0.05), (0.06, 0.30), (0.17, 0.30), (0.17, 0.33), (0, 0.33)], steel, 14)
        else:                                                    # opposite, power cabinets and a pump
            for j in range(3):
                with b.at(move(s * 12.1, FLOOR, 1.5 + 1.25 * j), turn("y", -90 * s)):
                    b.box((0, 1.2, 0), (1.2, 2.3, 1.1), weather(paint("596067", 0.4, 1.2, 0.1), "1d1812", 0.4, lines=0.0), 0.02)
                    b.box((0, 1.25, 0.56), (1.0, 1.9, 0.02), fins("6a7178", "1b1d20", 0.09, 1), 0.0)
                    b.box((-0.35, 2.12, 0.575), (0.16, 0.06, 0.02), lamp("ffb040" if j else "60ff90"), 0.0)
            with b.at(move(s * 10.3, FLOOR + 0.62, 5.0), turn("z", 90)):
                b.lathe([(0, -0.75), (0.30, -0.72), (0.34, -0.6), (0.34, 0.15), (0.20, 0.2), (0.20, 0.32), (0.46, 0.36), (0.50, 0.62), (0.3, 0.7), (0, 0.72)], paint("2d5f86", 0.38, 0.8, 0.1), 18)
            b.box((s * 10.3, FLOOR + 0.13, 5.0), (1.7, 0.26, 0.8), rib, 0.0)
        ladder(b, (s * 9.25, DECKS[0], 5.35), (s * 9.25, DECKS[2] + 1.0, 5.35), (-s, 0, 0), yellow, 0.5, 0.35, 0.03)
        # the crane's rail on its corbels, ducts, trays
        b.box((s * 11.55, 5.0, 3.0), (0.36, 0.10, BAY), rib, 0.0, "z")
        b.box((s * 11.55, 5.55, 3.0), (0.36, 0.10, BAY), rib, 0.0, "z")
        b.box((s * 11.55, 5.28, 3.0), (0.08, 0.50, BAY), rib, 0.0, "z")
        b.box((s * 11.55, 5.63, 3.0), (0.10, 0.10, BAY), steel, 0.0, "z")
        with b.at(move(s * 12.2, 4.6, 0.45)):
            b.plate(np.array([(-0.9, 0.32), (0.7, 0.32), (0.7, -0.9), (0.4, -0.9), (-0.9, 0.05)]) * (s, 1), 0.5, rib)
        duct = over(metal("a7adb2", 0.30, 1.6, grime=0.6, metal_=0.9), lambda p: (step(0.88, 0.97, np.abs(np.modf((p.p[:, 2] + 0.12 * np.arctan2(p.p[:, 1] - 7.7, np.abs(p.p[:, 0]) - 9.7)) / 0.75 + 50)[0] - 0.5) * 2), dict(z=0.02, rough=0.25)))
        b.pipe([(s * 9.7, 7.7, 0.0), (s * 9.7, 7.7, 3.0), (s * 9.7, 7.7, BAY)], 0.62, duct, 18, caps=False)
        b.tube((s * 9.7, 8.3, 2.2), (s * 9.9, 11.2, 2.2), 0.03, steel, n=5, caps=False)
        b.box((s * 12.3, 3.2, 3.0), (0.70, 0.05, BAY), loom(TRAY, 0.05, 0, 1), 0.0, "z")
        b.box((s * 11.95, 3.27, 3.0), (0.015, 0.14, BAY), steel, 0.0, "z")
        for q, w in ((0.0, 0.10), (0.26, 0.07), (0.46, 0.05)):   # pipes under the vault
            b.pipe([(s * (7.6 - q), 9.7 + 0.45 * q, 0.0), (s * (7.6 - q), 9.7 + 0.45 * q, BAY)], w, [steel, paint("2d5f86", 0.4, 0.6), paint("7a2a20", 0.4, 0.6)][int(w * 100) % 3], 8, caps=False)
        # a lamp on its cable
        b.tube((s * 4.6, 9.9, 3.0), (s * 4.6, 13.7, 3.0), 0.015, black, n=4, caps=False)
        with b.at(move(s * 4.6, 9.3, 3.0)):
            b.lathe([(0.44, 0.02), (0.46, 0.06), (0.24, 0.42), (0.13, 0.62), (0, 0.64)], dark, 16)
            b.lathe([(0.0, 0.05), (0.42, 0.05)], cool, 16)
    # ---- the end wall ----
    with b.at(move(0, 0, WALL)), b.part(group=1):
        o = section(26)
        hole = np.stack([7.79 * np.cos(np.radians(np.arange(72) * 5.0)), 7.79 * np.sin(np.radians(np.arange(72) * 5.0))], 1)
        flat = lambda p: lining(stuff.Point(np.stack([p.p[:, 0], p.p[:, 1], 0 * p.p[:, 0]], 1), p.p, p.n, p.ao))
        with b.at(move(0, 0, -0.35)), b.part(casts=False, fine=1.1):
            b.plate(o, 0.7, flat, (hole,), back=False)
        for i in range(24):                                      # clamps that hold the ring
            with b.at(turn("z", 15.0 * i + 7.5)):
                b.box((0, 8.10, 0.16), (0.42, 0.62, 0.32), rib, 0.03)
                bolt(b, 0, 8.22, 0.32, 0.05, steel)
        # cables that leave the ring for the galleries: trays packed with them, a few thick ones beside
        for s in (-1, 1):
            for a, y in ((78, 1.25), (92, -2.2), (106, -5.75), (62, 3.1)):
                t = np.radians(a)
                x0, y0 = s * 8.35 * np.sin(t), 8.35 * np.cos(t)
                L = curve([(x0 * 0.945, y0 * 0.945, 0.74), (x0, y0, 0.55), (x0 + s * 0.45, y0 + 0.02, 0.35), (s * 9.9, y + 0.15, 0.32), (s * 11.6, y, 0.45), (s * 11.6, y, 3.2)], 26)
                with b.part(fine=1.8):
                    b.sweep(L, rect(0.46, 0.05), loom(TRAY + ["a8521c", "7c1f1a"], 0.045), up=(0, 0, 1), caps=False)
                d = np.gradient(L, axis=0)
                side = unit(np.cross(unit(d), (0.0, 0.0, 1.0)))
                for e in (-0.31, 0.29, 0.36):
                    b.pipe((L + side * e + 0.02 * np.sin(np.linspace(0, 9, 26) + e * 20)[:, None])[::2], 0.036, paint(str(g.choice(["16181b", "a8521c", "24513a", "1b3f78"])), 0.42, 0.2, dirt=0.5), 5, caps=False)
                for k in range(3, 24, 4):
                    b.box(L[k] - (0, 0, 0.10), (0.07, 0.80, 0.10) if abs(d[k][0]) > abs(d[k][1]) else (0.80, 0.07, 0.10), steel, 0.0)
        # doors below, a lamp over each; a stair up to the galleries
        for s in (-1, 1):
            b.box((s * 10.6, FLOOR + 1.15, 0.04), (1.5, 2.3, 0.12), weather(paint("7c8288", 0.4, 1.0), "201a14", 0.4), 0.02)
            b.box((s * 10.6, FLOOR + 2.55, 0.12), (0.9, 0.16, 0.18), warm, 0.02, "x")
        for i, (y0, y1) in enumerate(zip((FLOOR,) + DECKS[:-1], DECKS)):
            xa, xb = (9.3, 12.2) if i % 2 == 0 else (12.2, 9.3)
            n = 14
            for k in range(n):
                f = (k + 0.5) / n
                b.box((xa + (xb - xa) * f, y0 + (y1 - y0) * f, 1.15), (0.28, 0.04, 0.80), grate, 0.0, "x")
            for z in (0.74, 1.56):
                b.sweep([(xa, y0, z), (xb, y1, z)], rect(0.05, 0.22), yellow, up=(0, 1, 0), caps=False)
                b.tube((xa, y0 + 1.0, z), (xb, y1 + 1.0, z), 0.025, yellow, n=5, caps=False)
        # a work platform before the machine: scale, and the one thing that breaks its symmetry
        with b.at(move(4.3, FLOOR, 2.5)):
            H = 5.1
            for x in (-0.75, 0.75):
                for z in (-0.55, 0.55):
                    b.box((x, H / 2, z), (0.08, H, 0.08), yellow, 0.0)
            for i in range(4):
                y0, y1 = 0.35 + 1.15 * i, 1.5 + 1.15 * i
                for z in (-0.55, 0.55):
                    b.tube((-0.75, y0, z), (0.75, y1, z), 0.025, yellow, n=5, caps=False)
                    b.tube((0.75, y0, z), (-0.75, y1, z), 0.025, yellow, n=5, caps=False)
            b.box((0, H, 0), (1.8, 0.06, 1.3), grate, 0.0, "x")
            railing(b, [(-0.86, H, -0.62), (-0.86, H, 0.62), (0.86, H, 0.62), (0.86, H, -0.62)], yellow, 1.1, 0.025, 0.9, True)
            ladder(b, (0.0, 0.1, 0.66), (0.0, H + 0.9, 0.66), (0, 0, 1), yellow, 0.45, 0.32, 0.022)
            for x in (-0.75, 0.75):
                for z in (-0.55, 0.55):
                    b.lathe([(0, 0), (0.09, 0), (0.09, 0.05), (0, 0.05)], black, 10, warp=lambda G, x=x, z=z: G + (x, 0.0, z))
            b.box((0.35, H + 0.32, -0.1), (0.5, 0.45, 0.4), paint("3b5f7c", 0.45, 0.5), 0.02)
            b.box((0.35, H + 0.60, -0.1), (0.36, 0.26, 0.03), lamp("9fe0ff"), 0.0)
    # painted light: the tubes under the galleries, the lamps under the vault, the doors' lamps; neighbours shine in
    along = lambda z: move(0, 0, z)
    b.near = {0: [(0, along(BAY)), (0, along(-BAY))], 1: [(0, along(WALL)), (0, along(WALL + BAY)), (0, along(WALL + 2 * BAY))]}
    down, one = (0.0, -1.0, 0.0), []
    for s in (-1, 1):
        for y in DECKS:
            for z in (1.7, 4.4):
                one += [((s * 9.9, y - 0.34, z + e), down, 1.0, 0.02) for e in (-0.5, 0.0, 0.5)]
        one.append(((s * 4.6, 9.30, 3.0), down, 34.0, 0.1))
    shift = lambda k: [((q[0], q[1], q[2] + k), d, p, w) for q, d, p, w in one]
    b.lamps = {0: sum((shift(BAY * k) for k in (-2, -1, 0, 1, 2)), []),
               1: sum((shift(WALL + BAY * k) for k in (0, 1, 2)), []) + [((s * 10.6 + e, FLOOR + 2.5, WALL + 0.30), None, 0.5, 0.02) for s in (-1, 1) for e in (-0.3, 0.3)]}
    b.eyes = {0: [(0.0, 0.0, z) for z in (-16.0, -12.0, -9.0, -6.5, -4.0, -1.5, 1.0)], 1: [(0.0, 1.0, WALL + z) for z in (3.0, 5.0, 8.0, 12.0, 18.0)]}
    b.bounce = 160


THINGS = {"DetectorSector": (sector, 3072), "CavernBay": (bay, 3072)}
