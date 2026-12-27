#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""What lies further out: a stretch of a great station's rim, the ships that wait for a berth, a yard of stacked cargo,
the place where merchant families raft their ships together, and a harvester for ring ice.

None of these files is scaled by its own box: every class fixes its scale (Craft.frame), and the scenes know the
places by heart.  A file coordinate times the class's length is metres (x mirrored, core.Craft.write):

    dock_rim        60 degrees of a wheel about Z, the angles 0..60 from +X (from -X in the file); six make the rim.  Radius
                    RIM is one unit.  The berth at 37.5 degrees is empty: a scene lays a ship of its own there.
    waiting_line    a kit (kits.py) of 3 x 3 x 3 freighters, nose +Z, drawn with few quads.
    stack_block     the rack STACK = (x, y, z) metres round the origin; ASIDE metres off the gantry (its rails at y = 0,
                    it spans LANE metres of x), its trolley with a can, a lighter with a can (nose +Z).
    raft_hub        the ring about Z whose twelve berths face outwards, their mouths at radius HUB; ASIDE metres off the
                    boarding tube (from z = 0 to 100).
    ice_harvester   nose +Z with the open maw; ASIDE metres off one sorting arm, hinged at the origin, reaching along +Z.
"""
import numpy as np

from core import move, turn, size, ngon, slab
import kits
from parts import around, frame, spine, number, cans, can_frame, tanks, vane, vanes, bell, bow, bridge, drum, radiators, aerials, berth
from route import ASIDE, pieces, apart
from ships import rock, net
from stations import berthed, ship_at, wheel

RIM = 1500.0
STACK = (108.0, 270.0, 456.0)
LANE = 150.0
HUB = 210.0


# ---- the rim ------------------------------------------------------------------------------------------------------------
def terrace(c, w, h, d):
    """A block of cabins standing off a flank: window decks in steps, a roof garden's lamps, its face at +Z."""
    for i in range(3):
        k = 1.0 - 0.22 * i
        c.box((0, 0, d * (i + 0.5) / 3), (w * k, h * k, d / 3), {"z": "deck", "x": "deck", "y": "deck"}, bevel=0.04 * h)
    for s in (-1, 1):
        c.lamp((s * 0.42 * w, 0.42 * h, 0.40 * d), 0.030 * h, "warm")


