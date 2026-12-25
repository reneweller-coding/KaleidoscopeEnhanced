#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Small fish by the dozen, with plankton, and a humpback whale light enough to be drawn with them.

Fish: SCHOOL of them in one file, each a metre long round the origin of its own cell, CELL metres from the next, ROW in
a row along X, the rows along Y; they swim towards -Z, their backs are +Y.  The scene gives each its place and bends its
body.  Their colours are the scene's: every one is the same few hundred triangles.  Plankton lies DRIFT metres off in Z:
sheets of eight corners a few millimetres wide whose corners' normals say where they belong; the scene opens them.
"""
import numpy as np

import wild
from bench import move, unit
from fair import PLAIN
from stuff import metal

SCHOOL, ROW, CELL = 64, 8, 2.0
DRIFT, MOTES = 10.0, 48


def fish(b, mat):
    """A slim fish of the open sea, a metre long: a spindle, a forked tail, two fins above and below, one at each side."""
    t = np.array([0.0, 0.03, 0.09, 0.18, 0.30, 0.44, 0.58, 0.72, 0.82, 0.88])
    hu = np.array([0.004, 0.030, 0.056, 0.084, 0.103, 0.106, 0.090, 0.058, 0.032, 0.022])
    hd = np.array([0.004, 0.028, 0.058, 0.092, 0.116, 0.118, 0.096, 0.058, 0.031, 0.021])
    wd = np.array([0.003, 0.020, 0.037, 0.052, 0.061, 0.060, 0.050, 0.031, 0.017, 0.010])
    a = np.linspace(-np.pi, np.pi, 9)
    s, c = np.sin(a), np.cos(a)
    G = np.stack([np.stack([w * np.sign(s) * np.abs(s) ** 0.85, np.where(c > 0, u, d) * c, 0 * s + z - 0.5], 1) for w, u, d, z in zip(wd, hu, hd, t)])
    b.grid(G, mat, flip=True)

    def fin(P, side):
        """A sheet with two sides."""
        P = np.asarray(P, float)
        n = unit(np.asarray(side, float))
        for k in range(1, len(P) - 1):
            q = np.stack([P[0], P[k], P[k + 1]])
            for f in (1, -1):
                r = q if f * (np.cross(q[1] - q[0], q[2] - q[0]) @ n) > 0 else q[::-1]
                b.add(r[None], np.broadcast_to(f * n, (1, 3, 3)), r[None, :, 1:], mat, shift=False)
    for k in (1, -1):                                            # the tail's two lobes
        fin([(0, 0, 0.345), (0, k * 0.021, 0.365), (0, k * 0.075, 0.435), (0, k * 0.150, 0.520), (0, k * 0.050, 0.440)], (1, 0, 0))
    fin([(0, 0.098, -0.10), (0, 0.158, -0.02), (0, 0.112, 0.045), (0, 0.088, 0.08)], (1, 0, 0))
    fin([(0, -0.090, 0.10), (0, -0.142, 0.155), (0, -0.085, 0.215), (0, -0.056, 0.22)], (1, 0, 0))
    for k in (-1, 1):
        fin([(k * 0.050, -0.030, -0.23), (k * 0.100, -0.055, -0.12), (k * 0.085, -0.075, -0.09), (k * 0.052, -0.050, -0.17)], (k * 0.8, 0.5, 0.2))


def school(b):
    """The fish, and the plankton."""
    skin = metal("b8c0c6", 0.3)
    for i in range(SCHOOL):
        with b.at(move(CELL * (i % ROW), CELL * (i // ROW), 0)):
            fish(b, skin)
    a = np.arange(9) * 2 * np.pi / 8
    d = np.stack([np.cos(a), np.sin(a), 0 * a], 1)
    for i in range(MOTES):
        c = np.array([CELL * (i % ROW), CELL * (i // ROW), DRIFT])
        P = np.stack([np.broadcast_to(c, (8, 3)), c + d[:-1] * 2e-3, c + d[1:] * 2e-3], 1)
        N = np.stack([np.broadcast_to((0.0, 0.0, 1.0), (8, 3)), d[:-1], d[1:]], 1)
        b.add(P, N, P[..., :2] - c[:2], PLAIN, shift=False)


class Light:
    """A body that takes every grid with fewer points, its normals from the fine one."""

    def __init__(self, b, most=(76, 60)):
        self.b, self.most = b, most

    def __getattr__(self, name):
        return getattr(self.b, name)

    def grid(self, G, mat, N=None, flip=False, **k):
        G = np.asarray(G, float)
        if N is None:
            du, dv = np.gradient(G, axis=1), np.gradient(G, axis=0)
            if np.abs(G[:, 0] - G[:, -1]).max() < 1e-7:
                du[:, 0] = du[:, -1] = 0.5 * (G[:, 1] - G[:, -2])
            N = np.cross(du, dv)
            for i in (0, len(N) - 1):                            # a row drawn together to a point
                if np.linalg.norm(N[i], axis=-1).max() < 1e-9:
                    N[i] = N[1 if i == 0 else i - 1].mean(0)
            N = unit(N)
        big = len(G) > 150
        i = np.unique(np.linspace(0, G.shape[0] - 1, min(G.shape[0], self.most[0] if big else 20)).round().astype(int))
        j = np.unique(np.linspace(0, G.shape[1] - 1, min(G.shape[1], self.most[1] + 1 if big else 13)).round().astype(int))
        self.b.grid(G[i][:, j], mat, N[i][:, j], flip=flip, **k)

    def ball(self, c, r, mat, n=40):
        self.b.ball(c, r, mat, max(6, n // 2))


def humpback(b):
    """The humpback of the other scenes with a tenth of its triangles."""
    wild.whale(Light(b))


THINGS = {"SilverSchool": (school, 512), "HumpbackLight": (humpback, 3072)}
