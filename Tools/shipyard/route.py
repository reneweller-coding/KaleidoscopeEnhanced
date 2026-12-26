#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""The long route: a civil freighter that carries her cargo in great drums round a bare spine, and what she meets on one
voyage -- the berth she leaves, the tugs that pull her out, the passage round her crew ring, the station that turns end
over end, and the hold that swallows her drums.

None of these files is scaled by its own box: every class fixes its scale (Craft.frame), and the scenes know the
places by heart.  A file coordinate times the class's length is metres (x mirrored, core.Craft.write):

    drum_hauler, bare_hauler   nose +Z.  Eight bays (BAYS, PITCH) of six drums, their axes at DRUM_R, so a vertex belongs
                               to a drum when it lies within 31 m of such an axis and 38 m of its bay's middle; the six
                               large vanes are all there is beyond 81 m behind z = -463.  A scene moves both by that alone.
    berth_wall                 the wall's face at z = 0, the ship on -Z; what moves lies ASIDE metres off for each piece.
    harbour_tug                nose +Z; the tow line, 100 m of it from z = 0, lies ASIDE metres off.
    ring_passage               in metres round the ring's axis, 40 degrees of it: nine make the ring.
    tumbler                    the beam along X, it turns about Z; its docks (|z| > 105 within 150 m) stand still.
    cargo_mouth                the wall's face at z = 0, open to -Z; two cranes and 48 sleds lie aside.
"""
import numpy as np

from core import move, turn, size, ngon
import atlas
import interiors
import kits
import parts
import rooms
import ships
from below import grate
from parts import around, frame, spine, crew_ring, number, hold, vanes, vane, bell, radiators, aerials

SHIP = 1600.0                                                # metres that make one unit of the ship's files
BAYS, PITCH, BAY0 = 8, 88.0, -286.0                          # the cargo: bays, their spacing, the middle of the first
DRUM_R, DRUM, DRUM_L = 84.0, 29.5, 72.0
ASIDE = 1000.0


def hexagon(r, k=0.0):
    return ngon(6, r, 30.0 + k)


# ---- the ship ----------------------------------------------------------------------------------------------------------
def can_drum(c, k):
    """One cargo drum along Z round the origin: a ribbed shell, end frames, its number and a lamp outward (+X)."""
    r, h = DRUM, DRUM_L / 2
    c.lathe([(-h, 0.90 * r), (-h + 3, 0.97 * r), (h - 3, 0.97 * r), (h, 0.90 * r)], 24, "plate")
    for z in (-26, -13, 0, 13, 26):
        c.lathe([(z - 1.1, 0.97 * r), (z - 0.8, r), (z + 0.8, r), (z + 1.1, 0.97 * r)], 24, "truss")
    for s in (-1, 1):
        p = [(s * h, 0.90 * r), (s * h, 0.62 * r), (s * (h - 3), 0.56 * r), (s * (h - 3), 1e-3)]
        c.lathe(p if s > 0 else p[::-1], 24, ["dark", "accent", "dark"] if s > 0 else ["dark", "accent", "dark"])
        a = np.radians(np.arange(6) * 60.0)
        c.struts(np.c_[0.2 * r * np.cos(a), 0.2 * r * np.sin(a), 0 * a + s * (h - 1)], np.c_[0.88 * r * np.cos(a), 0.88 * r * np.sin(a), 0 * a + s * (h - 0.5)], 0.9)
    with c.at(move(1.01 * r, 0, 0)):
        c.box((0, 0, 6.5), (0.8, 10, 11), "dark"), number(c, (0.5, 0, 6.5), (0, 0, -1), (0, 1, 0), 9, k + 1)
        c.lamp((0.5, 0, -20), 2.2, "amber")


def bow_drum(c):
    """The freighter's bow: ops decks in a drum, the probe that mates with a berth.  Its shoulder lies at z = 0, the
    probe's lip at 118."""
    c.lathe([(0, 46), (6, 55), (74, 55), (90, 40)], 48, ["dark", "deck", "plate"])
    c.lathe([(0, 1e-3), (0, 46)], 48, "dark")
    for z in (10, 40, 70):
        c.lathe([(z - 2, 55), (z - 1.4, 57), (z + 1.4, 57), (z + 2, 55)], 48, ["truss", "accent" if z == 40 else "truss", "truss"])
    c.lathe([(90, 40), (90, 30), (96, 28), (99, 20), (110, 20), (110, 24), (118, 24), (118, 14), (112, 12), (112, 1e-3)], 40,
            ["dark", "hazard", "dark", "pipe", "truss", "accent", "truss", "dark", "dark"])
    for a in around(8, 22.5):
        t = np.radians(a)
        c.lamp((33 * np.cos(t), 33 * np.sin(t), 92), 2.6, "white")
        c.struts([(36 * np.cos(t), 36 * np.sin(t), 90)], [(21 * np.cos(t), 21 * np.sin(t), 109)], 1.1)
    for a in around(4, 45):                                   # sponsons with the lights that show which side is which
        with c.at(turn("z", a)):
            c.box((60, 0, 42), (12, 22, 46), {"x": "plate", "y": "deck", "": "dark"}, bevel=2.0)
            c.greeble((66, -9, 22), (0, 18, 0), (0, 0, 40), 26, 3.0)
            c.lamp((67, 0, 62), 2.4, "red" if 90 < a < 270 else "green")
    aerials(c, [(0, 57, 30), (0, 57, 58), (-14, -55, 50)], 26)


