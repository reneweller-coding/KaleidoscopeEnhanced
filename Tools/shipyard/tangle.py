#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Tangle: more stations nobody planned (patina.py has the first ones): hung up, blown up, spun, overgrown, torn open.

    chain_swing     a mast with a crown, from the crown thirty-six chains, at every chain a hull or a house; it turns, and they fly
    open_drum       a drum town whose shell is gone on a good third, so that one sees into its streets from outside
    green_wheel     a wheel whose greenhouse did not stay in its greenhouse: stems, leaves as large as houses, blossoms
    fungus_shelves  half a hull on end, and on it shelf fungi with villages on their caps and light in their gills
    web_harbour     a web between six rocks, cocoons in it that are houses, and lamps like dew
    bucket_wheel    a kit (kits.py): a digging wheel, the machine that carries it, the rock it eats, a lump of what falls out
    balloon_town    three floors of a town under thirty-four patched balloons, for the clouds of a giant
    rag_sails       a mast with eighty patched sails round it in seven whorls, like a flower somebody sewed

All of them are civil and carry no weapons.
"""
import numpy as np
from scipy import ndimage

import atlas
import kits
import parts
import stations
from core import basis, move, turn, size
from grown import limb, patch, smooth
from nights import waves
from patina import LIGHTS, axes, board, cabin, garland, grime, hulk, jetty, lean, pile, plain, skin, sphere, standing
from stations import UP
from ways import hoop

SWING, DRUM, GREEN, FUNGUS, WEB, DIG, FLOAT, RAGS = 2060.0, 2500.0, 2060.0, 1980.0, 2700.0, 2000.0, 1800.0, 2150.0


# ---- helpers -------------------------------------------------------------------------------------------------------------
def unit(v):
    """Vectors of length one."""
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def leaves(c, P, D, N, L, W, kind, reg="solar", bow=0.16):
    """Many leaves at once: from P along D, their faces towards N, L long, W wide; kind: which of the region's six pictures."""
    P, D = np.asarray(P, float), unit(D)
    S = unit(np.cross(N, D))
    N = np.cross(D, S)
    L, W = (np.broadcast_to(np.asarray(q, float), len(P))[:, None] for q in (L, W))
    m = P + 0.5 * L * D - bow * W * N
    Q = np.stack([P, m - 0.5 * W * S, P + L * D, m + 0.5 * W * S], 1)
    o = np.array([c.window(reg, int(k)) for k in range(6)])[np.asarray(kind, int)]
    x, y, w, h = o.T
    T = np.stack([np.stack([x + w / 2, y + h - 2], 1), np.stack([x + 2, y + h / 2], 1), np.stack([x + w / 2, y + 2], 1), np.stack([x + w - 2, y + h / 2], 1)], 1)
    c.quads(Q, T), c.quads(Q[:, ::-1], T[:, ::-1])


def boulder(c, r, squash=(1, 1, 1), n=192, m=96, at=(0.0, 0.0, 0.0), carve=None, reg="vane", rough=1.0):
    """A lump of rock like ships.rock(), finer; carve(P) moves its points: that is how it is dug into.  Gives its points back
    (see seat); the region vane is stone(), the narrow strip rock does for small ones."""
    g = c.rng
    w = g.normal(0, 1, (30, 3)) * np.repeat([1.3, 3.0, 6.5, 14.0, 26.0], 6)[:, None]
    ph, am = g.random(30) * 6.28, np.repeat([0.15, 0.07, 0.034, 0.013, 0.006], 6) * rough
    a, b = np.meshgrid(np.linspace(0, 2 * np.pi, n + 1), np.linspace(-np.pi / 2, np.pi / 2, m + 1))
    u = np.stack([np.cos(b) * np.cos(a), np.cos(b) * np.sin(a), np.sin(b)], -1)
    P = u * (1 + (np.sin(u @ w.T + ph) * am).sum(-1))[..., None] * r * np.asarray(squash, float) + np.asarray(at, float)
    if carve is not None:
        P = carve(P)
    k = c.ppm * r / 768.0
    if reg == "vane":
        patch(c, P, reg, max(2 * int(round(2 * k)), 2), max(int(round(4 * k)), 2))
    else:
        patch(c, P, reg, max(2 * int(round(2.2 * k)), 2), max(int(round(14 * k)), 2))
    return P


def seat(P, d, at=(0.0, 0.0, 0.0)):
    """Where a boulder's surface lies in the direction d from its middle, and which way it faces there."""
    q = unit(P[1:-1, :-1] - np.asarray(at, float))
    i, j = np.unravel_index(np.argmax(q @ unit(np.asarray(d, float))), q.shape[:2])
    n = P.shape[1] - 1
    N = unit(np.cross(P[i + 1, (j + 1) % n] - P[i + 1, j - 1], P[i + 2, j] - P[i, j]))
    return P[i + 1, j], N * np.sign(N @ q[i, j])


def stone(out, spec, rng, ore=None):
    """The region vane as the ground of a large rock: grains, dust in the hollows, small craters, veins if there is an ore."""
    noise, rgb = atlas.noise, atlas.rgb
    c = atlas.Canvas(768, 384, rgb(spec.get("rock", "6e6058")), 0.92, 0.0)
    n, m, f = noise(rng, 384, 768, 130, 5), noise(rng, 384, 768, 34, 4), noise(rng, 384, 768, 4, 2)
    c.a = c.a * (0.40 + 0.55 * n + 0.45 * (m - 0.3) + 0.28 * (f - 0.5))[..., None]
    c.z = 12 * n + 9 * m + 3 * f
    yy, xx = np.mgrid[0:384, 0:768]
    for _ in range(70):
        r, x, y = 3 + 26 * rng.random() ** 3, rng.uniform(0, 768), rng.uniform(0, 384)
        d = np.hypot(xx - x, yy - y) / r
        rim, floor = np.exp(-((d - 1.0) / 0.22) ** 2), np.clip(1 - d ** 4, 0, 1) * (d < 1)
        c.a = c.a * (1 + 0.45 * rim - 0.42 * floor)[..., None]
        c.z = c.z + 0.30 * r * (rim - floor)
    if ore:
        v = np.exp(-(np.abs(noise(rng, 384, 768, 70, 4) - 0.5) / 0.012) ** 2) * np.clip((n - 0.40) * 6, 0, 1)
        c.a = c.a * (1 - 0.8 * v[..., None]) + rgb(ore) * 0.8 * v[..., None]
        c.m, c.r, c.e = 0.8 * v, 0.92 - 0.55 * v, 0.35 * v
    out["vane"] = c


