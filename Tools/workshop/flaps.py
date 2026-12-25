#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""A panel of a split-flap board: four by three modules, each with its housing, its stack of cards and one card that a
scene turns.

A module is a metre wide and 1.3 m high; its middle is its hinge.  +Z looks out of the board, Y is up.  The cards are
blank: a scene prints the photo on them.  A card that turns lies in its upper place, but LEAF metres before the board, so
that the scene knows it; it is a plate with a front and a back.
"""
import numpy as np

from bench import move, rect, turn
from machines import weather
from stuff import metal, paint

W, H = 1.0, 1.3                                                  # a module
COLS, ROWS = 4, 3                                                # of them in a panel
CARD = (0.90, 0.578)                                             # a card: half of what one reads
GAP = 0.011                                                      # between the hinge and a card's edge
LEAF = 10.0                                                      # the turning cards lie so far before the board


def leaf(up=1, w=CARD[0], h=CARD[1], n=2):
    """A card's outline: its lower corners are cut out for the hinge, its upper ones round."""
    x, r, c = w / 2, 0.035, 0.045
    a = np.linspace(0, np.pi / 2, n + 1)
    top = np.concatenate([np.stack([x - r + r * np.cos(a), h - r + r * np.sin(a)], 1), np.stack([-x + r - r * np.sin(a), h - r + r * np.cos(a)], 1)])
    p = np.concatenate([[(-x + c, 0.0), (x - c, 0.0), (x - c, 0.085), (x, 0.085)], top, [(-x, 0.085), (-x + c, 0.085)]])
    p[:, 1] += GAP
    return p if up > 0 else p * (1, -1)


def card(p):
    """The blank card: the scene prints on it; its emission says that it is one."""
    n = len(p.q)
    return dict(col=np.full((n, 3), 0.62, np.float32), rough=np.full(n, 0.42), emis=np.ones(n))


def module(b, steel, dark, brass, edge, lamp):
    """One module round its hinge."""
    b.plate(rect(W - 0.006, H - 0.006, 0.02, 2), 0.07, steel, (rect(0.940, 1.220, 0.04, 3),), 0.005, back=False)
    for x in (-1, 1):                                            # the cheeks, the floor and the ceiling of its box
        b.box((x * 0.482, 0, -0.17), (0.02, 1.23, 0.30), dark)
        b.box((0, x * 0.622, -0.17), (0.945, 0.02, 0.30), dark, 0.0, "x")
        with b.at(move(x * 0.458, 0, 0.0), turn("z", 90)):       # the hinge
            b.lathe([(0.030, -0.022), (0.030, 0.022)][::1], brass, 8)
        for y in (-1, 1):
            with b.at(move(x * 0.480, y * 0.626, 0.035), turn("x", 90)):
                b.lathe([(0.013, 0.006), (0.0, 0.007)], brass, 6)
    b.box((0, 0, -0.33), (0.96, 1.24, 0.02), dark)
    with b.at(move(0, 0, -0.17), turn("z", 90)):                 # the drum that carries the cards
        b.lathe([(0.125, -0.42), (0.125, 0.42)], edge, 10)
    for i in range(-2, 3):                                       # cards on the drum, seen from their edges
        a = np.radians(26.0 * i)
        with b.at(move(0, 0, -0.17), turn("x", np.degrees(a))):
            b.box((0, 0, 0.155), (0.80, 0.006, 0.07), edge, 0.0, "x")
    for k, z in ((0, -0.022), (1, -0.036)):                      # the cards that lie under the uppermost
        with b.at(move(0, -0.006 * k, z)):
            b.plate(leaf(-1), 0.007, edge, back=False)
    b.plate(leaf(1), 0.006, card, back=False)                    # the next picture's upper half
    b.plate(leaf(-1), 0.006, card, back=False)                   # the present one's lower half
    with b.at(move(0, 0, LEAF)):
        b.plate(leaf(1), 0.007, card)
    b.box((0.33, -0.630, 0.036), (0.10, 0.018, 0.008), lamp, 0.0, "x")


def lamp(p):
    """A small white lamp; the scene gives it its colour."""
    n = len(p.q)
    return dict(col=np.full((n, 3), 0.9, np.float32), rough=np.full(n, 0.3), emis=np.full(n, 0.5))


def tube_light(p):
    """The long lamp between two panels."""
    n = len(p.q)
    return dict(col=np.full((n, 3), 0.9, np.float32), rough=np.full(n, 0.3), emis=np.full(n, 0.5))


def panel(b):
    """Four by three modules in a frame of steel, a long lamp in the frame's groove."""
    steel = weather(paint("24282c", 0.36, 0.5, 0.10, "8d9296", dirt=0.4), "0c0b0a", 0.35, lines=0.0)
    dark, edge = paint("0b0c0e", 0.6, 0.5), paint("3c3a36", 0.6, 0.3, dirt=0.8)
    brass, rib = metal("b58a46", 0.28, 0.2, grime=0.7), metal("6f757b", 0.34, 0.8, grime=0.6, metal_=0.9)
    for j in range(ROWS):
        for i in range(COLS):
            with b.at(move((i - (COLS - 1) / 2) * W, (j - (ROWS - 1) / 2) * H, 0)):
                module(b, steel, dark, brass, edge, lamp)
                if i == 0:                                       # the frame on the panel's left side
                    b.box((-0.5, 0, 0.055), (0.085, H, 0.13), rib)
                    b.box((-0.5, 0, 0.123), (0.022, H - 0.10, 0.010), tube_light)
                if j == 0:                                       # and under it
                    b.box((0, -0.65, 0.045), (W, 0.050, 0.10), rib, 0.0, "x")


THINGS = {"FlapPanel": (panel, 2048)}