def hauler(c, laden):
    """The ship: bow drum, crew ring, service decks, eight bays of cargo, the vanes and the drive."""
    g = c.rng
    c.frame = (np.zeros(3), SHIP)
    with c.at(move(z=612)):
        bow_drum(c)
    spine(c, -462, 616, 48, collars=0, pipes=6)
    crew_ring(c, 520, 130, 62, 32, spokes=5, hub=0.30, trunk=0.12, blocks=26, start=90)
    vanes(c, 442, around(3, 30), 46, 84, 38, 20, -14, cells=2)
    with c.at(move(z=418)):                                   # service decks between the ring and the cargo
        c.lathe([(-30, 60), (-26, 66), (20, 66), (28, 56)], 6, ["dark", "deck", "plate"], arc=(30, 390))
        c.lathe([(-30, 1e-3), (-30, 60)], 6, "dark", arc=(30, 390)), c.lathe([(28, 56), (28, 1e-3)], 6, "dark", arc=(30, 390))
        for a in around(6, 60):
            with c.at(turn("z", a)):
                c.greeble((57.5, -28, -24), (0, 56, 0), (0, 0, 42), 60, 5.0, pipes=3)
    z0, z1 = BAY0 - PITCH / 2, BAY0 + (BAYS - 0.5) * PITCH
    for i in range(BAYS + 1):                                 # the cargo's bulkheads: open hexagons on six arms
        z = z0 + i * PITCH
        with c.at(move(z=z)):
            p = hexagon(118)
            q = np.c_[p, 0 * p[:, 0]]
            for s in (-2.6, 2.6):
                c.struts(q + (0, 0, s), np.roll(q, -1, 0) + (0, 0, s), 1.5)
                c.struts(q * (0.87, 0.87, 1) + (0, 0, s), np.roll(q, -1, 0) * (0.87, 0.87, 1) + (0, 0, s), 1.0)
            m = [q + (np.roll(q, -1, 0) - q) * f for f in np.linspace(0, 1, 7)]
            for j in range(6):
                u, v = m[j] * (1, 1, 0), m[j + 1] * (0.87, 0.87, 0)
                c.struts(u, v, 0.8) if j % 2 == 0 else c.struts(m[j] * (0.87, 0.87, 0), m[j + 1] * (1, 1, 0), 0.8)
            for a in around(6, 30):
                with c.at(turn("z", a)):
                    c.box((71, 0, 0), (92, 5, 5), {"y": "dark", "": "truss"}), c.box((116, 0, 0), (8, 12, 9), "accent", bevel=1.2)
                    c.lamp((121, 0, 0), 2.8, "red" if i % 2 else "white")
            c.lathe([(-4, 30), (-4, 37), (4, 37), (4, 30)], 24, ["dark", "plate", "dark"])
    for a in around(6, 30):                                   # stringers from bulkhead to bulkhead, a catwalk on two
        with c.at(turn("z", a)):
            c.truss((112, 0, z0), (112, 0, z1), 7, bays=BAYS * 8, r=0.55)
            c.tube((104, 0, z0), (104, 0, z1), 1.4, "pipe", 6)
            if a in (90, 270):
                c.box((117, 0, (z0 + z1) / 2), (0.8, 4, z1 - z0), "truss")
    for s in (-1, 1):                                         # her name, on boards outside the cage
        z, x = BAY0 + 3 * PITCH, s * 120.5
        c.face((x, -15, z + s * 44), (x, -15, z - s * 44), (x, 15, z - s * 44), (x, 15, z + s * 44), "name", fit="all")
        c.box((s * 118.5, 0, z), (3.4, 32, 91), "truss")
        c.struts([(s * 101, y, z + q) for y in (-12, 12) for q in (-44, 44)], [(s * 118, y, z + q) for y in (-12, 12) for q in (-44, 44)], 1.1)
    for i in range(BAYS):
        zc = BAY0 + i * PITCH
        for a in around(6, 0):
            with c.at(move(z=zc), turn("z", a)):
                for s in (-1, 1):                             # the cradle that holds a drum at both ends
                    q = np.radians(np.linspace(110, 250, 8))
                    p = np.c_[DRUM_R + 34 * np.cos(q), 34 * np.sin(q), 0 * q + s * 40.5]
                    c.struts(p[:-1], p[1:], 1.6, "accent")
                    c.struts([(34, 0, s * 41)], [(p[4][0], 0, s * 41)], 2.2)
                    c.lamp((52 if laden else 60, 0, s * 42.5), 1.8, "amber")
                if laden:
                    with c.at(move(DRUM_R)):
                        can_drum(c, 6 * i + int(round(a / 60)))
                else:                                         # what hangs about in an empty bay: rails, lines, a lamp
                    c.struts([(48, -9, -40), (48, 9, -40)], [(48, -9, 40), (48, 9, 40)], 0.9)
                    c.greeble((36, -14, -34), (0, 28, 0), (0, 0, 68), 10, 5.0, pipes=2)
    with c.at(move(z=-370)):                                  # engineering: a six-sided block, tanks before it
        for a in around(6, 0):
            with c.at(turn("z", a)):
                c.ball((56, 0, 14), 22, "plate", 24)
                c.struts([(56, 0, 36), (56, 0, -8)], [(40, 0, 40), (40, 0, -14)], 1.8)
    c.loft([(-600, hexagon(60)), (-572, hexagon(74)), (-470, hexagon(74)), (-404, hexagon(78)), (-392, hexagon(66))], ["plate", "dark", "plate", "dark", "plate", "dark"], caps=("dark", "dark"))
    for z in (-412, -440, -484, -560):
        c.loft([(z - 3, hexagon(79)), (z + 3, hexagon(79))], "truss", caps=("dark", "dark"))
    for a in around(6, 60):
        with c.at(turn("z", a)):
            c.greeble((66, -30, -556), (0, 60, 0), (0, 0, 82), 70, 6.0, pipes=6), c.greeble((66, -30, -470), (0, 60, 0), (0, 0, 56), 50, 6.0, pipes=4)
    radiators(c, -462, -402, 70, 62, around(6, 30), 2)
    with c.at(move(z=-520)):
        for a in around(6, 0):
            with c.at(turn("z", a)):
                vane(c, 92, 236, 112, 50, -44, cells=4)
    for x, y in [(0, 0)] + [(37 * np.cos(np.radians(a)), 37 * np.sin(np.radians(a))) for a in around(6, 30)]:
        bell(c, x, y, -600, 15.5, 26)
    c.greeble((44, -44, -600), (-88, 0, 0), (0, 88, 0), 60, 7)


def drum_hauler(c):
    hauler(c, True)


def bare_hauler(c):
    hauler(c, False)


# ---- the berth ---------------------------------------------------------------------------------------------------------
WALL = 420.0


