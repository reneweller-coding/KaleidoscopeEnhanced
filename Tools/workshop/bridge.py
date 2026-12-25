#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""A suspension bridge without an end, in two pieces: a tower, and one bay of the deck.

A scene sets the bays in a row and a tower at every twentieth joint.  Both stand on the roadway's height, y = 0, the
bridge runs along Z; the cables' planes lie at x = -+PLANE.  The cable's piece lies straight in the bay's file, LIFT over
the roadway, and the scene bends it into its curve.  Lengths are metres.
"""
import numpy as np

from bench import arc, move, rect, turn
from machines import grating, ladder, lamp, railing, weather
from stuff import fbm, metal, mix, noise, paint, rgb, step

PLANE = 14.5                                                     # the cables hang this far off the middle
BAY = 24.0                                                       # a bay's length
TOP, FOOT = 92.0, -78.0                                          # the towers' heads and feet
LIFT = 30.0                                                      # where the cable's piece lies in the bay's file
LAMP = (10.6, 9.0)                                               # the road lamps: off the middle, over the roadway


def plates(col, seed=0.0, s=1.0):
    """Painted steel of riveted plates: seams, rows of rivets along them, rust that runs from the seams."""
    base = weather(paint(col, 0.44, 3.0, 0.15, "6a3a22", dirt=0.5), "2b2521", 0.45)
    rust = rgb("6e3a20")

    def f(p):
        r = base(p)
        q = p.p + seed
        o = np.argmax(np.abs(p.n), 1)
        u = np.where(o == 0, q[:, 2], q[:, 0])                   # across the plate
        v = np.where(o == 1, q[:, 2], q[:, 1])                   # up the plate
        du, dv = (np.abs(np.modf(x / w + 1000.5)[0] - 0.5) * w for x, w in ((u, 1.5 * s), (v, 3.0 * s)))
        seam = np.maximum(step(0.030, 0.012, du), step(0.030, 0.012, dv))
        ru, rv = (np.abs(np.modf(x / 0.25 + 1000)[0] - 0.5) * 0.25 for x in (u, v))
        head = np.maximum(step(0.045, 0.030, np.hypot(du - 0.12, rv)), step(0.045, 0.030, np.hypot(dv - 0.12, ru)))
        run = fbm(np.stack([q[:, 0] * 1.9, q[:, 1] * 0.13, q[:, 2] * 1.9], 1), 4)
        k = np.clip(0.55 * step(0.25, 0.85, run + 0.25 * seam) + 0.25 * seam, 0, 1)
        r["col"] = mix(r["col"] * (1 - 0.45 * seam + 0.10 * head)[:, None], rust, 0.55 * k)
        r["rough"] = np.clip(r["rough"] + 0.25 * k, 0.1, 0.95)
        r["z"] = r.get("z", 0) - 0.014 * seam + 0.018 * head
        return r
    return f


def beam(b, a, c, w, h, mat, lace=True):
    """A girder from a to c: two channels, laced between them if it is wide enough to be seen through."""
    a, c = np.asarray(a, float), np.asarray(c, float)
    d = c - a
    up = (0, 0, 1) if abs(d[2]) < 0.9 * np.linalg.norm(d) else (0, 1, 0)
    if not lace:
        b.sweep([a, c], rect(w, h), mat, up=up)
        return
    d = d / np.linalg.norm(d)
    s = np.cross(up, d)
    s = s / np.linalg.norm(s)
    for k in (-1, 1):
        o = s * k * (w / 2 - 0.12 * w)
        b.sweep([a + o, c + o], rect(0.24 * w, h), mat, up=up)
    n = max(int(np.linalg.norm(c - a) / (1.15 * w)), 2)
    for i in range(n):
        p, q = a + (c - a) * i / n, a + (c - a) * (i + 1) / n
        k = 1 if i % 2 else -1
        b.sweep([p - s * k * 0.36 * w, q + s * k * 0.36 * w], rect(0.16 * w, 0.72 * h), mat, up=up, caps=False)


# ---- the tower ------------------------------------------------------------------------------------------------------
def leg(y):
    """A leg's half width across the bridge and along it, at a height; it steps back twice on its way up."""
    k = 1.0 - 0.22 * step(-20, TOP, y) - 0.10 * step(43.4, 44.0, y) - 0.08 * step(71.4, 72.0, y)
    return 2.55 * k, 3.7 * k


