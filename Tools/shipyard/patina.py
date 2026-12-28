#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Patina: stations that have been lived in for too long, by more than one kind of people.

Nobody planned them.  They were patched, grown over, hung on, nailed together from what drifted by, and every shape has
one idea that is its own:

    hundred_hulls   ships that came once and never left, lashed into a knot
    comb_nest       a nest of paper and wax under a rock: seven combs one below the other, the cells lit
    barnacle_wheel  an old wheel overgrown by the houses of those who live in shells
    string_town     cabins at the ends of long gangways round a hub, in three storeys that turn against each other
    bone_harbour    the ribs of something that died long ago, with decks and lamps between them; its nose is +Z
    screw_town      one street that winds round a mast twelve times
    raft_town       a crooked sheet of old plates with a town on both its sides
    bag_house       sacks full of another air in nets, on a stem
    burr            a ball with fifty jetties
    cogs            wheels with teeth that mesh; a kit (kits.py): four wheels and the arms that hold them
    long_street     STREET metres of a street between two walls of houses, to be repeated along Z
    pipe_house      a bundle of pipes, each of them a house
    wicker          two families of strands woven into a waisted basket
    breakers        a yard that takes old ships apart

All of them are civil and carry no weapons.  grime() paints the sheet for them: rust that runs, plates of other colours, and in
the place of a ship's name twelve lit boards with signs of a script nobody has explained.
"""
import contextlib
import functools

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

import atlas
import dark
import kits
import parts
import ships
import stations
from below import sag
from core import Craft, basis, move, turn, size, slab
from glide import sheet
from grown import limb, smooth
from nights import waves
from stations import UP
from ways import hoop

KNOT, NEST, SHELLS, STRINGS, BONES, SCREW, RAFT, BAGS, BURR = 1900.0, 1700.0, 1950.0, 1960.0, 2900.0, 2700.0, 2800.0, 1700.0, 2000.0
COG, STREET, PIPES, BASKET, BREAK = 2140.0, 960.0, 1900.0, 1900.0, 1800.0
LIGHTS = ("warm", "amber", "white", "green", "red", "blue")


# ---- helpers -------------------------------------------------------------------------------------------------------------
@contextlib.contextmanager
def plain(c, k=0.5, bay=1.7):
    """Fewer faces for what is small in the whole: k times the sides on round things, girders with longer bays."""
    old = {q: c.__dict__.get(q) for q in ("lathe", "tube", "truss")}

    def lathe(prof, n=48, *a, **q):
        Craft.lathe(c, prof, max(int(round(n * k)), 8) if n > 8 else n, *a, **q)

    def tube(a, b, r, reg="pipe", n=10, r1=None, caps=None):
        c.__dict__.pop("lathe", None)                            # its sides are counted here, once
        Craft.tube(c, a, b, r, reg, max(int(round(n * k)), 6), r1, caps)
        c.lathe = lathe

    def truss(a, b, w, h=None, bays=None, *r, **q):
        L = np.linalg.norm(np.asarray(b, float) - a)
        Craft.truss(c, a, b, w, h, bays or max(int(round(L / (bay * max(w, h or w)))), 1), *r, **q)
    c.lathe, c.tube, c.truss = lathe, tube, truss
    try:
        yield
    finally:
        for q, v in old.items():
            c.__dict__.pop(q, None)
            if v is not None:
                c.__dict__[q] = v


def lean(bay=1.7, bead=7):
    """For a whole station: long bays in its girders, plain beads for its lamps."""
    def deco(f):
        @functools.wraps(f)
        def g(c):
            c.bead = bead
            with plain(c, 1.0, bay):
                f(c)
        return g
    return deco


def axes(z, y=(0.0, 1.0, 0.0), at=(0.0, 0.0, 0.0)):
    """The frame whose z looks along `z` and whose y is as near to `y` as that allows."""
    z = np.asarray(z, float) / np.linalg.norm(z)
    y = np.asarray(y, float)
    y = y - z * (y @ z)
    if np.linalg.norm(y) < 1e-3:
        y = basis(z)[1]
    y /= np.linalg.norm(y)
    m = np.eye(4)
    m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = np.cross(y, z), y, z, at
    return m


def standing(up, at=(0.0, 0.0, 0.0), yaw=0.0):
    """The frame whose y looks along `up`: a house's ground."""
    s, _ = basis(up)
    return axes(s, up, at) @ turn("y", yaw)


def sphere(n):
    """n directions, evenly over the sphere."""
    i = np.arange(n) + 0.5
    z, a = 1 - 2 * i / n, i * np.pi * (3 - np.sqrt(5))
    r = np.sqrt(1 - z * z)
    return np.stack([r * np.cos(a), z, r * np.sin(a)], 1)


def skin(c, P, reg, away=(0.0, 0.0, 0.0), inward=False, keep=None, **k):
    """glide.sheet() with its outside away from a point (or a point per row); keep: which of its quads are there."""
    P = np.asarray(P, float)
    n = np.cross(P[1:, 1:] - P[:-1, :-1], P[1:, :-1] - P[:-1, 1:])
    m = np.broadcast_to(np.asarray(away, float).reshape(-1, 1, 3), (P.shape[0], 1, 3))
    f = float((n * (0.5 * (P[1:, 1:] + P[:-1, :-1]) - 0.5 * (m[1:] + m[:-1]))).sum())
    if (f < 0) != inward:
        P = P[:, ::-1]
        keep = None if keep is None else keep[:, ::-1]
    a = len(c.P)
    sheet(c, P, reg, **k)
    if keep is not None:
        q = keep.reshape(-1)
        for x in (c.P, c.N, c.T):
            x[a] = x[a][q]


