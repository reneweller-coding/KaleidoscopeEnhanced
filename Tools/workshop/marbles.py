#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""A marble run for a scene that bends it: one piece of track with its ball, and a column with a toothed ring round it.

The piece of track lies along X from 0 to PIECE; the origin is the way of the ball's middle, Y points from the rails to
the ball.  The scene lays X along any curve.  At x = 0 stands a gate, a ring of lamps the ball passes through.  Two parts
lie apart in Z, so that the scene knows them: ARMS metres off a strut of length 1 along X, which the scene stretches from
the track to the column; BALLS metres off the ball round the origin.

The column stands on Y, SEGMENT metres high; its flat sides are enamel, blank for the photo.  RINGS metres off in X lies
the toothed ring round Y.  By their own light the materials say what they are: 0.25 enamel, 0.5 a lamp, 1 the ball.
"""
import numpy as np

from bench import arc, move, rect, turn
from fair import prism
from machines import weather
from stuff import metal, paint
from synth import coded, lamp, screen

PIECE, BALL = 8.0, 0.82                                          # a piece's length, the ball's radius
ARMS, BALLS = 20.0, 40.0
SEGMENT, RINGS = 9.0, 40.0
SPINE = -1.38                                                    # the tube under the rails


def track(b):
    """Two rails of brass, a spine under them, four yokes between, a gate; the strut; the ball."""
    brass, steel = metal("c7963f", 0.20, 0.8, grime=0.5), metal("6d7378", 0.32, 0.8, grime=0.6, metal_=0.9)
    dark = paint("15171a", 0.40, 0.6, dirt=0.3)
    x = np.linspace(0, PIECE, 17)
    r = 0.075                                                    # the rails': the ball touches both
    a = np.radians(43.0)
    y, z = -(BALL + r) * np.cos(a), (BALL + r) * np.sin(a)
    for s in (-1, 1):
        b.pipe(np.stack([x, 0 * x + y, 0 * x + s * z], 1), r, brass, 8, caps=False)
    b.pipe(np.stack([x, 0 * x + SPINE, 0 * x], 1), 0.115, steel, 8, caps=False)
    for i in range(4):
        q = 1.0 + 2.0 * i
        t = np.linspace(-np.radians(47), np.radians(47), 7)
        b.pipe(np.stack([0 * t + q, -(BALL + 2.4 * r) * np.cos(t), (BALL + 2.4 * r) * np.sin(t)], 1), 0.050, steel, 6)
        for k in (-1, 1):
            b.tube((q, -(BALL + 2.4 * r), 0), (q + 0.42 * k, SPINE, 0), 0.036, steel, n=5, caps=False)
        with b.at(move(q, SPINE, 0), turn("z", 90)):
            b.lathe([(0.115, -0.12), (0.150, -0.10), (0.150, 0.10), (0.115, 0.12)], brass, 10)
    with b.at(turn("z", -90)):                                   # the gate, open to both sides
        n = 40
        b.lathe([(1.42, -0.13), (1.56, -0.13), (1.60, -0.09), (1.60, 0.09), (1.56, 0.13), (1.42, 0.13), (1.42, -0.13)], dark, n)
        for s in (-1, 1):
            b.lathe([(1.46, s * 0.135), (1.52, s * 0.135)][::s], lamp, n)
        for s in (-1, 1):
            b.lathe([(1.605, s * 0.05 - 0.03), (1.63, s * 0.05), (1.605, s * 0.05 + 0.03)], brass, n)
    with b.at(move(0, 0, ARMS)):
        t = np.linspace(0, 1, 5)
        b.pipe(np.stack([t, 0 * t + SPINE, 0 * t], 1), 0.085, steel, 7, caps=False)
        b.pipe(np.stack([t, SPINE - 1.7 * t ** 1.5, 0 * t], 1), 0.060, steel, 6, caps=False)
    with b.at(move(0, 0, BALLS)):
        b.ball((0, 0, 0), BALL, screen, 36)


def column(b):
    """A segment of the column: twelve sides of enamel between ribs of brass, a cornice with lamps; the toothed ring."""
    enamel = coded(weather(paint("9a9a9a", 0.22, 2.0, 0.03, "3a3632", dirt=0.3), "1a1714", 0.3, lines=0.0), 0.25)
    brass, steel = metal("c1923f", 0.24, 1.2, grime=0.7), metal("5f656a", 0.34, 1.5, grime=0.7, metal_=0.9)
    dark = paint("121417", 0.45, 1.0, dirt=0.4)
    top = SEGMENT / 2
    prism(b, [(2.90, -top), (2.90, top)], 12, dark, 15)
    side = 2.96 * np.cos(np.pi / 12)
    for i in range(12):
        with b.at(turn("y", 30 * i)):
            for y in (-1.95, 1.95):                              # two panels a side
                with b.at(move(0, y, side)):
                    b.plate(rect(1.28, 3.55, 0.08, 1), 0.12, enamel, bevel=0.03, back=False)
        with b.at(turn("y", 30 * i + 15)):
            b.tube((0, -top + 0.4, 3.02), (0, top - 0.4, 3.02), 0.095, brass, n=8, caps=False)
            b.box((0, 0, 3.02), (0.30, 0.34, 0.26), steel)
    for s in (-1, 1):                                            # the cornice where two segments meet
        b.lathe([(2.9, s * (top - 0.62)), (3.12, s * (top - 0.58)), (3.18, s * (top - 0.40)), (3.34, s * (top - 0.32)), (3.38, s * top)][::-s], brass, 36, crease=25.0)
    for i in range(24):
        with b.at(turn("y", 15 * i)):
            b.box((0, 0, 3.0), (0.16, 0.10, 0.12), lamp)
    with b.at(move(RINGS, 0, 0)):                                # the ring: teeth outside, windows between its two rims
        b.lathe([(3.62, -0.20), (3.86, -0.24), (3.86, 0.24), (3.62, 0.20), (3.62, -0.20)], brass, 54)
        b.lathe([(4.34, -0.24), (4.62, -0.20), (4.62, 0.20), (4.34, 0.24), (4.34, -0.24)], brass, 54)
        for i in range(36):
            with b.at(turn("y", 10 * i)):
                b.box((0, 0, 4.10), (0.10, 0.22, 0.52), steel)
                b.box((0, 0, 4.72), (0.34, 0.30, 0.26), brass)
            if i % 2 == 0:
                with b.at(turn("y", 10 * i + 5)):
                    for s in (-1, 1):
                        b.box((0, s * 0.225, 4.48), (0.17, 0.04, 0.09), lamp)
                    b.box((0, 0, 3.61), (0.20, 0.12, 0.04), lamp)


THINGS = {"RunTrack": (track, 1536), "RunColumn": (column, 2048)}
