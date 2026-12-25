#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Machines out of doors: a wind turbine in two pieces, its tower with the nacelle and its rotor.

A scene turns the rotor by itself, so it is an object of its own.  Both are built round the hub: the tower's axis is
x = z = 0, the hub's middle lies at (0, HUB, REACH), the wind comes from +Z.
"""
import numpy as np
from scipy.interpolate import PchipInterpolator

from bench import curve, move, rect, turn, unit
from stuff import fbm, metal, mix, noise, paint, rgb, step

HUB = 140.0                                                      # the hub's height over the tower's foot
REACH = 6.2                                                      # how far the hub's middle stands before the tower
SPAN = 75.0                                                      # a blade's tip from the hub's middle


# ---- pieces that several machines use -------------------------------------------------------------------------------
def loft(b, S, mat, caps=(True, True), Q=None):
    """A skin over sections (rows, points, 3) that each run counter-clockwise seen against the walk; closed round."""
    S = np.asarray(S, float)
    G = np.concatenate([S, S[:, :1]], 1)
    b.grid(G, mat, Q=Q)
    for i, on in ((0, caps[0]), (-1, caps[1])):
        if on:
            c = G[i].mean(0)
            d = unit(S[-1].mean(0) - S[0].mean(0)) * (-1 if i == 0 else 1)
            ring_ = G[i] if i else G[i][::-1]
            R = np.stack([ring_, np.broadcast_to(c, ring_.shape)])
            b.grid(R, mat, np.broadcast_to(d, R.shape))


def oval(w, h, n=28, p=3.2):
    """A box with very round corners (a superellipse), half width and half height, counter-clockwise."""
    a = np.arange(n) * 2 * np.pi / n
    c, s = np.cos(a), np.sin(a)
    return np.stack([w * np.sign(c) * np.abs(c) ** (2 / p), h * np.sign(s) * np.abs(s) ** (2 / p)], 1)


def railing(b, line, mat, h=1.1, r=0.032, every=1.5, closed=False, mid=(0.55,)):
    """Posts and rails along a line of points."""
    P = np.asarray(line, float)
    L = np.concatenate([P, P[:1]]) if closed else P
    for a, c in zip(L[:-1], L[1:]):
        n = max(int(round(np.linalg.norm(c - a) / every)), 1)
        for i in range(n):
            q = a + (c - a) * i / n
            b.tube(q, q + (0, h, 0), r, mat, n=5, caps=False)
        for y in (h,) + tuple(mid):
            b.tube(a + (0, y, 0), c + (0, y, 0), r * (1.0 if y == h else 0.75), mat, n=5, caps=False)
    if not closed:
        b.tube(P[-1], P[-1] + (0, h, 0), r, mat, n=5, caps=False)


def ladder(b, a, c, out, mat, w=0.45, rung=0.32, r=0.03):
    """A ladder from a up to c; out is the direction its rungs stand off towards."""
    a, c = np.asarray(a, float), np.asarray(c, float)
    s = unit(np.cross(unit(c - a), np.asarray(out, float))) * w / 2
    for k in (-1, 1):
        b.tube(a + k * s, c + k * s, r, mat, n=5, caps=False)
    n = int(np.linalg.norm(c - a) / rung)
    for i in range(1, n):
        q = a + (c - a) * i / n
        b.tube(q - s, q + s, r * 0.7, mat, n=4, caps=False)


def weather(base, streak="4a4a44", amount=0.35, seams=(), lines=0.02, up=1, dark=0.45):
    """Paint that has stood in the weather for years: runs of dirt down the sheet, seams between its panels.  seams:
    (axis, distance, offset) in the object's frame."""
    c1 = rgb(streak)

    def f(p):
        r = base(p)
        x = p.p
        o = [i for i in range(3) if i != up]
        run = fbm(np.stack([x[:, o[0]] * 2.6, x[:, up] * 0.22, x[:, o[1]] * 2.6], 1), 4)
        big = fbm(x * 0.35 + 4, 3)
        g = amount * np.clip(step(0.0, 0.8, 0.7 * run + 0.5 * big) + 0.6 * step(0.8, 0.3, p.ao), 0, 1)
        r["col"] = mix(r["col"], c1, g * 0.6)
        r["rough"] = np.clip(r["rough"] + 0.25 * g, 0.05, 0.95)
        for ax, d, off in seams:
            t = np.abs(np.modf((x[:, ax] - off) / d + 1000.5)[0] - 0.5) * d
            l = step(lines, lines * 0.4, t) * (np.abs(p.n[:, ax]) < 0.75)
            r["col"] = r["col"] * (1 - dark * l)[:, None]
            r["z"] = r.get("z", 0) - 0.4 * lines * l
        return r
    return f