def dock_rim(c):
    """Sixty degrees of a station's rim, seen from close by: the dock belt with its berths and cranes, flanks of window
    decks and terraces, tank rows, tram tubes, masts of floodlights, one of the six trunks to the hub."""
    g = c.rng
    c.frame = (np.zeros(3), RIM)
    c.cell = 26.0
    R, w, d = RIM, 420.0, 230.0
    wheel(c, R, w, d, spokes=6, trunk=96, hub=190, blocks=150, start=30.0, n=432, arc=(0.0, 60.0))
    at = lambda a, r=0.0, z=0.0: (turn("z", a), move(R + r, 0, z))
    for a, kind in ((7.5, 1), (22.5, 0), (37.5, None), (52.5, 3)):        # the berths on the belt
        ship = ship_at(c, g.uniform(0.95, 1.15), kind) if kind is not None else None
        with c.at(*at(a, 0.13 * d), turn("y", 90), turn("z", 90)):
            berth(c, 250, 210, 90, ship)
        for s in (-1, 1):                                    # a travelling crane on either side of it
            with c.at(*at(a + s * 4.9, 0.13 * d)):
                for z in (-1, 1):
                    c.truss((0, 0, z * 88), (150, 0, z * 88), 15)
                    c.lamp((158, 0, z * 88), 7, "red")
                c.truss((146, 0, -118), (146, 0, 118), 18)
                c.box((146, 0, g.uniform(-60, 60)), (26, 26, 40), {"y": "deck", "": "dark"}, bevel=3)
                c.struts([(134, 0, -10)], [(g.uniform(60, 100), 0, -10)], 0.8)
    for a in np.arange(1.5, 60, 3.0):                        # what stands on the belt between the berths
        if min(abs(a - b) for b in (7.5, 22.5, 37.5, 52.5)) < 4.2:
            continue
        with c.at(*at(a, 0.13 * d)):
            q = g.random()
            if q < 0.4:
                for z in np.linspace(-96, 96, 5):
                    c.ball((22, 0, z), 21, "plate", 20)
                c.truss((44, 0, -118), (44, 0, 118), 8)
            elif q < 0.75:
                cans(c, (26, 0, 0), (2, 2, 6), (22, 26, 34), miss=0.2)
            else:
                c.box((20, 0, 0), (40, 52, 190), {"x": "deck", "y": "deck", "z": "plate"}, bevel=6)
                c.dish((52, 0, 40), (1, 0.2, 0.3), 26)
    for s in (-1, 1):                                        # the flanks
        for a in np.arange(2.5, 60, 5.0):
            for r, h, t in ((-0.30 * d, 86, 44), (-0.74 * d, 58, 30)):
                if g.random() < 0.80:
                    with c.at(*at(a + g.uniform(-0.7, 0.7), r, s * w / 2), turn("x", 0 if s > 0 else 180), turn("z", 90)):
                        terrace(c, g.uniform(74, 112), h * g.uniform(0.8, 1.1), t * g.uniform(0.7, 1.3))
        for r in (-0.06 * d, -0.52 * d, -0.95 * d):          # tubes that go all the way round, a tram in one
            p = s * (w / 2 + 11)
            q = [(p - 4, R + r + 4), (p + 4, R + r + 4), (p + 4, R + r - 4), (p - 4, R + r - 4)]
            c.lathe(q, 216, "deck" if r == -0.52 * d else "pipe", arc=(0.0, 60.0), closed=True)
        for a in np.arange(0.0, 60.0, 7.5):                  # floodlight masts leaning out over the belt
            with c.at(*at(a + 0.8, 0.02 * d, s * w / 2)):
                c.truss((0, 0, 0), (62, 0, s * 46), 6)
                c.box((64, 0, s * 47), (10, 34, 8), "dark", bevel=1)
                for y in (-11, 0, 11):
                    c.lamp((68, y, s * 47), 6.5, "white")
    for _ in range(3):                                       # the station's name on the belt's edge
        a = (15.0, 30.0, 45.0)[_]
        for s in (-1, 1):
            r0, r1 = R - 0.17 * d, R - 0.02 * d
            z = s * (w / 2 + 0.026 * w)
            t = np.radians(5.4)
            b = np.radians(a)
            p = lambda ang, r: (r * np.cos(ang), r * np.sin(ang), z)
            q = [p(b + s * t / 2, r0), p(b - s * t / 2, r0), p(b - s * t / 2, r1), p(b + s * t / 2, r1)]
            c.face(*q, "name", fit="all")
    for a in np.arange(3.0, 60.0, 6.0):                      # the roof: domes, dishes, plant
        with c.at(*at(a, -d - 4)):
            if g.random() < 0.6:
                c.ball((0, 0, g.uniform(-110, 110)), g.uniform(24, 40), "deck", 28)
            else:
                c.dish((-30, 0, g.uniform(-110, 110)), (-1, 0.3, 0.3), g.uniform(22, 38))
    c.lathe([(-330, 190), (330, 190)], 60, "deck", arc=(0.0, 60.0))        # a sixth of the hub
    for z in (-330, 330):
        c.lathe([(z, 60), (z, 190)][::1 if z < 0 else -1], 60, "dark", arc=(0.0, 60.0))
    c.lathe([(-30, 214), (30, 214), (30, 190), (-30, 190)], 60, ["accent", "dark", None, "dark"], arc=(0.0, 60.0), closed=True)