def pieces(c, makers):
    """Movable pieces: makers[0] draws what stands, makers[k] piece k, ASIDE * k metres off in x; each shaded alone."""
    c.marks = []
    for k, f in enumerate(makers):
        a = len(c.P)
        with c.at(move(ASIDE * k)):
            f(c)
        c.marks.append((a, len(c.P)))


def clamp(c):
    """A mooring claw: hinged at the origin, it reaches out along -Z and bends in along -X round the ship's shoulder."""
    for s in (-1, 1):
        c.box((0, 9 * s, -4), (16, 5, 22), {"y": "dark", "": "plate"}, bevel=1.5)
    c.tube((0, -14, 0), (0, 14, 0), 5.5, "accent", 14, caps="dark")
    c.loft([(-74, ngon(4, 9, 45, 1, 0.9)), (-8, ngon(4, 13, 45, 1, 0.8))], ["hazard", "plate", "hazard", "plate"], caps=("dark", "dark"))
    c.box((-14, 0, -80), (42, 13, 15), {"y": "hazard", "": "plate"}, bevel=2.5)
    c.box((-37, 0, -80), (6, 20, 24), "dark", bevel=2.0)
    c.tube((11, 0, -10), (11, 0, -62), 2.6, "pipe", 8), c.tube((11, 0, -30), (11, 0, -58), 3.8, "truss", 10, caps="dark")
    c.greeble((-6, 9.5, -66), (0, 0, 52), (12, 0, 0), 26, 2.6)
    c.lamp((9, 0, -84), 3.0, "amber")


def hose(c, r, reg):
    """100 m of hose from z = 0, in many short lengths: the scene bends it."""
    for z in np.linspace(0, 100, 41)[:-1]:
        c.tube((0, 0, z), (0, 0, z + 2.5), r, reg, 10)
    for z in np.linspace(2, 98, 17):
        c.lathe([(z - 0.5, r), (z - 0.3, 1.22 * r), (z + 0.3, 1.22 * r), (z + 0.5, r)], 10, "truss")
    c.lathe([(95, r), (95.5, 1.8 * r), (100, 1.8 * r), (100, 1e-3)], 12, ["dark", "accent", "dark"])


def wall(c):
    """The station's side: the round seal, galleries with people's windows, buttresses, floodlights, the berth's number."""
    g = c.rng
    W, H = 520, 400
    for x0, x1, y0, y1, d, reg in ((-W, -96, -H, H, 0, "plate"), (96, W, -H, H, 0, "plate"), (-96, 96, 96, H, 0, "plate"), (-96, 96, -H, -96, 0, "plate")):
        nx, ny = max(int(round((x1 - x0) / 53)), 1), max(int(round((y1 - y0) / 50)), 1)
        for i in range(nx):
            for j in range(ny):
                a, b = x0 + (x1 - x0) * (i + 0.5) / nx, y0 + (y1 - y0) * (j + 0.5) / ny
                h = g.choice([0, 0, 3, 6, 10, 16])
                k = "deck" if g.random() < 0.34 else "plate" if g.random() < 0.8 else "dark"
                c.box((a, b, 14 - h / 2), ((x1 - x0) / nx - 1.6, (y1 - y0) / ny - 1.6, 28 + h), {"z": k, "": "plate"}, bevel=2.0, skip="+z")
                if h < 5:
                    c.greeble((a - 22, b + 20, -h), (0, -40, 0), (44, 0, 0), 14, 7.0, lo=0.03, hi=0.16, pipes=2)
    c.box((0, 0, 32), (2 * W, 2 * H, 4), "dark", skip="+z")
    c.lathe([(22, 100), (6, 100), (2, 88), (14, 70), (14, 56), (-6, 52), (-10, 44), (-10, 36), (-2, 32), (24, 30), (24, 1e-3)][::-1], 64,
            ["dark", "dark", "hazard", "accent", "truss", "plate", "dark", "plate", "deck", "plate"], ppm=c.ppm * 0.7)
    for i, a in enumerate(around(24, 7.5)):                   # lamps and stays round the seal
        t = np.radians(a)
        c.lamp((94 * np.cos(t), 94 * np.sin(t), -1), 3.2, "white" if i % 2 else "warm")
        c.box((62 * np.cos(t), 62 * np.sin(t), 8), (5, 5, 14), "dark")
    for s in (-1, 1):
        c.box((0, s * 148, -26), (330, 34, 64), {"z": "deck", "y": "plate", "": "deck"}, bevel=5)              # galleries that look down on the seal
        c.greeble((-150, s * 148 + 17 * s, -52), (0, 0, 46) if s < 0 else (300, 0, 0), (300, 0, 0) if s < 0 else (0, 0, 46), 60, 8, pipes=4)
        for x in np.linspace(-150, 150, 7):
            c.lamp((x, s * 148 - s * 18, -52), 3.0, "warm")
        for y in (-110, 110):                                 # towers beside the ship, their floodlights turned at it
            c.truss((s * 176, y, -14), (s * 176, y, -236), 20, r=1.2, bays=11)
            c.box((s * 176, y, -240), (30, 30, 16), {"z": "dark", "": "plate"}, bevel=2.5)
            for z in (-70, -130, -190):
                c.box((s * 164, y, z), (5, 16, 9), {"x": "light", "": "dark"}, fit=0)
            c.lamp((s * 176, y, -250), 4.0, "red")
        c.box((s * 250, 236, -13), (104, 76, 12), "dark", bevel=2), number(c, (s * 250, 236, -19.3), (-1, 0, 0), (0, 1, 0), 58, 27)     # read from the ship's side, along +Z
        for k in range(3):                                    # where the hoses come out
            c.tube((s * (118 + 9 * k), -30 + 30 * k, 2), (s * (118 + 9 * k), -30 + 30 * k, -14), 7, "truss", 12, caps="hazard")
    for x in (-330, 330):
        c.box((x, -60, -40), (70, 260, 90), {"z": "deck", "x": "deck", "": "plate"}, bevel=6)
        c.lamp((x, 74, -84), 4.0, "blue")


def berth_wall(c):
    """The berth she leaves: the wall, four claws, six hoses, and her own bow at arm's length."""
    c.frame = (np.zeros(3), WALL)
    c.cell = 15.0
    pieces(c, [wall] + [clamp] * 4 + [lambda q: hose(q, 3.2, "pipe"), lambda q: hose(q, 2.2, "accent"), lambda q: hose(q, 2.6, "dark")] * 2 + [bow_drum])


