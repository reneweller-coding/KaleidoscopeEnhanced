#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""One link of a kaleidocycle: a tetrahedron of brass frames and glass, hinged at two opposite edges.

The one hinge lies on Y through the origin, the other on Z at x = LINK; both reach from -REACH to +REACH.  A ring of
eight, twelve or more of them, hinge on hinge, turns inside out without end, and no link ever cuts another as long as
REACH <= 0.9 * LINK.  The glass is blank: a scene lights the photo in it; by its own light the material says what it is:
0.5 a lamp, 1 glass.
"""
import numpy as np

from bench import move, ring, turn, unit
from stuff import metal, paint
from synth import lamp, screen

LINK, REACH = 4.0, 3.6


def inset(t, by):
    """A triangle whose sides are moved inwards."""
    t = np.asarray(t, float)
    e = np.roll(t, -1, 0) - t
    n = unit(np.stack([-e[:, 1], e[:, 0]], 1))                   # inwards, for a triangle that runs anticlockwise
    out = []
    for i in range(3):
        a, b = n[i - 1], n[i]                                    # the two sides that meet in this corner
        out.append(t[i] + np.linalg.solve(np.stack([a, b]), [by, by]))
    return np.array(out)


def clip(t, r):
    """A triangle with its corners cut off."""
    out = []
    for i in range(3):
        for k in (i - 1, (i + 1) % 3):
            out.append(t[i] + unit(t[k] - t[i]) * r)
    return np.array(out)


def face(b, brass, steel, dark):
    """One face, its hinge along X through the origin, its tip up Y, Z outwards."""
    high = np.hypot(LINK, REACH)
    t = np.array([(-REACH, 0.0), (REACH, 0.0), (0.0, high)])
    with b.at(move(0, 0, -0.10)):
        b.plate(clip(inset(t, 0.05), 0.10), 0.20, steel, (clip(inset(t, 0.40), 0.10),), 0.025, back=False)
    with b.at(move(0, 0, -0.06)):
        b.plate(clip(inset(t, 0.33), 0.10), 0.16, brass, (clip(inset(t, 0.46), 0.10),), 0.02, back=False)
    with b.at(move(0, 0, -0.17)):
        b.plate(clip(inset(t, 0.38), 0.10), 0.04, screen, back=False)
    # tracery: the triangle of the sides' middles, a ring in it, three short bars to it
    q = inset(t, 0.44)
    m = np.array([(q[i] + q[(i + 1) % 3]) / 2 for i in range(3)])
    c = q.mean(0)
    for i in range(3):
        a, e = m[i], m[(i + 1) % 3]
        b.tube((a[0], a[1], -0.10), (e[0], e[1], -0.10), 0.045, brass, n=6, caps=False)
        a = q[i]
        e = c + unit(a - c) * 0.62
        b.tube((a[0], a[1], -0.10), (e[0], e[1], -0.10), 0.030, brass, n=5, caps=False)
    with b.at(move(c[0], c[1], -0.15), turn("x", 90)):
        b.lathe([(0.66, 0.0), (0.66, 0.08), (0.62, 0.11), (0.56, 0.08), (0.56, 0.0)], brass, 28)
    for i in range(3):                                           # a lamp in every corner, studs along the sides
        a = t[i] + unit(c - t[i]) * 0.62
        with b.at(move(a[0], a[1], -0.01), turn("x", 90)):
            b.lathe([(0.115, 0.0), (0.105, 0.045), (0.07, 0.045)], brass, 12)
            b.lathe([(0.075, 0.03), (0.05, 0.06), (0.0, 0.065)], lamp, 10)
        a, e = inset(t, 0.20)[i], inset(t, 0.20)[(i + 1) % 3]
        for k in range(1, 6):
            p = a + (e - a) * k / 6
            with b.at(move(p[0], p[1], 0.0), turn("x", 90)):
                b.lathe([(0.040, 0.0), (0.030, 0.022), (0.0, 0.026)], brass, 6)


def link(b):
    """Four faces, two hinges, four edges."""
    brass, steel = metal("c79a46", 0.20, 0.5, grime=0.6), metal("3b4046", 0.30, 0.8, grime=0.5, metal_=0.9)
    dark = paint("121417", 0.42, 0.6, dirt=0.4)
    o, y, z = np.zeros(3), np.array([0, 1.0, 0]), np.array([0, 0, 1.0])
    far = np.array([LINK, 0, 0.0])
    for foot, along, across, s0 in ((o, y, z, 1.0), (far, z, y, -1.0)):
        for s in (-1, 1):
            up = unit(s0 * np.array([LINK, 0, 0]) + s * REACH * across)   # from the hinge to the tip
            out = unit(-s0 * REACH * np.array([1.0, 0, 0]) + s * LINK * across)  # away from the middle of the link
            m = np.eye(4)
            m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = np.cross(up, out), up, out, foot
            with b.at(m):
                face(b, brass, steel, dark)
    for foot, ax in ((o, "y"), (far, "z")):                      # the hinges: barrels, a pin through them
        with b.at(move(*foot)) if ax == "y" else b.at(move(*foot), turn("x", 90)):
            for i in range(6):
                q = -REACH + 0.10 + i * (2 * REACH - 0.2) / 6
                b.lathe([(0.05, q + 0.02), (0.13, q + 0.03), (0.14, q + 0.05), (0.14, q + 1.05), (0.13, q + 1.07), (0.05, q + 1.08)], brass if i % 2 else dark, 12)
            for s in (-1, 1):
                b.ball((0, s * (REACH + 0.02), 0), 0.17, brass, 10)
    for s in (-1, 1):                                            # the slanting edges
        for k in (-1, 1):
            b.tube((0, s * REACH, 0), (LINK, 0, k * REACH), 0.065, brass, n=7, caps=False)


THINGS = {"FoldLink": (link, 1536)}