def fins(col, dark, pitch, axis=0, rough=0.45, metal_=0.7, deep=0.4):
    """A radiator's face: thin fins with dark between them."""
    c0, c1 = rgb(col), rgb(dark)

    def f(p):
        t = np.abs(np.modf(p.q[:, axis] / pitch + 1000)[0] - 0.5) * 2
        k = step(0.35, 0.6, t)
        c = mix(np.broadcast_to(c0, p.q.shape), c1, k) * (1 + 0.08 * fbm(p.q * 1.7, 3))[:, None]
        return dict(col=c, rough=np.full(len(k), rough), metal=metal_ * (1 - k), z=-deep * pitch * k)
    return f


def grating(col="5d6166", pitch=0.05):
    """Steel grating to walk on."""
    c0 = rgb(col)

    def f(p):
        a, c = (np.abs(np.modf(p.q[:, i] / w + 1000)[0] - 0.5) * 2 for i, w in ((0, pitch * 3), (2, pitch)))
        bar = np.maximum(step(0.80, 0.9, a), step(0.55, 0.75, c))
        col_ = c0 * (0.16 + 0.84 * bar)[:, None] * (1 + 0.1 * fbm(p.p * 1.3, 3))[:, None]
        return dict(col=col_, rough=0.45 + 0.3 * (1 - bar), metal=0.8 * bar, z=0.012 * bar)
    return f


# ---- the wind turbine -----------------------------------------------------------------------------------------------
def _hull(z):
    """The nacelle's section at z: half width, half height, height of its middle over the hub's axis."""
    Z = [-11.0, -10.6, -9.4, -6.0, -1.0, 1.6, 3.1, 3.75]
    W = PchipInterpolator(Z, [1.55, 1.80, 2.08, 2.28, 2.32, 2.24, 2.04, 1.92])(z)
    H = PchipInterpolator(Z, [1.45, 1.78, 2.10, 2.42, 2.50, 2.38, 2.08, 1.92])(z)
    C = PchipInterpolator(Z, [0.42, 0.36, 0.26, 0.10, 0.02, 0.0, 0.0, 0.0])(z)
    return W, H, C