# ---- the tug -----------------------------------------------------------------------------------------------------------
def harbour_tug(c):
    """A harbour tug: a stout hull that is mostly drive, two drive pods on outriggers, a cab with windows all round, the
    winch at her stern."""
    c.frame = (np.zeros(3), 120.0)
    c.cell = 2.0

    def hull(c):
        c.loft([(-26, ngon(8, 13, 22.5)), (-20, ngon(8, 17, 22.5)), (16, ngon(8, 17, 22.5)), (30, ngon(8, 11, 22.5)), (36, ngon(8, 7, 22.5))],
               ["plate", "accent", "plate", "dark"] * 2, caps=("dark", "plate"))
        for z in (-14, 0, 12):
            c.loft([(z - 1, ngon(8, 18, 22.5)), (z + 1, ngon(8, 18, 22.5))], "hazard" if z == 0 else "truss", caps=("dark", "dark"))
        c.box((0, 18.5, 16), (13, 7, 14), {"y": "plate", "": "deck"}, bevel=1.6), c.box((0, 24, 15), (9, 5, 9), {"y": "plate", "": "deck"}, bevel=1.2)
        for s in (-1, 1):
            c.box((s * 26, 0, -4), (24, 5, 12), {"y": "dark", "": "plate"}, bevel=1.0)
            c.loft([(-22, ngon(8, 8, 22.5) + (s * 40, 0)), (-16, ngon(8, 10, 22.5) + (s * 40, 0)), (12, ngon(8, 10, 22.5) + (s * 40, 0)), (22, ngon(8, 5, 22.5) + (s * 40, 0))],
                   ["plate", "plate", "dark", "accent"] * 2, caps=("dark", "dark"))
            bell(c, s * 40, 0, -22, 8, 13)
            c.struts([(s * 15, 8, 6), (s * 15, -8, 6)], [(s * 34, 5, -8), (s * 34, -5, -8)], 1.0)
            c.lamp((s * 51, 0, 4), 1.8, "red" if s > 0 else "green")
            c.greeble((s * 34 if s > 0 else -46, 9.4, -14), (0, 0, 24), (12, 0, 0), 22, 2.0)
            c.box((s * 5.5, -6, 35), (5, 5, 5), {"z": "light", "": "dark"}, fit=0)
        for a in (90, 270):
            with c.at(turn("z", a)):
                c.greeble((15.6, -5.5, -18), (0, 11, 0), (0, 0, 32), 50, 2.6, pipes=4)
        c.tube((-7, 0, -31), (7, 0, -31), 5.5, "dark", 16, caps="accent"), c.box((0, 0, -27), (18, 16, 4), "dark", bevel=0.8)
        for s in (-1, 1):
            c.box((s * 8.5, 0, -31), (2, 14, 12), "hazard", bevel=0.6)
        c.struts([(4, 27, 14)], [(4, 36, 12)], 0.3), c.lamp((4, 36.5, 12), 1.6, "white"), c.dish((-4, 29, 12), (0.2, 0.5, 0.6), 4)
        c.lamp((0, 20, -20), 2.0, "amber")

    def line(c):
        for z in np.linspace(0, 100, 21)[:-1]:
            c.tube((0, 0, z), (0, 0, z + 5), 1.0, "pipe", 8)
    pieces(c, [hull, line])


# ---- the passage round the crew ring --------------------------------------------------------------------------------------
RING, ARC = 126.0, 40.0                                      # radius of the passage's floor, degrees of it in the file


def rung(s, x=0.0, h=0.0, yaw=0.0):
    """The transforms to a place on the passage's floor: there X runs across, Y up, Z along it."""
    f = np.array([[0.0, -1.0, 0.0, RING], [0.0, 0.0, 1.0, 0.0], [-1.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 1.0]])
    return turn("z", np.degrees(s / RING)), f, move(x, h, 0.0), turn("y", yaw)


def mitre(c, first, half):
    """Cuts what the bay has put up since quad list `first` at the planes through the ring's axis where the next bays
    begin.  Pieces a little too long lay in their neighbours' place there, and the two walls flickered through each
    other (26.12.2026: 30 square metres in the file)."""
    r, t = c.m[:3, :3], c.m[:3, 3]
    for k in range(first, len(c.P)):
        p = (c.P[k] - t) @ r
        reach = (RING - p[..., 1]) * np.tan(half)
        p[..., 2] = np.clip(p[..., 2], -reach, reach)
        c.P[k] = (p @ r.T + t).astype(np.float32)