def shaft(b, mat, x0):
    """One leg: a cross-shaped column whose edges are stepped, with a groove up every face."""
    ys = np.concatenate([np.linspace(FOOT + 14, 43, 9), [43.4, 44.0], np.linspace(45, 71, 4), [71.4, 72.0], np.linspace(73, TOP - 3, 3)])
    for y0, y1 in zip(ys[:-1], ys[1:]):
        rows = []
        for y in (y0, y1):
            w, d = leg(y)
            o = [(-w, -0.55 * d), (-0.72 * w, -0.55 * d), (-0.72 * w, -d), (-0.30 * w, -d), (-0.24 * w, -0.90 * d), (0.24 * w, -0.90 * d), (0.30 * w, -d), (0.72 * w, -d), (0.72 * w, -0.55 * d), (w, -0.55 * d)]
            o = np.array(o + [(-u, -v) for u, v in o])
            rows.append(np.stack([o[:, 0] + x0, np.full(len(o), y), -o[:, 1]], 1))
        R = np.stack(rows)
        for i in range(R.shape[1]):                              # each face by itself: its edges stay sharp
            j = (i + 1) % R.shape[1]
            b.grid(R[:, [i, j]], mat)


def tower(b):
    """The tower: two legs on piers, struts and crosses between them, the saddles under their hoods, a beacon on each."""
    steel = plates("6f7a80")
    dark, bright = plates("3c444a", 3.7), metal("9fa6aa", 0.36, 1.2, grime=0.6, metal_=0.85)
    stone = weather(paint("8b8578", 0.85, 2.0), "3c382f", 0.8, seams=((1, 3.0, 0.0),), lines=0.06)
    grate, glass = grating(), lamp("ff2a14")
    for s in (-1, 1):
        x = s * PLANE
        shaft(b, steel, x)
        b.box((x, FOOT + 7, 0), (11.0, 14.0, 15.0), stone, 0.8)
        for y, h in ((43.7, 1.0), (71.7, 0.9), (TOP - 3.2, 1.0)):  # a cornice where the leg steps back
            w, d = leg(y - 1.0)
            b.box((x, y, 0), (2 * w + 0.7, h, 2 * d + 0.7), dark, 0.18, "x")
            b.box((x, y - 0.8, 0), (2 * w + 0.25, 0.5, 2 * d + 0.25), steel, 0.1, "x")
        # the head: a hood over the saddle, open to both sides, steps on it, a mast with the beacon
        w, d = leg(TOP)
        for k in (-1, 1):
            b.box((x + k * (w - 0.05), TOP - 0.2, 0), (0.7, 5.2, 2 * d + 1.0), steel, 0.12)
        b.box((x, TOP + 2.7, 0), (2 * w + 1.1, 0.8, 2 * d + 1.8), dark, 0.2, "x")
        b.box((x, TOP + 3.4, 0), (2 * w - 0.4, 0.8, 2 * d), steel, 0.15, "x")
        b.box((x, TOP + 4.1, 0), (2 * w - 1.6, 0.8, 2 * d - 1.8), dark, 0.15, "x")
        with b.at(move(x, TOP - 3.0, 0), turn("z", 90)):         # the saddle's round back
            b.lathe([(1.0, -0.9), (2.3, -0.9), (2.3, -0.5), (1.9, -0.45), (1.9, 0.45), (2.3, 0.5), (2.3, 0.9), (1.0, 0.9)], bright, 28)
        railing(b, [(x - w - 0.35, TOP + 3.1, -d - 0.7), (x + w + 0.35, TOP + 3.1, -d - 0.7), (x + w + 0.35, TOP + 3.1, d + 0.7), (x - w - 0.35, TOP + 3.1, d + 0.7)], bright, 1.1, 0.035, 1.6, True)
        b.tube((x, TOP + 4.4, 0), (x, TOP + 7.6, 0), 0.11, bright, n=8)
        b.tube((x, TOP + 7.5, 0), (x, TOP + 7.75, 0), 0.42, dark, n=14)
        b.lathe([(0.34, 0), (0.36, 0.1), (0.34, 0.62), (0.2, 0.82), (0, 0.86)], glass, 14, soft=True, warp=lambda G, x=x: G + (x, TOP + 7.75, 0))
        ladder(b, (x + s * 2.75, 1.0, 0.0), (x + s * 2.3, TOP - 5, 0.0), (s, 0, 0), bright, 0.6, 0.6, 0.045)
        b.box((x, 1.7, 3.72), (1.5, 2.9, 0.3), dark, 0.08)       # a door by the roadway
        b.box((x, 3.5, 3.9), (0.7, 0.25, 0.5), bright, 0.05)
    inner = lambda y: PLANE - leg(y)[0]
    for y, h in ((-6.4, 3.4), (20.5, 4.2), (45.6, 3.6), (69.5, 3.2), (TOP - 5.0, 3.0)):  # struts: two chords and a web of plates
        w = inner(y)
        for z in (-1.9, 1.9):
            for e in (-1, 1):
                b.box((0, y + e * h / 2, z), (2 * w + 0.4, 0.55, 0.9), dark, 0.05, "x")
            b.box((0, y, z * 0.92), (2 * w + 0.3, h, 0.22), steel, 0.0, "x")
            for i in range(-3, 4):
                b.box((i * w / 3.6, y, z), (0.22, h - 0.5, 0.62), dark, 0.0)
        b.box((0, y + h / 2 + 0.3, 0), (2 * w, 0.08, 3.6), grate, 0.0, "x")
        for z in (-1.9, 1.9):
            railing(b, [(-w, y + h / 2 + 0.3, z), (w, y + h / 2 + 0.3, z)], bright, 1.1, 0.03, 2.4)
    for y0, y1 in ((24.0, 42.6), (48.6, 66.8), (72.3, TOP - 7.6), (-64.0, -38.0), (-37.0, -9.4)):       # crosses
        a, c = inner(y0) + 0.3, inner(y1) + 0.3
        for z in (-1.3, 1.3):
            beam(b, (-a, y0, z), (c, y1, z), 1.0, 0.5, steel)
            beam(b, (a, y0, z + 0.02), (-c, y1, z + 0.02), 1.0, 0.5, steel)
        b.box((0, (y0 + y1) / 2, 0), (2.6, 2.6, 3.3), dark, 0.25)
    # floodlights on brackets: from the roadway up the legs, from the struts to the head
    lamps = []
    for s in (-1, 1):
        for z in (-1, 1):
            for x, y, p in ((s * (PLANE + 1.6), 1.6, 46.0), (s * (PLANE - 1.6), 1.6, 46.0), (s * (PLANE + 1.4), 46.5, 34.0), (s * (PLANE - 1.4), 47.5, 34.0), (s * PLANE, 73.6, 16.0)):
                q = np.array([x, y, z * (leg(y)[1] + 1.9)])
                b.box(q, (0.8, 0.5, 0.6), dark, 0.08)
                b.box(q + (0, 0.27, 0), (0.66, 0.06, 0.46), lamp("ffe2b0"), 0.0)
                b.tube(q - (0, 0.1, 0), (x, y - 0.5, z * (leg(y)[1] - 0.3)), 0.08, bright, n=6, caps=False)
                lamps.append((tuple(q + (0, 0.5, 0)), (0.0, 0.93, -z * 0.36), p, 0.8))
    b.lamps = {0: lamps}
    b.bounce = 24