def tower(b):
    """The tower on its yellow foundation, the nacelle with its cooler, winch platform and beacons."""
    white = weather(paint("d9dcdc", 0.38, 4.0, dirt=0.3), "55524a", 0.45)
    shell = weather(paint("dfe2e2", 0.32, 4.0, dirt=0.35), "4e4a42", 0.42, seams=((2, 2.45, -1.0),), lines=0.03)
    yellow = weather(paint("dca01c", 0.45, 3.0, 0.25, "7a4a2a"), "5a3a1a", 0.6)
    steel, dark = metal("9a9fa3", 0.42, 2.0, grime=0.5, metal_=0.8), paint("26292c", 0.55, 2.0)
    red = paint("b02018", 0.4, 2.0)
    grate = grating()
    # the tower: five sections with a flange at each joint
    ys = np.linspace(0, HUB - 3.3, 6)
    rad = lambda y: np.interp(y, [0, 30, 70, HUB - 3.3], [3.05, 2.85, 2.40, 1.78])
    prof = []
    for i in range(5):
        for y in np.linspace(ys[i], ys[i + 1], 5)[:-1]:
            prof.append((rad(y), y))
        y = ys[i + 1]
        if i < 4:
            r = float(rad(y))
            prof += [(r, y - 0.18), (r + 0.045, y - 0.16), (r + 0.045, y + 0.16), (r, y + 0.18)]
    prof += [(rad(ys[-1]), ys[-1]), (rad(ys[-1]) + 0.28, ys[-1] + 0.1), (rad(ys[-1]) + 0.30, ys[-1] + 1.1)]
    b.lathe(prof, white, 28)
    b.box((0, 1.9, 2.98), (1.05, 2.3, 0.22), dark, 0.06)        # the door, its lamp
    b.box((0, 3.45, 3.02), (0.5, 0.22, 0.30), steel, 0.04)
    # the foundation: a yellow piece with a platform, a boat landing and a ladder
    b.lathe([(3.30, -24.0), (3.30, -1.1), (3.45, -1.0), (3.45, -0.25), (3.05, 0.0)], yellow, 28)
    b.lathe([(3.1, -0.30), (6.2, -0.30), (6.2, 0.0), (3.0, 0.0)], grate, 24)
    a = np.radians(np.arange(16) * 22.5)
    railing(b, np.stack([6.05 * np.sin(a), 0 * a, 6.05 * np.cos(a)], 1), yellow, 1.15, 0.045, 3.0, True)
    for i in range(8):
        with b.at(turn("y", 45 * i + 22.5)):
            b.tube((0, -2.9, 3.3), (0, -0.35, 5.9), 0.11, yellow, n=6, caps=False)
    for x in (-0.85, 0.85):                                      # the boat landing
        b.pipe(curve([(x, -23.0, 3.3), (x, -21.5, 4.5), (x, -19.0, 4.7), (x, -6.0, 4.7), (x, -4.2, 4.5), (x, -3.2, 3.4)], 15), 0.20, yellow, 8)
        for y in (-19.0, -12.0, -6.0):
            b.tube((x, y, 3.2), (x, y, 4.7), 0.12, yellow, n=6, caps=False)
    ladder(b, (0, -22.0, 4.2), (0, 1.0, 4.2), (0, 0, 1), steel, 0.5, 0.5, 0.045)
    b.tube((4.6, 0, -2.6), (4.6, 3.2, -2.6), 0.17, yellow, n=8)  # the davit
    b.tube((4.6, 3.1, -2.6), (7.6, 3.9, -2.6), 0.12, yellow, n=6)
    b.box((3.9, 1.0, 1.6), (0.9, 1.7, 0.7), steel, 0.05)
    # the nacelle
    with b.at(move(0, HUB, 0)):
        Z = np.array([-11.0, -10.85, -10.6, -10.1, -9.4, -7.7, -6.0, -3.5, -1.0, 0.4, 1.6, 2.4, 3.1, 3.5, 3.75])
        S = []
        for z in Z:
            w, h, c = _hull(z)
            o = oval(float(w), float(h), 32, 2.0 + 1.9 * float(step(3.75, -0.5, z)))
            S.append(np.stack([o[:, 0], o[:, 1] + c, np.full(32, z)], 1))
        loft(b, S, shell, (True, True))
        b.lathe([(1.86, -3.35), (2.15, -3.2), (2.15, -2.2), (2.0, -2.1)], white, 28)         # the skirt over the tower
        with b.at(turn("x", 90)):                                # the shaft's collar, dark, before the hub
            b.lathe([(1.70, 3.6), (1.80, 3.7), (1.80, 4.25), (1.45, 4.3)], dark, 28)
        # louvres and hatches in the sides, a hatch in the belly
        for s in (-1, 1):
            for z in (-8.0, -5.4):
                w = float(_hull(z)[0])
                with b.at(move(s * (w - 0.02), 0.35, z), turn("y", s * 90)):
                    b.box((0, 0, 0.02), (1.7, 1.25, 0.14), fins("6d7276", "0c0d0e", 0.125, 1), 0.0)
                    b.plate(rect(1.95, 1.5, 0.12), 0.24, steel, (rect(1.7, 1.25, 0.05),), 0.02)
            w = float(_hull(-1.5)[0])
            with b.at(move(s * (w - 0.02), -0.15, -1.6), turn("y", s * 90)):
                b.plate(rect(1.9, 2.2, 0.25), 0.07, shell, bevel=0.03)
                b.box((0.7, 0, 0.07), (0.08, 0.35, 0.07), dark, 0.0)
        top = lambda z: float(_hull(z)[1] + _hull(z)[2])
        # the roof: a walkway, the cooler, the platform where a helicopter's winch sets people down
        b.box((0, top(-2.4) + 0.10, -2.4), (1.5, 0.10, 4.6), grate, 0.0, "z")
        for x in (-0.78, 0.78):
            railing(b, [(x, top(-2.4) + 0.12, -4.6), (x, top(-2.4) + 0.12, -0.2)], steel, 0.75, 0.028, 1.5)
        b.box((0, top(0.7) + 0.05, 0.7), (1.15, 0.22, 1.15), shell, 0.05)
        t = top(-5.6)
        b.box((0, t + 1.15, -5.7), (4.1, 1.9, 0.55), fins("8f959a", "101113", 0.085, 0), 0.0)
        for x in (-2.1, 0.0, 2.1):
            b.box((x, t + 1.0, -5.7), (0.13, 2.5, 0.72), steel, 0.02)
        for y in (0.16, 2.14):
            b.box((0, t + y, -5.7), (4.3, 0.13, 0.72), steel, 0.02, "x")
        for x in (-1.5, 1.5):
            b.tube((x, t - 0.5, -4.3), (x, t + 1.7, -5.45), 0.055, steel, n=6, caps=False)
        t = top(-8.6)
        b.box((0, t + 0.30, -8.8), (4.0, 0.12, 4.2), grate, 0.0, "z")
        for x in (-2.02, 2.02):
            b.box((x, t + 0.30, -8.8), (0.10, 0.26, 4.3), yellow, 0.0, "z")
        for z in (-10.95, -6.65):
            b.box((0, t + 0.30, z), (4.14, 0.26, 0.10), yellow, 0.0, "x")
        railing(b, [(-2.02, t + 0.36, -6.65), (-2.02, t + 0.36, -10.95), (2.02, t + 0.36, -10.95), (2.02, t + 0.36, -6.65)], yellow, 1.15, 0.035, 1.05, mid=(0.35, 0.75))
        for x, z in ((-1.5, -10.2), (1.5, -10.2), (-1.5, -7.4), (1.5, -7.4)):
            b.tube((x, t - 0.6, z), (x, t + 0.3, z), 0.07, steel, n=6, caps=False)
        # beacons on two posts, the wind's instruments between them
        for x in (-1.75, 1.75):
            b.tube((x, t + 0.2, -6.35), (x, t + 2.55, -6.35), 0.06, steel, n=6, caps=False)
            b.lathe([(0, 0), (0.20, 0), (0.22, 0.05), (0.22, 0.12), (0, 0.12)], steel, 12, warp=lambda G, x=x: G + (x, t + 2.5, -6.35))
            b.lathe([(0.17, 0), (0.18, 0.06), (0.17, 0.34), (0.10, 0.44), (0, 0.46)], lamp("ff2a14"), 14, soft=True, warp=lambda G, x=x: G + (x, t + 2.62, -6.35))
        b.tube((0, t + 1.9, -6.35), (0, t + 3.1, -6.35), 0.04, steel, n=5)
        b.tube((-0.55, t + 2.95, -6.35), (0.55, t + 2.95, -6.35), 0.03, steel, n=5)
        for x in (-0.55, 0.55):
            b.ball((x, t + 3.12, -6.35), 0.10, dark, 10)