def ring_passage(c):
    """The way round the crew ring: a grating between pipe gutters, cabin doors, ports on the outer side, and what people
    have put there over the years."""
    g = c.rng
    c.frame = (np.zeros(3), 100.0)
    c.cell = 1.0
    c.inside = RING
    n, H = 22, 2.75
    S = RING * np.radians(ARC) / n
    e = S + 0.05                                              # a little longer than a bay: mitre() cuts it to fit
    port = lambda i: i % 4 == 1
    for i in range(n):
        with c.at(*rung((i + 0.5) * S - 0.5 * n * S)):
            first = len(c.P)
            for j in range(2):
                c.box((0, -0.04, (j - 0.5) * S / 2), (2.10, 0.06, S / 2 - 0.03), {"y": "name", "": "truss"})
            c.box((0, -0.55, 0), (4.4, 0.08, e), "dark")
            for s in (-1, 1):
                c.box((s * 1.10, -0.02, 0), (0.09, 0.12, e), "accent")
                c.box((s * 1.19, 0.0, 0), (0.03, 0.05, e), {"": "light"}, fit=1)
                for k, r in enumerate((0.10, 0.07, 0.13)):
                    c.tube((s * (1.36 + 0.2 * k), -0.28, -e / 2), (s * (1.36 + 0.2 * k), -0.28, e / 2), r, "pipe" if k != 1 else "accent", 10)
                with c.at(move(s * 1.72, H - 0.30, 0), turn("z", -45 * s)):      # the coving, cable trays under it
                    c.box((s * 0.02, 0.10, 0), (0.95, 0.08, e), {"-y": "plate", "": "dark"})
                c.struts(np.array([[s * (1.60 + 0.05 * k), H - 0.52 - 0.03 * k, -e / 2] for k in range(5)]), np.array([[s * (1.60 + 0.05 * k), H - 0.52 - 0.03 * k, e / 2] for k in range(5)]), 0.018, "dark")
                c.tube((s * 1.80, 1.02, -e / 2), (s * 1.80, 1.02, e / 2), 0.025, "truss", 8), c.struts([(s * 1.98, 0.96, 0)], [(s * 1.80, 1.02, 0)], 0.018)
            c.box((0, H + 0.04, 0), (2.8, 0.08, e), {"-y": "dark", "": "dark"})
            c.box((0, H - 0.05, 0), (0.62, 0.10, S * 0.72), "truss", bevel=0.02), c.box((0, H - 0.11, 0), (0.44, 0.04, S * 0.64), {"-y": "light", "": "truss"}, fit=1 if i % 5 else 0)
            for s in (-1, 1):
                c.tube((s * 0.62, H - 0.12, -e / 2), (s * 0.62, H - 0.12, e / 2), 0.075, "pipe", 10), c.tube((s * 0.86, H - 0.10, -e / 2), (s * 0.86, H - 0.10, e / 2), 0.05, "accent", 8)
            for s in (-1, 1):                                 # the walls
                x, reg = s * 2.08, {"x": "plate", "": "dark"}
                if s < 0 and port(i):                         # a port: the sky passes behind it
                    w, y0, y1 = 1.9, 0.86, 2.02
                    c.box((x, (y0 - 0.55) / 2, 0), (0.16, y0 + 0.55, e), reg), c.box((x, (y1 + H) / 2, 0), (0.16, H - y1, e), reg)
                    for q in (-1, 1):
                        c.box((x, (y0 + y1) / 2, q * (w / 2 + (e - w) / 4)), (0.16, y1 - y0, (e - w) / 2), reg)
                        c.box((x + 0.10, (y0 + y1) / 2, q * w / 2), (0.14, y1 - y0 + 0.16, 0.10), "accent", bevel=0.02)
                        c.box((x + 0.10, y0 if q < 0 else y1, 0), (0.14, 0.10, w + 0.2), "accent", bevel=0.02)
                        for z in (-0.7, 0, 0.7):
                            c.box((x + 0.18, y0 if q < 0 else y1, z), (0.05, 0.05, 0.05), "truss")
                    c.box((x, (y0 + y1) / 2, 0), (0.05, y1 - y0, 0.06), "truss")
                    c.box((x + 0.42, 0.44, 0), (0.44, 0.07, 1.5), "accent", bevel=0.02), c.box((x + 0.30, 0.22, 0), (0.10, 0.44, 1.2), "dark")  # a bench
                    continue
                c.box((x, H / 2 - 0.28, 0), (0.16, H + 0.55, e), {"x": "plate" if g.random() < 0.7 else "dark", "": "dark"})
                if (i + (s > 0)) % 3 == 0:                    # a cabin's door: frame, leaf, number, lamp
                    c.box((x - s * 0.10, 1.04, 0), (0.08, 2.14, 1.10), {"x": "dock", "": "truss"}, fit=2, bevel=0.0)
                    for q in (-1, 1):
                        c.box((x - s * 0.14, 1.06, q * 0.62), (0.16, 2.24, 0.12), "accent", bevel=0.02)
                    c.box((x - s * 0.14, 2.16, 0), (0.16, 0.12, 1.36), "accent", bevel=0.02)
                    number(c, (x - s * 0.145, 1.56, 0), (0, 0, s), (0, 1, 0), 0.34, 11 + 2 * i + (s > 0))
                    c.box((x - s * 0.17, 1.30, 0.86), (0.05, 0.16, 0.10), {"x": "light", "": "dark"}, fit=int(g.choice([3, 3, 4, 2])))
                    if g.random() < 0.6:                      # shoes, a box before it
                        c.box((x - s * 0.42, 0.16, -0.9), (0.36, 0.32, 0.46), "can", fit=int(g.integers(6)), bevel=0.0)
                elif g.random() < 0.55:                       # lockers
                    for q in np.arange(-0.9, 1.0, 0.6):
                        c.box((x - s * 0.24, 0.92, q), (0.32, 1.84, 0.57), {"x": str(g.choice(["accent", "plate", "plate", "dark"])), "": "plate"}, bevel=0.015)
                        c.box((x - s * 0.41, 1.02, q + 0.20), (0.03, 0.16, 0.03), "truss")
                else:
                    z = g.uniform(-0.5, 0.5)
                    rooms.screen(c, (x - s * 0.16, 1.52, z), 1.0, 0.38, 0, 90 * s, int(g.integers(4, 12)))
                    c.box((x - s * 0.16, 0.62, -z), (0.18, 0.7, 0.8), {"x": "dark", "": "accent"}, bevel=0.02)
                    c.greeble((x - s * 0.08, 0.1, -1.2) if s > 0 else (x + 0.08, 0.1, 1.2), (0, 0, 2.4 * s), (0, 2.0, 0), 12, 0.10)
            mitre(c, first, 0.5 * S / RING)
            if i % 2 == 0:                                    # the ribs
                rib = [(-1.98, -0.5), (-1.98, 2.18), (-1.32, H - 0.03), (1.32, H - 0.03), (1.98, 2.18), (1.98, -0.5)]
                p = np.array([(a, b, -S / 2) for a, b in rib])
                c.struts(p[:-1], p[1:], 0.075, "truss")
            if i % 11 == 5:                                   # a bulkhead's ring with its lamps: here a door can close
                for z in (-0.35, 0.35):
                    p = np.array([(-1.72, -0.05, z), (-1.72, 2.0, z), (-1.1, H - 0.16, z), (1.1, H - 0.16, z), (1.72, 2.0, z), (1.72, -0.05, z)])
                    c.struts(p[:-1], p[1:], 0.15, "hazard" if z < 0 else "dark")
                for s in (-1, 1):
                    c.lamp((s * 1.44, 2.22, -0.55), 0.09, "amber"), c.lamp((s * 1.44, 2.22, 0.55), 0.09, "amber")
    for q, x in ((-0.62, 1.45), (0.27, 1.45), (0.70, -1.45)):  # something green in a pot
        with c.at(*rung(0.5 * n * S * q, x)):
            c.tube((0, 0, 0), (0, 0.42, 0), 0.17, "accent", 12, r1=0.24, caps="dark")
            for _ in range(26):
                a, t, l = g.uniform(0, 2 * np.pi), g.uniform(0.2, 1.1), g.uniform(0.3, 0.75)
                d = np.array([np.cos(a) * np.sin(t), np.cos(t), np.sin(a) * np.sin(t)])
                b = np.array([-np.sin(a), 0, np.cos(a)]) * 0.05
                p0, p1 = np.array([0, 0.42, 0]) + d * 0.1, np.array([0, 0.42, 0]) + d * l
                c.face(p0 - b, p0 + b, p1 + b * 0.3, p1 - b * 0.3, "rock"), c.face(p0 + b, p0 - b, p1 - b * 0.3, p1 + b * 0.3, "rock")