def board(c, p, u, v, w, h, k=None):
    """One of the lit boards, w x h, u its reading direction, v up; it is seen from the side u x v looks to."""
    p, u, v = (np.asarray(q, float) for q in (p, u, v))
    k = int(c.rng.integers(12)) if k is None else k
    x, y, _, _ = atlas.REGIONS["name"]
    x, y = x + 256 * (k % 6) + 5, y + 256 * (k // 6) + 5
    P = np.array([p - u * w / 2 - v * h / 2, p + u * w / 2 - v * h / 2, p + u * w / 2 + v * h / 2, p - u * w / 2 + v * h / 2])
    c.quads([P], [[(x, y + 246), (x + 246, y + 246), (x + 246, y), (x, y)]])
    n = np.cross(u, v)
    c.face(*(P[::-1] - n * 0.02 * w), "dark")
    c.struts([P[0], P[1]], [P[3], P[2]], 0.02 * w)


def pile(c, w, levels, mast=0.4, sign=0.25):
    """A house nobody planned: boxes on boxes, each a little turned, balconies, a tank, a mast, a lit board; y is up."""
    g = c.rng
    y = 0.0
    for i in range(levels):
        h, sx, sz = w * g.uniform(0.34, 0.72), w * g.uniform(0.60, 1.12), w * g.uniform(0.60, 1.12)
        with c.at(move(g.normal(0, 0.05 * w), y + h / 2, g.normal(0, 0.05 * w)), turn("y", 90 * g.integers(4) + g.uniform(-12, 12)), turn("z", g.normal(0, 1.3))):
            q = g.random()
            if q < 0.60:
                c.box((0, 0, 0), (sx, h, sz), {"x": "deck", "z": "deck", "y": "plate", "e": "plate"}, bevel=0.05 * w if w > 55 else 0)
            elif q < 0.74:
                c.box((0, 0, 0), (sx, h, sz), "can", fit=int(g.integers(9)))
            elif q < 0.88:
                c.box((0, 0, 0), (sx, h, sz), {"y": "dark", "": "accent"})
            else:
                c.tube((-0.5 * sx, 0, 0), (0.5 * sx, 0, 0), 0.5 * h, "plate", 10, caps="deck")
            if g.random() < 0.5:
                c.box((0, -0.34 * h, 0.5 * sz + 0.07 * w), (0.8 * sx, 0.02 * w, 0.16 * w), "truss")
            if g.random() < 0.35:
                c.box((0, 0.42 * h, -0.5 * sz - 0.10 * w), (0.9 * sx, 0.015 * w, 0.24 * w), "accent")
            if g.random() < 0.3:
                c.lamp((0.5 * sx, 0.2 * h, 0.5 * sz), 0.07 * w, LIGHTS[int(g.integers(6))])
        y += 0.98 * h
    if g.random() < sign:
        a = g.uniform(0, 360)
        with c.at(turn("y", a)):
            hh = w * g.uniform(0.5, 0.9)
            board(c, (0, y * g.uniform(0.4, 0.8), 0.66 * w), (1, 0, 0), (0, 1, 0), 0.6 * hh, hh)
    if g.random() < mast:
        h = w * g.uniform(0.6, 1.8)
        c.struts([(0, y, 0)], [(0, y + h, 0)], 0.018 * w)
        c.lamp((0, y + h, 0), 0.09 * w, "red" if g.random() < 0.4 else "warm")
    elif g.random() < 0.4:
        c.ball((0.2 * w, y + 0.16 * w, 0), 0.22 * w, "pipe", 10)
    return y


def hulk(c, k, sides=0.45):
    """One of the old hulls, some four hundred metres long, its middle at the origin, its nose +Z."""
    k = k % 9
    with plain(c, sides):
        if k < 4:
            with c.at(move(z=195)):
                stations.berthed(c, k)
        elif k < 8:
            (dark.tramp, dark.barge, dark.ark, dark.old_ring)[k - 4](c)
        else:
            kits.shard(c, 74, 62, 300, gone=0.5)


def jetty(c, L, w=15.0, ship=1.0, kind=None):
    """An arm along +Z from the origin, lamps along it, a ship at its end."""
    g = c.rng
    c.truss((0, 0, 0), (0, 0, L), w)
    c.tube((0, 0.62 * w, 0), (0, 0.62 * w, L), 0.13 * w, "pipe", 6)
    for z in np.linspace(0.12, 0.94, max(int(L / 55), 2)) * L:
        c.lamp((0, -0.62 * w, z), 0.30 * w, "amber")
    c.box((0, 0, L), (2.6 * w, 2.0 * w, 1.6 * w), {"z": "dock", "": "plate"}, fit=2)
    if ship:
        with c.at(move(z=L + 0.9 * w), turn("z", g.uniform(0, 360)), turn("x", 180), size(ship)), plain(c, 0.5):
            stations.berthed(c, int(g.integers(4)) if kind is None else kind)


def garland(c, p, q, deep, n=7, s=5.0, down=(0.0, -1.0, 0.0)):
    """A line of lamps from p to q that hangs through."""
    g = c.rng
    t = np.linspace(0, 1, 13)[:, None]
    p, q = np.asarray(p, float), np.asarray(q, float)
    x = p + (q - p) * t + np.asarray(down) * (4 * deep * t * (1 - t))
    c.struts(x[:-1], x[1:], 0.13 * s, "dark")
    for f in np.linspace(0.08, 0.92, n):
        c.lamp(p + (q - p) * f + np.asarray(down) * (4 * deep * f * (1 - f)), s, LIGHTS[int(g.choice([0, 0, 1, 1, 3, 4, 5]))])


# ---- ships that stayed ---------------------------------------------------------------------------------------------------------
@lean()
def hundred_hulls(c):
    """The knot: old hulls lie across each other round a hollow; on every one of them a street, between them gangways."""
    g = c.rng
    c.frame = (np.zeros(3), KNOT)
    at = []
    for i, d in enumerate(sphere(42)):
        r = (330 if i % 3 else 440) + g.uniform(-40, 60)
        if i % 8 == 5:
            r = 170.0
        o = d * r * (1.12, 0.72, 0.94)
        s, u = basis(d)
        a = g.uniform(0, 2 * np.pi)
        along = s * np.cos(a) + u * np.sin(a) + d * g.normal(0, 0.16)
        k = g.uniform(0.85, 1.45) if i % 7 else 1.9
        with c.at(axes(along, d, o), size(k)):
            hulk(c, int(g.integers(9)))
            if r > 200:                                          # the street on its back
                for z in np.linspace(-150, 120, int(g.integers(5, 9))):
                    with c.at(move(g.uniform(-14, 14), 27, z)):
                        pile(c, g.uniform(20, 38), int(g.integers(2, 6)))
        at.append(o)
    at = np.array(at)
    for i, p in enumerate(at):                                   # what holds them
        e = np.argsort(np.linalg.norm(at - p, axis=1))[1:4]
        for j in e:
            if j > i or g.random() < 0.3:
                q = g.random()
                if q < 0.45:
                    c.truss(p, at[j], g.uniform(14, 26))
                elif q < 0.75:
                    c.tube(p, at[j], g.uniform(6, 12), "pipe", 10)
                else:
                    c.box((0, 0, 0), (0.1, 0.1, 0.1), "dark"), c.truss(p * 1.12, at[j] * 1.12, 12), garland(c, p * 1.16, at[j] * 1.16, 24, 9, 6)
    for i, d in enumerate(sphere(8)):                            # those who only visit
        with c.at(axes(d, (0, 1, 0), d * 420 * (1.12, 0.72, 0.94))):
            jetty(c, g.uniform(150, 260), 15, 0.8 if i % 2 else 0.6)


# ---- paper and wax -----------------------------------------------------------------------------------------------------------------
def comb(c, y, R, deep, a=17.0):
    """A comb at height y: a paper roof, below it six-sided cells that open downwards, their floors lit or shut."""
    g = c.rng
    dx, dz = 1.5 * a, np.sqrt(3) * a
    n = int(R / dx) + 1
    I, J = np.meshgrid(np.arange(-n, n + 1), np.arange(-n - 2, n + 3))
    X, Z = (I * dx).ravel(), ((J + 0.5 * (I % 2)) * dz).ravel()
    w = waves(g, 9, 0.16, 6, 1)
    ok = np.hypot(X, Z) < R * (1 + w(np.arctan2(Z, X), 0)) - a
    X, Z = X[ok], Z[ok]
    m = len(X)
    bow = 46.0 * (1 - (np.hypot(X, Z) / R) ** 2)                 # it hangs through in the middle
    h = deep * g.uniform(0.62, 1.0, m)
    t = np.arange(6) * np.pi / 3
    co, si = np.cos(t), np.sin(t)
    lo = y - bow - h
    top = y - bow
    x, yy, ww, hh = atlas.REGIONS["accent"]
    for i in range(6):
        j = (i + 1) % 6
        for k0, k1, z0, z1 in ((0.90, 0.90, lo, top), (1.0, 0.90, lo, lo)):      # the wall inside, the rim below
            p = [np.stack([X + a * k0 * co[i], z0, Z + a * k0 * si[i]], 1), np.stack([X + a * k0 * co[j], z0, Z + a * k0 * si[j]], 1),
                 np.stack([X + a * k1 * co[j], z1, Z + a * k1 * si[j]], 1), np.stack([X + a * k1 * co[i], z1, Z + a * k1 * si[i]], 1)]
            o = np.stack([x + 8 + g.random(m) * (ww - 60), yy + 8 + g.random(m) * (hh - 60)], 1)
            T = np.stack([o, o + (40, 0), o + (40, 40), o + (0, 40)], 1)
            P = np.stack(p, 1)
            f = np.cross(P[0, 1] - P[0, 0], P[0, 3] - P[0, 0])
            want = np.array([X[0], 0, Z[0]]) - P[0, 0] if k0 == k1 else np.array([0, -1.0, 0])
            c.quads(P if f @ (want * (1, 1, 1)) > 0 else P[:, ::-1], T)
    kind = np.where(g.random(m) < 0.62, g.integers(0, 6, m), g.integers(6, 9, m))   # 0..5 lit, 6..8 shut
    cap = kind >= 6
    fl = np.where(cap, lo + 1.0, top - 2.0)
    O = np.array([c.window("can", int(k)) for k in kind])
    for q in ((0, 1, 2, 3), (3, 4, 5, 0)):
        P = np.stack([np.stack([X + a * 0.91 * co[i], fl, Z + a * 0.91 * si[i]], 1) for i in q], 1)
        T = np.stack([np.stack([O[:, 0] + O[:, 2] * (0.5 + 0.48 * co[i]), O[:, 1] + O[:, 3] * (0.5 + 0.48 * si[i])], 1) for i in q], 1)
        f = np.cross(P[0, 1] - P[0, 0], P[0, 2] - P[0, 0])
        c.quads(P if f[1] < 0 else P[:, ::-1], T if f[1] < 0 else T[:, ::-1])
    u, s = np.meshgrid(np.linspace(0, 2 * np.pi, 97), np.linspace(0, 1, 9))
    r = R * (1 + w(u, 0))
    P = np.stack([s * r * np.cos(u), y - 46.0 * (1 - s ** 2) + 9 * np.sqrt(np.clip(1 - s ** 6, 0, 1)), s * r * np.sin(u)], -1)
    skin(c, P, "plate", (0, y - 900, 0))                          # the roof
    e = np.stack([P[-1], P[-1] * (0.985, 1, 0.985) - (0, 0.72 * deep, 0)])
    skin(c, e, "plate", (0, y, 0))
    return w


@lean()
def comb_nest(c):
    """Seven combs on pillars under a rock, a torn paper mantle round them."""
    g = c.rng
    c.frame = (np.zeros(3), NEST)
    with c.at(move(0, 640, 0)):
        ships.rock(c, 330, 5, (1.25, 0.62, 1.05), 72, 36, 6)
    q = smooth([(0, 520, 0), (10, 460, 6), (-6, 410, 0), (0, 350, 0)], 14)
    limb(c, q, np.linspace(120, 62, 14) * (1 + 0.12 * np.sin(np.arange(14) * 1.9)), "plate", 26, 3, 2)
    R = (250, 370, 440, 450, 400, 310, 190)
    y = 350.0
    for i, r in enumerate(R):
        comb(c, y, r * g.uniform(0.95, 1.04), 40 + 3 * i)
        if i < 6:
            for k in range(5 + i % 3):                           # pillars of paper to the next one
                b, d = 2 * np.pi * k / (5 + i % 3) + i, 0.42 * min(r, R[i + 1])
                p = np.array([d * np.cos(b), y - 42, d * np.sin(b)])
                limb(c, smooth([p, p + (4, -45, -3), p + (0, -92, 0)], 8), 15 - 8 * np.sin(np.linspace(0, np.pi, 8)), "plate", 10, 1, 1)
        y -= 138.0
    s, u = np.linspace(0, 1, 121), np.linspace(0, 2 * np.pi, 289)
    U, S = np.meshgrid(u, s)
    prof = np.interp(S, [0, 0.05, 0.16, 0.34, 0.52, 0.70, 0.86, 1.0], [90, 230, 410, 505, 512, 450, 350, 215])
    prof = ndimage.gaussian_filter1d(prof, 4, axis=0, mode="nearest")
    f = waves(g, 22, 13.0, 14, 9)
    lap = 9.0 * (1 - (S * 17 + 0.25 * np.sin(3 * U)) % 1.0)      # laid on in bands, each over the one below
    r = prof + f(U, S) + lap
    P = np.stack([r * np.cos(U), 440 - 1000 * S + 14 * np.sin(4 * U + 2) * S, r * np.sin(U)], -1)
    hole = waves(g, 14, 1.0, 3, 2)
    open_ = hole(U, S) + 1.25 * np.cos(U - 0.6) + 0.35 * np.sin(9 * U + 20 * S) * 0.5
    keep = (open_ < 0.30)[:-1, :-1]
    mid = np.stack([0 * s, P[:, :, 1].mean(1), 0 * s], 1)
    skin(c, P, "plate", mid, keep=keep), skin(c, P * (0.985, 1, 0.985), "plate", mid, inward=True, keep=keep)
    for i, (b, h) in enumerate(((2.4, 120), (3.3, -160), (4.2, 60), (5.0, -300), (2.9, -420))):   # doors in the mantle for guests
        d = np.array([np.cos(b), 0, np.sin(b)])
        with c.at(axes(d, (0, 1, 0), d * 440 + (0, h, 0))):
            c.lathe([(0, 74), (46, 62), (60, 40), (40, 34), (0, 30)], 30, ["plate", "plate", "accent", "accent"], smooth=True)
            c.lamp((0, 66, 40), 9, "amber"), c.lamp((0, -66, 40), 9, "amber")
            jetty(c, 150, 13, 0.55)


def waspwork(out, spec, rng):
    """Paper in bands of many greys and browns (plate), wax (accent), nine floors of cells: six lit, three shut (can)."""
    rgb, noise = atlas.rgb, atlas.noise
    grime(out, spec, rng)
    tones = [rgb(t) for t in spec.get("paper", ("b9a988", "8f7f66", "d6c8a6", "6f6558", "a8875a", "c4a878"))]
    c = atlas.Canvas(1536, 1536, tones[0], 0.85, 0.0)
    n, f = noise(rng, 1536, 1536, 170, 4), noise(rng, 1536, 1536, 7, 2)
    y = np.arange(1536)[:, None] / 1536 * 54 + 5.5 * n
    k = np.floor(y).astype(int)
    c.a = np.array(tones)[(k * 7 + k * k) % len(tones)]
    edge = y % 1.0
    c.a = c.a * (0.74 + 0.30 * edge + 0.34 * (f - 0.5) + 0.35 * (n - 0.5))[..., None]
    c.z = 5 * edge + 2 * f
    out["plate"] = c
    c = atlas.Canvas(768, 768, rgb(spec["accent"]), 0.38, 0.0)
    n = noise(rng, 768, 768, 60, 4)
    c.a = c.a * (0.55 + 0.9 * n)[..., None]
    c.z = 6 * n
    out["accent"] = c
    c = atlas.Canvas(768, 768, rgb("20140c"), 0.5, 0.0)
    yy, xx = np.mgrid[0:256, 0:256]
    d = np.hypot(xx - 127.5, yy - 127.5) / 128
    glow = [rgb(t) for t in spec.get("cells", ("ffb040", "ff8a2a", "ffd070", "ffa060", "ff7a30", "e8ff8a"))]
    for i in range(9):
        s = (slice((i // 3) * 256, (i // 3) * 256 + 256), slice((i % 3) * 256, (i % 3) * 256 + 256))
        q = noise(rng, 256, 256, 40, 3)
        if i < 6:                                                 # a room seen from below: light at its back, somebody before it
            v = np.clip(1.15 - 0.85 * d + 0.5 * (q - 0.5), 0, 1)
            for _ in range(3):
                x0, y0, r = rng.uniform(60, 196), rng.uniform(60, 196), rng.uniform(16, 34)
                v *= 1 - 0.85 * np.exp(-(((xx - x0) / r) ** 2 + ((yy - y0) / (0.5 * r)) ** 2) ** 2)
            c.a[s] = glow[i] * (0.15 + 0.85 * v[..., None])
            c.e[s] = np.clip(v, 0, 1) * (0.55 + 0.09 * i)
        else:                                                     # shut with silk
            c.a[s] = tones[2] * (0.5 + 0.7 * q)[..., None] * (1.1 - 0.35 * d)[..., None]
            c.z[s] = 10 * (1 - d) + 3 * q
            c.e[s] = 0.10 * np.clip(1 - 1.4 * d, 0, 1)
    out["can"] = c


# ---- those who live in shells -----------------------------------------------------------------------------------------------------------
def barnacle(c, r, h):
    """A house of the shell folk: a ribbed cone with a mouth, in it a lit floor; it stands on y = 0."""
    g = c.rng
    a = np.linspace(0, 2 * np.pi, 33)
    k, p = int(g.integers(5, 9)), g.uniform(0, 6.28)
    lean = g.uniform(-0.25, 0.25, 2) * r
    prof = [(1.06, -0.12, 1.0), (1.0, 0.0, 1.0), (0.87, 0.36, 0.9), (0.68, 0.74, 0.6), (0.47, 1.0, 0.25), (0.39, 0.97, 0.1), (0.31, 0.66, 0.0), (0.27, 0.42, 0.0)]
    P = []
    for q, y, e in prof:
        rr = r * q * (1 + 0.15 * e * (np.abs(np.cos(0.5 * k * a + p)) - 0.4) + 0.05 * e * np.sin(3 * a + p))
        P.append(np.stack([rr * np.cos(a) + lean[0] * y, np.full(33, h * y), rr * np.sin(a) + lean[1] * y], 1))
    P = np.array(P)
    m = np.array([[lean[0] * q[1], h * q[1], lean[1] * q[1]] for q in prof])
    skin(c, P[:5], "rock", m[:5], fine=0.45), skin(c, P[4:6], "rock", (m[4], m[4] - (0, h, 0)), fine=0.45)
    skin(c, P[5:], "pipe", m[5:], inward=True)
    with c.at(move(*m[-1]), turn("x", -90)):
        c.lathe([(0, 0.28 * r), (0.04 * r, 1e-3)], 18, "glow")


def worm(c, L, r):
    """A tube house that bends as it grew, a crown of feathers at its mouth; it stands on y = 0."""
    g = c.rng
    q = g.normal(0, 0.24, (4, 2)) * L
    way = smooth([(0, -0.05 * L, 0), (q[0, 0], 0.30 * L, q[0, 1]), (q[1, 0], 0.62 * L, q[1, 1]), (q[1, 0] + 0.5 * q[2, 0], L, q[1, 1] + 0.5 * q[2, 1])], 22)
    limb(c, way, r * np.r_[np.linspace(1.25, 0.8, 19), 0.95, 1.2, 1.35] * (1 + 0.06 * (np.arange(22) % 2)), "rock", 12, 1, 5)
    d = way[-1] - way[-3]
    with c.at(axes(d, (0.3, 0.2, 1), way[-1])):
        c.lathe([(0, 1.33 * r), (-0.6 * r, 0.9 * r), (-0.8 * r, 1e-3)][::1], 16, ["pipe", "glow"])
        n = int(g.integers(9, 15))
        for i in range(n):
            u = 2 * np.pi * i / n
            e = np.array([np.cos(u), np.sin(u), 0])
            t = np.linspace(0, 1, 7)[:, None]
            limb(c, e * (0.9 * r + 2.6 * r * t ** 1.4) + np.array([0, 0, 1]) * (3.0 * r * t - 1.1 * r * t * t), 0.16 * r * (1 - 0.7 * t[:, 0]), "accent", 5, 1, 1)


@lean()
def barnacle_wheel(c):
    """An old wheel, and on a good half of it the shells: whole towns of them on the rim, on the flanks, up the spokes."""
    g = c.rng
    c.frame = (np.zeros(3), SHELLS)
    R, w, d = 790.0, 230.0, 165.0
    with c.at(UP):
        stations.wheel(c, R, w, d, spokes=5, trunk=74, hub=150, docks=11, ships=0.45, ship=0.9, blocks=50, start=18)
        stations.core(c, -310, 310, 155, steps=6), stations.pole(c, 310, 118, 1, 1, 0.6), stations.pole(c, -310, 118, -1, 0)
        towns = [(20, 17), (95, 24), (170, 12), (235, 22), (318, 15)]
        for i in range(250):
            a0, wide = towns[int(g.choice(5, p=(0.2, 0.3, 0.1, 0.27, 0.13)))]
            a = np.radians(a0 + g.normal(0, wide * 0.55))
            out, r = np.array([np.cos(a), np.sin(a), 0]), 16 + 62 * g.beta(1.2, 3.4)
            q = g.random()
            if q < 0.45:
                p, n = out * (R + 0.10 * d) + (0, 0, g.uniform(-0.42, 0.42) * w), out + (0, 0, g.uniform(-0.25, 0.25))
            elif q < 0.88:
                s = g.choice([-1, 1])
                p, n = out * (R - g.uniform(0.05, 0.75) * d) + (0, 0, s * 0.50 * w), np.array([0, 0, s]) + 0.35 * out * g.uniform(-1, 1)
            else:
                p, n = out * (R - d) + (0, 0, g.uniform(-0.25, 0.25) * w), -out
            with c.at(standing(n, p, g.uniform(0, 360))):
                if g.random() < 0.80:
                    barnacle(c, r, r * g.uniform(0.7, 1.7))
                else:
                    worm(c, r * g.uniform(3.0, 6.0), r * g.uniform(0.20, 0.34))
        for s in range(5):                                        # up two of the spokes
            if s in (1, 3):
                a = 18 + 72 * s
                with c.at(turn("z", a)):
                    for _ in range(34):
                        x, r, t = R - d - 420 * g.beta(0.9, 2.2), 12 + 26 * g.beta(1.2, 3), g.integers(4) * 90
                        with c.at(move(x, 0, 0), turn("x", t), move(0, 38, g.uniform(-24, 24))):
                            barnacle(c, r, r * g.uniform(0.8, 1.6))


def shellwork(out, spec, rng):
    """grime(), and on the rock's strip a shell's skin: growth lines, ribs, green in the hollows."""
    grime(out, spec, rng)
    c = atlas.Canvas(768, 128, atlas.rgb(spec["rock"]), 0.55, 0.0)
    n, f = atlas.noise(rng, 128, 768, 70, 4), atlas.noise(rng, 128, 768, 6, 2)
    y = np.linspace(0, 1, 128)[:, None]
    lines = 0.5 + 0.5 * np.sin(2 * np.pi * (y * 15 + 1.6 * n))
    c.a = c.a * (0.62 + 0.30 * lines + 0.5 * (f - 0.5) + 0.35 * n)[..., None]
    moss = np.clip((n - 0.52) * 6, 0, 1) * (0.4 + 0.6 * f)
    c.a = c.a * (1 - 0.6 * moss[..., None]) + atlas.rgb(spec.get("moss", "5a7a4a")) * 0.6 * moss[..., None]
    c.z = 5 * lines + 4 * f
    out["rock"] = c


# ---- cabins on strings ---------------------------------------------------------------------------------------------------------------------
def cabin(c, k):
    """What sits at the end of a gangway; the gangway comes from +Y, the floor lies at y = 0, everything hangs from there out."""
    g = c.rng
    k = k % 7
    if k == 0:                                                    # a crooked house on a plate
        c.box((0, -5, 0), (120, 10, 104), {"y": "plate", "": "truss"}, bevel=2)
        for x, z in ((-28, -20), (26, -16), (-6, 26)):
            with c.at(move(x, 0, z)):
                pile(c, g.uniform(34, 48), int(g.integers(2, 5)))
        c.greeble((-50, -10, -44), (100, 0, 0), (0, 0, 88), 40, 16, pipes=3)
    elif k == 1:                                                  # a bell
        with c.at(turn("x", -90)):
            c.lathe([(-14, 1e-3), (-14, 60), (0, 74), (22, 66), (58, 52), (92, 44), (116, 24), (124, 10)], 40, ["dark", "hazard", "plate", "deck", "deck", "accent", "plate"])
            c.lathe([(-44, 1e-3), (-40, 18), (-14, 26)], 20, ["glow", "pipe"])
    elif k == 2:                                                  # a barrel lying across
        c.tube((-70, 34, 0), (70, 34, 0), 40, "deck", 30, caps="dark")
        for x in (-62, -20, 24, 64):
            with c.at(move(x, 34, 0), turn("y", 90)):
                hoop(c, 41, 9, 4, "accent" if x in (-20, 24) else "truss", 30)
        with c.at(move(0, 72, 0)):
            pile(c, 34, 2)
    elif k == 3:                                                  # a stack of cans somebody cut windows into
        for i in range(3):
            for x in (-23, 23):
                for z in (-34, 0, 34):
                    if g.random() < 0.88:
                        q = g.random() < 0.5
                        c.box((x, 14 + 25 * i, z), (42, 23, 32), {"x": "deck", "z": "deck", "y": "plate"} if q else "can", fit=None if q else int(g.integers(9)))
        c.box((0, 0, 0), (110, 5, 120), "truss")
    elif k == 4:                                                  # half a ship
        with c.at(move(0, 40, 0), turn("y", g.uniform(0, 360)), size(0.42)):
            hulk(c, int(g.integers(4, 9)))
    elif k == 5:                                                  # a greenhouse in a cage
        c.ball((0, 48, 0), 50, "solar", 28)
        for a in range(0, 180, 30):
            with c.at(move(0, 48, 0), turn("y", a)):
                hoop(c, 52, 4, 3, "truss", 36)
        c.box((0, -6, 0), (60, 12, 60), "dark", bevel=3)
    else:                                                         # a pagoda
        y = 0.0
        for i, r in enumerate((62, 50, 40, 30)):
            with c.at(move(0, y, 0), turn("x", -90), turn("z", 22.5)):
                c.lathe([(0, r), (22, r * 0.94), (25, r * 1.30), (28, r * 1.28), (34, r * 0.80)], 8, ["deck", "truss", "truss", "accent"])
                for a in range(8):
                    t = np.pi * a / 4
                    c.lamp((r * 1.28 * np.cos(t), r * 1.28 * np.sin(t), 22), 5, "warm")
            y += 33
        with c.at(turn("x", -90)):
            c.lathe([(-12, 1e-3), (-12, 44), (0, 64)], 24, ["dark", "pipe"])
    for x, z in ((-30, 0), (30, 12)):
        c.struts([(x, -10, z)], [(x, -46, z)], 1.0), c.lamp((x, -48, z), 7, LIGHTS[int(g.integers(6))])


@lean()
def string_town(c):
    """Three storeys of it, at y = 360, 0 and -360; nothing of one reaches into another, so that each can turn for itself."""
    g = c.rng
    c.frame = (np.zeros(3), STRINGS)
    k = 0
    for i, (y, n) in enumerate(((360, 9), (0, 13), (-360, 10))):
        with c.at(move(0, y, 0)):
            with c.at(UP):
                stations.core(c, -166, 166, (104, 138, 118)[i], steps=3)
                for z in (-172, 172):
                    hoop(c, 74, 8, 18, "hazard", 48, z=z)
            for j in range(n):
                a = 360 * (j + 0.24 * g.uniform(-1, 1)) / n + 31 * i
                L = (430, 560, 880)[j % 3] * g.uniform(0.86, 1.04) if n > 9 else (500, 820)[j % 2] * g.uniform(0.9, 1.06)
                with c.at(turn("y", a), turn("z", g.uniform(-5, 5))):
                    x0 = (100, 134, 114)[i]
                    c.truss((x0, 0, 0), (L - 96, 0, 0), 15)
                    c.tube((x0, 0, 0), (L - 60, 0, 0), 4.6, "plate", 10)
                    for x in np.arange(x0 + 40, L - 110, 62):
                        c.lamp((x, -9.5, 0), 5.0, "amber")
                    x = g.uniform(0.3, 0.7) * L
                    c.box((x, 0, 0), (34, 26, 26), {"y": "dark", "": "deck"}, bevel=3)       # its lift on the way
                    with c.at(move(L, 0, 0), turn("z", 90), turn("y", g.uniform(0, 360))):
                        cabin(c, k)
                k += 1


# ---- in the ribs of something ------------------------------------------------------------------------------------------------------------------
def spine_at(z):
    """The creature's back: height over the length."""
    return 150.0 * np.cos(np.pi * (z + 60) / 2700.0) + 40.0 * np.sin(z / 320.0)


@lean()
def bone_harbour(c):
    """Vertebrae, thirteen pairs of ribs, a long skull with people in its eyes, fins of five fingers; a town in the chest."""
    g = c.rng
    c.frame = (np.zeros(3), BONES)
    B = "name"
    zs = np.r_[np.linspace(730, -300, 21), -300 - 47 * np.cumsum(0.965 ** np.arange(22))]
    for i, z in enumerate(zs):
        r = 47 * np.interp(z, [-1080, -300, 200, 730], [0.20, 0.85, 1.05, 0.8])
        d = np.array([0, spine_at(z + 10) - spine_at(z - 10), 20.0])
        with c.at(axes(d, (0, 1, 0), (0, spine_at(z), z))):
            c.lathe([(-20 * r / 47, 1e-3), (-20 * r / 47, r * 0.9), (-14 * r / 47, r), (0, r * 0.72), (14 * r / 47, r), (20 * r / 47, r * 0.9), (20 * r / 47, 1e-3)], 26, B, smooth=True)
            h = r * np.interp(z, [-1080, -200, 420, 730], [0.8, 2.6, 4.0, 2.0])
            limb(c, smooth([(0, 0.7 * r, 0), (0, 0.5 * h, -0.12 * h), (0, h, -0.34 * h)], 8), np.linspace(0.36 * r, 0.13 * r, 8), B, 8, 1, 1)
            for s in (-1, 1):
                if z > -760:
                    limb(c, smooth([(s * 0.7 * r, 0, 0), (s * 1.5 * r, 0.12 * r, -0.1 * r), (s * 2.2 * r, -0.05 * r, -0.3 * r)], 7), np.linspace(0.30 * r, 0.12 * r, 7), B, 8, 1, 1)
    for i, z in enumerate(np.linspace(560, -330, 13)):            # the ribs
        W, H = 330 * np.sin(np.pi * (i + 2.2) / 16.5) ** 0.7, 560 * np.sin(np.pi * (i + 3.0) / 18) ** 0.8
        for s in (-1, 1):
            if (i, s) in ((8, 1), (3, -1)):                       # broken off
                m = 0.45
            else:
                m = 1.0
            t = np.linspace(0, 1, 34) * m
            way = np.stack([s * (30 + W * np.sin(0.86 * np.pi * t) ** 0.85), spine_at(z) - H * (0.5 - 0.5 * np.cos(np.pi * 0.93 * t)) + 26 * np.sin(np.pi * t), z - 90 * t ** 1.4], 1)
            limb(c, way, np.interp(t, [0, 0.1, 0.5, 0.95, 1], [30, 22, 21, 15, 9]) * g.uniform(0.9, 1.1), B, 12, 1, 4)
    # the skull
    z0, y0 = 760.0, spine_at(760)
    s_ = np.linspace(0, 1, 33)
    wide = np.interp(s_, [0, 0.10, 0.26, 0.40, 0.56, 0.80, 0.95, 1], [60, 150, 196, 170, 92, 58, 42, 6])
    high = np.interp(s_, [0, 0.10, 0.26, 0.40, 0.56, 0.80, 0.95, 1], [52, 118, 150, 118, 62, 38, 28, 5])
    drop = np.interp(s_, [0, 0.3, 0.6, 1], [0, 6, -34, -78])
    wide, high, drop = (ndimage.gaussian_filter1d(q, 1.1, mode="nearest") for q in (wide, high, drop))
    a = np.linspace(0, 2 * np.pi, 49)
    k = 1 - 0.18 * np.exp(-((np.abs(((a + np.pi) % (2 * np.pi)) - np.pi) - 0.35) / 0.25) ** 2)
    P = np.stack([np.stack([w * np.cos(a) * k, y0 + e + h * np.sin(a) * np.where(np.sin(a) < 0, 0.62, 1.0), np.full(49, z0 + 620 * q)], 1) for w, h, e, q in zip(wide, high, drop, s_)])
    skin(c, P, B, np.stack([0 * s_, y0 + drop, z0 + 620 * s_], 1))
    for s in (-1, 1):
        with c.at(axes((s, 0.22, 0.30), (0, 1, 0), (s * 168, y0 + 34, z0 + 196))):       # the eye: a room with a view
            c.lathe([(-34, 84), (16, 82), (22, 66), (4, 58), (-30, 52)], 36, [B, B, B, "dark"], smooth=True)
            c.ball((0, 0, -22), 52, "solar", 30)
            for t in range(0, 180, 30):
                with c.at(move(z=-22), turn("z", t), turn("y", 90)):
                    hoop(c, 53, 3, 2, "truss", 40)
        q = smooth([(s * 150, y0 - 70, z0 + 60), (s * 176, y0 - 150, z0 + 150), (s * 120, y0 - 176, z0 + 330), (s * 30, y0 - 150, z0 + 560)], 26)
        limb(c, q, np.interp(np.linspace(0, 1, 26), [0, 0.2, 1], [30, 34, 13]), B, 12, 1, 3)
        for i in range(9):                                        # combs of the upper jaw: what is left of its whalebone
            zz = z0 + 330 + 26 * i
            limb(c, smooth([(s * (92 - 5 * i), y0 - 40 - 4 * i, zz), (s * (98 - 5 * i), y0 - 74 - 4 * i, zz + 4), (s * (84 - 5 * i), y0 - 112 - 3 * i, zz + 2)], 6), np.linspace(6, 2.5, 6), B, 6, 1, 1)
        # a fin
        o = np.array([s * 300, spine_at(430) - 300, 380.0])
        e = np.array([s * 560, spine_at(430) - 480, 170.0])
        limb(c, smooth([o, 0.5 * (o + e) + (0, 26, 0), e], 14), np.interp(np.linspace(0, 1, 14), [0, 0.5, 1], [40, 24, 36]), B, 12, 1, 2)
        for i in range(5):
            u = np.radians(-10 - 19 * i)
            d = np.array([s * np.cos(u) * 0.9, -0.34, np.sin(u)])
            p = e + d * 30
            for j in range(5 - (i in (0, 4))):
                L = (120, 92, 74, 58, 44)[j]
                q = p + d * L
                limb(c, smooth([p, 0.5 * (p + q), q], 7), np.array([15, 11, 9, 9, 9, 11, 14]) * (1 - 0.13 * j), B, 8, 1, 1)
                p, d = q + d * 9, (d + np.array([0, -0.05, -0.10])) / np.linalg.norm(d + np.array([0, -0.05, -0.10]))
    # the town in the chest
    for lvl, (y, w, z1, z2) in enumerate(((-60, 420, -300, 520), (-190, 500, -340, 470), (-320, 400, -260, 380))):
        for z in np.arange(z1, z2, 118):
            for x in np.linspace(-0.5, 0.5, 4) * (w - 120):
                if g.random() < 0.78:
                    with c.at(move(x + g.uniform(-12, 12), y + spine_at(z) * 0.5 + g.uniform(-7, 7), z + g.uniform(-14, 14)), turn("y", g.uniform(-7, 7))):
                        c.box((0, -5, 0), (124, 9, 112), {"+y": "plate", "-y": "dark", "": "truss"})
                        for _ in range(int(g.integers(1, 4))):
                            with c.at(move(g.uniform(-40, 40), 0, g.uniform(-36, 36))):
                                pile(c, g.uniform(24, 40), int(g.integers(1, 4)))
                        if g.random() < 0.4:
                            with c.at(move(g.uniform(-40, 40), -10, g.uniform(-36, 36)), turn("z", 180)):
                                pile(c, g.uniform(20, 32), int(g.integers(1, 3)), sign=0.1)
        for x in (-0.42 * w, 0.42 * w):
            c.truss((x, y + 0.5 * spine_at(z1), z1), (x, y + 0.5 * spine_at(z2), z2), 13)
    with c.at(move(0, spine_at(60) - 150, 90)):
        parts.drum(c, -170, 170, 66, bands=3, n=56)
    for z in np.linspace(500, -260, 9):
        garland(c, (-250, spine_at(z) - 150, z), (250, spine_at(z) - 150, z - 60), 46, 11, 8)
        for x in (-150, 0, 150):
            c.struts([(x, spine_at(z) - 30, z)], [(x, spine_at(z) * 0.5 - 330, z)], 2.2)
    for z, s in ((330, 1), (60, -1), (-210, 1), (520, -1)):       # berths outside the ribs
        with c.at(axes((s, -0.25, -0.1), (0, 1, 0), (s * 300, spine_at(z) - 270, z))):
            jetty(c, 170, 14, 0.7)


def bonework(out, spec, rng):
    """grime(), and in the place of the boards old bone: grain along it, cracks, pits, brown where hands go."""
    grime(out, spec, rng)
    noise, rgb = atlas.noise, atlas.rgb
    bone, deep = rgb(spec.get("bone", "cdbd96")), rgb(spec.get("marrow", "5a4026"))
    c = atlas.Canvas(1536, 512, bone, 0.72, 0.0)
    n, f = noise(rng, 512, 1536, 180, 5), noise(rng, 512, 1536, 8, 3)
    g = ndimage.gaussian_filter1d(rng.random((512, 1536)), 26, axis=1)
    g = np.clip((g - g.mean()) / (4 * g.std()) + 0.5, 0, 1)
    c.a = c.a * (0.66 + 0.30 * n + 0.32 * (g - 0.5) + 0.28 * (f - 0.5))[..., None]
    k = np.abs(noise(rng, 512, 1536, 90, 4) - 0.5)
    crack = np.exp(-(k / 0.006) ** 2) * np.clip((n - 0.4) * 5, 0, 1)
    pits = np.clip((f - 0.74) * 9, 0, 1)
    stain = np.clip((noise(rng, 512, 1536, 120, 4) - 0.52) * 4.5, 0, 1)
    m = np.clip(0.85 * crack + 0.6 * pits + 0.62 * stain, 0, 0.92)[..., None]
    c.a = c.a * (1 - m) + deep * m
    c.z = 4 * g + 3 * f - 9 * crack - 6 * pits
    out["name"] = c


# ---- one street round a mast --------------------------------------------------------------------------------------------------------------------
TURNS, RISE = 12, 190.0


@lean()
def screw_town(c):
    """A mast, a ramp that goes round it TURNS times and climbs RISE metres each time, houses all the way."""
    g = c.rng
    c.frame = (np.zeros(3), SCREW)
    H = TURNS * RISE / 2
    with c.at(UP):
        c.lathe([(-H - 60, 84), (H + 60, 84)], 48, "deck")
        for z in np.arange(-H, H + 1, RISE / 2):
            hoop(c, 85, 10, 6, "truss", 48, z=z)
        for a in range(0, 360, 45):
            t = np.radians(a + 9)
            c.tube((92 * np.cos(t), 92 * np.sin(t), -H - 40), (92 * np.cos(t), 92 * np.sin(t), H + 40), 6, "pipe", 8)
        for s in (-1, 1):
            stations.core(c, *sorted((s * (H + 60), s * (H + 150))), 130, steps=2)
            stations.pole(c, s * (H + 150), 96, s, 1 if s > 0 else 0, 0.5)
    n = TURNS * 36
    u = np.linspace(0, 2 * np.pi * TURNS, n + 1)
    rim = 292 + 16 * np.sin(5.3 * u) + 9 * np.sin(13.7 * u + 1)
    at = lambda r, v, dy=0.0: np.stack([r * np.cos(v), RISE * v / (2 * np.pi) - H + dy, r * np.sin(v)], -1)
    for i in range(TURNS * 4):                                    # in quarters, so that its picture does not run thin
        q = slice(i * 9, i * 9 + 10)
        rows = np.linspace(0, 1, 6)
        P = np.stack([at(80 + (rim[q] - 80) * f, u[q]) for f in rows])
        below_ = P[1:-1].mean((0, 1)) - (0, 900, 0)
        skin(c, P, "plate", below_), skin(c, P - (0, 9, 0), "dark", below_, inward=True)
        e = np.stack([at(rim[q], u[q], -9), at(rim[q], u[q], 0)])
        skin(c, e, "hazard" if i % 5 == 0 else "truss", (0, P[..., 1].mean(), 0))
    rail = at(rim, u, 7.0)
    c.struts(rail[:-1], rail[1:], 0.7, "accent"), c.struts(rail[::3] - (0, 7, 0), rail[::3], 0.6, "accent")
    for i in range(0, n, 6):
        c.lamp(at(rim[i] - 3, u[i], 15), 5.2, ("warm", "amber", "warm", "white")[i // 6 % 4])
        if i % 12 == 0:                                           # brackets below, and what hangs there
            c.struts([at(88, u[i], -78)], [at(rim[i] - 30, u[i], -9)], 3.0)
    for i in range(8):                                            # masts that tie the turns together
        a = 2 * np.pi * (i + 0.3) / 8
        c.truss((306 * np.cos(a), -H - 20, 306 * np.sin(a)), (306 * np.cos(a), H + 30, 306 * np.sin(a)), 12, bays=72, up=(np.cos(a), 0, np.sin(a)))
    v = 0.25
    while v < 2 * np.pi * TURNS - 0.2:                            # the houses
        w = g.uniform(26, 46)
        for r in ((124 + 0.2 * w, 122), (232, 30))[: 2 if g.random() < 0.62 else 1]:
            with c.at(move(*at(r[0] + g.uniform(-4, 4), v + g.uniform(-0.03, 0.03))), turn("y", -np.degrees(v) + 90)):
                pile(c, w * (1.0 if r[1] > 100 else 0.8), int(g.integers(2, 6)) if r[1] > 100 else int(g.integers(1, 4)), sign=0.42)
        if g.random() < 0.25:
            with c.at(move(*at(g.uniform(150, 250), v + 0.05, -9)), turn("z", 180), turn("y", g.uniform(0, 360))):
                pile(c, g.uniform(18, 30), int(g.integers(1, 4)))
        if g.random() < 0.08:                                     # a jetty over the rim
            d = np.array([np.cos(v), 0.0, np.sin(v)])
            with c.at(axes(d, (0, 1, 0), at(290.0, v, 2.0))):
                jetty(c, g.uniform(70, 130), 9, 0.34)
        if g.random() < 0.3:
            garland(c, at(136.0, v, 74), at(300.0, v + 0.1, 46), 16, 7, 5)
        v += w / 150


# ---- a sheet of plates -------------------------------------------------------------------------------------------------------------------------------
@lean()
def raft_town(c):
    """Two and a half kilometres of plates that hang together somehow; the town on top is the older one."""
    g = c.rng
    c.frame = (np.zeros(3), RAFT)
    lie = lambda x, z: 34 * np.sin(x / 330.0 + 0.6) * np.cos(z / 410.0) + 22 * np.sin(z / 210.0 + x / 700.0)
    shore = waves(g, 12, 0.22, 7, 1)
    n = 0
    for i in range(-12, 13):
        for j in range(-8, 9):
            x, z = i * 112 + g.uniform(-14, 14) + 40 * (j % 2), j * 112 + g.uniform(-14, 14)
            q = np.hypot(x / 1290, z / 860) / (1 + shore(np.arctan2(z, x), 0))
            if q > 1:
                continue
            y = lie(x, z)
            tx, tz = np.degrees(np.arctan((lie(x, z + 20) - lie(x, z - 20)) / 40)), np.degrees(np.arctan((lie(x + 20, z) - lie(x - 20, z)) / 40))
            with c.at(move(x, y + g.uniform(-6, 6), z), turn("z", tz + g.normal(0, 1.6)), turn("x", -tx + g.normal(0, 1.6)), turn("y", g.normal(0, 5))):
                a, b = g.uniform(104, 146), g.uniform(104, 146)
                reg = str(g.choice(["plate", "plate", "plate", "accent", "dark"]))
                c.box((0, -7, 0), (a, 14, b), {"+y": reg, "-y": "dark", "": "truss"})
                c.greeble((0.45 * a, -14, -0.45 * b), (0, 0, 0.9 * b), (-0.9 * a, 0, 0), 14, 22, pipes=1)
                mid = 1 - q
                free = g.random() < 0.10
                for _ in range(0 if free else int(g.integers(2, 6))):
                    with c.at(move(g.uniform(-0.38, 0.38) * a, 0, g.uniform(-0.38, 0.38) * b), turn("y", g.uniform(-16, 16))):
                        pile(c, g.uniform(22, 40), int(g.integers(1, 3) + g.integers(0, 2 + int(7 * mid))), sign=0.3)
                if free:                                          # a square: a tank, a crane, somebody's ship
                    if g.random() < 0.5:
                        c.ball((0, 34, 0), 34, "pipe", 26), c.struts([(-24, 0, -24), (24, 0, -24), (24, 0, 24), (-24, 0, 24)], [(-14, 22, -14), (14, 22, -14), (14, 22, 14), (-14, 22, 14)], 2)
                    else:
                        with c.at(move(0, 14, 0), size(0.8)):
                            ships.small_ship(c)
                for _ in range(int(g.integers(0, 3))):            # below
                    with c.at(move(g.uniform(-0.35, 0.35) * a, -14, g.uniform(-0.35, 0.35) * b), turn("z", 180), turn("y", g.uniform(0, 360))):
                        pile(c, g.uniform(20, 36), int(g.integers(1, 3 + int(4 * mid))))
            n += 1
    for x, z, h in ((-420, 120, 520), (260, -180, 640), (690, 210, 380), (-820, -160, 330), (60, 330, 420)):  # masts, with the lines that hold them
        y = lie(x, z)
        c.truss((x, y - 200, z), (x, y + h, z), 22)
        c.lamp((x, y + h + 10, z), 14, "red")
        for a in range(0, 360, 60):
            t = np.radians(a + 20)
            p = np.array([x + 0.62 * h * np.cos(t), 0, z + 0.62 * h * np.sin(t)])
            if np.hypot(p[0] / 1290, p[2] / 860) < 0.86:
                garland(c, (x, y + 0.92 * h, z), (p[0], lie(p[0], p[2]) + 6, p[2]), 0.05 * h, 9, 7)
        with c.at(move(x, y + 0.72 * h, z), turn("x", -90)):
            c.lathe([(-14, 26), (-6, 54), (10, 54), (24, 20)], 24, ["dark", "deck", "accent"])
    for a in np.linspace(0, 2 * np.pi, 15, endpoint=False):       # ships at its shore
        k = 1 + float(shore(a, 0))
        p = np.array([1270 * k * np.cos(a), 0, 840 * k * np.sin(a)])
        d = np.array([np.cos(a) / 1290, 0, np.sin(a) / 860])
        with c.at(axes(d, (0, 1, 0), p * 0.95 + (0, lie(p[0], p[2]) - 4, 0))):
            jetty(c, g.uniform(60, 130), 14, 0.42)


# ---- sacks of another air ---------------------------------------------------------------------------------------------------------------------------------
@lean()
def bag_house(c):
    """Twenty-six sacks in nets along a stem, veins between them; three collars where our kind may dock."""
    g = c.rng
    c.frame = (np.zeros(3), BAGS)
    r = g.uniform(78, 185, 26)
    r[:4] = (230, 215, 200, 190)
    p = np.stack([g.normal(0, 210, 26), np.linspace(-520, 520, 26)[g.permutation(26)], g.normal(0, 210, 26)], 1)
    for _ in range(260):                                          # they push each other away until none is in another
        d = p[:, None] - p[None]
        L = np.linalg.norm(d, axis=-1) + np.eye(26)
        o = np.clip(1.0 * (r[:, None] + r[None]) - L, 0, None) * (1 - np.eye(26))
        p += 0.28 * (d / L[..., None] * o[..., None]).sum(1)
        q = np.hypot(p[:, 0], p[:, 2])
        near_ = np.clip(r + 34 - q, 0, None) / np.maximum(q, 1)
        p[:, 0] += p[:, 0] * near_ * 0.3 - 0.010 * p[:, 0]
        p[:, 2] += p[:, 2] * near_ * 0.3 - 0.010 * p[:, 2]
        p[:, 1] *= 0.996
    y = np.linspace(-760, 720, 60)
    stem = np.stack([18 * np.sin(y / 170), y, 18 * np.cos(y / 210)], 1)
    limb(c, stem, np.interp(y, [-760, -600, 500, 720], [12, 44, 38, 9]) * (1 + 0.10 * np.sin(y / 15)), "rock", 18, 2, 14)
    for i in range(3):
        a = 2.1 * i + y / 95
        limb(c, stem + np.stack([52 * np.cos(a), 0 * y, 52 * np.sin(a)], 1), 9 + 2 * np.sin(y / 21), "rock", 8, 1, 14)
    for i in range(26):
        o = p[i]
        root = np.array([18 * np.sin(o[1] / 170), o[1] - 0.25 * r[i], 18 * np.cos(o[1] / 210)])
        d = root - o
        d /= np.linalg.norm(d)                                    # towards the stem: its neck
        M = axes(d, (0, 1, 0), o)
        s, a = np.linspace(0, 1, 27), np.linspace(0, 2 * np.pi, 49)
        S, A = np.meshgrid(s, a, indexing="ij")
        th = np.pi * (0.02 + 0.98 * S)
        k = 1 + 0.045 * np.abs(np.cos(4 * A + 0.4 * np.sin(3 * S))) * np.sin(th) - 0.02
        rad = r[i] * np.sin(th) * k
        zz = r[i] * np.cos(th) * g.uniform(0.98, 1.16) + 0.30 * r[i] * np.exp(-(th / 0.42) ** 2)
        with c.at(M):
            P = np.stack([rad * np.cos(A), rad * np.sin(A), zz], -1)
            skin(c, P, "can" if i % 3 else "solar", (0, 0, 0), fine=0.7)
            for u in range(8):                                    # the net
                e = (u + 0.0) * np.pi / 4 + np.pi / 8
                t = np.pi * np.linspace(0.05, 0.985, 24)
                rr = r[i] * np.sin(t) * 1.012 * (1 + 0.045 * np.abs(np.cos(4 * e)) * np.sin(t) - 0.02)
                j = np.interp(t, th[:, 0], np.arange(27))
                limb(c, np.stack([rr * np.cos(e), rr * np.sin(e), np.interp(j, np.arange(27), zz[:, 0]) * 1.012], 1), 2.6, "rock", 5, 1, 5)
            for f in (0.24, 0.42, 0.60, 0.78):
                e, t = np.linspace(0, 2 * np.pi, 49), np.pi * f
                j = np.interp(t, th[:, 0], np.arange(27))
                rr = r[i] * np.sin(t) * 1.015 * (1 + 0.045 * np.abs(np.cos(4 * e + 0.4 * np.sin(3 * f))) * np.sin(t) - 0.02)
                limb(c, np.stack([rr * np.cos(e), rr * np.sin(e), np.full(49, np.interp(j, np.arange(27), zz[:, 0]))], 1), 2.2, "rock", 5, 1, 9)
            c.lamp((0, 0, -1.10 * r[i] if False else -r[i] * 1.18), 8, ("green", "blue", "amber")[i % 3])
        neck = o + d * r[i] * 0.94
        limb(c, smooth([neck, 0.5 * (neck + root) + g.normal(0, 8, 3), root], 12), np.linspace(0.13 * r[i] + 5, 13, 12), "rock", 10, 1, 3)
    for a, h in ((0.4, -640), (2.5, -690), (4.5, 640)):           # where we may dock: metal among all that skin
        d = np.array([np.cos(a), 0, np.sin(a)])
        with c.at(axes(d, (0, 1, 0), d * 30 + (0, h, 0))):
            c.lathe([(0, 52), (40, 52), (52, 40), (90, 40)], 28, ["truss", "hazard", "plate"])
            c.lathe([(90, 40), (90, 1e-3)], 28, "dark")
            with c.at(move(z=120)):
                parts.drum(c, -30, 60, 46, bands=1, n=36)
            with c.at(move(z=180)):
                jetty(c, 120, 13, 0.55)


def bagwork(out, spec, rng):
    """Rust for what is ours, thin skin for what is theirs."""
    grime(out, spec, rng)
    for key, w, h, tone in (("can", 768, 768, spec["hull"]), ("solar", 768, 512, spec["sack"])):
        a, b, big = atlas.noise(rng, h, w, 150, 2), atlas.noise(rng, h, w, 46, 3), atlas.noise(rng, h, w, 260, 2)
        k = np.maximum(np.clip(1 - np.abs(a - 0.5) * 34, 0, 1), 0.55 * np.clip(1 - np.abs(b - 0.5) * 22, 0, 1))   # veins, where the noise crosses its middle
        c = atlas.Canvas(w, h, atlas.rgb(tone), 0.34, 0.0)
        c.a = c.a * (0.62 + 0.75 * big)[..., None] * (1 - 0.62 * k)[..., None]
        c.a = c.a + atlas.rgb(spec["accent"]) * (0.30 * np.clip(big - 0.45, 0, 1))[..., None]
        c.e = 0.30 * np.clip(big - 0.35, 0, 1) * (1 - k)
        c.z = 5.0 * k + 5.0 * big
        out[key] = c
    f, big = atlas.noise(rng, 128, 768, 7, 3), atlas.noise(rng, 128, 768, 44, 3)
    c = atlas.Canvas(768, 128, atlas.rgb(spec["rock"]), 0.6, 0.0)
    c.a = c.a * (0.5 + 0.6 * f + 0.5 * big)[..., None]
    out["rock"] = c


# ---- a ball with jetties --------------------------------------------------------------------------------------------------------------------------------------
@lean()
def burr(c):
    """A round house, fifty-four jetties in all directions, ships along them like fish at a line."""
    g = c.rng
    c.frame = (np.zeros(3), BURR)
    with c.at(UP):
        c.ball((0, 0, 0), 176, "deck", 64)
        for f in (-0.72, -0.4, 0.0, 0.4, 0.72):
            q = 176 * np.sqrt(1 - f * f)
            hoop(c, q + 1, 15, 7, "accent" if f == 0 else "truss", 72, z=176 * f)
    D = sphere(54)
    for i, d in enumerate(D):
        L = g.uniform(430, 940) * (1 - 0.18 * abs(d[1]))
        with c.at(axes(d, (0.1, 1, 0.2))):
            m = 0.62 * L
            c.lathe([(160, 40), (186, 34), (204, 20)], 16, ["dark", "hazard"])
            c.truss((0, 0, 176), (0, 0, m), 24), c.truss((0, 0, m), (0, 0, L), 14)
            c.tube((0, 0, 176), (0, 0, L - 30), 4.5, "plate", 8)
            c.lamp((0, 0, L + 8), 12, ("red", "amber", "white")[i % 3])
            for z in np.arange(230, L - 20, 66):
                c.lamp((0, -15 if z < m else -9.5, z), 5.0, "warm")
            for _ in range(int(g.integers(1, 4))):                # huts on the way
                z, a = g.uniform(210, 0.9 * L), g.integers(4) * 90
                with c.at(move(z=z), turn("z", a), move(0, 12 if z < m else 7, 0)):
                    pile(c, g.uniform(20, 36), int(g.integers(1, 4)))
            for q in range(int(g.choice([0, 1, 1, 2]))):          # ships, nose to the jetty
                z, a = L * (0.50 + 0.26 * q) + g.uniform(-20, 20), g.uniform(0, 360)
                with c.at(move(z=z), turn("z", a), move(16, 0, 0), turn("y", -90), size(g.uniform(0.38, 0.62))), plain(c, 0.4):
                    stations.berthed(c, int(g.integers(4)))
    P = D * 330                                                    # gangways from jetty to jetty
    for i in range(54):
        j = np.argsort(np.linalg.norm(P - P[i], axis=1))[1:3]
        for k in j:
            if k > i:
                c.tube(P[i], P[k], 5, "pipe", 8)
                if g.random() < 0.5:
                    garland(c, P[i] * 1.25, P[k] * 1.25, 20, 7, 6)


# ---- wheels that mesh ----------------------------------------------------------------------------------------------------------------------------------------------
MODULE = 50.0                                                  # a wheel of n teeth rolls on a circle of n * MODULE / 2
TEETH = (36, 22, 12, 14)
ARMS = (1450.0, 850.0, 1250.0)                                 # between the axles of 0-1, 1-2 and 0-3


@lean()
def cogs(c):
    """A kit of eight cells, axles along Z: the wheels of TEETH, the ARMS along X, one cell empty.  Every tooth is a hall whose
    doors meet the other wheel's when it is its turn."""
    g = c.rng

    def wheel(n):
        def f(c):
            r = n * MODULE / 2
            root, w = r - 0.95 * MODULE, 170.0
            d = min(130.0, 0.36 * r)
            hub = min(140.0, 0.34 * r)
            stations.wheel(c, root, w, d, spokes=max(4, n // 6), trunk=min(60, 0.16 * r), hub=hub, docks=0, blocks=int(1.4 * n), start=11, n=n * 8)
            stations.core(c, -170, 170, hub, steps=4)
            for i in range(n):
                with c.at(turn("z", 360 * i / n), move(root + 0.10 * d, 0, 0), turn("y", 90)):
                    a, b, h = 0.62 * np.pi * MODULE / 2 * 1.30, 0.62 * np.pi * MODULE / 2 * 0.74, 1.78 * MODULE - 0.10 * d
                    c.loft([(-14, slab(w * 0.86, a, 8)), (0.55 * h, slab(w * 0.86, 0.80 * a, 8)), (h, slab(w * 0.80, b, 7))],
                           ["deck", "plate", "accent" if i % 4 == 0 else "plate", "plate", "deck", "plate", "accent" if i % 4 == 0 else "plate", "plate"], caps=(None, "dark"))
                    c.box((0, 0, h), (w * 0.52, 0.62 * b, 5), {"z": "dock", "": "truss"}, fit=int(g.choice([0, 1, 1])))
                    for s in (-1, 1):
                        c.lamp((s * w * 0.34, 0, h + 3), 7, "amber")
                        c.lamp((s * w * 0.45, 0, 0.3 * h), 6, "white")
                if n > 20 and i % 3 == 0:                         # houses on the flank
                    for s in (-1, 1):
                        with c.at(turn("z", 360 * (i + 0.5) / n), move(root - 0.5 * d, 0, s * 0.5 * w), turn("x", 90 * s)):
                            pile(c, g.uniform(26, 40), int(g.integers(1, 4)))
        return f

    def arm(L):
        def f(c):
            for s in (-1, 1):
                z = s * 215.0
                c.truss((-L / 2, 0, z), (L / 2, 0, z), 58)
                c.tube((-L / 2, 0, z), (L / 2, 0, z), 12, "pipe", 12)
                for x in (-L / 2, L / 2):
                    c.tube((x, 0, z - 34 * s), (x, 0, z + 60 * s), 66, "plate", 32, caps="dark"), c.lamp((x, 0, z + 72 * s), 16, "red")
                for x in np.linspace(-0.36, 0.36, 5) * L:
                    with c.at(move(x, 0, z + 29 * s), turn("x", 90 * s), turn("y", g.uniform(-10, 10))):
                        pile(c, g.uniform(36, 54), int(g.integers(2, 5)))
                    c.lamp((x, 32, z), 8, "warm")
        return f
    kits.kit(c, 2, COG, [wheel(n) for n in TEETH] + [arm(L) for L in ARMS] + [lambda c: c.box((0, 0, 0), (1, 1, 1), "dark")])


# ---- a street -----------------------------------------------------------------------------------------------------------------------------------------------------------
@lean(1.2, 9)
def long_street(c):
    """STREET metres of it along Z: two walls of decks, houses and hulls at x = -90 and 90, gangways, lines and boards between
    them; above and below there is nothing.  Its ends fit to each other."""
    g = c.rng
    c.frame = (np.zeros(3), 1000.0)
    H = STREET / 2
    for s in (-1, 1):
        for y in (-230, -70, 90, 250):
            c.truss((s * 215, y, -H), (s * 215, y, H), 30, bays=32)
            c.tube((s * 215, y + 26, -H), (s * 215, y + 26, H), 8, "pipe", 10)
        for z in np.arange(-H + 40, H, 80):
            c.truss((s * 215, -245, z), (s * 215, 265, z), 18, up=(0, 0, 1))
        for lvl, y in enumerate((-215, -130, -40, 52, 140, 225)):
            z = -H
            while z < H - 20:                                     # decks of every length, houses on them and under them
                L = min(g.uniform(70, 190), H - z)
                d = g.uniform(70, 128)
                x = s * (212 - d / 2)
                if g.random() < 0.86:
                    c.box((x, y - 3, z + L / 2), (d, 6, L - 5), {"+y": "plate", "-y": "dark", "": "hazard" if g.random() < 0.2 else "truss"})
                    rail = s * (212 - d)
                    c.struts([(rail, y + 5, z + 3)], [(rail, y + 5, z + L - 6)], 0.5, "accent")
                    m = max(int(L / 40), 1)
                    for i in range(m):
                        w = min(g.uniform(28, 44), L / m)
                        with c.at(move(x + s * g.uniform(-4, 16), y, z + (i + 0.5) * L / m), turn("y", 90 * g.integers(4) + g.uniform(-6, 6))):
                            pile(c, w, int(g.integers(1, 4)), mast=0.12, sign=0.2)
                        if g.random() < 0.34:
                            with c.at(move(x, y - 6, z + (i + 0.5) * L / m), turn("z", 180)):
                                pile(c, 0.7 * w, 1, mast=0.0)
                        if g.random() < 0.42:                     # a board over the street, square to it
                            b = g.uniform(20, 38)
                            for e in (-1, 1):
                                board(c, (rail - s * 0.42 * b, y + g.uniform(18, 44), z + (i + 0.4) * L / m + 0.6 * e), (e, 0, 0), (0, 1, 0), 0.76 * b, b)
                        if g.random() < 0.6:
                            c.lamp((rail, y + 9, z + (i + 0.2) * L / m), 3.4, LIGHTS[int(g.integers(6))])
                z += L
        for i in range(5):                                        # hulls that became houses
            with c.at(move(s * g.uniform(150, 176), (-250, -90, 20, 110, 275)[i], g.uniform(-H, H)), turn("y", 180 * g.integers(2)), size(g.uniform(0.6, 0.8))):
                hulk(c, int(g.integers(0, 8)), 0.7)
    lane = lambda y: min((-150, 15, 190), key=lambda q: abs(y - q))   # three heights the scene flies at: nothing hangs in them

    def clear(y, free=30):
        """y, moved out of the lane it lies in."""
        q = lane(y)
        return y if abs(y - q) > free else q + (free if y > q else -free)
    for z in np.arange(-H + 30, H, 74):                           # across
        y0, y1 = g.uniform(-190, 220, 2)
        y1 += 2 * (clear(0.5 * (y0 + y1)) - 0.5 * (y0 + y1))
        q = g.random()
        if q < 0.35:
            y1 = y0 + g.uniform(-24, 24)
            y0, y1 = np.array([y0, y1]) + clear(0.5 * (y0 + y1)) - 0.5 * (y0 + y1)
            c.truss((-118, y0, z), (118, y1, z), 11)
            c.box((0, 0.5 * (y0 + y1) - 5, z), (232, 1.5, 9), "plate")
            c.lamp((0, 0.5 * (y0 + y1) - 9, z), 4, "warm")
        elif q < 0.5:
            c.tube((-150, y0, z), (150, y1, z + 30), 6, "pipe", 10)
        for _ in range(3):
            y, dy, deep = g.uniform(-200, 240), g.uniform(-40, 40), g.uniform(12, 34)
            y = clear(y + 0.5 * dy - deep) - 0.5 * dy + deep
            garland(c, (-112, y, z + g.uniform(-30, 30)), (112, y + dy, z + g.uniform(-30, 30)), deep, 9, 3.6)
        for _ in range(5):
            y, dy, deep = g.uniform(-230, 250), g.uniform(-60, 60), g.uniform(8, 40)
            y = clear(y + 0.5 * dy - deep) - 0.5 * dy + deep
            sag(c, np.array([-116, y, z + g.uniform(-34, 34)]), np.array([116, y + dy, z + g.uniform(-34, 34)]), deep, g.uniform(0.35, 0.9))


# ---- a bundle of pipes -----------------------------------------------------------------------------------------------------------------------------------------------------
CELL, BORE = 80.0, 34.0                                        # the pipes stand on a raster of triangles, CELL apart


@lean()
def pipe_house(c):
    """Seventy-odd pipes of every length side by side, slits of light down their sides, a fire in each mouth; two crooked rings
    of decks round them."""
    g = c.rng
    c.frame = (np.zeros(3), PIPES)
    tops = []
    for i in range(-5, 6):
        for j in range(-6, 7):
            x, z = (i + 0.5 * (j % 2)) * CELL, j * CELL * np.sqrt(0.75)
            d = np.hypot(x * 0.9, z)
            if d > 345:
                continue
            hi = 170 + 640 * np.exp(-(d / 210) ** 2) + g.uniform(-120, 90)
            lo = -260 - 470 * np.exp(-(d / 240) ** 2) - g.uniform(0, 210)
            r = BORE * g.uniform(0.86, 1.0)
            reg = str(g.choice(["plate", "plate", "accent", "pipe", "plate", "dark"]))
            with c.at(move(x, 0, z), turn("x", -90)):
                c.lathe([(lo, 0.72 * r), (lo + 26, r), (hi - 16, r), (hi - 10, 1.10 * r), (hi, 1.10 * r), (hi, 0.86 * r), (hi - 46, 0.80 * r)], 20, [reg, reg, "truss", "truss", "truss", "dark"])
                c.lathe([(hi - 46, 0.80 * r), (hi - 46, 1e-3)], 20, "glow"), c.lathe([(lo, 1e-3), (lo, 0.72 * r)], 20, "dark")
                for z0 in np.arange(lo + 50 + g.uniform(0, 60), hi - 40, g.uniform(140, 260)):
                    hoop(c, r, 8, 4, "truss", 20, z=z0)
                for a in g.uniform(0, 360) + np.array([0, 120, 240]):   # the slits
                    with c.at(turn("z", a)):
                        q = r * np.cos(np.pi / 20) + 0.9
                        n = max(int((hi - lo - 120) / 110), 1)
                        for k in range(n):
                            z0 = lo + 60 + (hi - lo - 110) * k / n
                            z1 = z0 + (hi - lo - 110) / n - 9
                            c.face((q, -2.6, z0), (q, 2.6, z0), (q, 2.6, z1), (q, -2.6, z1), "solar")
            tops.append((x, hi, z, d))
    for y0, R, tilt in ((-70, 395, 5), (-330, 372, -7)):          # the rings of decks
        with c.at(move(0, y0, 0), turn("z", tilt)):
            with c.at(UP):
                c.lathe([(-8, 300), (-8, R), (0, R), (0, 300)], 90, ["dark", "hazard", "plate", None], closed=True)
            for a in np.arange(0, 360, 15):
                with c.at(turn("y", a + g.uniform(-3, 3)), move(R - 30, 0, 0)):
                    pile(c, g.uniform(28, 46), int(g.integers(1, 5)))
                    if g.random() < 0.4:
                        with c.at(move(0, -8, 0), turn("z", 180)):
                            pile(c, g.uniform(22, 34), int(g.integers(1, 4)))
                t = np.radians(a)
                c.lamp((R * np.cos(t), 8, R * np.sin(t)), 6, "warm")
            for a in g.permutation(8)[:5] * 45.0:
                with c.at(turn("y", a), move(R - 4, -4, 0), turn("y", 90)):
                    jetty(c, g.uniform(90, 190), 13, 0.55)
    for i in range(26):                                           # ropes from top to top
        a, b = (tops[k] for k in g.integers(0, len(tops), 2))
        if 100 < np.hypot(a[0] - b[0], a[2] - b[2]) < 420:
            garland(c, a[:3], b[:3], 40, 9, 6)


def pipework(out, spec, rng):
    """grime(), and for the slits a band of plain light."""
    grime(out, spec, rng)
    c = atlas.Canvas(768, 512, atlas.rgb(spec.get("bloom", "ffc070")), 0.3, 0.0)
    c.e[:] = 1.0
    c.a *= (0.80 + 0.4 * atlas.noise(rng, 512, 768, 24, 3))[..., None]
    out["solar"] = c


# ---- a basket ------------------------------------------------------------------------------------------------------------------------------------------------------------------
WAIST, MOUTH, TALL = 300.0, 660.0, 1500.0


@lean()
def wicker(c):
    """Eighty straight strands, half of them leaning left and half right, over and under each other: together a waisted basket
    one can fly through.  Houses sit where strands cross."""
    g = c.rng
    c.frame = (np.zeros(3), BASKET)
    n, h = 40, TALL / 2
    k = np.sqrt(MOUTH ** 2 - WAIST ** 2) / h
    s = np.linspace(-1.02, 1.02, 121)
    half = np.arctan2(k * h, WAIST)
    for q in (-1, 1):
        for i in range(n):
            a0 = 2 * np.pi * i / n
            y = s * h
            x, z = np.full(121, WAIST), q * k * y
            r, a = np.hypot(x, z), np.arctan2(z, x) + a0
            r = r + 10.5 * q * np.cos(0.5 * n * a)                # over, under
            reg = ("pipe", "plate", "pipe", "accent", "truss")[(3 * i + (q > 0)) % 5]
            limb(c, np.stack([r * np.cos(a), y, r * np.sin(a)], 1), g.uniform(7.0, 10.5) * (1 + 0.05 * np.sin(np.arange(121) * 1.3)), reg, 8, 1, 9)
    for f, r in ((-1.0, 23), (1.0, 23), (-0.55, 10), (0.55, 10), (0.0, 14)):   # the rims and hoops
        R = np.hypot(WAIST, k * f * h)
        a = np.linspace(0, 2 * np.pi, 145)
        for j in range(3 if abs(f) == 1 or f == 0 else 1):
            t = 18 * a + 2.094 * j
            e = 0.8 * r if abs(f) == 1 or f == 0 else 0.0
            limb(c, np.stack([(R + e * np.cos(t)) * np.cos(a), f * h + e * np.sin(t), (R + e * np.cos(t)) * np.sin(a)], 1), 0.62 * r, ("pipe", "accent", "plate")[j], 9, 1, 24)
    for _ in range(240):                                          # who lives in it
        y = h * g.uniform(-0.96, 0.96)
        a = np.pi * int(g.integers(2 * n)) / n + (np.arctan2(k * y, WAIST))
        r = np.hypot(WAIST, k * y)
        out = np.array([np.cos(a), -k * k * y / r, np.sin(a)])
        with c.at(standing(out if g.random() < 0.8 else -out, (r * np.cos(a), y, r * np.sin(a)), g.uniform(0, 360)), move(0, 9, 0)):
            q = g.random()
            if q < 0.62:
                pile(c, g.uniform(20, 42), int(g.integers(1, 5)))
            elif q < 0.8:
                c.ball((0, 16, 0), 18, "solar", 18), c.struts([(0, 0, 0)], [(0, 8, 0)], 2)
            else:
                c.lamp((0, 6, 0), 9, LIGHTS[int(g.integers(6))])
    for i in range(4):                                            # berths round the waist
        a = np.radians(90 * i + 20)
        d = np.array([np.cos(a), 0, np.sin(a)])
        with c.at(axes(d, (0, 1, 0), d * (WAIST + 14))):
            jetty(c, 180, 15, 0.7)


# ---- where ships end ----------------------------------------------------------------------------------------------------------------------------------------------------------------
@lean()
def breakers(c):
    """A cage a kilometre long, in it a hull in five pieces with the cuts still hot, cranes, nets full of plates, a furnace."""
    g = c.rng
    c.frame = (np.zeros(3), BREAK)
    W, H = 470.0, 430.0
    for z in np.linspace(-620, 620, 6):                           # the cage: six frames and what joins them
        P = np.array([(np.cos(t) * W / 2 * 1.12, np.sin(t) * H / 2 * 1.12, z) for t in np.radians(np.arange(0, 360, 60) + 30)])
        for i in range(6):
            c.truss(P[i], P[(i + 1) % 6], 26, up=(0, 0, 1))
            c.box(P[i], (46, 46, 50), "dark", bevel=6), c.lamp(P[i] * (0.86, 0.86, 1), 12, "white")
            if z < 600:
                c.truss(P[i], P[i] + (0, 0, 248), 22)
    w, h = 170.0, 138.0
    zs = (-430, -215, 0, 205)
    for i, z in enumerate(zs):                                    # what is left of her
        with c.at(move(g.uniform(-14, 14), g.uniform(-10, 10), z), turn("z", g.uniform(-7, 7)), turn("y", g.uniform(-5, 5))):
            kits.shard(c, w * (1 - 0.05 * i), h * (1 - 0.05 * i), 168, skin=("plate", "accent", "deck", "plate"), gone=0.12 + 0.10 * i)
            for e in (-1, 1):                                     # the cut: a hot line round the edge
                q = slab(w * (1 - 0.05 * i) * 1.005, h * (1 - 0.05 * i) * 1.005, 22)
                for a, b in zip(q, np.roll(q, -1, 0)):
                    if g.random() < 0.55:
                        c.struts([np.r_[a, e * 78]], [np.r_[b, e * 78]], 1.6, "glow")
    with c.at(move(18, -8, 330), turn("y", 6)):
        parts.bow(c, 0, 120, 96, 130, "blunt")
    with c.at(move(-10, 6, -545), turn("y", -4)):
        parts.drive_block(c, 0, 150, 120, 110, [(-0.42, 0.4), (0.42, 0.4), (-0.42, -0.4), (0.42, -0.4)], 26)
    for z, x in ((-320, 60), (-105, -70), (105, 40), (300, -40)):  # cranes in the cage, each with a plate
        c.box((0, H / 2 - 6, z), (W * 0.9, 22, 30), "hazard", bevel=3)
        c.box((x, H / 2 - 30, z), (44, 30, 40), "deck", bevel=3)
        c.struts([(x - 6, H / 2 - 44, z), (x + 6, H / 2 - 44, z)], [(x - 6, 112, z), (x + 6, 112, z)], 1.0)
        with c.at(move(x, 104, z), turn("y", g.uniform(0, 90)), turn("z", g.uniform(-14, 14))):
            c.box((0, 0, 0), (62, 3, 44), {"y": "plate", "": "truss"})
    for s, z in ((-1, -330), (-1, 40), (1, -120), (1, 260), (1, -500)):   # nets, sorted
        with c.at(move(s * (W / 2 + 150), g.uniform(-90, 60), z)):
            r = g.uniform(74, 100)
            for _ in range(80):
                d = g.normal(0, 1, 3)
                d = d / np.linalg.norm(d) * r * 0.86 * g.random() ** 0.4
                with c.at(move(*d), turn("x", g.uniform(0, 360)), turn("y", g.uniform(0, 360))):
                    c.box((0, 0, 0), (g.uniform(12, 40), 2, g.uniform(12, 46)), str(g.choice(["plate", "accent", "dark", "can", "deck"])))
            ships.net(c, r)
            c.truss((-s * 24, r + 6, 0), (-s * 150, r + 60, 0), 14)
    with c.at(move(-W / 2 - 250, 30, 380)):                       # the furnace
        with c.at(turn("y", 90)):
            c.lathe([(-120, 1e-3), (-120, 78), (-96, 104), (70, 104), (104, 70), (130, 66)], 40, ["dark", "truss", "accent", "dark", "truss"])
            c.lathe([(130, 66), (128, 50), (60, 46), (60, 1e-3)], 40, ["truss", "glow", "glow"])
            for z in (-80, -30, 20):
                hoop(c, 105, 14, 7, "hazard" if z == -30 else "truss", 40, z=z)
        c.tube((-40, 100, 0), (-40, 240, 0), 24, "pipe", 16, r1=17, caps="glow")
        c.truss((130, 0, 0), (250, 0, 0), 30)
    with c.at(move(W / 2 + 210, 40, 520)):                        # where they live
        with c.at(turn("y", 90)):
            parts.drum(c, -90, 90, 74, bands=3, n=48)
        c.truss((-90, 0, 0), (-210, 0, 0), 26)
        for a in range(0, 360, 60):
            with c.at(turn("x", a), move(g.uniform(-60, 60), 74, 0)):
                pile(c, g.uniform(30, 44), int(g.integers(1, 4)))
    parts.radiators(c, -560, -420, 250, 260, (0, 60, 120, 180), 2)


# ---- the sheet --------------------------------------------------------------------------------------------------------------------------------------------------------------------------
def sign(rng, s):
    """One sign of the script, s x s, as a mask 0..1: arcs, strokes and dots round a middle."""
    im = Image.new("L", (s, s), 0)
    d = ImageDraw.Draw(im)
    t = max(s // 13, 2)
    for _ in range(int(rng.integers(3, 6))):
        q, r = rng.random(), rng.uniform(0.14, 0.42) * s
        x, y = 0.5 * s + rng.normal(0, 0.07 * s, 2)
        if q < 0.50:
            a = rng.integers(8) * 45
            d.arc([x - r, y - r, x + r, y + r], a, a + int(rng.integers(3, 8)) * 45, fill=255, width=t)
        elif q < 0.80:
            a = rng.integers(4) * np.pi / 4
            d.line([x - r * np.cos(a), y - r * np.sin(a), x + r * np.cos(a), y + r * np.sin(a)], fill=255, width=t)
        else:
            a = rng.uniform(0, 6.28)
            for k in range(int(rng.integers(3, 7))):
                u, v = x + r * np.cos(a + k), y + r * np.sin(a + k)
                d.ellipse([u - t, v - t, u + t, v + t], fill=255)
    return np.asarray(im, float) / 255.0


def grime(out, spec, rng):
    """Age as it looks where nobody has a dock to be painted in: rust in the seams and running from them, plates of other ships
    welded over holes, signs, coloured tubes along the decks; the name's strip becomes twelve lit boards."""
    rgb, noise = atlas.rgb, atlas.noise
    rust, deep = rgb(spec.get("rust", "a8562a")), rgb(spec.get("rust2", "43210f"))
    odd = [rgb(t) for t in spec.get("odd", ("3f6f6a", "a8842c", "7a2f2a", "565f86", "6f7a3a"))]
    neon = [rgb(t) for t in spec.get("neon", ("ff5ab8", "4fe8ff", "b8ff4a", "ffa02e", "ff4a3a", "c08aff"))]
    for key, much, quilt in (("plate", 1.0, 120), ("accent", 0.8, 34), ("deck", 0.55, 0), ("truss", 0.8, 0), ("can", 0.7, 0), ("dock", 0.5, 0), ("dark", 0.6, 0), ("hazard", 0.6, 0), ("rad", 0.5, 0)):
        c = out[key]
        for _ in range(quilt):                                    # patches
            w, h = int(rng.integers(2, 13)) * 16, int(rng.integers(1, 8)) * 16
            x, y = int(rng.integers(0, max((c.w - w) // 16, 1))) * 16, int(rng.integers(0, max((c.h - h) // 16, 1))) * 16
            c.rect(x, y, w, h, col=odd[int(rng.integers(len(odd)))] * rng.uniform(0.6, 1.1), dz=2.4, rough=0.7, emis=0.0)
            c.frame(x, y, w, h, 3, mul=0.52, dz=1.6)
            for i in range(8, w - 6, 14):
                c.rect(x + i, y + 5, 3, 3, mul=1.4, dz=1), c.rect(x + i, y + h - 8, 3, 3, mul=1.4, dz=1)
        if key == "plate":                                        # signs, painted by hand
            for _ in range(34):
                s = int(rng.choice([40, 56, 80, 120, 180]))
                x, y = int(rng.integers(c.w - s)), int(rng.integers(c.h - s))
                m = sign(rng, s)[..., None] * rng.uniform(0.6, 0.9)
                q = (slice(y, y + s), slice(x, x + s))
                ink = (odd + [np.array([0.85, 0.82, 0.72])] * 4)[int(rng.integers(len(odd) + 4))]
                c.a[q] = c.a[q] * (1 - m) + ink * m
        n, f = noise(rng, c.h, c.w, 150, 5), noise(rng, c.h, c.w, 9, 3)
        run = np.zeros((c.h, c.w))
        for _ in range(int(c.w * c.h / 9000)):                    # it runs down from seams
            x, y, L, b = int(rng.integers(c.w)), int(rng.integers(c.h)), int(rng.integers(30, 240)), int(rng.integers(2, 13))
            s = run[y:y + L, x:x + b]
            s[:] = np.maximum(s, np.linspace(1, 0, L)[: s.shape[0], None] * rng.uniform(0.35, 1.0))
        run = ndimage.gaussian_filter(run, (4, 1.3))
        m = np.clip(np.clip((n - 0.49) * 7, 0, 1) * (0.25 + 1.1 * f) + 0.8 * run, 0, 1) * much * spec.get("grime", 1.0) * (1 - np.clip(2 * c.e, 0, 1))
        c.a = c.a * (1 - 0.86 * m[..., None]) + (deep + (rust - deep) * np.clip(1.5 * f - 0.2, 0, 1)[..., None]) * 0.86 * m[..., None]
        c.r = c.r * (1 - m) + 0.92 * m
        c.m = c.m * (1 - m) + 0.08 * m
        c.z = c.z + 3.0 * m * (f - 0.5)
    for key, k in (("deck", 60), ("dark", 26)):                   # tubes of coloured light
        c = out[key]
        for _ in range(k):
            w = int(rng.integers(30, 190))
            x, y = int(rng.integers(c.w - w)), int(rng.integers(1, c.h // 24 - 1)) * 24 + 10
            c.rect(x, y, w, 4, col=neon[int(rng.integers(len(neon)))], emis=0.95, metal=0.0, rough=0.3)
    c = atlas.Canvas(1536, 512, (0.045, 0.045, 0.055), 0.4, 0.2)  # the boards
    for i in range(12):
        x, y = (i % 6) * 256, (i // 6) * 256
        col = neon[i % len(neon)]
        c.frame(x + 8, y + 8, 240, 240, 7, col=(neon[(i + 2) % len(neon)] if i % 3 else col) * 0.9, emis=0.85, metal=0.0)
        k = int(rng.choice([1, 2, 2]))
        s = 196 // k
        for a in range(k):
            for b in range(k):
                m = sign(rng, s)
                q = (slice(y + 30 + b * s, y + 30 + b * s + s), slice(x + 30 + a * s, x + 30 + a * s + s))
                c.a[q] = c.a[q] * (1 - m[..., None]) + (0.25 + 0.75 * col) * m[..., None]
                c.e[q] = np.maximum(c.e[q], m)
    out["name"] = c


CLASSES = {f.__name__: f for f in (hundred_hulls, comb_nest, barnacle_wheel, string_town, bone_harbour, screw_town, raft_town, bag_house, burr, cogs, long_street, pipe_house, wicker, breakers)}
LENGTHS = dict(hundred_hulls=KNOT, comb_nest=NEST, barnacle_wheel=SHELLS, string_town=STRINGS, bone_harbour=BONES, screw_town=SCREW, raft_town=RAFT, bag_house=BAGS, burr=BURR,
               cogs=2 * COG, long_street=1000.0, pipe_house=PIPES, wicker=BASKET, breakers=BREAK)
TEXELS = dict({k: v * 3.0 for k, v in LENGTHS.items()}, long_street=6500.0, comb_nest=NEST * 3.4, bag_house=BAGS * 3.0, cogs=2 * COG * 2.6)
PICTURES = dict({k: grime for k in CLASSES}, comb_nest=waspwork, barnacle_wheel=shellwork, bone_harbour=bonework, bag_house=bagwork, pipe_house=pipework)
SHADES = dict(cogs=kits.shade)