def lamp(col):
    """A lamp's coloured glass: it shines by itself."""
    c0 = rgb(col)

    def f(p):
        n = len(p.q)
        return dict(col=np.broadcast_to(c0, (n, 3)).copy(), rough=np.full(n, 0.2), emis=np.ones(n))
    return f


# a blade: distance from the hub's middle, chord, thickness over chord, twist, how far it is bent to the wind
_R = [1.75, 4.0, 7.0, 10.0, 14.0, 19.0, 26.0, 34.0, 43.0, 52.0, 60.0, 66.0, 70.0, 73.0, 74.5, SPAN]
_CHORD = [3.05, 3.05, 3.35, 4.10, 4.75, 4.55, 3.90, 3.25, 2.65, 2.15, 1.70, 1.34, 1.02, 0.70, 0.42, 0.10]
_THICK = [1.0, 0.99, 0.78, 0.53, 0.385, 0.315, 0.27, 0.24, 0.215, 0.195, 0.18, 0.175, 0.17, 0.17, 0.17, 0.17]
_TWIST = [14.0, 14.0, 14.0, 13.5, 12.0, 9.6, 6.6, 4.3, 2.3, 0.9, 0.1, -0.5, -0.8, -1.0, -1.0, -1.0]
_BEND = [0.0, 0.0, 0.0, 0.02, 0.07, 0.18, 0.42, 0.85, 1.50, 2.30, 3.10, 3.72, 4.10, 4.40, 4.55, 4.60]