def aboard(out, spec, rng):
    """Displays, people's cloth, a grating for the floor, leaves."""
    rooms.boards(out, spec, rng)
    out["name"] = grate()
    atlas.wear(out["name"], rng, 1.4)
    rooms.cloths(out, spec, rng)
    n = atlas.noise(rng, 128, 768, 10, 3)
    c = atlas.Canvas(768, 128, (0, 0, 0), 0.8, 0.0)
    c.a[:] = np.clip(atlas.rgb("4f7a35") * (0.45 + 1.1 * n)[..., None], 0, 1)
    out["rock"] = c


# ---- the station that turns end over end --------------------------------------------------------------------------------
TUMBLER = 2600.0


def quarter(c):
    """Living quarters at an end of the beam: Y is up, the floor that bears most at y = 0."""
    g = c.rng
    for (x, y, z), (a, b, d) in (((0, 62, 0), (300, 116, 190)), ((-20, 150, 0), (210, 60, 150)), ((40, 200, -10), (120, 42, 110)), ((-96, 196, 24), (62, 34, 70))):
        c.box((x, y, z), (a, b, d), {"y": "plate", "": "deck"}, bevel=9)
        c.greeble((x - 0.45 * a, y + b / 2, z + 0.45 * d), (0.9 * a, 0, 0), (0, 0, -0.9 * d), 90, 13, pipes=8)
    for s in (-1, 1):
        c.box((s * 158, 46, 0), (22, 70, 120), {"x": "deck", "": "plate"}, bevel=5)
        for y in (24, 60, 98):
            c.box((0, y, s * 97), (304, 5, 6), "accent")
        for x in (-110, -40, 30, 100):
            c.box((x, 58, s * 101), (12, 118, 14), "dark", bevel=2)
    c.box((0, -8, 0), (250, 22, 150), "dark", bevel=5)          # plant below the lowest floor
    c.greeble((-115, -19, -66), (230, 0, 0), (0, 0, 132), 120, 24, pipes=12)
    for x in (-90, -30, 30, 90):
        c.ball((x, -34, 0), 20, "plate", 20)
    for x, z in ((-146, 90), (146, 90), (-146, -90), (146, -90)):
        c.lamp((x, -14, z), 9, "red"), c.lamp((x, 124, z), 6, "white")
    c.struts([(70, 220, 0), (-96, 212, 24)], [(70, 330, 0), (-96, 300, 24)], 2.0), c.lamp((70, 332, 0), 7, "amber")
    c.dish((-150, 150, 40), (-0.8, 0.5, 0.4), 26), c.dish((150, 160, -50), (0.7, 0.6, -0.3), 34)


def tumbler(c):
    """A station two kilometres long that turns end over end: a beam, living quarters at both ends, still docks on its
    axis."""
    c.frame = (np.zeros(3), TUMBLER)
    for s in (-1, 1):
        with c.at(move(s * 1080), turn("z", 90 * s)):
            quarter(c)
        for y in (-44, 44):
            c.truss((s * 84, y, 0), (s * 870, y, 0), 40, r=2.2, bays=20)
        c.tube((s * 80, 0, 0), (s * 900, 0, 0), 17, "deck", 20), c.tube((s * 80, 0, 34), (s * 880, 0, 34), 7, "pipe", 10), c.tube((s * 80, 0, -34), (s * 880, 0, -34), 7, "accent", 10)
        for x in np.linspace(140, 860, 10):
            c.box((s * x, 0, 0), (12, 150, 76), {"x": "dark", "": "plate"}, bevel=3)
            c.lamp((s * x, 79, 0), 5, "amber"), c.lamp((s * x, -79, 0), 5, "amber")
        for x, k in ((250, 1), (330, 1), (560, 0), (640, 0)):  # sheds, radiators
            if k:
                for q in (-1, 1):
                    c.box((s * x, q * 118, 0), (66, 76, 3), {"z": "rad", "": "truss"}), c.struts([(s * x, q * 70, 0)], [(s * x, q * 158, 0)], 2.0)
            else:
                c.box((s * x, 0, 52), (60, 58, 34), {"z": "deck", "": "plate"}, bevel=4), c.box((s * x, 0, -52), (52, 70, 30), "dark", bevel=4)
        for z in (-1, 1):                                     # stays from the axis's masts to the ends
            for y in (-1, 1):
                c.struts([(s * 40, y * 12, z * 100)], [(s * 880, y * 70, z * 66)], 1.6), c.struts([(s * 40, y * 12, z * 100)], [(s * 480, y * 62, z * 22)], 1.4)
    c.lathe([(-104, 70), (-96, 92), (96, 92), (104, 70)], 48, ["dark", "deck", "dark"])
    c.lathe([(-104, 1e-3), (-104, 70)], 48, "dark"), c.lathe([(104, 70), (104, 1e-3)], 48, "dark")
    for a in around(12, 15):
        with c.at(turn("z", a)):
            c.box((94, 0, 0), (8, 14, 170), "accent", bevel=2)
    for s in (-1, 1):                                         # the docks: they do not turn
        with c.at(turn("y", 0 if s > 0 else 180)):
            c.lathe([(106, 40), (106, 56), (150, 56), (156, 74), (330, 74), (344, 52), (344, 1e-3)], 36, ["dark", "hazard", "plate", "deck", "plate", "dark"])
            for i, a in enumerate(around(5, 90)):
                with c.at(turn("z", a)):
                    c.box((86, 0, 240), (26, 40, 70), {"x": "dock", "": "plate"}, bevel=3, fit=None)
                    c.tube((98, 0, 240), (116, 0, 240), 11, "hazard", 16, caps="dark")
                    c.truss((80, 0, 290), (190, 0, 290), 14, r=1.0), c.lamp((194, 0, 290), 6, "amber")
                    if i in (0, 2, 3):                        # a small freighter at a berth
                        with c.at(move(126, 0, 240), turn("y", 90), turn("x", 0)):
                            c.box((0, 0, 30), (26, 26, 60), {"z": "dark", "": "deck"}, bevel=4), c.box((0, 0, 95), (34, 34, 66), "can", fit=int(c.rng.integers(9))), c.box((0, 0, 165), (34, 34, 66), "can", fit=int(c.rng.integers(9)))
                            c.box((0, 0, 210), (30, 30, 20), "dark", bevel=3), c.lamp((0, 18, 208), 5, "red")
            for a in around(6, 0):
                t = np.radians(a)
                c.lamp((50 * np.cos(t), 50 * np.sin(t), 346), 5, "white")
            c.struts([(0, 0, 344)], [(0, 0, 440)], 2.2), c.lamp((0, 0, 443), 8, "red"), c.dish((0, 22, 362), (0, 0.4, 1), 20)