# ---- the deck -------------------------------------------------------------------------------------------------------
def asphalt(p):
    """The roadway: patched asphalt, worn wheel tracks, lines, a joint at the bay's end."""
    x, z = p.p[:, 0], p.p[:, 2]
    a, c = fbm(p.p * 0.45, 4), fbm(p.p * 7.0, 3)
    n = len(x)
    col = mix(np.broadcast_to(rgb("3a3b3d"), (n, 3)), rgb("1d1e20"), np.clip(0.5 + 0.3 * a + 0.3 * c, 0, 1))
    lane = np.abs(np.modf((np.abs(x) - 1.0) / 3.6 + 10)[0] - 0.5) * 3.6                      # 0 in a lane's middle
    track = step(0.35, 0.05, np.abs(lane - 0.85))
    rough = 0.62 + 0.12 * c - 0.24 * track - 0.10 * step(0.2, 0.7, a)
    edge = step(0.10, 0.075, np.abs(np.abs(x) - 1.15)) + step(0.10, 0.075, np.abs(np.abs(x) - 8.35))
    dash = step(0.09, 0.065, np.abs(np.abs(x) - 4.7)) * step(0.27, 0.25, np.abs(np.modf(z / 12.0 + 10.5)[0] - 0.5))
    t = np.clip(edge + dash, 0, 1) * step(-0.75, -0.1, c + 0.4 * a)
    col = mix(col, rgb("b9b6a8"), 0.85 * t)
    j = step(0.09, 0.06, np.abs(np.abs(z) - BAY / 2))
    col = mix(col, rgb("0c0c0d"), j)
    return dict(col=col, rough=np.clip(rough, 0.18, 0.95), z=0.006 * c - 0.04 * j + 0.004 * t)


