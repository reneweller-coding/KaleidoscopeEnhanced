#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""A rack of a modular synthesiser, as large as a house, and the cables that hang between its jacks.

The rack is 24 m wide and 8 m high; its middle is the origin, +Z looks out of it, Y is up.  Eight modules of an invented
make, without a word or a sign on them.  What the scene must know it reads from the material's own light: 0.25 a
faceplate (it prints the photo on it), 0.5 a lamp, 1 a screen.  The knobs lie KNOBS metres before the rack, so that the
scene knows them and turns each round its own axis; their middles and those of the jacks are the lists KNOB and JACK,
which `python synth.py` prints as constants for the shader.

A cable lies along X: from 0 to LONG it is the cable, what lies beyond both ends belongs to a plug.  Eight of them lie
side by side, a metre apart in Y; the scene bends each from one jack to another.
"""
import numpy as np

from bench import move, rect, ring, turn, unit
from machines import weather
from stuff import metal, paint

W, H = 24.0, 8.0
KNOBS = 30.0
WIDTHS = (2.4, 4.2, 3.0, 2.4, 3.6, 2.4, 3.6, 2.4)                # of the eight modules
LONG, PLUG, THICK = 10.0, 1.15, 0.13                             # a cable, its plugs, its radius
KNOB, JACK = [], []                                              # (x, y, radius), (x, y)


def coded(mat, code):
    """A material that says by its own light what it is."""
    def made(p):
        m = mat(p)
        m["emis"] = np.full(len(p.q), code)
        return m
    return made


def lamp(p):
    """A small white lamp; the scene gives it its colour."""
    n = len(p.q)
    return dict(col=np.full((n, 3), 0.9, np.float32), rough=np.full(n, 0.3), emis=np.full(n, 0.5))


def screen(p):
    """The glass of a screen; the scene paints on it."""
    n = len(p.q)
    return dict(col=np.full((n, 3), 0.8, np.float32), rough=np.full(n, 0.12), emis=np.ones(n))


class Kit:
    """The parts of every module, in one set of materials."""

    def __init__(self, b):
        self.b = b
        self.face = coded(weather(paint("8b9096", 0.36, 2.0, 0.05, "c4c8cc", dirt=0.3), "1a1816", 0.25, lines=0.0), 0.25)
        self.dark, self.black = paint("0c0d0f", 0.5, 1.0), paint("17181b", 0.42, 0.6, dirt=0.3)
        self.steel, self.brass = metal("9aa0a6", 0.26, 0.6, grime=0.5), metal("c39a52", 0.24, 0.5, grime=0.6)

    def knob(self, x, y, r, ticks=0):
        """A knob with a skirt, a fluted body, a cap of metal and a pointer of light; a ring of lamps round it."""
        b, n = self.b, 20 if r > 0.45 else 13
        KNOB.append((x, y, r))
        a = np.arange(4 * n) * 2 * np.pi / (4 * n)
        flute = np.where((np.arange(4 * n) % 4) < 2, 0.80, 0.725) * r
        with b.at(move(x, y, 0.06)), b.at(turn("x", 90)):        # the washer stays on the rack
            b.lathe([(r * 1.10, 0.0), (r * 1.08, 0.035), (r * 0.9, 0.035)], self.steel, 20)
        with b.at(move(x, y, KNOBS + 0.09)):
            with b.at(turn("x", 90)):
                b.lathe([(r, 0.0), (r, 0.10 * r), (r * 0.84, 0.26 * r)], self.black, 26 if r > 0.45 else 18)
                b.lathe([(r * 0.70, 1.02 * r), (r * 0.62, 1.10 * r), (0.0, 1.10 * r)], self.steel, 22 if r > 0.45 else 16)
            with b.at(move(0, 0, 0.62 * r)):
                b.plate(np.stack([flute * np.cos(a), flute * np.sin(a)], 1), 0.84 * r, self.black, bevel=0.0, back=False, crease=60.0)
            b.box((0, 0.60 * r, 1.10 * r), (0.09 * r, 0.42 * r, 0.05 * r), lamp)
            b.box((0, 0.92 * r, 0.20 * r), (0.09 * r, 0.16 * r, 0.10 * r), lamp)
        for i in range(ticks):
            t = np.radians(-140 + 280 * i / (ticks - 1))
            with b.at(move(x + 1.26 * r * np.sin(t), y + 1.26 * r * np.cos(t), 0.07), turn("z", -np.degrees(t))):
                b.box((0, 0, 0), (0.05, 0.11, 0.05), lamp)

    def jack(self, x, y, plug=True):
        """A socket: a nut, a ring of light and a dark hole."""
        b = self.b
        if plug:
            JACK.append((x, y))
        with b.at(move(x, y, 0.06)), b.at(turn("x", 90)):
            b.lathe([(0.34, 0.0), (0.34, 0.09), (0.30, 0.13), (0.27, 0.13)], self.steel, 6)
            b.lathe([(0.265, 0.02), (0.265, 0.155), (0.235, 0.165), (0.225, 0.155)], lamp, 14)
            b.lathe([(0.225, 0.155), (0.165, 0.012), (0.0, 0.012)], self.dark, 14)

    def plate(self, w):
        """A faceplate with its four screws."""
        b = self.b
        b.plate(rect(w - 0.05, H - 0.72, 0.05, 2), 0.12, self.face, bevel=0.02, back=False)
        for x in (-1, 1):
            for y in (-1, 1):
                with b.at(move(x * (0.5 * w - 0.22), y * (0.5 * H - 0.56), 0.06), turn("x", 90)):
                    b.lathe([(0.10, 0.0), (0.09, 0.05), (0.0, 0.05)], self.steel, 10)
        b.box((0, 0.5 * H - 0.56, 0.07), (0.5 * w - 0.4, 0.05, 0.03), lamp, 0.0, "x")

    # -- the modules, each round its own middle; x0 is where that lies on the rack
    def oscillator(self, x0):
        self.knob(x0, 1.85, 0.66, 15)
        for x, y in ((-0.60, 0.35), (0.60, 0.35), (0.0, -0.55)):
            self.knob(x0 + x, y, 0.30)
        for x in (-0.55, 0.55):
            self.jack(x0 + x, -1.65)
            self.jack(x0 + x, -2.70, x > 0)

    def filter(self, x0):
        self.knob(x0, 1.95, 0.56, 13)
        self.knob(x0, 0.10, 0.56, 13)
        for x in (-0.55, 0.55):
            self.jack(x0 + x, -1.60, x < 0)
            self.jack(x0 + x, -2.65)

    def scope(self, x0):
        b = self.b
        with b.at(move(x0, 1.35, 0.10)):
            b.plate(rect(3.70, 3.10, 0.22, 4), 0.20, self.black, (rect(3.30, 2.70, 0.16, 4),), 0.03, back=False)
            b.plate(rect(3.34, 2.74, 0.16, 4), 0.02, screen, back=False)
        for x in (-1.2, 0.0, 1.2):
            self.knob(x0 + x, -1.05, 0.32)
            self.jack(x0 + x, -2.45)

    def sequencer(self, x0):
        b = self.b
        for j in range(4):
            for i in range(4):
                with b.at(move(x0 - 1.05 + 0.7 * i, 2.55 - 0.85 * j, 0.10)):
                    b.plate(rect(0.56, 0.56, 0.08, 2), 0.14, self.black, bevel=0.02, back=False)
                    b.plate(rect(0.42, 0.42, 0.06, 2), 0.20, lamp, bevel=0.02, back=False)
        for x in (-0.7, 0.7):
            self.knob(x0 + x, -1.15, 0.33)
        for x in (-0.9, 0.0, 0.9):
            self.jack(x0 + x, -2.60, x != 0.0)

    def mixer(self, x0):
        b = self.b
        for i in range(4):
            x = x0 - 1.26 + 0.84 * i
            b.box((x, 1.35, 0.055), (0.12, 3.3, 0.03), self.dark)
            y = 1.35 + (0.9, -0.4, 0.3, 1.15)[i]
            b.box((x, y, 0.20), (0.44, 0.30, 0.26), self.black, 0.03)
            b.box((x, y, 0.335), (0.44, 0.045, 0.03), lamp, 0.0, "x")
            for k in range(14):                                  # the meter beside it
                b.box((x + 0.35, -0.08 + 0.22 * k, 0.07), (0.13, 0.15, 0.04), lamp)
            self.knob(x, -1.05, 0.27)
            self.jack(x, -2.50, i in (0, 2, 3))

    def bay(self, x0):
        for j in range(5):
            for i in range(4):
                self.jack(x0 - 1.26 + 0.84 * i, 2.45 - 1.22 * j, (i + 2 * j) % 5 == 0)


def rack(b):
    """Eight modules between two rails."""
    k = Kit(b)
    rail = weather(metal("7b8187", 0.34, 2.0, grime=0.7, metal_=0.9), "15130f", 0.4, lines=0.0)
    x = -0.5 * W
    for w, name in zip(WIDTHS, ("oscillator", "scope", "sequencer", "filter", "mixer", "oscillator", "bay", "filter")):
        with b.at(move(x + 0.5 * w, 0, 0)):
            k.plate(w)
        getattr(k, name)(x + 0.5 * w)
        x += w
    for s in (-1, 1):                                            # the rails: a groove with a long lamp, bolts
        b.box((0, s * 3.83, 0.02), (W, 0.30, 0.34), rail, 0.04, "x")
        b.box((0, s * 3.83, 0.20), (W, 0.07, 0.03), lamp, 0.0, "x")
        for i in range(12):
            with b.at(move(-11.0 + 2 * i, s * 3.93, 0.19), turn("x", 90)):
                b.lathe([(0.06, 0.0), (0.05, 0.04), (0.0, 0.04)], k.brass, 6)
    b.box((0, 0, -0.55), (W, H, 0.10), k.dark, 0.0, "x")
    b.box((0, -3.98, -0.28), (W, 0.05, 0.6), k.dark, 0.0, "x")
    b.box((0, 3.98, -0.28), (W, 0.05, 0.6), k.dark, 0.0, "x")


def cables(b):
    """Eight cables with their plugs."""
    skin, steel = paint("c8c8c8", 0.38, 0.6, dirt=0.2), metal("b9bec4", 0.22, 0.4, grime=0.4)
    grip, gold = paint("202226", 0.45, 0.5, dirt=0.3), metal("d0a558", 0.22, 0.4, grime=0.4)
    n = 34
    for k in range(8):
        with b.at(move(0, k, 0)):
            x = np.linspace(0, LONG, n + 1)
            b.sweep(np.stack([x, 0 * x, 0 * x], 1), ring(7, THICK), skin, up=(0, 0, 1), caps=False, crease=90.0)
            for s in (0, 1):
                with b.at(move(s * LONG, 0, 0), turn("z", -90 if s else 90)):
                    b.lathe([(THICK, -0.55), (0.19, -0.35), (0.21, 0.0), (0.24, 0.04), (0.24, 0.72), (0.21, 0.78)], grip, 10)
                    b.lathe([(0.245, 0.10), (0.262, 0.12), (0.262, 0.20), (0.245, 0.22)], gold, 10)
                    b.lathe([(0.21, 0.78), (0.145, 0.80), (0.145, PLUG), (0.0, PLUG)], steel, 10)


THINGS = {"SynthRack": (rack, 3072), "SynthCables": (cables, 1024)}

if __name__ == "__main__":
    from bench import Body
    rack(Body(1))
    print("const int KNOBS = %d;\nconst vec2 KNOB[KNOBS] = vec2[](\n%s );" % (len(KNOB), ",\n".join("    vec2( %.2f, %.2f )" % v[:2] for v in KNOB)))
    print("const int JACKS = %d;\nconst vec2 JACK[JACKS] = vec2[](\n%s );" % (len(JACK), ",\n".join("    vec2( %.2f, %.2f )" % v for v in JACK)))