def blade(b, mat, stations=30, n=13):
    """One blade, standing up, its leading edge towards +X, its hollow side to the wind."""
    R = np.interp(np.linspace(0, 1, stations), np.linspace(0, 1, len(_R)), _R)
    at = [PchipInterpolator(_R, v)(R) for v in (_CHORD, _THICK, _TWIST, _BEND)]
    a = np.linspace(0, np.pi, n)
    x = 0.5 * (1 + np.cos(a))                                    # 1 the trailing edge .. 0 the leading one
    G, Q = [], []
    for r, c, t, tw, bend in zip(R, *at):
        y = 5 * t * (0.2969 * np.sqrt(x) - 0.1260 * x - 0.3516 * x ** 2 + 0.2843 * x ** 3 - 0.1015 * x ** 4) + 0.004
        k = float(step(0.45, 0.97, t))                           # round at the root
        y = y * (1 - k) + 0.5 * t * np.sin(a) * k
        m = (1 - k) * 0.030 * (1 - (2 * x - 1) ** 2)             # the camber
        lo, hi = np.stack([x, -y * (0.80 + 0.20 * k) + m], 1), np.stack([x, y + m], 1)[::-1][1:]
        o = np.concatenate([lo, hi])
        g = np.radians(tw)
        e, s = np.array([np.cos(g), 0, np.sin(g)]), np.array([np.sin(g), 0, -np.cos(g)])
        ax = 0.32 + 0.18 * k
        G.append((0, r, bend) + ((ax - o[:, :1]) * e + o[:, 1:] * s) * c)
        Q.append(np.stack([o[:, 0] * c, np.full(len(o), r), np.where(np.arange(len(o)) < n, 0.0, 1.0)], 1))
    b.grid(np.array(G), mat, Q=np.array(Q), shift=False)
    G = np.array(G)
    b.grid(np.stack([G[:, -1], G[:, 0]], 1), mat, Q=np.stack([np.array(Q)[:, -1]] * 2, 1), shift=False)   # the blunt edge


def rotor(b):
    """The rotor: hub and spinner, three blades with red bands, worn at their leading edges."""
    base = paint("e0e3e3", 0.30, 4.0, dirt=0.2)
    redc, wornc, dirtc = rgb("b3261c"), rgb("8d8c86"), rgb("5e5a50")

    def skin(p):
        """q: distance from the leading edge (m), along the blade (m), side."""
        r = base(p)
        c, y, s = p.q[:, 0], p.q[:, 1], p.q[:, 2]
        chord = np.interp(y, _R, _CHORD)
        x = np.clip(c / np.maximum(chord, 0.05), 0, 1.4)
        a = fbm(np.stack([c * 1.4, y * 0.30, s * 5], 1), 4)
        run = fbm(np.stack([c * 0.35 + 7, y * 2.6, s * 5], 1), 4)     # drawn back from the leading edge
        g = np.clip(0.13 * step(-0.3, 1.1, run + 0.4 * a) * step(1.0, 0.1, x) + 0.16 * step(16.0, 3.0, y) * step(-0.4, 0.9, a), 0, 0.7)
        r["col"] = mix(r["col"], dirtc, g)
        for y0, y1 in ((55.5, 61.0), (66.5, 72.0)):
            r["col"] = mix(r["col"], redc, step(y0 - 0.03, y0 + 0.03, y) * step(y1 + 0.03, y1 - 0.03, y) * (1 - 0.25 * g))
        w = step(0.10, 0.02, x + 0.06 * noise(np.stack([c * 9, y * 5, s * 0], 1))) * step(30, 58, y)
        r["col"] = mix(r["col"], wornc, 0.8 * w)
        r["rough"] = np.clip(r["rough"] + 0.3 * g + 0.4 * w, 0, 1)
        for yj in (22.0, 47.0):                                  # joints
            l = step(0.05, 0.02, np.abs(y - yj))
            r["col"] = r["col"] * (1 - 0.35 * l)[:, None]
        return r
    white = weather(paint("dde0e0", 0.32, 4.0, dirt=0.35), "4e4a42", 0.35, seams=((2, 1.9, 0.6),), lines=0.03)
    dark, steel = paint("202326", 0.6, 2.0), metal("a3a8ac", 0.4, 1.0, metal_=0.85)
    for i in range(3):
        with b.at(turn("z", 120 * i)):
            blade(b, skin)
            b.lathe([(1.62, 1.35), (1.70, 1.45), (1.70, 1.98), (1.56, 2.06)], dark, 28)
            b.lathe([(1.60, 2.0), (1.66, 2.04), (1.66, 2.20), (1.54, 2.24)], steel, 28)
    with b.at(turn("x", 90)):
        b.lathe([(1.75, -2.0), (2.02, -1.9), (2.12, -1.2), (2.16, 0.0), (2.08, 1.0), (1.84, 1.9), (1.42, 2.65), (0.85, 3.15), (0.35, 3.36), (0, 3.40)], white, 40)
        b.lathe([(0.0, -2.0), (1.75, -2.0)][::-1], dark, 40)


THINGS = {"TurbineTower": (tower, 3072), "TurbineRotor": (rotor, 2048)}