def bay(b):
    """One bay of the deck: the stiffening truss, the roadway on its beams, footways, road lamps, the cables' piece."""
    steel, dark = plates("6f7a80", 1.3, 0.8), plates("3c444a", 5.1, 0.8)
    rail, bright = paint("868d90", 0.4, 1.0, 0.2, "6a3a22"), metal("a9b0b4", 0.34, 1.0, grime=0.5, metal_=0.85)
    grate, warm = grating(), lamp("ffd9a0")
    H = BAY / 2
    b.flat([(-9.6, -H), (9.6, -H), (9.6, H), (-9.6, H)], asphalt, y=0.0)
    b.flat([(-9.6, -H), (9.6, -H), (9.6, H), (-9.6, H)], dark, y=-0.45, down=True)
    for s in (-1, 1):
        x = 13.0 * s
        for y in (-0.75, -7.6):                                  # the chords
            b.box((x, y, 0), (0.75, 0.75, BAY), steel, 0.0, "z")
        for z in (-6.0, 6.0):
            beam(b, (x, -7.3, z), (x, -1.0, z), 0.62, 0.55, steel, lace=False)
            b.box((x, -1.15, z), (0.95, 1.5, 1.7), dark, 0.0)
            b.box((x, -7.2, z), (0.95, 1.5, 1.9), dark, 0.0)
        for z in (0.0, H, -H):
            b.box((x, -7.3, z), (0.9, 1.0, 1.4 if z == 0 else 0.7), dark, 0.0)
        for z0, z1 in ((-H, -6.0), (0.0, -6.0), (0.0, 6.0), (H, 6.0)):   # diagonals
            beam(b, (x, -7.3, z0), (x, -1.0, z1), 0.55, 0.42, steel, lace=False)
        b.box((s * 9.72, 0.42, 0), (0.42, 0.95, BAY), rail, 0.0, "z")                       # the barrier
        b.box((s * 11.3, 0.28, 0), (2.7, 0.10, BAY), grate, 0.0, "z")                       # the footway
        b.box((s * 12.62, 0.2, 0), (0.12, 0.5, BAY), rail, 0.0, "z")
        for y in (0.75, 1.35):
            b.tube((s * 12.6, y, -H), (s * 12.6, y, H), 0.05, rail, n=5, caps=False)
        for i in range(8):
            b.box((s * 12.6, 0.8, (i + 0.5) * 3 - H), (0.09, 1.15, 0.09), rail, 0.0)
        # the road lamp: a post on the barrier, a bent arm
        P = np.concatenate([[(11.0, 0.3), (11.0, 7.2)], arc(10.0, 7.6, 1.0, 5, 80, 6), [(LAMP[0] - 1.2, LAMP[1] - 0.15)]])
        b.pipe(np.stack([s * P[:, 0], P[:, 1], 0 * P[:, 0]], 1), np.linspace(0.13, 0.07, len(P)), rail, 8, caps=False)
        b.box((s * 11.0, 0.7, 0), (0.42, 0.9, 0.42), dark, 0.05)
        b.box((s * (LAMP[0] - 1.5), LAMP[1] - 0.12, 0), (1.2, 0.16, 0.42), dark, 0.04, "x")
        b.box((s * (LAMP[0] - 1.5), LAMP[1] - 0.22, 0), (1.0, 0.06, 0.32), warm, 0.0)
        for z in (-6.0, 6.0):                                    # where the hangers take hold
            b.box((s * 13.9, -0.35, z), (2.0, 0.8, 0.7), dark, 0.0, "x")
            b.tube((s * PLANE, -0.4, z), (s * PLANE, 0.95, z), 0.16, bright, n=8)
            b.tube((s * PLANE, 0.95, z), (s * PLANE, 1.25, z), 0.16, bright, 0.07, n=8)
        # the cable's piece, wrapped with wire, a clamp over each hanger: the scene lifts it
        with b.at(move(s * PLANE, LIFT, 0), turn("x", 90)):
            b.lathe([(0.46, y) for y in np.linspace(-H, H, 5)], paint("7d868a", 0.42, 1.0, 0.1, dirt=0.6), 12)
            for z in (-6.0, 6.0):
                b.lathe([(0.46, z - 0.55), (0.60, z - 0.5), (0.60, z + 0.5), (0.46, z + 0.55)], bright, 12)
    b.box((0, 0.42, 0), (0.55, 0.95, BAY), rail, 0.0, "z")       # the barrier in the middle
    for z in (-6.0, 6.0):                                        # beams under the roadway, a cross between the trusses
        b.box((0, -1.35, z), (26.0, 1.5, 0.5), steel, 0.0, "x")
        b.box((0, -7.6, z), (26.0, 0.5, 0.45), steel, 0.0, "x")
        for s in (-1, 1):
            beam(b, (s * 12.8, -7.4, z), (0, -2.1, z), 0.4, 0.4, steel, lace=False)
    for x in (-7.2, -3.6, 0.0, 3.6, 7.2):
        b.box((x, -0.85, 0), (0.30, 0.75, BAY), dark, 0.0, "z")
    for z0, z1 in ((-H, -6.0), (0.0, -6.0), (0.0, 6.0), (H, 6.0)):
        for s in (-1, 1):
            beam(b, (0, -7.6, z0), (s * 12.7, -7.6, z1), 0.35, 0.35, steel, lace=False)
    b.box((0, -7.0, 0), (1.5, 0.08, BAY), grate, 0.0, "z")       # the inspectors' way
    b.lamps = {0: [((s * (LAMP[0] - 1.5), LAMP[1] - 0.3, z), (0.0, -1.0, 0.0), 62.0, 1.0) for s in (-1, 1) for z in (-2 * BAY, -BAY, 0.0, BAY, 2 * BAY)]}
    b.bounce = 32


THINGS = {"BridgeTower": (tower, 3072), "BridgeBay": (bay, 2048)}