# ---- the station's hold -------------------------------------------------------------------------------------------------
MOUTH = 640.0
OPEN = (230.0, 150.0, 260.0)                                 # the hold's mouth: wide, high, deep


def cargo_mouth(c):
    """Where the drums go: a lit hold in a station's side, racks along it, guide rails that reach far out, cranes that
    run on them; and the sleds that push a drum."""
    c.frame = (np.zeros(3), MOUTH)
    c.cell = 20.0
    W, H, D = OPEN

    def hall(c):
        g = c.rng
        X, Y = 780, 540

        def parts(x0, x1, y0, y1):                            # a side grown over years: no two houses alike
            w, h = x1 - x0, y1 - y0
            if max(w, h) < 62 or (max(w, h) < 175 and min(w, h) > 30 and g.random() < 0.34):
                return [(x0, x1, y0, y1)]
            q = g.uniform(0.32, 0.68)
            if w > h * g.uniform(0.8, 1.2):
                return parts(x0, x0 + q * w, y0, y1) + parts(x0 + q * w, x1, y0, y1)
            return parts(x0, x1, y0, y0 + q * h) + parts(x0, x1, y0 + q * h, y1)

        for r in ((-X, -W / 2 - 14, -Y, Y), (W / 2 + 14, X, -Y, Y), (-W / 2 - 14, W / 2 + 14, H / 2 + 14, Y), (-W / 2 - 14, W / 2 + 14, -Y, -H / 2 - 14)):
            for x0, x1, y0, y1 in parts(*r):
                a, b, w, v = (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0 - 2.5, y1 - y0 - 2.5
                far = max(abs(a) / X, abs(b) / Y)
                if g.random() < 2.6 * (far - 0.70):           # towards its edges it thins out
                    continue
                by = abs(a) < 240 and abs(b) < 190             # the ship's cargo passes here: low houses
                h = float(g.choice([0, 3, 7, 12] if by else [0, 4, 10, 20, 34, 52, 74]))
                c.box((a, b, 24 - h / 2), (w, v, 48 + h), {"z": "dark" if g.random() < 0.22 else "plate", "x": "deck" if h > 18 else "plate", "": "plate"}, bevel=3.0, skip="+z")
                for y in np.arange(b - v / 2 + 9, b + v / 2 - 6, 17.0):    # its windows stand in rows, not everywhere
                    if g.random() < (0.10 if by else 0.36):
                        c.box((a, y, -h - 0.8), (w * g.uniform(0.45, 0.86), 6.5, 3.0), {"z": "deck", "": "dark"})
                if h < 11 and w > 24 and v > 24:
                    c.greeble((a - 0.4 * w, b + 0.4 * v, -h), (0, -0.8 * v, 0), (0.8 * w, 0, 0), int(min(w * v / 260, 34)), 10.0, lo=0.03, hi=0.18, pipes=2)
                elif h > 30 and g.random() < 0.5:
                    c.lamp((a, b + v / 2 + 2, -h), 4.0, str(g.choice(["red", "white", "amber"])))
        for s in (-1, 1):                                     # what is behind the gaps between them, round the mouth
            c.box((s * (0.34 * X + W / 4 + 6), 0, 34), (0.68 * X - W / 2 - 12, 1.36 * Y, 4), "dark", skip="+z")
            c.box((0, s * (0.34 * Y + H / 4 + 6), 34), (W + 24, 0.68 * Y - H / 2 - 12, 4), "dark", skip="+z")
        for x in (-610, -330, 330, 610):                      # what holds it: posts from top to bottom, mains between them
            c.truss((x, -0.86 * Y, -58), (x, 0.86 * Y, -58), 26, r=1.9, bays=30)
            for y in (-0.86 * Y, 0.0, 0.86 * Y):
                c.box((x, y, -40), (38, 30, 70), {"y": "hazard", "": "plate"}, bevel=3)
        for s in (-1, 1):
            for k in range(3):
                c.tube((-610, s * (232 + 17 * k), -46 - 5 * (k % 2)), (610, s * (232 + 17 * k), -46 - 5 * (k % 2)), 5.5 + 1.5 * (k == 1), "pipe" if k != 1 else "accent", 12)
            for k in range(4):                                # tanks beside it
                c.tube((s * (400 + 46 * k), -s * 330 - 74, -72), (s * (400 + 46 * k), -s * 330 + 74, -72), 20, "accent" if k == 1 else "pipe", 20, caps="dark")
            c.struts([(s * 700, 380, 0), (s * 660, 400, 0), (s * 700, 380, -60)], [(s * 700, 700, -40), (s * 660, 610, -30), (s * 700, 700, -40)], 2.4)
            c.lamp((s * 700, 704, -40), 6, "red")
            c.dish((s * 540, 410, -90), (0.3 * s, 0.5, -0.8), 44)
        for s in (-1, 1):                                     # the hold's lining, its frame, lamps along its edges
            c.box((s * (W / 2 + 6), 0, D / 2), (12, H + 24, D), {"x": "plate", "": "hazard"}), c.box((0, s * (H / 2 + 6), D / 2), (W, 12, D), {"y": "dark", "": "hazard"})
            for z in np.arange(10, D, 32):
                c.box((s * (W / 2 - 1.5), H / 2 - 6, z), (3, 5, 22), {"": "light"}, fit=1), c.box((s * 40, H / 2 - 1.5, z), (7, 3, 22), {"": "light"}, fit=0)
            for y in np.linspace(-H / 2, H / 2, 6)[1:-1]:     # racks, drums already in them
                c.struts([(s * (W / 2 - 32), y - 13, 6)], [(s * (W / 2 - 32), y - 13, D)], 1.4), c.struts([(s * (W / 2 - 4), y - 13, 6)], [(s * (W / 2 - 4), y - 13, D)], 1.4)
                for z in np.arange(26, D - 10, 40):
                    if g.random() < 0.7:
                        c.tube((s * (W / 2 - 18), y, z - 17), (s * (W / 2 - 18), y, z + 17), 12.5, str(g.choice(["accent", "plate", "can", "pipe"])), 16, caps="dark")
            for z in np.arange(4, D, 50):
                c.struts([(s * (W / 2 - 32), -H / 2, z)], [(s * (W / 2 - 32), H / 2, z)], 1.6)
            for y in (-1, 1):                                 # the guide rails
                c.truss((s * (W / 2 + 20), y * (H / 2 + 20), 0), (s * (W / 2 + 20), y * (H / 2 + 20), -330), 15, r=1.1, bays=22)
                for z in np.arange(-320, 0, 40):
                    c.lamp((s * (W / 2 + 20), y * (H / 2 + 9), z), 3.6, "amber" if y > 0 else "white")
                c.lamp((s * (W / 2 + 20), y * (H / 2 + 20), -338), 7, "red")
        c.box((0, 0, D + 2), (W, H, 4), {"z": "deck", "": "dark"}, skip="+z")
        for x in (-46, 0, 46):
            c.truss((x, -H / 2 + 3, 0), (x, -H / 2 + 3, D), 8, r=0.8)
        c.box((0, H / 2 + 44, -18), (190, 34, 50), {"z": "deck", "x": "deck", "": "plate"}, bevel=6)     # who watches over it
        for s in (-1, 1):
            c.box((s * 190, H / 2 + 76, -26), (90, 66, 10), "dark", bevel=2), number(c, (s * 190, H / 2 + 76, -31.3), (-1, 0, 0), (0, 1, 0), 56, 4 if s < 0 else 5)

    def crane(c):                                             # runs along the rails: a bridge across, a trolley with its arms folded
        w = W + 40
        c.truss((-w / 2, H / 2 + 20, 0), (w / 2, H / 2 + 20, 0), 20, r=1.4, bays=14)
        for s in (-1, 1):
            c.box((s * w / 2, H / 2 + 20, 0), (24, 26, 34), {"": "hazard"}, bevel=2.5), c.box((s * w / 2, -H / 2 - 20, 0), (20, 24, 26), "accent", bevel=2.5)
            c.truss((s * w / 2, H / 2 + 10, 0), (s * w / 2, -H / 2 - 10, 0), 12, r=1.1)
            c.lamp((s * w / 2, H / 2 + 38, 0), 5, "amber")
        c.box((30, H / 2 + 4, 0), (44, 16, 30), {"y": "dark", "": "accent"}, bevel=2)
        for s in (-1, 1):
            c.struts([(30 + 14 * s, H / 2 - 4, 0), (30 + 24 * s, H / 2 - 26, 0)], [(30 + 24 * s, H / 2 - 26, 0), (30 + 13 * s, H / 2 - 48, 0)], 2.2, "hazard")
        c.box((30, H / 2 - 6, 12), (10, 5, 4), {"": "light"}, fit=0)

    def sled(c):                                              # pushes one drum from behind, its frame round the drum's end
        c.lathe([(-3, 30), (-3, 33), (5, 33), (5, 30)], 18, ["hazard", "accent", "hazard"])
        for a in around(4, 45):
            with c.at(turn("z", a)):
                c.box((17, 0, -5), (30, 4, 4), "truss"), c.box((34, 0, -2.6), (9, 8, 14), "dark", bevel=1)
                c.box((34, 0, -11), (5, 5, 4), "truss")
        c.box((0, 0, -9), (16, 16, 10), {"-z": "deck", "": "plate"}, bevel=2), c.lamp((0, 0, -16), 4.0, "red"), c.lamp((0, 11, -9), 3, "white")
    pieces(c, [hall, crane, crane] + [sled] * 48)


# ---- the yard's lists ---------------------------------------------------------------------------------------------------
CLASSES = {f.__name__: f for f in (drum_hauler, bare_hauler, berth_wall, harbour_tug, ring_passage, tumbler, cargo_mouth)}
LENGTHS = {"drum_hauler": SHIP, "bare_hauler": SHIP, "berth_wall": WALL, "harbour_tug": 120.0, "ring_passage": 100.0, "tumbler": TUMBLER, "cargo_mouth": MOUTH}
TEXELS = {"drum_hauler": SHIP * 4.2, "bare_hauler": SHIP * 4.2, "berth_wall": WALL * 8.0, "harbour_tug": 120.0 * 26.0, "ring_passage": 100.0 * 96.0, "tumbler": TUMBLER * 2.6,
          "cargo_mouth": MOUTH * 6.0}
PICTURES = {"ring_passage": aboard}


def apart(c, draft):
    return kits.shade(c, draft, 64, 420, 420000)


SHADES = {"berth_wall": apart, "harbour_tug": apart, "cargo_mouth": apart, "ring_passage": lambda c, draft: interiors.shade(c, 20 if draft else 48, 0.22, 6.0)}