def cloth(out, key, rng, tones, seams=46, glow=0.0):
    """A region as patched cloth: pieces of many colours, sewn, faded, stained."""
    x, y, w, h = atlas.REGIONS[key]
    c = atlas.Canvas(w, h, atlas.rgb(tones[0]), 0.85, 0.0)
    f, n = atlas.noise(rng, h, w, 5, 2), atlas.noise(rng, h, w, 120, 4)
    for _ in range(seams):
        a, b = int(rng.integers(3, 17)) * 16, int(rng.integers(3, 17)) * 16
        x0, y0 = int(rng.integers(-2, w // 16)) * 16, int(rng.integers(-2, h // 16)) * 16
        x1, y1 = max(x0, 0), max(y0, 0)
        a, b = min(x0 + a, w) - x1, min(y0 + b, h) - y1
        if a < 24 or b < 24:
            continue
        t = atlas.rgb(tones[int(rng.integers(len(tones)))]) * rng.uniform(0.72, 1.12)
        c.rect(x1, y1, a, b, col=t, dz=1.5)
        if rng.random() < 0.25:                                   # striped stuff
            for i in range(0, a - 8, 22):
                c.rect(x1 + i, y1, 9, b, mul=0.72)
        for i in range(3, a - 5, 11):
            c.rect(x1 + i, y1 + 2, 5, 2, mul=0.35, dz=1), c.rect(x1 + i, y1 + b - 4, 5, 2, mul=0.35, dz=1)
        for i in range(3, b - 5, 11):
            c.rect(x1 + 2, y1 + i, 2, 5, mul=0.35, dz=1), c.rect(x1 + a - 4, y1 + i, 2, 5, mul=0.35, dz=1)
    stain = np.clip((n - 0.50) * 4, 0, 1)
    c.a = c.a * (0.72 + 0.5 * f)[..., None] * (1 - 0.45 * stain)[..., None]
    c.z = c.z + 2 * f + 9 * n
    c.e[:] = glow
    out[key] = c


# ---- a swing ---------------------------------------------------------------------------------------------------------------
CROWN, HIGH, SPLAY = 345.0, 420.0, 52.0                           # where the chains hang; how far they fly out, degrees


@lean()
def chain_swing(c):
    """All chains begin at the radius CROWN and the height HIGH: the scene lets them fly a little higher or lower there."""
    g = c.rng
    c.frame = (np.zeros(3), SWING)
    with c.at(UP):
        stations.core(c, -640, 330, 96, steps=9), stations.pole(c, -640, 90, -1, 1, 0.55)
        c.lathe([(330, 60), (352, 250), (HIGH - 26, CROWN + 6), (HIGH - 8, CROWN + 6), (HIGH + 14, 270), (HIGH + 70, 150), (HIGH + 130, 90)],
                72, ["dark", "deck", "hazard", "accent", "plate", "deck"])
        c.lathe([(HIGH + 130, 90), (HIGH + 190, 60), (HIGH + 230, 8)], 32, ["accent", "pipe"])
        for z, r in ((372, 292), (HIGH + 40, 215), (HIGH + 128, 98)):
            hoop(c, r, 10, 10, "truss", 72, z=z)
        for i in range(72):
            a = 2 * np.pi * i / 72
            c.lamp(((CROWN + 12) * np.cos(a), (CROWN + 12) * np.sin(a), HIGH - 17), 8, LIGHTS[(1, 4, 1, 3, 1, 5)[i % 6]])
        for z, r in ((-420, 190), (-150, 168), (110, 150)):       # balconies round the mast
            c.lathe([(z - 7, 90), (z - 7, r), (z, r), (z, 90)], 48, ["dark", "hazard", "plate", None], closed=True)
            for a in np.arange(0, 360, 24):
                with c.at(turn("z", a + g.uniform(-5, 5)), move(r - 30, 0, z), turn("x", 90)):
                    pile(c, g.uniform(24, 38), int(g.integers(1, 5)))
    for i in range(8):                                            # stays from the crown to its foot
        a = 2 * np.pi * (i + 0.5) / 8
        d = np.array([np.cos(a), 0, np.sin(a)])
        c.truss(d * 90 + (0, 150, 0), d * 300 + (0, 362, 0), 13)
    s, k = np.sin(np.radians(SPLAY)), np.cos(np.radians(SPLAY))
    for i in range(36):
        a = 2 * np.pi * (i + 0.16 * g.uniform(-1, 1)) / 36
        r = np.array([np.cos(a), 0.0, np.sin(a)])
        o = r * CROWN + (0, HIGH - 17, 0)
        d = r * s - np.array([0, k, 0])
        L = (430, 610, 760)[i % 3] * g.uniform(0.94, 1.05)
        e = np.array([-np.sin(a), 0.0, np.cos(a)])                # forward: they fly nose first
        w = 13.0
        for q in (-1, 1):
            c.struts([o + e * q * 3], [o + d * (L - 40) + e * q * w], 1.7)
        for t in np.linspace(0.10, 0.88, 8):
            c.struts([o + d * t * L - e * w * t], [o + d * t * L + e * w * t], 1.0)
            c.lamp(o + d * t * L, 4.6, "amber" if i % 2 else "warm")
        M = axes(e, -d, o + d * L)                                # y along the chain, z forward
        kind = i % 9
        with c.at(M):
            if kind in (0, 2, 5, 7):
                with c.at(move(0, -30, 0), size(g.uniform(0.44, 0.62))):
                    hulk(c, int(g.integers(9)))
                c.box((0, -8, 0), (22, 24, 60), "truss")
                with c.at(move(0, -4, 0)):
                    pile(c, 24, 2, sign=0.5)
            else:
                c.box((0, -46, 0), (12, 90, 12), "truss")
                with c.at(move(0, -92, 0)):
                    cabin(c, int(g.integers(7)))


# ---- a drum without a shell --------------------------------------------------------------------------------------------------
BORE, LONG = 520.0, 2160.0                                        # its radius, its length along Z


@lean(1.9)
def open_drum(c):
    """The shell in plates of ten metres; where it is gone the ribs go on.  Two floors of streets inside, a tube of light along
    the axis, people everywhere, also where there is no floor under their floor any more."""
    g = c.rng
    c.frame = (np.zeros(3), DRUM)
    n, m = 168, 108
    a, z = np.linspace(0, 2 * np.pi, n + 1), np.linspace(-LONG / 2, LONG / 2, m + 1)
    A, Z = np.meshgrid(a, z)
    f = waves(g, 26, 1.0, 9, 6)
    s = Z / LONG + 0.5
    gone = f(A, s) + 1.75 * np.cos(A - 1.2) * np.exp(-((s - 0.60) / 0.33) ** 2) + 1.3 * np.cos(A - 3.9) * np.exp(-((s - 0.22) / 0.17) ** 2)
    keep = (gone < 0.52)[:-1, :-1] & (g.random((m, n)) > 0.012)
    P = np.stack([BORE * np.cos(A), BORE * np.sin(A), Z], -1)
    mid = np.stack([0 * z, 0 * z, z], 1)
    skin(c, P, "plate", mid, keep=keep), skin(c, P * (0.982, 0.982, 1), "accent", mid, inward=True, keep=keep)
    there = lambda q, zz: keep[np.clip(((zz + LONG / 2) / LONG * m).astype(int), 0, m - 1), ((q % (2 * np.pi)) / (2 * np.pi) * n).astype(int) % n]
    for zz in np.linspace(-LONG / 2, LONG / 2, 19):               # ribs and stringers, all of them still there
        hoop(c, BORE + 5, 16, 24, "truss", 96, z=zz)
    for i in range(24):
        q = 2 * np.pi * i / 24
        c.struts([((BORE + 4) * np.cos(q), (BORE + 4) * np.sin(q), -LONG / 2)], [((BORE + 4) * np.cos(q), (BORE + 4) * np.sin(q), LONG / 2)], 5.0)
    c.tube((0, 0, -LONG / 2 - 40), (0, 0, LONG / 2 + 40), 17, "solar", 20)            # the light, and what holds it
    for zz in np.linspace(-LONG / 2, LONG / 2, 10):
        for q in range(4):
            t = np.radians(90 * q + 11 * zz / 120)
            c.truss((20 * np.cos(t), 20 * np.sin(t), zz), ((BORE - 8) * np.cos(t), (BORE - 8) * np.sin(t), zz), 12)
    street = lambda i: abs(((i + 0.5) % 6) - 3) < 0.6
    for i in range(48):                                           # houses on the shell, heads to the light, streets between
        for zz in np.arange(-LONG / 2 + 40, LONG / 2 - 20, 46.0):
            q = 2 * np.pi * i / 48
            if street(i) or g.random() < 0.16 or not there(np.array([q]), np.array([zz]))[0]:
                continue
            w = g.uniform(26, 44)
            e = np.array([np.cos(q), np.sin(q), 0.0])
            with c.at(standing(-e, e * (BORE - 12) + (0, 0, zz + g.uniform(-8, 8)), 90 * g.integers(4) + g.uniform(-8, 8))):
                pile(c, w, int(g.integers(1, 4) + (g.random() < 0.18) * g.integers(1, 4)), mast=0.15, sign=0.22)
    for _ in range(120):                                          # outside, where it is cheaper
        q, zz = g.uniform(0, 2 * np.pi), g.uniform(-0.47, 0.47) * LONG
        if there(np.array([q]), np.array([zz]))[0]:
            e = np.array([np.cos(q), np.sin(q), 0.0])
            with c.at(standing(e, e * BORE + (0, 0, zz), g.uniform(0, 360))):
                pile(c, g.uniform(22, 44), int(g.integers(1, 5)))
    for i in range(34):                                           # the second floor: decks on posts half way up
        q, zz, L = g.uniform(0, 2 * np.pi), g.uniform(-0.42, 0.42) * LONG, g.uniform(120, 300)
        e = np.array([np.cos(q), np.sin(q), 0.0])
        with c.at(standing(-e, e * 330 + (0, 0, zz)), turn("y", 90 * (abs(e[0]) < 2))):
            c.box((0, -4, 0), (L, 8, 90), {"+y": "plate", "-y": "dark", "": "hazard" if i % 4 == 0 else "truss"})
            for x in np.arange(-L / 2 + 24, L / 2 - 10, 44):
                with c.at(move(x, 0, g.uniform(-14, 14))):
                    pile(c, g.uniform(26, 38), int(g.integers(1, 4)), sign=0.35)
                c.lamp((x, -9, 40), 5, "warm")
        for x in (-0.4 * L, 0.4 * L):
            c.struts([e * 330 + (0, 0, zz + x)], [e * (BORE - 6) + (0, 0, zz + x)], 2.2)
    for _ in range(46):                                           # lines of lamps from wall to wall
        q, zz, w = g.uniform(0, 6.283), g.uniform(-0.45, 0.45) * LONG, g.uniform(0.5, 1.1)
        p, e = (np.array([400 * np.cos(q + k * w), 400 * np.sin(q + k * w), zz + 30 * k]) for k in (-1, 1))
        garland(c, p, e, 26, 9, 6, down=(np.cos(q), np.sin(q), 0))
    for e in (-1, 1):                                             # the ends: a dock, spokes, half a wall
        zz = e * (LONG / 2 + 30)
        with c.at(move(z=zz), turn("y", 0 if e > 0 else 180)):
            c.lathe([(-40, 150), (0, 170), (60, 170), (90, 120), (90, 1e-3)], 48, ["dark", "deck", "accent", "dock"])
            stations.pole(c, 90, 110, 1, 1, 0.6)
            for i in range(10):
                t = 2 * np.pi * i / 10
                c.truss((160 * np.cos(t), 160 * np.sin(t), -10), (BORE * np.cos(t), BORE * np.sin(t), -20), 22)
                if g.random() < 0.6:
                    c.lathe([(-22, 175), (-22, BORE), (-10, BORE), (-10, 175)], 10, ["dark", None, "deck", None], closed=True, arc=(36 * i, 36 * i + 36))


def daywork(out, spec, rng):
    """grime(), and for the tube along the axis plain light."""
    grime(out, spec, rng)
    c = atlas.Canvas(768, 512, atlas.rgb(spec.get("bloom", "fff0d0")), 0.3, 0.0)
    c.e[:] = 1.0
    c.a *= (0.86 + 0.3 * atlas.noise(rng, 512, 768, 40, 3))[..., None]
    out["solar"] = c


# ---- a wheel that went green ---------------------------------------------------------------------------------------------------
@lean()
def green_wheel(c):
    """An old wheel; from one breach the stems run both ways round the rim, along the spokes, out into the open."""
    g = c.rng
    c.frame = (np.zeros(3), GREEN)
    R, w, d = 800.0, 200.0, 150.0
    with c.at(UP):
        stations.wheel(c, R, w, d, spokes=6, trunk=62, hub=140, docks=8, ships=0.4, ship=0.85, blocks=46, start=12)
        stations.core(c, -260, 260, 140, steps=6), stations.pole(c, 260, 108, 1, 1, 0.55), stations.pole(c, -260, 108, -1, 0)
    at, to, up, big = [], [], [], []

    def bed(p, d_, n_, L):
        """Notes leaves: from p along d_, their faces to n_."""
        at.append(p), to.append(d_), up.append(n_), big.append(L)

    def stem(line, r0, every, L, out):
        """A stem along a line, and what grows on it; out(p): away from what it climbs on."""
        k = len(line)
        limb(c, line, r0 * np.linspace(1.0, 0.30, k) * (1 + 0.05 * np.sin(np.arange(k) * 1.7)), "pipe", 8, 1, max(k // 6, 2))
        T = unit(np.gradient(line, axis=0))
        for i in range(2, k, every):
            o = out(line[i])
            s = np.cross(T[i], o)
            for q in (-1, 1):
                e = unit(q * s * g.uniform(0.6, 1.1) + o * g.uniform(0.25, 1.0) + T[i] * g.uniform(-0.2, 0.8))
                bed(line[i] + o * r0 * 0.4, e, o + 0.35 * g.normal(0, 1, 3), L * g.uniform(0.55, 1.25))
    a0 = 0.7                                                      # the breach
    for i in range(44):                                           # round the rim
        way = 1 if i % 2 else -1
        span = g.uniform(0.7, 2.7)
        k = int(48 * span)
        t = np.linspace(0, 1, k)
        a = a0 + 0.16 * g.normal() + way * span * t
        ph, om = g.uniform(0, 6.283), g.uniform(2.0, 7.0) * g.choice([-1, 1])
        u = ph + om * t + 0.5 * np.sin(5 * t + i)
        x, y = (0.5 * d + 11) * np.cos(u), (0.5 * w + 11) * np.sin(u)
        q = np.maximum(np.abs(np.cos(u)), np.abs(np.sin(u)))      # round a box, not round a tube
        x, y = x / q ** 0.8, y / q ** 0.8
        r = R - 0.5 * d + x
        L = np.stack([r * np.cos(a), y, r * np.sin(a)], 1) + ndimage.gaussian_filter1d(g.normal(0, 9, (k, 3)), 2, axis=0)
        o = lambda p: unit(np.array([p[0], 0, p[2]]) * (1 - (R - 0.5 * d) / max(np.hypot(p[0], p[2]), 1)) + (0, 0.8 * p[1], 0) + 1e-3)
        stem(L, g.uniform(5, 12), 1, 46, o)
    for i in range(6):                                            # along the spokes to the hub
        b = np.radians(12 + 60 * i)
        e = np.array([np.cos(b), 0, np.sin(b)])
        if abs((b - a0 + np.pi) % (2 * np.pi) - np.pi) > 2.4:
            continue
        for _ in range(4):
            k, ph = 46, g.uniform(0, 6.28)
            t = np.linspace(0, 1, k)
            u = ph + g.uniform(5, 12) * t
            s = np.array([-e[2], 0, e[0]])
            L = e * (R - d - 20 - (R - d - 150) * t * g.uniform(0.6, 1.0))[:, None] + s * (44 * np.cos(u))[:, None] + np.array([0, 1, 0]) * (44 * np.sin(u))[:, None]
            stem(L, g.uniform(4, 8), 2, 40, lambda p, e=e: unit(p - e * (p @ e)))
    for i in range(30):                                           # out into the open, where nothing holds them
        a = a0 + g.normal(0, 0.55)
        e = np.array([np.cos(a), 0, np.sin(a)])
        y = g.uniform(-0.4, 0.4) * w
        p = e * (R + 4) + (0, y, 0)
        L = g.uniform(110, 330) * np.exp(-((a - a0) / 0.8) ** 2) + 50
        q = p + e * L * 0.6 + (0, g.uniform(-0.6, 0.9) * L, 0) + np.array([-e[2], 0, e[0]]) * g.uniform(-0.6, 0.6) * L
        k = 20
        line = smooth([p - e * 30, p + e * 0.35 * L, 0.5 * (p + e * 0.8 * L + q), q], k)
        stem(line, g.uniform(7, 15), 1, 58, lambda x, line=line: unit(g.normal(0, 1, 3)))
        r = g.uniform(16, 38)                                     # a blossom: petals round a lit eye
        D = unit(line[-1] - line[-4])
        s, u = basis(D)
        for j in range(9):
            b = 2 * np.pi * j / 9
            f = s * np.cos(b) + u * np.sin(b)
            leaves(c, [q + f * 0.2 * r], [f + 0.55 * D], [D - 0.6 * f], 1.9 * r, 0.85 * r, [5])
        c.ball(q + D * 0.2 * r, 0.34 * r, "glow", 10)
    P, D, N, L = np.array(at), np.array(to), np.array(up), np.array(big)
    kind = g.choice(5, len(P), p=(0.34, 0.28, 0.20, 0.11, 0.07))
    leaves(c, P, D, N, L, L * g.uniform(0.42, 0.62, len(P)), kind)
    for _ in range(26):                                           # huts of those who look after it, or live off it
        a, s = a0 + g.normal(0, 0.9), g.choice([-1, 1])
        e = np.array([np.cos(a), 0, np.sin(a)])
        with c.at(standing((0, s, 0), e * (R - 0.4 * d) + (0, s * w / 2, 0), g.uniform(0, 360))):
            pile(c, g.uniform(28, 46), int(g.integers(2, 5)))


def leafwork(out, spec, rng):
    """grime(), and in the six fields of the cells' region leaves: four greens, one yellow, one of a blossom."""
    grime(out, spec, rng)
    c = atlas.Canvas(768, 512, atlas.rgb("22301c"), 0.55, 0.0)
    yy, xx = np.mgrid[0:256, 0:256]
    x, y = np.abs(xx - 127.5) / 128, 1 - yy / 256.0
    for i, t in enumerate(spec.get("leaf", ("3f7a34", "5a9440", "2c5f3a", "8aa83e", "b8923a", "d8567a"))):
        s = (slice((i // 3) * 256, (i // 3) * 256 + 256), slice((i % 3) * 256, (i % 3) * 256 + 256))
        f, n = atlas.noise(rng, 256, 256, 9, 3), atlas.noise(rng, 256, 256, 70, 3)
        rib = np.exp(-(x / 0.035) ** 2) + 0.7 * np.exp(-((((y - 0.75 * x) * 9) % 1.0 - 0.5) / 0.09) ** 2) * (x < 0.9)
        t = atlas.rgb(t)
        c.a[s] = t * (0.62 + 0.45 * n + 0.35 * (f - 0.5))[..., None] * (1 - 0.35 * x)[..., None] + 0.16 * np.clip(rib, 0, 1)[..., None] * (t + 0.15)
        c.z[s] = -5 * np.clip(rib, 0, 1) + 3 * f
    out["solar"] = c


# ---- shelf fungi --------------------------------------------------------------------------------------------------------------------
def cap(c, R, tilt=0.0):
    """One fungus: grown out of a wall that lies in the plane z = 0, to +Z; its top looks to +Y.  A village on it, gills below."""
    g = c.rng
    m, n = 13, 41
    a = np.linspace(-0.56 * np.pi, 0.56 * np.pi, n)
    s = np.linspace(0.0, 1.0, m)
    w = waves(g, 9, 0.10, 7, 1)
    edge = R * (1 + w(a, 0)) * (0.80 + 0.20 * np.cos(a))
    A, S = np.meshgrid(a, s)
    r = S * edge[None]
    lift = lambda q: 0.24 * R * (1 - q ** 2) - 0.10 * R * q ** 6
    wave = 0.05 * R * np.sin(4 * A + 1.7 * S) * S ** 2
    top = np.stack([r * np.sin(A), lift(S) + wave, r * np.cos(A)], -1)
    low = np.stack([r * np.sin(A), -0.13 * R * (1 - S ** 2) * 1.6 - 0.10 * R * S ** 6 + wave - 0.035 * R * (1 - S), r * np.cos(A)], -1)
    with c.at(turn("x", tilt)):
        patch(c, top[::-1], "accent", max(round(2 * R / 150), 1), 1.0), patch(c, low, "can", max(round(3 * R / 100), 2), 1.0)
        for _ in range(int((R / 34) ** 1.7)):                     # who lives on it
            q, b = 0.9 * np.sqrt(g.uniform(0.06, 0.86)), g.uniform(-0.46, 0.46) * np.pi
            e = R * (0.80 + 0.20 * np.cos(b)) * q
            y = lift(q) + 0.05 * R * np.sin(4 * b + 1.7 * q) * q ** 2
            with c.at(move(e * np.sin(b), y - 3, e * np.cos(b)), turn("y", g.uniform(0, 360))):
                pile(c, g.uniform(15, 32), int(g.integers(1, 4)), mast=0.25, sign=0.2)
        for b in np.linspace(-0.5, 0.5, max(int(R / 16), 5)) * np.pi:
            e = np.interp(b, a, edge)
            c.lamp((e * np.sin(b), -0.13 * R + 0.05 * R * np.sin(4 * b + 1.7), e * np.cos(b)), 5.5, "warm" if g.random() < 0.7 else "green")


@lean()
def fungus_shelves(c):
    """The hull stands on end, its nose gone; the largest caps sit where its bilge was."""
    g = c.rng
    c.frame = (np.zeros(3), FUNGUS)
    W, H, L = 270.0, 230.0, 1640.0
    with c.at(UP):
        for i, (z0, z1) in enumerate(((-820, -290), (-270, 250), (270, 780))):
            with c.at(move(9 * i - 8, 7 - 6 * i, 0.5 * (z0 + z1)), turn("z", 5 * i - 5)):
                kits.shard(c, W * (1 - 0.07 * i), H * (1 - 0.07 * i), z1 - z0, gone=0.18 + 0.10 * i)
        parts.drive_block(c, -880, 200, 170, 90, [(-0.4, 0.4), (0.4, 0.4), (-0.4, -0.4), (0.4, -0.4)], 34)
    spots = []
    for i in range(1500):                                         # the caps, the large ones first
        R = 330 * 0.9986 ** i * g.uniform(0.9, 1.1) if i < 900 else g.uniform(46, 100)
        b, y = g.uniform(0, 2 * np.pi), g.uniform(-0.46, 0.46) * L
        e = np.array([np.cos(b), 0, np.sin(b)])
        k = 1 / max(abs(e[0]) / (W / 2 * 0.97), abs(e[2]) / (H / 2 * 0.97))
        p = e * min(k, 150) + (0, y, 0)
        if all(np.linalg.norm((p + e * 0.5 * R - q - f * 0.5 * r) * (1, 1.9, 1)) > 0.56 * (R + r) for q, f, r in spots):
            spots.append((p, e, R))
        if len(spots) > 58:
            break
    for p, e, R in spots:
        with c.at(axes(e, (0, 1, 0), p - e * 0.05 * R)):
            cap(c, R, g.uniform(-9, 7))
    for _ in range(70):                                           # small ones with stalks, their heads lit
        b, y = g.uniform(0, 2 * np.pi), g.uniform(-0.48, 0.5) * L
        e = np.array([np.cos(b), 0, np.sin(b)])
        p = e * min(1 / max(abs(e[0]) / 128, abs(e[2]) / 110), 150) + (0, y, 0)
        h, r = g.uniform(30, 86), g.uniform(9, 20)
        tip = p + e * h * 0.8 + (0, 0.7 * h, 0)
        limb(c, smooth([p - e * 8, p + e * 0.6 * h, tip], 9), np.linspace(0.34 * r, 0.22 * r, 9), "rock", 7, 1, 1)
        with c.at(move(*tip), turn("x", -90)):
            c.lathe([(-0.25 * r, 0.8 * r), (0.05 * r, 1.05 * r), (0.45 * r, 0.8 * r), (0.72 * r, 1e-3)], 14, ["accent", "accent", "accent"], smooth=True)
            c.lathe([(-0.25 * r, 1e-3), (-0.25 * r, 0.8 * r)], 14, "glow")
    for i in range(30):                                           # lines from cap to cap
        (p, e, R), (q, f, r) = (spots[int(k)] for k in g.choice(min(len(spots), 40), 2, replace=False))
        a, b = p + e * R * 0.9 + (0, 0.1 * R, 0), q + f * r * 0.9 + (0, 0.1 * r, 0)
        if np.linalg.norm(a - b) < 560 and e @ f > 0.2:
            garland(c, a, b, 40, 9, 6)
    for a, h in ((0.5, -760), (2.6, -700), (4.4, 700), (5.6, -40)):
        d = np.array([np.cos(a), 0, np.sin(a)])
        with c.at(axes(d, (0, 1, 0), d * 130 + (0, h, 0))):
            jetty(c, g.uniform(180, 330), 15, 0.75)


def fungwork(out, spec, rng):
    """grime(), and the fungi: zones of colour on their tops, from the wall to the pale rim, gills with light between them."""
    grime(out, spec, rng)
    noise, rgb = atlas.noise, atlas.rgb
    tone = np.array([rgb(t) for t in spec.get("zones", ("4a2418", "8a3f1e", "c86a24", "7a3420", "e09a3c", "a8501f", "f0d8a0"))])
    n, f = noise(rng, 768, 768, 110, 4), noise(rng, 768, 768, 7, 3)
    v = np.linspace(0, 1, 768)[:, None] + 0.09 * (n - 0.5)        # 0 above: the rim, 1 below: the wall
    k = np.clip((1 - v) * (len(tone) - 1), 0, len(tone) - 1.001)
    i = k.astype(int)
    q = np.clip((k - i - 0.5) * 5 + 0.5, 0, 1)[..., None]
    c = atlas.Canvas(768, 768, tone[0], 0.62, 0.0)
    c.a = (tone[i] * (1 - q) + tone[i + 1] * q) * (0.72 + 0.5 * f)[..., None] * (0.86 + 0.24 * np.sin(v * 170))[..., None]
    c.z = 3 * np.sin(v * 170) + 4 * f
    out["accent"] = c
    g_ = 0.5 + 0.5 * np.cos(np.arange(768)[None] * 2 * np.pi / 24 + 3 * (n - 0.5))
    c = atlas.Canvas(768, 768, rgb(spec.get("gill", "e8d8b0")), 0.7, 0.0)
    c.a = c.a * (0.30 + 0.75 * g_ ** 0.7)[..., None] * (0.8 + 0.35 * f)[..., None]
    c.e = np.clip(1.25 * (1 - g_) - 0.35, 0, 1) * (0.35 + 0.9 * n)
    c.a = c.a * (1 - 0.8 * np.clip(c.e, 0, 1))[..., None] + rgb(spec.get("bloom", "8affc0")) * 0.8 * np.clip(c.e, 0, 1)[..., None]
    c.z = 8 * g_
    out["can"] = c
    c = atlas.Canvas(768, 128, rgb(spec.get("gill", "e8d8b0")), 0.6, 0.0)
    c.a *= (0.5 + 0.6 * noise(rng, 128, 768, 12, 3))[..., None]
    out["rock"] = c


# ---- a web ------------------------------------------------------------------------------------------------------------------------------
def cocoon(c, L, r):
    """A house of silk along Y, hung up at both ends: a spindle with a few round panes and a door that is lit."""
    g = c.rng
    s = np.linspace(-1, 1, 17)
    q = r * (1 - np.abs(s) ** 2.3) ** 0.72 + 1.6
    a = np.linspace(0, 2 * np.pi, 25)
    P = np.stack([np.stack([k * np.cos(a) * (1 + 0.05 * np.sin(5 * a + 9 * t)), np.full(25, t * L / 2), k * np.sin(a) * (1 + 0.05 * np.sin(5 * a + 9 * t))], 1) for t, k in zip(s, q)])
    skin(c, P, "accent", np.stack([0 * s, s * L / 2, 0 * s], 1), fine=1.4)
    for _ in range(int(4 + r / 6)):
        t, b = g.uniform(-0.6, 0.6), g.uniform(0, 6.283)
        k = np.interp(t, s, q)
        e = np.array([np.cos(b), 0, np.sin(b)])
        with c.at(axes(e, (0, 1, 0), e * k * 1.0 + (0, t * L / 2, 0))):
            c.lathe([(-1, 0.20 * r), (0.06 * r, 0.20 * r), (0.06 * r, 0.14 * r)], 12, ["dark", "truss"]), c.lathe([(0.03 * r, 0.14 * r), (0.05 * r, 1e-3)], 12, "glow")


@lean()
def web_harbour(c):
    """Six rocks; from them the bearers run to a middle that lies aside, and the thread goes round and round.  It is not flat: the
    rocks stand at different depths, and everything hangs a little to one side."""
    g = c.rng
    c.frame = (np.zeros(3), WEB)
    rocks = []
    for i in range(6):
        a = 2 * np.pi * (i + 0.24 * g.uniform(-1, 1)) / 6 + 0.3
        r = g.uniform(950, 1170)
        p = np.array([r * np.cos(a), 0.88 * r * np.sin(a), g.uniform(-240, 240)])
        k = g.uniform(110, 175)
        rocks.append((a, p, k))
        with c.at(move(*p)):
            R = boulder(c, k, (1.0, g.uniform(0.7, 1.0), 0.9), 96, 48)
            for _ in range(9):                                    # who came first
                d = unit(g.normal(0, 1, 3) - 0.7 * unit(p))
                o, up = seat(R, d)
                with c.at(standing(unit(up + d), o - d * 7, g.uniform(0, 360))):
                    pile(c, g.uniform(26, 46), int(g.integers(2, 6)))
    A = np.array([q[0] for q in rocks])
    mid = np.array([110.0, -60.0, -150.0])
    n = 30

    def place(a, s):
        """A place on the web: direction a, share s of the way from the middle to the frame."""
        i = int(np.searchsorted(A, a % (2 * np.pi)))
        a0, p0, k0 = rocks[(i - 1) % 6]
        a1, p1, k1 = rocks[i % 6]
        t = ((a - a0) % (2 * np.pi)) / ((a1 - a0) % (2 * np.pi))
        bow = 1 - 0.20 * np.sin(np.pi * t)                        # the frame's threads hang in
        e = (p0 * (1 - t) + p1 * t) * bow * 0.93
        return mid * (1 - s) + e * s + np.array([0, 0, -190.0]) * np.sin(np.pi * s) * 0.6
    for i in range(6):                                            # the frame
        for f in (0.93, 0.985):
            line = np.array([place(a, f / 0.93) for a in A[i] + np.linspace(0.02, ((A[(i + 1) % 6] - A[i]) % (2 * np.pi)) - 0.02, 26)])
            limb(c, line, 5.5, "truss", 7, 1, 8)
    B = np.linspace(0, 2 * np.pi, n, endpoint=False) + g.normal(0, 0.035, n)
    for b in B:                                                   # the bearers
        limb(c, np.array([place(b, s) for s in np.linspace(0.02, 1, 22)]), np.linspace(2.6, 4.2, 22), "truss", 6, 1, 8)
    turns = 24
    for k in range(turns):                                        # the thread
        s0 = 0.10 + 0.86 * (k / turns) ** 0.92
        for i in range(n):
            if g.random() < 0.055 + 0.05 * (k > 17):
                continue                                          # torn
            b0, b1 = B[i], B[(i + 1) % n] + (2 * np.pi if i == n - 1 else 0)
            s1 = s0 + 0.86 / turns * (i + 1) / n
            p, q = place(b0, s0 + 0.86 / turns * i / n), place(b1, s1)
            m = 0.5 * (p + q)
            m = m + (mid - m) * 0.05
            line = smooth([p, m, q], 7)
            c.struts(line[:-1], line[1:], 1.7, "truss")
            for t in range(1, 6, 1 if k % 3 == 0 else 2):         # dew
                if g.random() < 0.34:
                    c.lamp(line[t], g.uniform(4.0, 7.5), LIGHTS[int(g.choice([0, 0, 1, 2, 3, 5, 5]))])
    c.ball(mid, 40, "accent", 22, squash=0.7)                     # what sits in the middle is a market
    for i in range(12):
        t = 2 * np.pi * i / 12
        with c.at(standing((np.cos(t), np.sin(t), 0.3), mid + 32 * np.array([np.cos(t), np.sin(t), 0]))):
            pile(c, g.uniform(22, 34), int(g.integers(2, 4)))
    for i in range(96):                                           # the houses
        s, b = g.uniform(0.14, 0.93), g.uniform(0, 2 * np.pi)
        p = place(b, s)
        L = g.uniform(60, 150) * (0.8 + 0.5 * s)
        d = unit(p - mid) if g.random() < 0.5 else unit(np.cross(p - mid, (0, 0, 1)))
        with c.at(axes(np.cross(d, (0.1, 0.2, 1)), d, p + (0, 0, g.uniform(-14, 14)))):
            cocoon(c, L, L * g.uniform(0.22, 0.34))
        for q in (-1, 1):
            c.struts([p + d * q * 0.5 * L], [p + d * q * 0.95 * L], 1.5, "truss")
    for i in range(9):                                            # ships made fast at it, two of them for good
        s, b = g.uniform(0.35, 0.9), 2 * np.pi * (i + 0.5 * g.random()) / 9
        p = place(b, s)
        with c.at(axes(unit(g.normal(0, 1, 3) * (1, 1, 0.3)), (0.2, 0.3, 1), p + (0, 0, -34)), size(g.uniform(0.36, 0.6))):
            hulk(c, int(g.integers(8)))


def silkwork(out, spec, rng):
    """grime() for the rocks' huts; silk for the threads (bright, matt) and for the houses, wound in many layers."""
    grime(out, spec, rng), stone(out, spec, rng)
    noise, rgb = atlas.noise, atlas.rgb
    for key, w, h in (("truss", 768, 384), ("accent", 768, 768)):
        n, f = noise(rng, h, w, 60, 4), noise(rng, h, w, 5, 2)
        yy, xx = np.mgrid[0:h, 0:w]
        t = 0.5 + 0.25 * np.sin((yy + 0.42 * xx) * 0.46 + 5 * n) + 0.25 * np.sin((yy - 0.36 * xx) * 0.39 + 4 * n)
        c = atlas.Canvas(w, h, rgb(spec.get("silk", "e6dcc4")), 0.55, 0.0)
        c.a = c.a * (0.42 + 0.42 * t + 0.35 * (n - 0.3) + 0.2 * f)[..., None]
        c.z = 6 * t + 3 * n
        c.e = 0.06 + 0.16 * np.clip(n - 0.45, 0, 1) if key == "accent" else np.full((h, w), 0.05)
        out[key] = c


# ---- a wheel that eats rock ------------------------------------------------------------------------------------------------------------------
WHEEL, BITE = 470.0, 545.0                                        # its radius without and with the buckets
CUT = np.array([640.0, -330.0])                                   # the rock's middle, from the wheel's axle


@lean()
def bucket_wheel(c):
    """Cells: 0 the wheel (axle Z), 1 the machine with its boom (the axle at the origin's height, at x = 640), 2 the rock with the
    cut, 3 to 6 lumps, 7 nothing."""
    g = c.rng

    def wheel(c):
        n = 20
        with plain(c, 0.8):
            for s in (-1, 1):
                hoop(c, WHEEL, 20, 34, "hazard", 120, z=s * 70), hoop(c, WHEEL - 120, 14, 18, "truss", 96, z=s * 62)
            c.lathe([(-62, WHEEL - 10), (62, WHEEL - 10)], 120, "dark"), c.lathe([(62, WHEEL - 20), (-62, WHEEL - 20)], 120, "truss")
            c.lathe([(-120, 1e-3), (-120, 80), (-90, 104), (90, 104), (120, 80), (120, 1e-3)], 48, ["dark", "accent", "plate", "accent", "dark"])
            for i in range(n):
                with c.at(turn("z", 360 * i / n)):
                    for s in (-1, 1):
                        c.truss((96, 0, s * 66), (WHEEL - 12, 0, s * 66), 20)
                    c.lamp((WHEEL - 60, 0, 78), 9, "amber"), c.lamp((WHEEL - 60, 0, -78), 9, "amber")
                    with c.at(move(WHEEL + 6, 0, 0), turn("z", -14)):   # a bucket: a scoop, open the way it goes, teeth on its lip
                        a = np.linspace(-0.15, 1.05, 9) * np.pi
                        X, Y = 34 - 40 * np.cos(a), -6 - 44 * np.sin(a)
                        P = np.stack([np.stack([X, Y, np.full(9, z)], 1) for z in (-84, 84)])
                        skin(c, P, "plate", (34, 10, 0)), skin(c, P * (0.97, 0.94, 1), "dark", (34, 10, 0), inward=True)
                        for z in (-84, 84):
                            for j in range(4):
                                c.face((34, 0, z), (X[2 * j], Y[2 * j], z), (X[2 * j + 1], Y[2 * j + 1], z), (X[2 * j + 2], Y[2 * j + 2], z), "accent")
                                c.face((X[2 * j + 2], Y[2 * j + 2], z), (X[2 * j + 1], Y[2 * j + 1], z), (X[2 * j], Y[2 * j], z), (34, 0, z), "accent")
                        for z in np.linspace(-70, 70, 6):
                            c.box((X[-1] + 2, Y[-1] + 14, z), (9, 34, 12), "truss")

    def machine(c):
        boom = np.array([640.0, 0.0, 0.0])                        # the axle
        for s in (-1, 1):
            c.truss((640, 0, s * 150), (-120, -40, s * 120), 46), c.tube((676, 0, s * 122), (600, 0, s * 122), 74, "dark", 24)
            c.tube((640, 0, s * 116), (640, 0, s * 186), 62, "hazard", 32, caps="dark"), c.lamp((640, 0, s * 194), 14, "red")
            c.truss((-120, 330, s * 60), (560, 26, s * 128), 20)
            c.truss((-120, 330, s * 60), (-600, 30, s * 90), 24)
            c.truss((-120, -40, s * 120), (-640, 10, s * 100), 42)
        for x in np.arange(-60, 50, 50):
            c.truss((x, -20, -130), (x + 34, -20, 130), 14)
        c.box((-28, -62, 0), (224, 8, 70), {"+y": "dark", "": "truss"})   # the belt under the boom, and on the other side
        c.box((-430, -40, 0), (440, 8, 70), {"+y": "dark", "": "truss"})
        for x in np.arange(120, 640, 40):
            c.lamp((x, -26, 178), 7, "warm"), c.lamp((x, -26, -178), 7, "amber")
        for x in np.arange(-620, 80, 40):
            c.lamp((x, -44, 48), 6, "warm"), c.lamp((x, -44, -48), 6, "amber")
        c.truss((-120, -300, 0), (-120, 350, 0), 96, bays=7)      # the tower, the houses round it
        c.lamp((-120, 372, 0), 16, "red")
        with c.at(move(-120, -330, 0), UP):
            parts.drum(c, -90, 60, 150, bands=3, n=64)
        for y in (-240, -90, 90, 230):
            c.box((-120, y - 5, 0), (300, 9, 270), {"+y": "plate", "-y": "dark", "": "truss"})
            for _ in range(13):
                x, z = g.uniform(-125, 125), g.uniform(-110, 110)
                if max(abs(x), abs(z)) > 74:
                    with c.at(move(-120 + x, y, z), turn("y", g.uniform(-9, 9))):
                        pile(c, g.uniform(30, 46), int(g.integers(1, 4)), sign=0.4)
        for i, z in enumerate((-92, 0, 92)):                      # what keeps the balance: old hulls, full of slag
            with c.at(move(-590, -34 + 50 * (i % 2), z), turn("y", 90), size(0.5)):
                hulk(c, 4 + i)
        c.box((-650, 0, 0), (60, 150, 260), {"": "accent", "x": "hazard"}, bevel=8)
        for i in range(9):
            garland(c, (-120, 340, 0), (90 - 66 * i, 24, 118 if i % 2 else -118), 30, 9, 7)
        for a, y in ((200, -200), (160, -120), (185, 130)):
            d = np.array([np.cos(np.radians(a)), 0, np.sin(np.radians(a)) + (0.9 if a == 185 else 0)])
            d /= np.linalg.norm(d)
            with c.at(axes(d, (0, 1, 0), d * 150 + (-120, y, 0))):
                jetty(c, 120, 14, 0.6)

    def rock(c):
        def dig(P):
            """Three benches, one deeper than the other; what the wheel has taken is gone to its circle."""
            x, y = P[..., 0] + CUT[0], P[..., 1] + CUT[1]         # from the axle
            for z0, z1, r in ((-116, 116, BITE), (116, 330, BITE - 105), (-330, -116, BITE - 170), (330, 560, BITE - 250)):
                t = np.clip((P[..., 2] - z0) / 26, 0, 1) * np.clip((z1 - P[..., 2]) / 26, 0, 1)
                d = np.hypot(x, y)
                k = np.where(d < r, 1 + (r / np.maximum(d, 1) - 1) * t, 1)
                x, y = x * k, y * k
            return np.stack([x - CUT[0], y - CUT[1], P[..., 2]], -1)
        R = boulder(c, 560, (0.92, 1.0, 1.12), 384, 192, carve=dig)
        for i in range(26):                                       # lamps and huts on the benches' edges
            b = unit(g.normal(0, 1, 3) * (1, 1, 1) + (0.0, 0.4, 0))
            if (b[:2] @ -CUT) / np.linalg.norm(CUT) > 0.45 and abs(b[2]) < 0.7:
                continue
            o, up = seat(R, b)
            with c.at(standing(unit(up + b), o - b * 7, g.uniform(0, 360))):
                pile(c, g.uniform(28, 48), int(g.integers(1, 5)))

    def lump(r):
        return lambda c: boulder(c, r, (1.2, 0.8, 1.0), 48, 24, rough=1.3)
    kits.kit(c, 2, DIG, [wheel, machine, rock] + [lump(r) for r in (30, 22, 36, 26)] + [lambda c: c.box((0, 0, 0), (1, 1, 1), "dark")])


def rockwork(out, spec, rng):
    """grime(), and a rock with veins and a shine of ore in the cut."""
    grime(out, spec, rng)
    noise, rgb = atlas.noise, atlas.rgb
    c = atlas.Canvas(768, 128, rgb(spec["rock"]), 0.9, 0.0)
    n, f = noise(rng, 128, 768, 60, 5), noise(rng, 128, 768, 5, 3)
    v = np.exp(-(np.abs(noise(rng, 128, 768, 48, 4) - 0.5) / 0.02) ** 2)
    c.a = c.a * (0.42 + 0.75 * n + 0.4 * (f - 0.5))[..., None]
    c.a = c.a * (1 - 0.7 * v[..., None]) + rgb(spec.get("ore", "e0a04a")) * 0.7 * v[..., None]
    c.m, c.r = 0.8 * v, 0.9 - 0.55 * v
    c.z = 9 * n + 4 * f
    out["rock"] = c
    stone(out, spec, rng, spec.get("ore", "e0a04a"))


# ---- under balloons --------------------------------------------------------------------------------------------------------------------------------
@lean()
def balloon_town(c):
    """The balloons above, no two alike; on ropes under them three floors, and under the lowest one what is let down on lines."""
    g = c.rng
    c.frame = (np.zeros(3), FLOAT)
    n = 34
    r = g.uniform(70, 128, n)
    r[:5] = (205, 176, 168, 150, 146)
    p = np.stack([g.normal(0, 230, n), g.uniform(150, 640, n), g.normal(0, 200, n)], 1)
    for _ in range(320):                                          # they rise and push each other aside
        d = p[:, None] - p[None]
        L = np.linalg.norm(d * (1, 0.86, 1), axis=-1) + np.eye(n)
        o = np.clip(1.03 * (r[:, None] + r[None]) - L, 0, None) * (1 - np.eye(n))
        p += 0.26 * (d / L[..., None] * o[..., None]).sum(1)
        p[:, 0] *= 0.990
        p[:, 2] *= 0.990
        p[:, 1] += np.clip(150 + 1.1 * r - p[:, 1], 0, 4) - 0.010 * np.clip(p[:, 1] - 420, 0, None)
    a = np.linspace(0, 2 * np.pi, 49)
    t = np.linspace(0, 1, 25)
    prof = np.interp(t, [0, 0.10, 0.25, 0.45, 0.62, 0.80, 0.93, 1.0], [0.13, 0.36, 0.72, 0.97, 1.0, 0.80, 0.42, 0.0])
    prof = ndimage.gaussian_filter1d(prof, 0.8, mode="nearest")
    prof[-1] = 0.0
    for i in range(n):
        A, T = np.meshgrid(a, t)
        gore = 1 - 0.035 * np.abs(np.sin(6 * A)) ** 0.6
        R = r[i] * prof[:, None] * gore
        y = r[i] * (-1.28 + 2.33 * t ** 0.93)[:, None] * np.ones_like(A)
        with c.at(move(*p[i]), turn("y", g.uniform(0, 360)), turn("z", g.normal(0, 4))):
            patch(c, np.stack([R * np.cos(A), y, R * np.sin(A)], -1)[::-1], ("can", "solar", "accent", "can", "solar")[i % 5], max(int(round(r[i] / 24)), 2), max(int(round(r[i] / 48)), 1))
            for h in (0.30, 0.55):                                # belts
                k = np.interp(h, t, prof) * r[i]
                with c.at(move(0, r[i] * (-1.28 + 2.33 * h ** 0.93), 0), UP):
                    hoop(c, 1.005 * k, 5, 2.5, "truss", 48)
            with c.at(move(0, -1.28 * r[i], 0), UP):
                hoop(c, 0.14 * r[i], 6, 4, "hazard", 24), c.lathe([(-6, 1e-3), (-6, 0.10 * r[i])], 16, "glow")
            q = np.arange(8) * np.pi / 4 + 0.2
            k = np.interp(0.30, t, prof) * r[i]
            hi = np.stack([k * np.cos(q), np.full(8, r[i] * (-1.28 + 2.33 * 0.30 ** 0.93)), k * np.sin(q)], 1)
            lo = np.tile([0.0, -2.1 * r[i], 0.0], (8, 1))
            c.struts(hi, lo, 1.1)
    floors = ((40.0, 430, 330), (-120.0, 520, 400), (-300.0, 340, 270))
    for i in range(n):                                            # ropes down to the floors
        q = p[i] - (0, 2.1 * r[i], 0)
        for j in range(3):
            b = g.uniform(0, 6.283)
            y, X, Z = floors[int(g.choice([0, 0, 1]))]
            c.struts([q], [(0.92 * X * np.cos(b), y, 0.92 * Z * np.sin(b))], 1.5, "pipe")
    edge = waves(g, 9, 0.10, 6, 1)
    for i, (y, X, Z) in enumerate(floors):
        b = np.linspace(0, 2 * np.pi, 97)
        q = 1 + edge(b, 0) * (1 + 0.3 * i)
        s = np.linspace(0.12, 1, 7)[:, None]
        P = np.stack([X * q * np.cos(b) * s, y + 6 * np.sin(3 * b + i) * s, Z * q * np.sin(b) * s], -1)
        skin(c, P, "plate", (0, y - 900, 0)), skin(c, P - (0, 12, 0), "dark", (0, y - 912, 0), inward=True)
        skin(c, np.stack([P[-1] - (0, 12, 0), P[-1]]), "hazard" if i == 1 else "truss", (0, y, 0))
        for k in range(26):
            j = int(96 * k / 26)
            c.lamp(P[-1, j] + (0, 8, 0), 6.5, LIGHTS[int(g.choice([0, 1, 1, 3, 4, 5]))])
            if k % 2 == 0:
                garland(c, P[-1, j] - (0, 10, 0), P[-1, (j + 8) % 96] - (0, 10, 0), 26, 5, 6)
        for _ in range((96, 130, 60)[i]):
            k, e = np.sqrt(g.uniform(0.03, 0.86)), g.uniform(0, 6.283)
            with c.at(move(X * k * np.cos(e), y - 1, Z * k * np.sin(e)), turn("y", g.uniform(-12, 12))):
                pile(c, g.uniform(24, 44), int(g.integers(1, 5 if i else 4)), sign=0.3)
        for _ in range(18):                                       # and underneath
            k, e = np.sqrt(g.uniform(0.03, 0.8)), g.uniform(0, 6.283)
            with c.at(move(X * k * np.cos(e), y - 11, Z * k * np.sin(e)), turn("z", 180)):
                pile(c, g.uniform(20, 34), int(g.integers(1, 3)), sign=0.1)
        for e in np.arange(4) * 1.571 + 0.8 + 0.4 * i:            # floor to floor
            if i < 2:
                y1, X1, Z1 = floors[i + 1]
                c.truss((0.7 * X * np.cos(e), y - 8, 0.7 * Z * np.sin(e)), (0.7 * X1 * np.cos(e), y1, 0.7 * Z1 * np.sin(e)), 15)
    for i in range(24):                                           # lines let down into the clouds: lamps, buckets, a bell
        e, k = g.uniform(0, 6.283), np.sqrt(g.random())
        q = np.array([300 * k * np.cos(e), -312.0, 230 * k * np.sin(e)])
        L = g.uniform(120, 400)
        c.struts([q], [q - (0, L, 0)], 1.0, "pipe")
        if i % 4 == 0:
            with c.at(move(*(q - (0, L, 0))), turn("x", 90)):
                c.lathe([(0, 6), (10, 16), (34, 22), (40, 26)], 18, ["accent", "plate", "accent"]), c.lathe([(36, 20), (36, 1e-3)], 18, "glow")
        else:
            c.box(q - (0, L + 8, 0), (18, 16, 18), "accent" if i % 2 else "can", fit=None if i % 2 else 1), c.lamp(q - (0, L + 20, 0), 6, "amber")
    for i, (a_, y) in enumerate(((0.3, -120), (1.9, 40), (3.5, -120), (5.0, -300))):    # where boats come in
        d = np.array([np.cos(a_), 0, np.sin(a_)])
        with c.at(axes(d, (0, 1, 0), d * (470, 400, 440, 270)[i] + (0, y - 4, 0))):
            jetty(c, 150, 14, 0.5)


def clothwork(out, spec, rng):
    """grime(), and three bolts of patched cloth."""
    grime(out, spec, rng)
    a, b, d = spec["cloths"]
    cloth(out, "can", rng, a, 60, 0.03), cloth(out, "solar", rng, b, 46, 0.03), cloth(out, "accent", rng, d, 60, 0.03)


# ---- rags ----------------------------------------------------------------------------------------------------------------------------------------------
@lean()
def rag_sails(c):
    """Seven whorls round a mast along Y; the sails belly out towards +Y, between them the booms and the lines that hold them."""
    g = c.rng
    c.frame = (np.zeros(3), RAGS)
    with c.at(UP):
        stations.core(c, -560, 420, 62, steps=9), stations.pole(c, -560, 84, -1, 1, 0.6)
        for z in (-470, -330, -200):
            c.lathe([(z - 6, 60), (z - 6, 150), (z, 150), (z, 60)], 40, ["dark", "hazard", "plate", None], closed=True)
            for a in np.arange(0, 360, 30):
                with c.at(turn("z", a + g.uniform(-6, 6)), move(118, 0, z), turn("x", 90)):
                    pile(c, g.uniform(26, 40), int(g.integers(1, 5)))
        c.lathe([(420, 62), (470, 30), (620, 8), (660, 1e-3)], 24, ["accent", "pipe", "pipe"])
    c.lamp((0, 668, 0), 18, "red")
    ring = ((-120, 1010, 14, -8), (-40, 880, 13, 6), (40, 760, 12, 16), (120, 640, 12, 26), (205, 520, 11, 36), (290, 400, 10, 47), (370, 280, 9, 58))
    u, v = np.meshgrid(np.linspace(0, 1, 13), np.linspace(-1, 1, 13))
    for k, (y, L, n, rise) in enumerate(ring):
        for i in range(n):
            a = 2 * np.pi * (i + 0.12 * g.uniform(-1, 1) + 0.5 * (k % 2)) / n
            e, s = np.array([np.cos(a), 0, np.sin(a)]), np.array([-np.sin(a), 0, np.cos(a)])
            q = np.radians(rise + g.uniform(-5, 5))
            d = e * np.cos(q) + np.array([0, np.sin(q), 0])
            nn = np.array([0, np.cos(q), 0]) - e * np.sin(q)
            r = L * g.uniform(0.86, 1.05)
            w = 0.5 * (2 * np.pi * L * 0.72 / n) * g.uniform(0.85, 1.15)
            o = np.array([0, y, 0]) + e * 60
            c.struts([o], [o + d * (r + 26)], 3.2, "pipe"), c.lamp(o + d * (r + 32), 9, LIGHTS[int(g.choice([1, 1, 4, 5]))])
            f = 0.20 + 0.80 * np.sin(np.pi * np.clip(0.10 + 0.80 * u, 0, 1)) ** 0.8     # narrow at the mast, widest beyond the middle
            cut = 1 - 0.10 * np.abs(v) * g.random() - 0.13 * np.abs(v) ** 2
            belly = 0.17 * w * (1 - v ** 2) * np.sin(np.pi * u) + 0.05 * w * np.sin(3 * np.pi * v + k) * u
            x, z = (0.05 + 0.95 * u) * r * cut, v * w * f
            P = o + d * x[..., None] + s * z[..., None] + nn * belly[..., None]
            reg = ("can", "solar", "accent")[int(g.integers(3))]
            keep = np.ones((12, 12), bool)
            for _ in range(int(g.integers(0, 4))):                # holes
                keep[int(g.integers(1, 11)), int(g.integers(2, 12))] = False
            skin(c, P, reg, o + d * 0.5 * r - nn * 5000, keep=keep, v0=g.random()), skin(c, P - nn * 1.5, reg, o + d * 0.5 * r - nn * 5000, inward=True, keep=keep, v0=g.random())
            for j in (0, 12):                                     # the lines along its edges
                c.struts(P[j, :-1], P[j, 1:], 1.4, "pipe")
            if g.random() < 0.6:
                b = P[int(g.integers(2, 11)), 12]
                c.struts([b], [np.array([0, y + g.uniform(60, 150), 0]) + e * 40], 0.9, "pipe")
            if i % 3 == 0:                                        # somebody lives half way out
                with c.at(standing(-nn, o + d * r * g.uniform(0.3, 0.7) - nn * 6, g.uniform(0, 360))):
                    pile(c, g.uniform(24, 40), int(g.integers(1, 4)))
    for i in range(5):
        a = 2 * np.pi * i / 5 + 0.3
        d = np.array([np.cos(a), -0.1, np.sin(a)])
        with c.at(axes(d, (0, 1, 0), d * 60 + (0, -400 + 40 * (i % 3), 0))):
            jetty(c, g.uniform(260, 420), 15, 0.75)


CLASSES = {f.__name__: f for f in (chain_swing, open_drum, green_wheel, fungus_shelves, web_harbour, bucket_wheel, balloon_town, rag_sails)}
LENGTHS = dict(chain_swing=SWING, open_drum=DRUM, green_wheel=GREEN, fungus_shelves=FUNGUS, web_harbour=WEB, bucket_wheel=2 * DIG, balloon_town=FLOAT, rag_sails=RAGS)
TEXELS = dict({k: v * 3.0 for k, v in LENGTHS.items()}, fungus_shelves=FUNGUS * 3.2, bucket_wheel=2 * DIG * 2.6)
PICTURES = dict(chain_swing=grime, open_drum=daywork, green_wheel=leafwork, fungus_shelves=fungwork, web_harbour=silkwork, bucket_wheel=rockwork, balloon_town=clothwork, rag_sails=clothwork)
SHADES = dict(bucket_wheel=kits.shade)