# ---- the ships that wait ------------------------------------------------------------------------------------------------
def waiting_line(c):
    """Twenty-seven freighters for a scene that shows a hundred: four kinds of load, each a little different."""
    def one(kind, k, roll):
        def f(c):
            with c.at(turn("z", roll), size(k), move(z=200)):
                berthed(c, kind)
                for z in (-60, -200, -330):                  # riding lights, bright enough to be seen from afar
                    c.lamp((0, 40, z), 5, "white" if z > -300 else "amber")
        return f
    g = c.rng
    kits.kit(c, 3, 460.0, [one(int(g.integers(4)), g.uniform(0.78, 1.04), 90 * int(g.integers(4))) for _ in range(27)])


# ---- the yard of stacked cargo --------------------------------------------------------------------------------------------
def stack_block(c):
    """A rack that holds some five hundred cans, with its lamps and stairs, and what works in the lanes: a gantry, its
    trolley, a lighter."""
    c.frame = (np.zeros(3), 1000.0)
    c.cell = 30.0
    W, H, L = STACK

    def rack(c):
        g = c.rng
        nx, ny, nz = 4, 10, 12
        p = np.array([W / nx, H / ny, L / nz])
        for i in np.ndindex(nx, ny, nz):
            # the cans of one owner lie together; here and there a bay is empty
            if i[0] in (1, 2) and 0 < i[1] < ny - 1 and 0 < i[2] < nz - 1:
                continue                                     # nobody sees the middle
            if g.random() < 0.10 + 0.16 * (np.sin(1.7 * i[1] + 0.9 * i[2] + 2.0 * i[0]) > 0.75):
                continue
            q = (np.array(i) - (np.array([nx, ny, nz]) - 1) / 2) * p
            c.box(q, p * (0.88, 0.80, 0.91), "can", fit=int((i[1] // 2 * 5 + i[2] // 3 * 7 + g.integers(3)) % 9))
        xs, ys, zs = (np.linspace(-s / 2, s / 2, n + 1) for s, n in zip((W, H, L), (nx, ny, nz)))
        for x in (-W / 2, W / 2):                            # the frame on both faces
            for z in zs:
                c.struts([(x, -H / 2, z)], [(x, H / 2, z)], 1.1)
            for y in ys:
                c.struts([(x, y, -L / 2)], [(x, y, L / 2)], 0.8)
        for z in (-L / 2, L / 2):
            for x in xs[1:-1]:
                c.struts([(x, -H / 2, z)], [(x, H / 2, z)], 1.0)
            for y in ys:
                c.struts([(-W / 2, y, z)], [(W / 2, y, z)], 0.8)
        for y in (-H / 2 - 5, H / 2 + 5):                    # girders top and bottom, the rails of the gantries on them
            for x in (-W / 2 + 6, W / 2 - 6):
                c.truss((x, y, -L / 2 - 8), (x, y, L / 2 + 8), 9, bays=16)
            c.box((0, y, 0), (W - 24, 5, L), {"y": "dark", "": "truss"})
        for s in (-1, 1):                                    # what faces the lane: stairs, lamps, the block's number, a cabin
            x = s * (W / 2 + 3)
            for z in (-L / 4, L / 4):
                c.truss((x, -H / 2, z), (x, H / 2, z), 6, bays=12)
                for y in np.linspace(-H / 2 + 14, H / 2 - 14, 6):
                    c.lamp((x + s * 5, y, z), 3.6, "warm" if y > 0 else "white")
            for z in np.linspace(-L / 2, L / 2, 9):
                for y in (-H / 2 - 11, H / 2 + 11):
                    c.lamp((x + s * 2, y, z), 4.2, "amber" if y > 0 else "blue")
            z, y, k = s * L * 0.36, H * 0.21, 17.0
            c.box((x, y, z), (3, 2.9 * k, 3.4 * k), {"x": "dark", "": "truss"})
            number(c, (x + s * 1.9, y, z), (0, 0, -s), (0, 1, 0), 2.0 * k, int(g.integers(10, 99)))
            c.box((x + s * 7, -H * 0.18, -s * L * 0.12), (18, 17, 34), {"x": "deck", "z": "deck", "": "plate"}, bevel=2)
            c.struts([(x, -H * 0.18 - 9, -s * L * 0.12)], [(x + s * 14, -H * 0.18 - 9, -s * L * 0.12)], 1.0)

    def gantry(c):
        for s in (-1, 1):
            x = s * (LANE / 2 - 4)
            for z in (-17, 17):
                c.truss((x, -8, z), (x, 40, z * 0.6), 7)
                c.box((x, -10, z), (9, 7, 14), "accent", bevel=1)
            c.lamp((x, 44, 0), 4, "red")
        c.truss((-LANE / 2 + 2, 40, 0), (LANE / 2 - 2, 40, 0), 15)
        c.box((LANE * 0.28, 29, 13), (15, 11, 13), {"y": "plate", "": "deck"}, bevel=1.5)
        for x in np.linspace(-0.36, 0.36, 5):
            c.lamp((x * LANE, 31, 0), 4.5, "white")

    def trolley(c):                                          # hangs under the gantry's girder
        c.box((0, 32, 0), (18, 6, 22), "hazard", bevel=1)
        c.struts([(-7, 30, -13), (7, 30, -13), (-7, 30, 13), (7, 30, 13)], [(-9, -12, -15), (9, -12, -15), (-9, -12, 15), (9, -12, 15)], 0.5)
        c.box((0, -13, 0), (23, 3, 34), "truss")
        c.box((0, -26, 0), (24, 22, 34), "can", fit=4)
        c.lamp((0, -9, 0), 4.5, "amber")

    def lighter(c):                                          # a small carrier with four cans on her back
        c.loft([(-44, ngon(8, 9, 22.5)), (-36, ngon(8, 12, 22.5)), (-20, ngon(8, 12, 22.5)), (-16, ngon(8, 8, 22.5))], ["plate", "accent", "plate", "dark"] * 2, caps=("dark", "dark"))
        c.truss((0, 0, -18), (0, 0, 40), 9)
        c.loft([(38, ngon(8, 9, 22.5)), (44, ngon(8, 11, 22.5)), (54, ngon(8, 10, 22.5)), (60, ngon(8, 5, 22.5))], ["deck", "plate"] * 4, caps=("dark", "plate"))
        for x, y in ((17, 0), (-17, 0), (0, 16), (0, -16)):
            c.box((x, y, 10), (22, 20, 40), "can", fit=int(c.rng.integers(9)))
        for x in (-6, 6):
            bell(c, x, 0, -44, 5, 8, 14)
        for s in (-1, 1):
            c.lamp((s * 12, 0, 48), 3, "red" if s > 0 else "green")
        c.lamp((0, 13, 48), 3, "white"), c.lamp((0, -3, 62), 3.4, "white")
    pieces(c, [rack, gantry, trolley, lighter])


# ---- where the families meet ------------------------------------------------------------------------------------------------
def raft_hub(c):
    """A meeting place at the edge of a dark star: a ring of twelve berths round a hall with a lit dome, and the tube by
    which one walks from ship to ship."""
    c.frame = (np.zeros(3), 1000.0)
    c.cell = 11.0

    def hub(c):
        g = c.rng
        q = [(-30, HUB - 26), (30, HUB - 26), (30, HUB - 70), (-30, HUB - 70)]
        c.lathe(q, 96, ["deck", "plate", "deck", "plate"], closed=True)
        for s in (-1, 1):
            c.lathe([(s * 34, HUB - 32), (s * 34, HUB - 40)][::s], 96, "accent")
            c.lathe([(s * 30, HUB - 32), (s * 34, HUB - 32)][::s], 96, "truss"), c.lathe([(s * 34, HUB - 40), (s * 30, HUB - 40)][::s], 96, "truss")
        for a in around(12):
            with c.at(turn("z", a), move(HUB - 26, 0, 0), turn("y", 90), turn("z", 90)):
                berth(c, 62, 56, 22, None, gantry=False)
                c.lathe([(0, 13), (20, 13), (26, 10), (26, 7), (0, 7)], 24, ["hazard", "dark", "accent", "dark"])
                for s in (-1, 1):
                    c.truss((s * 25, 0, 0), (s * 25, 0, 30), 5), c.lamp((s * 25, 0, 32), 3.4, "white")
        for a in around(6, 15):
            with c.at(turn("z", a)):
                c.tube((62, 0, 0), (HUB - 68, 0, 0), 8, "deck", 16)
                c.truss((60, 0, 15), (HUB - 70, 0, 15), 7), c.truss((60, 0, -15), (HUB - 70, 0, -15), 7)
        for a in around(24, 7.5):                            # plant on the ring
            with c.at(turn("z", a)):
                for s in (-1, 1):
                    if g.random() < 0.7:
                        c.box((HUB - g.uniform(40, 58), 0, s * 34), (g.uniform(8, 18), g.uniform(8, 22), g.uniform(6, 12)), str(g.choice(["dark", "plate", "pipe"])))
        c.lathe([(-46, 52), (-38, 64), (38, 64), (46, 52)], 72, ["plate", "deck", "plate"])
        for s in (-1, 1):                                    # the hall under two domes, ribs over the glass
            with c.at(turn("x", 0 if s > 0 else 180), move(z=46)):
                b = np.linspace(0, np.pi / 2, 9)
                c.lathe(np.stack([34 * np.sin(b), np.maximum(52 * np.cos(b), 1e-3)], 1), 72, "deck", smooth=True)
                for a in around(12):
                    t = np.radians(a)
                    P = np.array([(53 * np.cos(x) * np.cos(t), 53 * np.cos(x) * np.sin(t), 35 * np.sin(x)) for x in b])
                    c.struts(P[:-1], P[1:], 0.9)
                c.truss((0, 0, 35), (0, 0, 150), 7), c.lamp((0, 0, 153), 6, "red" if s < 0 else "white")
                c.dish((20, 0, 78), (0.6, 0, 0.8), 14), c.dish((-16, 9, 96), (-0.7, 0.2, 0.6), 11)

    def tube(c):                                             # a boarding tube, bellows and lamps
        for z in np.linspace(0, 100, 26)[:-1]:
            c.lathe([(z, 3.2), (z + 2, 3.9), (z + 4, 3.2)], 14, ["pipe", "deck"])
        for z in np.linspace(6, 94, 9):
            c.lamp((0, 4.6, z), 1.6, "warm")
    pieces(c, [hub, tube])


# ---- the harvest in the rings ---------------------------------------------------------------------------------------------------
def ice_harvester(c):
    """A harvester for ring ice: an open frame with a maw of ribs that funnels the lumps onto a belt, melters and round
    tanks behind it, a small bridge high over the work; two sorting arms go with her."""
    c.frame = (np.zeros(3), 500.0)
    c.cell = 8.0

    def hull(c):
        g = c.rng
        n = 12                                               # the maw: ribs from a wide ring to the throat
        t = np.radians(around(n, 15))
        rings_ = [(250, 128), (205, 112), (160, 86), (120, 58), (96, 40)]
        X = [np.stack([r * np.cos(t), 0.72 * r * np.sin(t), np.full(n, z)], 1) for z, r in rings_]
        for a, b in zip(X[:-1], X[1:]):
            c.struts(a, b, 2.6)
        for i, a in enumerate(X):
            c.struts(a, np.roll(a, -1, 0), (4.6, 2.4, 2.4, 2.8, 4.0)[i], "hazard" if i == 0 else "truss")
        for i in range(n):                                   # plates in the inner half, open lattice at the lip
            j = (i + 1) % n
            for k in (2, 3):
                o = np.array([1.03, 1.03, 1.0])
                c.face(X[k][i], X[k][j], X[k + 1][j], X[k + 1][i], "dark"), c.face(X[k + 1][i] * o, X[k + 1][j] * o, X[k][j] * o, X[k][i] * o, "plate")
            c.struts([X[0][i], X[1][i]], [X[1][j], X[2][j]], 1.3)
            c.lamp(X[0][i] * (1.03, 1.03, 1.0) + (0, 0, 3), 4.6, "white" if i % 3 else "amber")
        c.loft([(20, slab(70, 56, 8)), (92, slab(78, 60, 8))], ["plate", "dark"] * 4, caps=("dark", None))       # crusher house
        c.greeble((-30, 30, 24), (0, 0, 64), (60, 0, 0), 60, 6, pipes=6)
        c.box((0, 0, 97), (52, 34, 2), {"z": "light", "": "dark"}, fit=0, skip="-z")
        spine(c, -190, 24, 30, collars=3)
        for z in (-18, -78, -138):                           # the melt goes into round tanks
            for a in around(4, 45):
                with c.at(move(z=z), turn("z", a)):
                    c.ball((47, 0, 0), 27, "plate", 30)
                    c.lathe([(-2, 75.5), (2, 75.5), (2, 73), (-2, 73)], 6, "accent", arc=(-8, 8), closed=True)
                    c.truss((14, 0, 0), (22, 0, 0), 8)
            frame(c, z, 122, 122, 5, 5)
        bridge(c, 0, 32, 58, 44, 34, 40)
        for s in (-1, 1):                                    # the arms' shoulders, radiators
            c.box((s * 47, 6, 58), (20, 22, 26), "accent", bevel=3), c.tube((s * 58, -8, 58), (s * 58, 20, 58), 7, "dark", 16, caps="accent")
        radiators(c, -186, -26, 74, 62, (0, 180), 3)
        c.loft([(-236, slab(66, 52, 8)), (-188, slab(84, 66, 10))], ["plate", "plate", "dark", "plate"] * 2, caps=("dark", "dark"))
        c.greeble((-32, 34, -232), (0, 0, 40), (64, 0, 0), 60, 6, pipes=5)
        for x, y in ((-20, 13), (20, 13), (-20, -13), (20, -13)):
            bell(c, x, y, -236, 13, 21, 24)
        c.lamp((44, 0, -200), 4, "red"), c.lamp((-44, 0, -200), 4, "green")

    def arm(c):                                              # upper arm, elbow, fore arm, three fingers
        c.tube((0, -9, 0), (0, 9, 0), 6.5, "accent", 16, caps="dark")
        c.truss((0, 0, 4), (0, 0, 92), 9), c.tube((4, 0, 4), (4, 0, 92), 1.4, "pipe", 8)
        c.tube((0, -8, 96), (0, 8, 96), 6, "accent", 16, caps="dark")
        c.truss((0, 0, 100), (-34, 0, 176), 7)
        c.ball((-36, 0, 181), 6.5, "dark", 18)
        for a in around(3, 90):
            q = np.radians(a)
            u = np.array([np.cos(q), np.sin(q), 0.0])
            c.struts([np.array([-36, 0, 184]) + 4 * u, np.array([-38, 0, 196]) + 17 * u], [np.array([-38, 0, 196]) + 17 * u, np.array([-42, 0, 218]) + 9 * u], 1.9, "hazard")
        c.lamp((-28, 6, 172), 5, "white"), c.lamp((0, 7, 92), 3, "amber")
    pieces(c, [hull, arm])


# ---- the yard's lists ---------------------------------------------------------------------------------------------------
CLASSES = {f.__name__: f for f in (dock_rim, waiting_line, stack_block, raft_hub, ice_harvester)}
LENGTHS = {"dock_rim": RIM, "waiting_line": 1380.0, "stack_block": 1000.0, "raft_hub": 1000.0, "ice_harvester": 500.0}
TEXELS = {"dock_rim": RIM * 4.0, "waiting_line": 1380.0 * 5.0, "stack_block": 1000.0 * 9.0, "raft_hub": 1000.0 * 11.0, "ice_harvester": 500.0 * 12.0}
SHADES = {k: apart for k in ("stack_block", "raft_hub", "ice_harvester")}
SHADES["waiting_line"] = kits.shade
