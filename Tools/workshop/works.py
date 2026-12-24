#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Works of engineering: a server rack, a heliostat, a civil launch vehicle and its pad."""
import numpy as np

from bench import arc, curve, frame_to, move, rect, ring, size, turn, unit
from craft import _circle, sheer
from stuff import canvas, decal, fbm, font, glow, metal, mix, noise, paint, rgb, step, stone


def beam(b, p, q, w, mat, h=None):
    """A square bar from p to q."""
    p, q = np.asarray(p, float), np.asarray(q, float)
    d = unit(q - p)
    b.sweep([p, q], rect(w, h or w), mat, up=(0, 0, 1) if abs(d[2]) < 0.9 else (0, 1, 0), caps=False)


def lattice(b, x0, x1, z0, z1, y0, y1, bays, w, mat, floors=None):
    """A lattice tower: four posts, rings, a cross in every bay of every side."""
    C = [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
    ys = np.linspace(y0, y1, bays + 1)
    for x, z in C:
        beam(b, (x, y0, z), (x, y1, z), w * 1.5, mat)
    for i, y in enumerate(ys):
        for j in range(4):
            p, q = C[j], C[(j + 1) % 4]
            beam(b, (p[0], y, p[1]), (q[0], y, q[1]), w, mat)
            if i < bays:
                k = ys[i + 1]
                beam(b, (p[0], y, p[1]), (q[0], k, q[1]), w * 0.7, mat)
                beam(b, (q[0], y, q[1]), (p[0], k, p[1]), w * 0.7, mat)
        if floors and i:
            b.box(((x0 + x1) / 2, y + w / 2, (z0 + z1) / 2), (x1 - x0, w * 0.5, z1 - z0), floors, 0, "x")


# ---- the rack -------------------------------------------------------------------------------------------------------
def rack(b):
    """A server cabinet, its door taken off: servers, a drive shelf, switches with their bundles of cables, blank
    plates."""
    g = b.rng
    blk, dkg = paint("17181b", 0.45, 0.6), paint("2a2c31", 0.5, 0.6)
    W, H, D, U = 0.60, 2.0, 0.95, 0.0425
    n = 42
    f = D / 2 - 0.05
    im, d = canvas(1000, n * 88, "111215", 255)
    led = [(70, 255, 110), (255, 170, 40), (80, 170, 255), (255, 70, 50)]
    y, units = 0, []
    while y < n:
        k = str(g.choice(["one", "one", "two", "two", "disks", "switch", "blank", "four"]))
        u = {"one": 1, "two": 2, "disks": 3, "switch": 1, "blank": 1, "four": 4}[k]
        u = min(u, n - y)
        units.append((k, y, u))
        y0, y1 = (n - y - u) * 88, (n - y) * 88
        d.rectangle([4, y0 + 3, 995, y1 - 3], fill=(30, 32, 36, 255) if k != "blank" else (22, 23, 26, 255))
        if k in ("one", "two", "four"):
            for r in range(u):
                for c in range(5 if k != "four" else 3):
                    X, Y = 60 + c * 118, y0 + r * 88 + 12
                    d.rectangle([X, Y, X + 108, Y + 64], fill=(52, 55, 61, 255), outline=(12, 12, 14, 255), width=3)
                    for v in range(6):
                        d.line([(X + 10, Y + 10 + 9 * v), (X + 74, Y + 10 + 9 * v)], fill=(14, 15, 17, 255), width=4)
                    d.rectangle([X + 88, Y + 8, X + 98, Y + 18], fill=led[0] + (255,))
                    if g.random() < 0.6:
                        d.rectangle([X + 88, Y + 26, X + 98, Y + 36], fill=led[int(g.choice([0, 1, 2]))] + (255,))
            for v in range(int(9 * u)):
                d.line([(680, y0 + 14 + 9 * v), (880, y0 + 14 + 9 * v)], fill=(10, 10, 12, 255), width=4)
            for v in range(3):
                d.ellipse([905 + 22 * v, y0 + 30, 919 + 22 * v, y0 + 44], fill=led[int(g.integers(4))] + (255,))
        elif k == "disks":
            for r in range(u):
                for c in range(12):
                    X, Y = 56 + c * 74, y0 + r * 88 + 8
                    d.rectangle([X, Y, X + 66, Y + 72], fill=(58, 61, 68, 255), outline=(12, 12, 14, 255), width=3)
                    d.rectangle([X + 8, Y + 50, X + 40, Y + 60], fill=(24, 25, 28, 255))
                    d.rectangle([X + 50, Y + 50, X + 58, Y + 58], fill=led[0 if g.random() < 0.85 else 1] + (255,))
        elif k == "switch":
            for c in range(24):
                X = 90 + c * 34
                for r in range(2):
                    d.rectangle([X, y0 + 14 + r * 32, X + 26, y0 + 38 + r * 32], fill=(8, 8, 9, 255), outline=(120, 122, 126, 255), width=3)
                    d.rectangle([X + 9, y0 + 7 + r * 63, X + 16, y0 + 11 + r * 63], fill=led[0 if g.random() < 0.7 else 1] + (255,))
        y += u
    lit = np.asarray(im, np.float32)[..., :3]
    x0, y0 = -0.2425, 0.10
    base = paint("1c1d20", 0.45, 0.6)
    pic = decal(base, im, (x0, y0), (-x0, y0 + n * U), where=lambda p: p.n[:, 2] > 0.6)

    def front(p):
        r = pic(p)
        c = r["col"]
        r["emis"] = np.where((c.max(1) > 0.62) & (p.n[:, 2] > 0.6) & (c.max(1) - c.min(1) > 0.3), 1.0, 0.0)
        return r
    for k, y, u in units:
        z = f - (0.012 if k == "blank" else 0.0) + (0.010 if k in ("disks", "four") else 0)
        cy = y0 + (y + u / 2) * U
        b.box((0, cy, z - 0.02), (0.483, u * U - 0.003, 0.04), front, 0.0, "x")
        if k in ("one", "two", "four", "disks"):
            for s in (-1, 1):
                b.box((s * 0.232, cy, z + 0.012), (0.010, min(u * U * 0.62, 0.09), 0.022), metal("9da1a6", 0.35, 0.2), 0.003)
        if k == "switch":                                        # a bundle to the side, down the cabinet
            for i in range(6):
                X = g.uniform(-0.19, 0.19)
                s = 1 if X > 0 else -1
                P = curve([(X, cy + g.choice([-1, 1]) * 0.009, z), (X, cy, z + 0.030), (0.5 * X + s * 0.12, cy - 0.022, z + 0.045), (s * 0.256, cy - 0.05, z + 0.030), (s * 0.262, max(cy - g.uniform(0.2, 0.9), 0.08), z + 0.022)], 17)
                b.pipe(P, 0.0042, paint(str(g.choice(["2f6fd0", "e0b020", "d8402c", "3aa050", "e8e4da", "e07020"])), 0.45, 0.2), 5, caps=False)
    b.box((0, H / 2 - 0.01, -0.03), (0.50, H - 0.12, D - 0.12), dkg, 0.0)
    for sx in (-1, 1):
        b.box((sx * (W / 2 - 0.012), H / 2 + 0.02, 0), (0.024, H - 0.06, D - 0.01), blk, 0.004)
        b.box((sx * 0.268, H / 2, f + 0.004), (0.045, H - 0.12, 0.018), metal("6f7378", 0.4, 0.2, metal_=0.8), 0.002)
        for i in range(3):
            b.box((sx * (W / 2 + 0.001), 0.40 + 0.6 * i, 0), (0.006, 0.52, D - 0.12), dkg, 0.002, "z")
        for sz in (-1, 1):
            b.lathe([(0, 0), (0.024, 0), (0.026, 0.006), (0.012, 0.012), (0.012, 0.04), (0, 0.04)], metal("8a8e93", 0.4), 10, warp=lambda G, sx=sx, sz=sz: sheer(G, sx * 0.25, -0.012, sz * 0.40))
    for y, h in ((0.055, 0.06), (H - 0.01, 0.045)):
        b.box((0, y, 0), (W, h, D), blk, 0.006, "x")
    for i in range(9):                                           # the fans' slots in the roof
        b.box((0, H + 0.014, -0.30 + 0.07 * i), (0.42, 0.006, 0.03), dkg, 0.002, "x")
    for i in range(12):
        b.box((0, 0.24 + 0.145 * i, -D / 2 - 0.002), (0.50, 0.10, 0.006), dkg, 0.002, "x")


# ---- the mirror -----------------------------------------------------------------------------------------------------
def heliostat(b):
    """A heliostat: twelve curved mirror facets on a steel frame, the drive behind them, a pylon.  Everything that
    follows the sun lies in front of z = -0.10; the pylon and its head stand behind that."""
    st, conc = metal("b4babf", 0.42, 0.4, grime=0.5, metal_=0.8), stone("9a968c", "6a665d", 0.5, 0.012)
    Y = 0.62
    c0, c1 = rgb("9fb7c9"), rgb("5f7f9c")
    mir = lambda p: dict(col=mix(np.broadcast_to(c0, p.p.shape), c1, 0.5 + 0.35 * fbm(p.p * 2, 2)), rough=np.full(len(p.p), 0.06), metal=np.ones(len(p.p)))
    W, H = 1.10, 0.86
    bowl = lambda x, y: 0.10 * (x * x + y * y)                   # the facets lie on a wide bowl
    for i in range(4):
        for j in range(3):
            x, y = (i - 1.5) * W / 4, (j - 1) * H / 3
            with b.at(move(x, Y + y, bowl(x, y)), turn("y", -np.degrees(0.2 * x)), turn("x", np.degrees(0.2 * y))):
                b.box((0, 0, 0), (W / 4 - 0.016, H / 3 - 0.016, 0.010), st, 0.0)
                b.box((0, 0, 0.006), (W / 4 - 0.022, H / 3 - 0.022, 0.004), mir, 0.0)
    b.tube((-W / 2, Y, -0.066), (W / 2, Y, -0.066), 0.026, st, n=14)
    for i in range(5):
        x = (i - 2) * W / 4.4
        z0, z1 = bowl(x, 0) - 0.026, bowl(x, H / 2) - 0.026
        for s in (-1, 1):
            beam(b, (x, Y, z0), (x, Y + s * (H / 2 - 0.03), z1), 0.016, st)
            beam(b, (x, Y, -0.086), (x, Y + s * (H / 2 - 0.06), z1 - 0.012), 0.013, st)
    for s in (-1, 1):
        beam(b, (-W / 2 + 0.05, Y + s * 0.28, -0.022), (W / 2 - 0.05, Y + s * 0.28, -0.022), 0.014, st)
    b.lathe([(0, 0), (0.115, 0), (0.12, 0.01), (0.12, 0.035), (0, 0.035)], conc, 24, warp=lambda G: sheer(G, 0, 0, -0.19))
    b.lathe([(0.075, 0.035), (0.075, 0.050), (0.042, 0.055), (0.038, 0.5), (0.036, Y - 0.05), (0.060, Y - 0.045), (0.060, Y + 0.045), (0.045, Y + 0.06), (0, Y + 0.062)], st, 20, warp=lambda G: sheer(G, 0, 0, -0.19))
    b.box((0, Y, -0.125), (0.10, 0.10, 0.045), st, 0.01)
    b.box((0.075, Y - 0.02, -0.19), (0.06, 0.05, 0.06), paint("3a5f86", 0.5), 0.008)


# ---- the launch vehicle ---------------------------------------------------------------------------------------------
def rocket(b):
    """A civil launch vehicle for satellites: a white core, four strap-on boosters, the upper stage and the payload
    fairing; plain shells, engine bells below."""
    white, black = paint("e9e9e6", 0.35, 6.0, 0.0, dirt=0.35), paint("26282c", 0.5, 6.0)
    orange, gold = paint("d8641e", 0.4, 6.0), metal("b98d3e", 0.35, 4.0)
    bell = metal("8d8f94", 0.32, 1.2, "2a1a10", 0.7, 0.3, brushed=1.0)
    R = 2.6
    im, d = canvas(4096, 4096, "e9e9e6", 0)
    ink = (28, 40, 78, 255)
    for i in range(4):
        x = 512 + i * 1024
        for k, c in enumerate("LUMEN"):
            d.text((x, 900 + 330 * k), c, font=font(330, "narrow"), fill=ink, anchor="mm")
        d.ellipse([x - 210, 2660, x + 210, 3080], outline=ink, width=26)
        d.pieslice([x - 210, 2660, x + 210, 3080], 200, 340, fill=(216, 100, 30, 255))
        d.line([(x - 260, 2990), (x + 260, 2750)], fill=ink, width=22)
    art = np.asarray(im, np.float32) / 255.0

    def shell(base, y0=None, y1=None, seams=3.0):
        def f(p):
            r = base(p)
            a = np.modf(np.arctan2(p.q[:, 0], p.q[:, 2]) / 2 / np.pi + 1.625)[0]
            y = p.p[:, 1]
            s = np.abs(np.modf(y / seams + 50)[0] - 0.5) * 2
            line = step(0.985, 0.996, s)
            streak = step(0.35, 0.9, fbm(np.stack([a * 60, y * 0.10, 0 * a], 1), 3)) * 0.10
            r["col"] = r["col"] * (1 - 0.30 * line - streak)[:, None]
            r["z"] = r["z"] - 0.02 * line
            if y0 is not None:
                v = (y - y0) / (y1 - y0)
                ok = (v > 0) & (v < 1)
                c = art[np.clip(((1 - v) * 4095), 0, 4095).astype(int), np.clip(a * 4095, 0, 4095).astype(int)]
                r["col"] = mix(r["col"], c[:, :3], c[:, 3] * ok)
            return r
        return f

    def bells(x, z, y, r, tilt=0.0):
        with b.at(move(x, y, z), turn("z", tilt)):
            t = np.linspace(0, 1, 9)
            o = np.stack([r * (0.34 + 0.66 * t ** 0.62), -2.35 * r * t], 1)
            b.lathe(np.concatenate([[(0, 0.35 * r), (0.45 * r, 0.35 * r), (0.45 * r, 0.05 * r)], o])[::-1] * 1.0, bell, 28, crease=50)
            b.lathe((o * (0.93, 1))[:], paint("120c0a", 0.7), 28, crease=50)
    ogive = lambda r, h, y, n=15: [(r * np.cos(a) ** 0.72, y + h * np.sin(a)) for a in np.linspace(0, np.pi / 2, n)]
    # the core
    b.lathe([(0, 4.6), (R * 0.9, 4.6), (R, 5.0), (R, 9.0)], black, 64)
    b.lathe([(R, 9.0), (R, 31.0)], shell(white, 12.5, 30.5), 64)
    b.lathe([(R, 31.0), (R + 0.04, 31.0), (R + 0.04, 34.4), (R, 34.4)], black, 64)
    for i in range(24):
        with b.at(turn("y", 15 * i), move(0, 32.7, R + 0.04)):
            b.box((0, 0, 0), (0.12, 3.2, 0.14), black, 0)
    b.lathe([(R, 34.4), (R, 42.0)], shell(white), 64)
    b.lathe([(R, 42.0), (R + 0.02, 42.0), (R + 0.02, 42.7), (R, 42.7)], orange, 64)
    b.lathe([(R, 42.7), (R + 0.35, 44.4), (R + 0.35, 44.9)], shell(white), 64)
    b.lathe([(R + 0.35, 44.9), (R + 0.35, 51.0)] + ogive(R + 0.35, 9.0, 51.0), shell(white, seams=2.4), 64, crease=40)
    for s in (0, 180):                                           # the fairing's split line
        with b.at(turn("y", s + 45)):
            P = np.array([(0, 44.9, R + 0.36), (0, 51.0, R + 0.36)] + [(0, y, r + 0.01) for r, y in ogive(R + 0.35, 9.0, 51.0)][1:])
            b.pipe(P, 0.05, black, 6, caps=False)
    for a in (45, 225):                                          # cable ducts up the core
        with b.at(turn("y", a)):
            b.box((0, 25.0, R + 0.10), (0.5, 32.0, 0.30), white, 0.08)
    for i in range(5):
        a = np.radians(72 * i)
        bells(1.35 * np.cos(a) if i else 0, 1.35 * np.sin(a) if i else 0, 4.4, 0.78)
    for i in range(4):                                           # the boosters
        with b.at(turn("y", 90 * i), move(0, 0, R + 1.32)):
            r = 1.22
            b.lathe([(0, 3.3), (r * 0.92, 3.3), (r, 3.6), (r, 6.6)], black, 40)
            b.lathe([(r, 6.6), (r, 20.5)], shell(white), 40)
            b.lathe([(r, 20.5), (r + 0.02, 20.5), (r + 0.02, 21.2), (r, 21.2)], orange, 40)
            b.lathe([(r, 21.2), (r, 22.0)] + ogive(r, 4.4, 22.0, 11), white, 40, crease=40)
            bells(0, 0, 3.2, 0.95)
            for y in (8.0, 19.4):
                b.box((0, y, -r - 0.05), (0.9, 0.35, 0.5), gold, 0.05)


def launch_pad(b):
    """A launch pad for that vehicle: a concrete table over the flame trench, the ring it stands on, a lattice service
    tower with its arms swung back, lightning masts, tanks and lamps."""
    conc = stone("a8a49a", "6c6860", 14.0, 0.25, 0, 0.35, None, 0.9, 0.6)
    red, white_ = paint("b23a22", 0.5, 4.0, 0.25, "5a3a2a"), paint("d9d8d2", 0.45, 4.0, 0.2, "6a5a4a")
    grey, dark = metal("8b9197", 0.45, 4.0, grime=0.6, metal_=0.7), paint("2c2e32", 0.6, 4.0)
    yel = paint("d8a81e", 0.5, 3.0, 0.3)
    HZ = 14.0
    # the table: two piers left and right of the trench, a slab over them with a square hole
    for s in (-1, 1):
        b.plate(np.array([(6.0, 0), (31.5, 0), (25.0, HZ - 1.4), (6.0, HZ - 1.4)]) * (s, 1), 34.0, conc, bevel=0.15)
        b.box((s * 15.5, HZ - 0.7, 0), (19.0, 1.4, 40.0), conc, 0.12, "x")
        for z in (-1, 1):
            b.box((0, HZ - 0.7, z * 13.0), (12.2, 1.4, 14.0), conc, 0.12, "x") if s > 0 else None
        for i in range(6):                                       # steps in the slope, a railing along the edge
            z = -17.5 + 7 * i
            b.box((s * 24.6, HZ + 0.65, z), (0.14, 1.3, 0.14), yel, 0)
        for y in (0.7, 1.25):
            b.box((s * 24.6, HZ + y, 0), (0.10, 0.10, 35.2), yel, 0, "z")
    scorched = lambda p: dict(col=mix(rgb("8f8a80"), rgb("1e1a17"), step(-0.6, 0.6, fbm(p.p * 0.25, 4) + 0.4)), rough=np.full(len(p.p), 0.95), z=0.15 * fbm(p.p * 0.7, 3))
    for s in (-1, 1):                                            # the deflector in the trench
        t = np.linspace(0, 1, 13)
        G = np.stack([np.stack([x + 0 * t, 9.5 * (1 - t) ** 2.0 + 0.1, s * (0.2 + 16.8 * t)], 1) for x in np.linspace(-6, 6, 7)], 1)
        b.grid(G, scorched, flip=s > 0)
    b.box((0, 0.25, 0), (64.0, 0.5, 52.0), conc, 0.1, "x")
    # the ring the vehicle stands on, four arms round it
    b.lathe([(4.95, HZ), (6.0, HZ), (6.0, HZ + 1.0), (5.6, HZ + 1.4), (4.95, HZ + 1.4), (4.95, HZ)], grey, 48)
    for i in range(4):                                           # the brackets under the boosters' skirts
        with b.at(turn("y", 90 * i), move(0, HZ + 1.15, 5.15)):
            b.box((0, 0, 0), (1.5, 0.5, 0.9), grey, 0.08)
    for i in range(4):
        with b.at(turn("y", 90 * i + 45), move(0, HZ, 0)):
            b.box((0, 1.1, 6.2), (1.3, 2.2, 1.5), grey, 0.12)
            beam(b, (0, 2.0, 6.3), (0, 4.4, 4.3), 0.55, yel)
            b.box((0, 4.3, 4.05), (0.9, 0.5, 0.7), dark, 0.05)
            beam(b, (0, 0.3, 7.6), (0, 3.6, 5.0), 0.30, grey)
    # the tower
    X0, X1, Z = -17.0, -10.5, 3.4
    bays = 11
    top = HZ + 50.0
    ys = np.linspace(HZ, top, bays + 1)
    for i in range(bays):
        lattice(b, X0, X1, -Z, Z, ys[i], ys[i + 1], 1, 0.34, red if i % 2 == 0 else white_, dark)
    b.box(((X0 + X1) / 2 - 1.3, (HZ + top) / 2, -1.4), (2.2, top - HZ, 2.2), grey, 0)          # the lift
    b.box(((X0 + X1) / 2, top + 0.8, 0), (7.4, 1.6, 7.6), grey, 0.1, "x")
    beam(b, (X0 + 1.5, top + 1.6, 0), (X0 + 1.5, top + 4.0, 0), 0.6, yel)                       # the crane on its roof
    lattice(b, X0 + 0.9, X0 + 2.1, -0.6, 0.6, top + 1.6, top + 4.2, 2, 0.12, yel)
    beam(b, (X0 - 1.0, top + 4.2, 0), (-3.5, top + 4.4, 0), 0.40, yel)
    for i, (y, L) in enumerate(((HZ + 17.0, 0.55), (HZ + 29.0, 0.62), (HZ + 40.0, 0.70))):       # the arms, swung back
        with b.at(move(X1, y, Z), turn("y", -38 - 8 * i)):
            l = 7.4 * L + 1.4
            for q, r in ((-0.7, -0.7), (-0.7, 0.7), (0.7, -0.7), (0.7, 0.7)):
                beam(b, (0, q, r), (l, q * 0.8, r * 0.8), 0.17, white_)
            for k in range(5):
                x0, x1 = l * k / 5, l * (k + 1) / 5
                for r in (-0.7, 0.7):
                    beam(b, (x0, -0.7 if k % 2 else 0.7, r), (x1, 0.7 if k % 2 else -0.7, r), 0.10, white_)
            b.box((l, 0, 0), (0.5, 1.7, 1.7), dark, 0.1)
            b.pipe(curve([(0.3, 0.8, 0.3), (l * 0.4, 0.2, 0.3), (l * 0.8, 0.75, 0.3), (l, 0.8, 0.3)], 13), 0.13, dark, 6)
    # lightning masts, tanks, lamps
    for x, z in ((27.5, -20.0), (27.5, 20.0), (-27.5, -20.0)):
        b.lathe([(0, 0), (0.9, 0), (0.55, 24.0), (0.40, 46.0), (0.14, 47.0), (0.08, 69.0), (0, 69.0)], white_, 12, warp=lambda G, x=x, z=z: sheer(G, x, 0, z))
        for y in (14.0, 28.0, 42.0):
            b.lathe([(0.60, y), (0.95, y), (0.95, y + 0.3), (0.60, y + 0.3)], red, 12, warp=lambda G, x=x, z=z: sheer(G, x, 0, z))
    with b.at(move(17.0, 0, 21.6)):                              # a round tank on legs
        b.ball((0, 6.2, 0), 3.9, white_, 32)
        for i in range(8):
            a = np.radians(45 * i)
            b.tube((3.6 * np.cos(a), 0.4, 3.6 * np.sin(a)), (3.6 * np.cos(a), 6.2, 3.6 * np.sin(a)), 0.18, grey, n=8, caps=False)
        b.pipe(curve([(0, 2.4, 0), (-2, 1.0, 0), (-4.6, 1.4, -1.2), (-5.4, 6.0, -1.2), (-5.4, HZ + 0.2, -1.2), (-6.4, HZ + 0.5, -4.0), (-11.6, HZ + 0.5, -17.0)], 40), 0.32, grey, 8)
    with b.at(move(-17.0, 0, 21.8)):                             # the water tank for the sound
        for i in range(4):
            a = np.radians(90 * i + 45)
            b.tube((3.0 * np.cos(a), 0.4, 3.0 * np.sin(a)), (2.2 * np.cos(a), 17.0, 2.2 * np.sin(a)), 0.22, grey, n=8, caps=False)
            for y0, y1 in ((0.5, 8.5), (8.5, 16.5)):
                e = np.radians(90 * i + 135)
                r0, r1 = 3.0 - 0.8 * y0 / 17, 3.0 - 0.8 * y1 / 17
                beam(b, (r0 * np.cos(a), y0, r0 * np.sin(a)), (r1 * np.cos(e), y1, r1 * np.sin(e)), 0.12, grey)
        b.lathe([(0, 15.6), (1.6, 16.0), (3.0, 17.4), (3.2, 18.4), (3.2, 23.2), (0.3, 25.0), (0, 25.4)], white_, 32, crease=50)
        b.tube((0, 0.4, 0), (0, 16, 0), 0.40, grey, n=10, caps=False)
    for x, z in ((-20.5, 17.6), (20.5, 17.6), (20.5, -17.6), (-20.5, -17.6)):
        b.tube((x, HZ, z), (x, HZ + 9.0, z), 0.16, grey, n=8)
        b.box((x, HZ + 9.3, z), (2.2, 0.9, 0.35), dark, 0.04, "x")
        for i in range(3):
            b.box((x + (i - 1) * 0.7, HZ + 9.3, z - np.sign(z) * 0.2), (0.55, 0.65, 0.08), glow("fff0cf", 1.0), 0.02, "x")


THINGS = {"RackCabinet": (rack, 2048), "Heliostat": (heliostat, 1024), "LumenLauncher": (rocket, 3072), "LumenPad": (launch_pad, 3072)}
