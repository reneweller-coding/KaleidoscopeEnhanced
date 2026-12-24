#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Things that sound: tuning fork, metronome, gong, cymbal, tongue drum, church organ, jukebox, tape deck, modular
synthesizer.  Sizes are in metres unless a builder says otherwise; the writer brings every object to one unit."""
import numpy as np

import stuff
from bench import arc, curve, move, rect, ring, turn, size
from stuff import bronze, canvas, cells, cloth, decal, fbm, font, glow, metal, mix, noise, over, paint, pick, rgb, step, wood


# ---- the small ones -------------------------------------------------------------------------------------------------
def tuning_fork(b):
    """A tuning fork: two prongs up, its foot on a hollow box of spruce that is open to the front."""
    steel = metal("b9bec4", 0.22, 0.4, grime=0.35)
    box = wood("spruce", 0.5, 0.55, 0.3)
    w, h, d, t = 0.34, 0.20, 0.62, 0.022
    b.box((0, t / 2, 0), (w, t, d), box, 0.004, "z")
    b.box((0, h - t / 2, 0), (w, t, d), box, 0.004, "z")
    for s in (-1, 1):
        b.box((s * (w - t) / 2, h / 2, 0), (t, h - 2 * t, d), box, 0.004, "z")
    b.box((0, h / 2, -d / 2 + t / 2), (w - 2 * t, h - 2 * t, t), box, 0, "x")
    b.lathe([(0, h), (0.045, h), (0.045, h + 0.012), (0.026, h + 0.026), (0.020, h + 0.05), (0.020, h + 0.17), (0.028, h + 0.19), (0, h + 0.19)], steel, 24)
    y0, y1, g, k = h + 0.27, h + 0.80, 0.062, 0.022
    bow = arc(0, y0, g, 180, 360, 17)
    line = np.concatenate([[(-g, y1)], [(-g, y0 + 0.2)], bow, [(g, y0 + 0.2)], [(g, y1)]])
    b.sweep(np.c_[line, 0 * line[:, 0]], rect(0.062, 2 * k, 0.007, 2), steel)


def _metronome_face():
    im, d = canvas(512, 900, "efe6cf", 255)
    f = font(44, "serif")
    ink = (38, 30, 24, 255)
    d.line([(256, 30), (256, 870)], fill=ink, width=4)
    for i, t in enumerate((40, 46, 52, 60, 69, 80, 92, 108, 126, 144, 168, 192, 208)):
        y = 60 + i * 64
        d.line([(196, y), (316, y)], fill=ink, width=4)
        d.text((90 if i % 2 else 422, y), str(t), font=f, fill=ink, anchor="mm")
    return im


def metronome(b):
    """A metronome's case: a slender wooden pyramid, its scale let into the front, the winding key at its side."""
    mah = wood("mahogany", 0.5, 0.35, 0.7)
    brass = metal("c9a24e", 0.25, 0.3, grime=0.4)
    H, B, T, y0 = 0.92, 0.27, 0.085, 0.07
    face = decal(paint("efe6cf", 0.7), _metronome_face(), (-0.105, 0.20), (0.105, 0.86))
    # the four walls: slabs between two squares
    A = np.array([(-B, B), (B, B), (B, -B), (-B, -B)])
    for i in range(4):
        p, q = A[i], A[(i + 1) % 4]
        k = T / B
        lo0, lo1, hi0, hi1 = [np.array([v[0], y, v[1]]) for v, y in ((p, y0), (q, y0), (p * k, H), (q * k, H))]
        nx = np.linspace(0, 1, 7)[None, :, None]
        ny = np.linspace(0, 1, 13)[:, None, None]
        G = (lo0 * (1 - nx) + lo1 * nx) * (1 - ny) + (hi0 * (1 - nx) + hi1 * nx) * ny
        Q = np.broadcast_to(np.stack(np.broadcast_arrays(nx[..., 0] * 0.5 + i, ny[..., 0] * H, 0 * nx[..., 0]), -1), G.shape)
        b.grid(G, mah, Q=Q)
    b.box((0, H + 0.012, 0), (2 * T + 0.05, 0.034, 2 * T + 0.05), mah, 0.010, "x")
    b.lathe([(0, H + 0.028), (0.03, H + 0.028), (0.018, H + 0.045), (0.028, H + 0.07), (0.018, H + 0.092), (0, H + 0.098)], brass, 16)
    b.box((0, 0.052, 0), (2 * B + 0.045, 0.045, 2 * B + 0.045), mah, 0.012, "x")
    b.box((0, 0.024, 0), (2 * B + 0.085, 0.030, 2 * B + 0.085), mah, 0.010, "x")
    for sx in (-1, 1):
        for sz in (-1, 1):
            with b.at(move(sx * B * 0.92, 0, sz * B * 0.92)):
                b.lathe([(0, -0.012), (0.022, -0.012), (0.030, 0.0), (0.024, 0.012)], brass, 10)
    # the scale, a hand's breadth narrower than the front, on the slope
    lean = np.degrees(np.arctan((B - T) / (H - y0)))
    with b.at(move(0, y0, B + 0.004), turn("x", -lean)):
        L = (H - y0) / np.cos(np.radians(lean))
        b.plate([(-0.115, 0.10), (0.115, 0.10), (0.085, L - 0.03), (-0.085, L - 0.03)], 0.012, face, bevel=0.003, back=False)
        b.box((0, 0.075, 0.006), (0.27, 0.045, 0.02), brass, 0.004, "x")
        b.tube((0, 0.075, 0.01), (0, 0.075, 0.034), 0.012, brass, n=12)
    # the key
    b.tube((B * 0.80, 0.24, 0), (B + 0.07, 0.24, 0), 0.010, brass, n=10)
    with b.at(move(B + 0.10, 0.24, 0)):
        for s in (-1, 1):
            b.ball((0, s * 0.032, 0), (0.010, 0.034, 0.022), brass, 14)


def metronome_rod(b):
    """The metronome's rod with its sliding weight, hanging head down as the scene expects it (it turns it over)."""
    steel = metal("c8ccd0", 0.2, 0.3, grime=0.2)
    brass = metal("d0a64a", 0.22, 0.3, grime=0.3)
    b.box((0, 0, 0), (0.016, 1.0, 0.006), steel, 0.002)
    with b.at(move(0, -0.27, 0)):
        b.plate([(-0.042, 0.055), (-0.062, -0.055), (0.062, -0.055), (0.042, 0.055)][::-1], 0.034, brass, bevel=0.006)
        b.box((0, 0.062, 0), (0.05, 0.016, 0.022), steel, 0.003)
    with b.at(move(0, 0.485, -0.012), turn("x", 90)):
        b.lathe([(0, 0), (0.024, 0), (0.028, 0.006), (0.028, 0.020), (0.020, 0.026), (0, 0.028)], brass, 16)


def _hammered(scale, col="b98a45", dark="17120e", shine=0.26):
    """Beaten bronze: dimple beside dimple, black lacquer on the outer ring, bare metal in the middle."""
    c0, c1 = rgb(col), rgb(dark)

    def f(p):
        q = p.q
        r = np.hypot(q[:, 0], q[:, 2])
        d, e, i = cells(np.stack([q[:, 0], 0 * r, q[:, 2]], 1) / scale)
        a, w = fbm(p.p * 3, 4), fbm(p.p * 22, 3)
        dent = np.clip(1 - 1.5 * d, 0, 1) ** 1.5
        ringm = step(0.60, 0.63, r + 0.012 * a) * (1 - step(0.90, 0.93, r + 0.01 * a))
        ringm = np.maximum(ringm, 1 - step(0.10, 0.118, r + 0.006 * a) if shine > 0.2 else 0)
        c = np.broadcast_to(c0, (len(q), 3)) * (0.86 + 0.18 * i + 0.10 * a)[:, None]
        c = mix(c, c1 * (1 + 0.35 * w)[:, None], ringm * (0.93 - 0.25 * step(0.3, 0.9, w)))
        return dict(col=c, rough=shine + 0.10 * a + 0.38 * ringm, metal=1 - 0.75 * ringm, z=-0.055 * scale * dent + 0.0008 * a)
    return f


def gong(b):
    """A Chinese gong a metre across in its frame of lacquered wood, the soft beater hanging beside it."""
    red = wood("rosewood", 0.8, 0.35, 0.7)
    brass = metal("c39a48", 0.28, 0.5, grime=0.5)
    cord = cloth("a32420", 0.3, 0.02)
    R = 1.0
    with b.at(move(0, 1.42, 0), turn("x", 90)):
        # the disc: a shallow dome, its rim turned back a hand's breadth
        prof = [(0, 0.050), (0.30, 0.047), (0.62, 0.030), (0.90, 0.004), (0.965, -0.008), (0.992, -0.030), (1.0, -0.060), (1.005, -0.180), (0.985, -0.180),
                (0.975, -0.060), (0.955, -0.034), (0.90, -0.022), (0.62, 0.004), (0.30, 0.021), (0, 0.024)]
        b.lathe(np.array(prof)[::-1] * (R, 1), _hammered(0.085), 128, soft=True)
    # the frame
    for s in (-1, 1):
        x = s * 1.26
        b.box((x, 1.37, 0), (0.105, 2.60, 0.105), red, 0.016)
        b.sweep(curve([(x, 0.05, -0.52), (x, 0.10, -0.40), (x, 0.20, -0.16), (x, 0.24, 0), (x, 0.20, 0.16), (x, 0.10, 0.40), (x, 0.05, 0.52)], 33), rect(0.12, 0.13, 0.02), red, up=(0, 1, 0))
        for z in (-0.52, 0.52):
            b.box((x, 0.045, z), (0.14, 0.09, 0.12), red, 0.02, "z")
        for z in (-1, 1):
            b.sweep(curve([(x, 0.30, z * 0.30), (x, 0.42, z * 0.17), (x, 0.62, z * 0.06)], 13), rect(0.05, 0.05, 0.01), red, up=(1, 0, 0))
        b.box((x, 2.47, 0), (0.135, 0.06, 0.135), brass, 0.012)
        b.box((x, 0.36, 0), (0.135, 0.06, 0.135), brass, 0.012)
    b.box((0, 0.36, 0), (2.44, 0.10, 0.06), red, 0.012, "x")
    b.box((0, 2.32, 0), (2.46, 0.07, 0.05), red, 0.012, "x")
    top = curve([(-1.62, 2.86, 0), (-1.45, 2.72, 0), (-1.1, 2.645, 0), (0, 2.63, 0), (1.1, 2.645, 0), (1.45, 2.72, 0), (1.62, 2.86, 0)], 61)
    b.sweep(top, rect(0.13, 0.135, 0.02), red, up=(0, 1, 0))
    for s in (-1, 1):
        b.lathe(np.array([(0, 0), (0.05, 0), (0.058, 0.03), (0.03, 0.055), (0.045, 0.085), (0, 0.13)]) + (0, 2.88), brass, 20, warp=lambda G, s=s: G + (s * 1.60, 0, 0))
    # fretwork between the two upper beams
    for x in np.linspace(-0.95, 0.95, 9):
        b.box((x, 2.46, 0), (0.028, 0.24, 0.03), red, 0.004)
        if abs(x) < 0.9:
            with b.at(move(x + 0.119, 2.46, 0), turn("z", 45)):
                b.box((0, 0, 0), (0.115, 0.022, 0.022), red, 0.003, "x"), b.box((0, 0, 0), (0.022, 0.115, 0.022), red, 0.003)
    # the cords, from two holes in the rim over the beam
    for s in (-1, 1):
        x, y = s * 0.42, 1.42 + 0.905
        for z in (-0.045, 0.045):
            b.pipe(curve([(x, y - 0.03, -0.10 if z < 0 else 0.012), (x, y + 0.10, z * 1.3), (x, 2.26, z * 1.15), (x, 2.36, z * 0.7), (x, 2.375, 0)], 21), 0.014, cord, 8)
        b.ball((x, y - 0.045, 0.012), 0.026, cord, 14)
    # the beater
    b.pipe(curve([(1.33, 2.20, 0.03), (1.40, 2.22, 0.06), (1.42, 2.10, 0.07)], 11), 0.006, cord, 6)
    b.tube((1.42, 2.12, 0.07), (1.42, 1.30, 0.07), 0.018, wood("oak", 0.4), 0.024, 14)
    with b.at(move(1.42, 1.22, 0.07)):
        b.lathe([(0, -0.10), (0.07, -0.095), (0.115, -0.05), (0.125, 0), (0.115, 0.05), (0.07, 0.095), (0, 0.10)], cloth("d8cfb8", 0.4, 0.016), 28, soft=True)


def cymbal(b):
    """A ride cymbal on its stand: turned, hammered bronze, a chrome tube on three legs."""
    chrome = metal("d6dade", 0.12, 0.4, grime=0.35, dents=0.1)
    black = paint("17171a", 0.6, 0.3)
    felt = cloth("3b3b40", 0.2, 0.008, 0.95)
    c0, c1 = rgb("c8a04e"), rgb("6d4c1e")

    def bronze_(p):
        r = np.hypot(p.q[:, 0], p.q[:, 2])
        an = np.arctan2(p.q[:, 2], p.q[:, 0])
        g = noise(np.stack([r * 210, r * 0, r * 0], 1)) + 0.6 * noise(np.stack([r * 470, r * 0 + 3, r * 0], 1))
        d, e, i = cells(np.stack([p.q[:, 0], 0 * r, p.q[:, 2]], 1) / 0.045)
        a = fbm(p.p * 5, 4)
        c = np.broadcast_to(c0, (len(r), 3)) * (0.93 + 0.10 * a + 0.07 * g)[:, None]
        lathe_ = 0.5 + 0.5 * np.sin(an * 2 + 0.7)                 # the sheen that turns with the tool marks
        c = mix(c, c1, 0.16 * step(0.2, 0.9, a) + 0.12 * lathe_ + 0.35 * (1 - step(0.115, 0.14, r)) * 0.4)
        return dict(col=c, rough=0.24 + 0.08 * a, metal=np.ones(len(r)), z=0.00035 * g - 0.0016 * np.clip(1 - 1.7 * d, 0, 1))
    with b.at(move(0, 1.02, 0), turn("z", -13), turn("x", 9)):
        up = [(0.008, 0.052), (0.05, 0.047), (0.085, 0.030), (0.105, 0.012), (0.125, 0.004), (0.20, -0.004), (0.36, -0.030), (0.50, -0.068), (0.53, -0.080)]
        dn = [(r, y - 0.006) for r, y in up]
        b.lathe(np.array(dn + up[::-1]) * (1.0, 1.0), bronze_, 128, crease=60)
        b.lathe([(0, 0.046), (0.030, 0.046), (0.034, 0.052), (0.034, 0.066), (0.030, 0.070), (0, 0.070)], felt, 24)
        b.lathe([(0, 0.026), (0.030, 0.026), (0.034, 0.030), (0.034, 0.040), (0, 0.042)], felt, 24)
        b.tube((0, -0.09, 0), (0, 0.115, 0), 0.0055, chrome, n=12)
        b.lathe([(0, 0.070), (0.011, 0.070), (0.011, 0.090), (0.007, 0.094), (0, 0.094)], chrome, 16)
        for s in (-1, 1):
            b.ball((s * 0.020, 0.084, 0), (0.013, 0.009, 0.0035), chrome, 14)
        b.lathe([(0, -0.02), (0.012, -0.02), (0.022, 0.012), (0.022, 0.026), (0, 0.026)], chrome, 16)
    # the tilter
    with b.at(move(0, 0.90, 0), turn("x", 90)):
        b.lathe([(0, -0.028), (0.030, -0.028), (0.033, -0.024), (0.033, 0.024), (0.030, 0.028), (0, 0.028)], chrome, 28)
        b.lathe([(0, 0.028), (0.012, 0.028), (0.012, 0.045), (0, 0.045)], chrome, 14)
        for s in (-1, 1):
            b.ball((s * 0.020, 0.044, 0), (0.018, 0.007, 0.006), chrome, 12)
    for r, y0, y1 in ((0.0095, 0.60, 0.90), (0.0130, 0.31, 0.62), (0.0165, 0.12, 0.33)):
        b.tube((0, y0, 0), (0, y1, 0), r, chrome, n=20)
    for y, r in ((0.61, 0.020), (0.32, 0.0245)):
        b.lathe([(0, y - 0.022), (r, y - 0.022), (r + 0.002, y - 0.018), (r + 0.002, y + 0.018), (r, y + 0.022), (0, y + 0.022)], black, 22)
        b.tube((0, y, r * 0.8), (0, y, r + 0.030), 0.006, chrome, n=10)
        for s in (-1, 1):
            b.ball((s * 0.017, y, r + 0.028), (0.015, 0.008, 0.0045), chrome, 12)
    b.lathe([(0, 0.215), (0.022, 0.215), (0.025, 0.22), (0.025, 0.25), (0.022, 0.255), (0, 0.255)], black, 22)
    b.lathe([(0, 0.075), (0.020, 0.075), (0.023, 0.08), (0.023, 0.110), (0.020, 0.115), (0, 0.115)], black, 22)
    for i in range(3):
        with b.at(turn("y", 120 * i + 30)):
            for s in (-1, 1):
                b.sweep([(s * 0.012, 0.235, 0.02), (s * 0.012, 0.012, 0.335)], rect(0.004, 0.018, 0.0015), chrome, up=(0, 1, 0))
                b.sweep([(s * 0.0085, 0.095, 0.018), (s * 0.0085, 0.128, 0.175)], rect(0.0035, 0.014, 0.001), chrome, up=(0, 1, 0))
            b.tube((-0.016, 0.128, 0.172), (0.016, 0.128, 0.172), 0.005, chrome, n=10)
            b.ball((0, 0.016, 0.338), (0.020, 0.017, 0.030), black, 20)


def tongue_drum(b):
    """A steel tongue drum: a lens of enamelled steel, eleven tongues cut into its top, on three rubber feet."""
    c0, c1, c2 = rgb("0f5f66"), rgb("0a2f3a"), rgb("8b9298")
    cuts = [(np.radians(22.5 + 45 * i), 0.40, 0.80 - 0.028 * i, 0.125 - 0.004 * i) for i in range(8)]

    def slot(p):
        """How deep a point lies in a slot (0 beside it): a U for each tongue, a ring held at one place for the middle."""
        x, y, z = p.p.T
        d = np.full(len(x), 9.0, np.float32)
        for a, r0, r1, w in cuts:
            u, v = x * np.sin(a) + z * np.cos(a), x * np.cos(a) - z * np.sin(a)
            e = np.where(u < r0 + w, np.abs(np.hypot(u - r0 - w, v) - w), np.abs(np.abs(v) - w))
            e = np.where(u > r1, np.hypot(u - r1, np.abs(v) - w), e)
            d = np.minimum(d, e)
        r, an = np.hypot(x, z), np.arctan2(x, z)
        d = np.minimum(d, np.where(np.abs(an) < 2.6, np.abs(r - 0.20), np.hypot(r - 0.2, 0.2 * (np.abs(an) - 2.6))))
        return np.where(y > 0.05, np.clip(0.0165 - d, 0, 1), 0)

    def enamel(p):
        s = slot(p)
        a, w = fbm(p.p * 2.2, 4), fbm(p.p * 60, 2)
        r = np.hypot(p.p[:, 0], p.p[:, 2])
        c = mix(np.broadcast_to(c0, p.p.shape), c1, step(0.35, 1.0, r + 0.12 * a)) * (1 + 0.06 * a + 0.10 * step(0.5, 0.9, w))[:, None]
        bare = step(0.0, 0.0012, s) * (1 - step(0.0026, 0.0040, s))
        c = mix(c, c2, 0.8 * bare)
        c = mix(c, np.float32([0.01, 0.01, 0.012]), step(0.0026, 0.0040, s))
        return dict(col=c, rough=np.clip(0.22 + 0.06 * a + 0.6 * step(0.002, 0.004, s), 0, 1), metal=0.35 + 0.5 * bare - 0.3 * step(0.002, 0.004, s), z=0.0003 * w - 1.6 * np.minimum(s, 0.006))
    t = np.linspace(-np.pi / 2, np.pi / 2, 49)
    up = t > 0
    b.lathe(np.stack([np.cos(t), np.where(up, 0.50, 0.44) * np.sin(t)], 1), enamel, 128, soft=True)
    b.lathe([(0.985, -0.022), (1.012, -0.018), (1.024, 0.0), (1.012, 0.018), (0.985, 0.022)], enamel, 128, soft=True)
    for i in range(3):
        with b.at(turn("y", 120 * i + 60), move(0, 0, 0.58)):
            b.lathe([(0, -0.52), (0.07, -0.52), (0.08, -0.51), (0.062, -0.42), (0.05, -0.36), (0, -0.36)], paint("1b1b1d", 0.8), 20)
    for s in (-1, 1):                                            # its two beaters, laid across it
        with b.at(turn("y", 24 * s), move(0, 0.530 + 0.022 * s, 0.05 * s)):
            b.tube((-0.72, 0.0, 0), (0.62, 0.0, 0), 0.016, wood("oak", 0.4), n=12)
            b.ball((0.66, 0.0, 0), (0.062, 0.052, 0.052), paint("b5281e", 0.75), 20)


# ---- the organ ------------------------------------------------------------------------------------------------------
def organ(b):
    """A church organ: a walnut case with three round towers of pipes and flats between them, gilt carving, three
    manuals, stop knobs, a pedal board and its bench."""
    wal, dark = wood("walnut", 1.6, 0.42, 0.5), wood("walnut", 1.6, 0.6, 0.1)
    gold = metal("d9a93c", 0.28, 0.5, grime=0.7)
    ivory, ebony = paint("ece4cf", 0.35, 0.2), paint("1a1715", 0.35, 0.2)
    c0, c1 = rgb("c9ccce"), rgb("74777a")

    def tin(p):                                                  # planed tin: soft streaks along the pipe, dull bloom
        a, w = fbm(p.q * np.float32([6, 0.6, 6]), 3), fbm(p.q * np.float32([40, 1.2, 40]), 3)
        g = step(0.75, 0.25, p.ao)
        return dict(col=mix(np.broadcast_to(c0, p.q.shape) * (1 + 0.07 * a + 0.04 * w)[:, None], c1, 0.7 * g), rough=0.24 + 0.08 * a + 0.2 * g, metal=1 - 0.3 * g, z=0.0006 * w)
    W, D = 5.6, 1.7

    def cornice(y, w, d, z=0.0, out=0.16, h=0.26, mat=wal, x=0.0):
        """A moulding round three sides of a box: steps of growing overhang, a gilt bead between."""
        for f0, f1, k, m in ((0, .30, .25, mat), (.30, .42, .42, gold), (.42, .72, .70, mat), (.72, 1.0, 1.0, mat)):
            b.box((x, y + h * (f0 + f1) / 2, z), (w + 2 * out * k, h * (f1 - f0), d + 2 * out * k), m, 0.02, "x")

    def pipe(x, z, y, L, r, n=20):
        """One pipe: its foot a cone, the mouth between two lips, the body open at the top."""
        f = 0.55 + 1.6 * r
        with b.at(move(x, y, z)):
            b.lathe([(r * 0.28, 0), (r * 0.98, f), (r, f + 0.02), (r, f + L), (r * 0.90, f + L), (r * 0.90, f + L - 0.10), (0, f + L - 0.10)], tin, n)
            w = r * 0.72
            for y0, y1, tip in ((f - 1.7 * r, f - 0.12 * r, -1), (f + 0.42 * r, f + 2.3 * r, 1)):   # lips: shields bent round the pipe
                t = np.linspace(0, 1, 7)[:, None]
                u = np.linspace(-1, 1, 9)[None]
                half = 0.62 * np.sqrt(np.clip(1 - (t if tip > 0 else 1 - t) ** 2.4, 0.0, 1))
                G = np.stack([np.sin(u * half) * r * 1.02, np.repeat(y0 + (y1 - y0) * t, 9, 1), np.cos(u * half) * r * 1.02 + 0.10 * r * ((1 - t) if tip > 0 else t)], -1)
                b.grid(G, gold)
            t, u = np.array([0, 1.0])[:, None], np.linspace(-0.62, 0.62, 9)[None]
            b.grid(np.stack([np.sin(u) * r * 1.012 + 0 * t, f - 0.14 * r + 0.58 * r * t + 0 * u, np.cos(u) * r * 1.012 + 0 * t], -1), paint("050505", 0.9))
    # the lower case
    b.box((0, 0.16, 0), (W + 0.24, 0.32, D + 0.24), wal, 0.04, "x")
    b.box((0, 1.60, -0.10), (W, 2.60, D - 0.2), wal, 0.02, "x")
    cornice(2.88, W, D, 0, 0.17, 0.30)
    for s in (-1, 1):                                            # its framed panels
        for i in range(2):
            x, w, y, h = s * (1.55 + 0.86 * i), 0.70, 1.62, 1.95
            with b.at(move(x, y, D / 2 - 0.19)):
                for q, sz, g in (((0, h / 2 - 0.05, 0), (w, 0.10, 0.09), "x"), ((0, -h / 2 + 0.05, 0), (w, 0.10, 0.09), "x"),
                                 ((-w / 2 + 0.05, 0, 0), (0.10, h - 0.2, 0.09), "y"), ((w / 2 - 0.05, 0, 0), (0.10, h - 0.2, 0.09), "y")):
                    b.box(q, sz, wal, 0.018, g)
                b.box((0, 0, -0.01), (w - 0.30, h - 0.30, 0.07), dark, 0.03)
                b.lathe([(0, 0), (0.10, 0), (0.11, 0.02), (0.05, 0.05), (0.035, 0.03), (0, 0.045)], gold, 24, warp=lambda G: np.stack([G[..., 0], G[..., 2], G[..., 1] + 0.03], -1)[..., :, :] * (1, -1, 1))
        # columns at the corners
        b.lathe([(0.0, 0.32), (0.13, 0.32), (0.13, 0.42), (0.10, 0.48), (0.085, 0.56), (0.095, 1.5), (0.080, 2.62), (0.105, 2.70), (0.135, 2.80), (0.135, 2.88), (0, 2.88)], wal, 28,
                warp=lambda G, s=s: G + (s * (W / 2 - 0.10), 0, D / 2 - 0.12))
        b.lathe([(0.10, 2.60), (0.118, 2.63), (0.10, 2.66)], gold, 24, soft=True, warp=lambda G, s=s: G + (s * (W / 2 - 0.10), 0, D / 2 - 0.12))
    # the console: a dark niche, three manuals, stop jambs, the music desk
    zc = D / 2 - 0.20
    b.box((0, 1.98, zc + 0.02), (1.95, 1.65, 0.06), dark, 0.0)
    for s in (-1, 1):
        b.box((s * 0.99, 1.72, zc + 0.28), (0.09, 2.2, 0.60), wal, 0.015)
        with b.at(move(s * 0.80, 1.92, zc + 0.20), turn("y", -s * 32)):
            b.box((0, 0, 0), (0.36, 0.95, 0.05), wal, 0.01)
            for i in range(3):
                for j in range(7):
                    x, y = (i - 1) * 0.10, (j - 3) * 0.125
                    b.tube((x, y, 0.02), (x, y, 0.07), 0.012, dark, n=8)
                    with b.at(move(x, y, 0.07), turn("x", 90)):
                        b.lathe([(0, 0), (0.030, 0.0), (0.034, 0.010), (0.028, 0.026), (0, 0.030)], ivory if (i + j) % 3 else ebony, 14)
    b.box((0, 2.86, zc + 0.26), (2.07, 0.07, 0.56), wal, 0.015, "x")
    for k in range(3):
        y, z = 1.42 + 0.16 * k, zc + 0.50 - 0.17 * k
        b.box((0, y - 0.05, z - 0.02), (1.24, 0.07, 0.34), wal, 0.01, "x")
        for s in (-1, 1):
            b.box((s * 0.585, y + 0.015, z), (0.055, 0.085, 0.30), wal, 0.012, "z")
        n = 36
        for i in range(n):
            x = (i - (n - 1) / 2) * 1.10 / n
            b.box((x, y + 0.008, z), (1.10 / n * 0.90, 0.030, 0.27), ivory, 0.003, "z")
            if i % 7 in (0, 1, 3, 4, 5) and i < n - 1:
                b.box((x + 0.55 / n, y + 0.032, z - 0.055), (0.55 * 1.10 / n, 0.030, 0.16), ebony, 0.004, "z")
    with b.at(move(0, 2.20, zc + 0.12), turn("x", -16)):
        b.box((0, 0, 0), (0.95, 0.48, 0.025), wal, 0.008, "x")
        b.box((0, -0.24, 0.05), (0.98, 0.03, 0.10), wal, 0.008, "x")
        for s in (-1, 1):
            b.box((s * 0.19, 0.0, 0.022), (0.36, 0.42, 0.006), paint("efe9d8", 0.8), 0.0)
    b.box((0, 0.70, zc + 0.10), (1.90, 0.85, 0.10), dark, 0.01, "x")
    for i in range(27):                                          # the pedals
        x = (i - 13) * 0.066
        b.box((x, 0.40, zc + 0.52), (0.036, 0.035, 0.85), wood("oak", 0.6), 0.006, "z")
        if i % 7 in (0, 1, 3, 4, 5) and i < 26:
            b.box((x + 0.033, 0.455, zc + 0.36), (0.034, 0.07, 0.40), ebony, 0.006, "z")
    b.box((0, 0.36, zc + 0.98), (1.95, 0.08, 0.07), wal, 0.01, "x")
    # the bench
    with b.at(move(0, 0, zc + 1.05)):
        b.box((0, 1.02, 0), (1.70, 0.07, 0.40), wal, 0.02, "x")
        for s in (-1, 1):
            with b.at(move(s * 0.72, 0, 0), turn("y", 90)):
                b.plate([(-0.19, 0.0), (0.19, 0.0), (0.16, 0.10), (0.09, 0.25), (0.08, 0.6), (0.15, 0.85), (0.17, 1.0), (-0.17, 1.0), (-0.15, 0.85), (-0.08, 0.6), (-0.09, 0.25), (-0.16, 0.10)], 0.06, wal, bevel=0.012)
        b.box((0, 0.45, 0), (1.40, 0.10, 0.05), wal, 0.012, "x")
    # the upper case: back wall, three round towers, two flats in two storeys
    y0 = 3.18
    b.box((0, y0 + 2.35, -0.45), (W - 0.1, 4.7, 0.5), dark, 0.0)
    b.box((0, y0 + 4.95, -0.45), (1.75, 0.7, 0.5), dark, 0.0)
    towers = ((-2.15, 0.62, 3.6, 5), (0.0, 0.86, 4.7, 7), (2.15, 0.62, 3.6, 5))
    for x, R, H, n in towers:
        z0 = 0.10
        seg = arc(0, 0, 1.0, 0, 180, 25)

        def drum(ya, yb, r, mat, bev=0.02):
            """A half-round block."""
            pr = [(0, ya), (r - bev, ya), (r, ya + bev), (r, yb - bev), (r - bev, yb), (0, yb)]
            with b.at(move(x, 0, z0)):
                b.lathe(pr, mat, 40, arc=(-90, 90))
        # the corbel below, the capital above
        for q0, q1, k, m in ((-0.02, 0.10, .80, wal), (0.10, 0.14, .90, gold), (0.14, 0.30, .97, wal), (0.30, 0.36, 1.06, wal)):
            drum(y0 + q0, y0 + q1, R * k + 0.05, m)
        top = y0 + 0.36 + H
        for q0, q1, k, m in ((0, 0.10, 1.02, wal), (0.10, 0.16, 1.08, gold), (0.16, 0.34, 1.14, wal), (0.34, 0.44, 1.26, wal), (0.44, 0.56, 1.36, wal)):
            drum(top + q0, top + q1, R * k + 0.05, m)
            b.box((x, top + (q0 + q1) / 2, -0.30), (2 * (R * k + 0.05), q1 - q0, 0.82), m, 0.02, "x")
        b.box((x, y0 + 0.17, -0.3), (2 * R + 0.14, 0.38, 0.82), wal, 0.02, "x")
        for s in (-1, 1):
            b.box((x + s * (R + 0.07), y0 + 0.36 + H / 2, -0.18), (0.11, H, 0.60), wal, 0.015)
        r = np.pi * R / n * 0.46
        for i in range(n):
            w = np.radians(180.0 * (i + 0.5) / n)
            mid = 1 - abs(2 * (i + 0.5) / n - 1)
            pipe(x - np.cos(w) * (R - r * 0.6), z0 + np.sin(w) * (R - r * 0.6), y0 + 0.36, H * (0.62 + 0.25 * mid) - 0.5 - 1.6 * r, r)
        # gilt leaves before the pipes' tops
        for i in range(n * 2):
            w = np.radians(180.0 * (i + 0.5) / (n * 2))
            with b.at(move(x - np.cos(w) * R * 1.0, top, z0 + np.sin(w) * R * 1.0), turn("y", -90 + 180.0 * (i + 0.5) / (n * 2))):
                L = 0.62 if i % 2 else 0.44
                t = np.linspace(0, 1, 9)
                wd = 0.105 * R / 0.7 * np.sin(np.pi * np.clip(t * 0.92 + 0.08, 0, 1)) ** 0.7
                u = np.linspace(-1, 1, 7)
                G = np.stack([u[None] * wd[:, None], np.repeat(-L * t[:, None], 7, 1), 0.05 + 0.10 * t[:, None] ** 2 + 0.05 * (1 - u[None] ** 2) * np.sin(np.pi * t[:, None])], -1)
                b.sheet(G[::-1], 0.014, gold)
        # finials: an urn on the side towers, a sunburst on the middle one
        t = top + 0.56
        if x:
            b.lathe(np.array([(0, 0), (0.16, 0), (0.17, 0.05), (0.07, 0.10), (0.06, 0.16), (0.17, 0.30), (0.20, 0.42), (0.15, 0.52), (0.17, 0.56), (0.08, 0.64), (0.05, 0.72), (0.07, 0.78), (0, 0.86)]) + (0, t), gold, 32, warp=lambda G: G + (x, 0, 0.1))
        else:
            with b.at(move(0, t + 0.62, 0.12)):
                with b.at(turn("x", 90)):
                    b.lathe([(0, -0.05), (0.22, -0.05), (0.24, 0), (0.20, 0.05), (0.12, 0.09), (0, 0.10)], gold, 40)
                for i in range(24):
                    L = 0.62 if i % 2 == 0 else 0.42
                    with b.at(turn("z", 15 * i)):
                        b.plate([(-0.035, 0.20), (0.035, 0.20), (0.0, L)], 0.03, gold, bevel=0.006)
            b.lathe([(0, t - 0.02), (0.20, t - 0.02), (0.20, t + 0.05), (0.06, t + 0.09), (0.05, t + 0.40), (0, t + 0.40)], gold, 24, warp=lambda G: G + (0, 0, 0.1))
    for s in (-1, 1):                                            # the flats: two storeys of small pipes
        x0, w = s * 1.19, 0.52
        for lv, (ya, h, n) in enumerate(((y0 + 0.30, 1.85, 6), (y0 + 2.45, 1.30, 8))):
            b.box((x0, ya - 0.06, -0.05), (0.66, 0.14, 0.55), wal, 0.015, "x")
            b.box((x0, ya + 0.02, 0.21), (0.66, 0.03, 0.06), gold, 0.008, "x")
            r = w / n * 0.46
            for i in range(n):
                k = i if s > 0 else n - 1 - i
                pipe(x0 + (i - (n - 1) / 2) * w / n, 0.05, ya, (h - 0.55 - 1.6 * r) * (0.95 - 0.42 * k / (n - 1)) * 0.95, r, 14)
        b.box((x0, y0 + 4.02, -0.10), (0.70, 0.20, 0.62), wal, 0.02, "x")
        b.box((x0, y0 + 4.14, -0.08), (0.74, 0.05, 0.70), gold, 0.012, "x")
        for q in (-1, 1):                                        # a scroll on it
            a = np.linspace(0, 2.6 * np.pi, 40)
            rr = 0.19 * np.exp(-0.21 * a)
            P = np.stack([x0 + q * (0.14 - np.cos(a) * rr * 1.0), y0 + 4.36 + np.sin(a) * rr, 0 * a + 0.02], 1)
            b.pipe(P, np.linspace(0.045, 0.022, 40), gold, 10)
        for i in range(5):                                       # carved leaves over the lower pipes
            t = np.linspace(0, 1, 7)
            u = np.linspace(-1, 1, 5)
            wd = 0.062 * np.sin(np.pi * np.clip(t * 0.9 + 0.1, 0, 1)) ** 0.7
            for yt in (y0 + 2.36, y0 + 3.92):
                G = np.stack([x0 + (i - 2) * 0.115 + u[None] * wd[:, None], np.repeat(yt - (0.24 + 0.09 * (i % 2)) * t[:, None], 5, 1), 0.19 + 0.04 * t[:, None] + 0.03 * (1 - u[None] ** 2)], -1)
                b.sheet(G[::-1], 0.012, gold)


# ---- the devices ----------------------------------------------------------------------------------------------------
def jukebox(b):
    """A jukebox of the forties: a round-shouldered walnut case, tubes of light round its front, the records behind a
    window, two rows of buttons and a chrome grille."""
    wal = wood("walnut", 0.8, 0.25, 0.8)
    chrome = metal("d9dde0", 0.10, 0.4, grime=0.35, dents=0.1)
    cream = paint("efe3c0", 0.25, 0.4)
    W, H, D = 0.86, 1.50, 0.62

    def arch(w, h, n=28):
        """A door shape: straight sides, a round top."""
        r = w / 2
        return np.concatenate([[(-r, 0.0)], [(r, 0.0)], arc(0, h - r, r, 0, 180, n)])
    b.plate(arch(W, H) + (0, 0.06), D, wal, bevel=0.03)
    b.plate(rect(W + 0.06, 0.12, 0.02) + (0, 0.07), D + 0.06, chrome, bevel=0.012)
    f = D / 2
    # the tubes of light: three arches, one within the other
    for k, (inset, r, tone) in enumerate(((0.055, 0.032, "ff8a2a"), (0.125, 0.027, "ffd24a"), (0.185, 0.022, "e8364f"))):
        w = W / 2 - inset
        top = 0.06 + H - W / 2
        P = np.concatenate([[(-w, y) for y in np.linspace(0.16, top, 16)], arc(0, top, w, 180, 0, 33)[1:-1], [(w, y) for y in np.linspace(top, 0.16, 16)]])
        P = np.c_[P, np.full(len(P), f + 0.012)]
        c0, c1 = rgb(tone), rgb("fff1cf")

        def light(p, c0=c0, c1=c1, k=k):                          # bubbles climbing in it
            d, e, i = cells(p.p * np.float32([42, 30, 42]) + k * 7)
            m = step(0.34, 0.20, d) * (i > 0.45)
            return dict(col=mix(np.broadcast_to(c0, p.p.shape) * (0.92 + 0.10 * noise(p.p * 6))[:, None], c1, 0.75 * m), rough=np.full(len(p.p), 0.12), emis=np.full(len(p.p), 0.75))
        b.pipe(P, r, light, 14, caps=False)
        for s in (-1, 1):
            for y in (0.16, 0.62, top):
                b.box((s * w, y, f + 0.012), (2 * r + 0.012, 0.045, 2 * r + 0.018), chrome, 0.008)
        b.box((0, top + w, f + 0.012), (0.06, 2 * r + 0.012, 2 * r + 0.018), chrome, 0.008)
    # the window: the record, the arm, the row of discs
    wi, ti = W / 2 - 0.225, 0.06 + H - W / 2
    win = np.concatenate([[(-wi, 0.86), (wi, 0.86)], arc(0, ti, wi, 0, 180, 24)])
    with b.at(move(0, 0, f + 0.002)):
        b.plate(win, 0.006, paint("2a1420", 0.6), back=False)
        b.sweep(np.c_[np.concatenate([win, win[:1]]), np.zeros(len(win) + 1)][:-1], ring(8, 0.011), chrome, closed=True, soft=True)
    groove = lambda p: dict(col=np.broadcast_to(np.float32([0.025, 0.025, 0.03]), p.q.shape) * (1 + 0.3 * noise(np.stack([np.hypot(p.q[:, 0], p.q[:, 2]) * 700, 0 * p.ao, 0 * p.ao], 1)))[:, None],
                            rough=np.full(len(p.q), 0.25), z=0.0004 * noise(np.stack([np.hypot(p.q[:, 0], p.q[:, 2]) * 700, 0 * p.ao, 0 * p.ao], 1)))
    with b.at(move(0.03, 1.13, f + 0.020), turn("x", 90 - 18)):
        b.lathe([(0, 0), (0.125, 0), (0.127, 0.002), (0.125, 0.004), (0.045, 0.004), (0, 0.004)], groove, 64)
        b.lathe([(0, 0.004), (0.043, 0.004), (0.043, 0.0052), (0, 0.0052)], paint("c8302a", 0.5), 40)
        b.lathe([(0, 0.005), (0.004, 0.005), (0.004, 0.016), (0, 0.018)], chrome, 10)
    b.pipe(curve([(0.165, 1.02, f + 0.03), (0.150, 1.12, f + 0.055), (0.105, 1.165, f + 0.045)], 15), 0.006, chrome, 8)
    b.box((0.10, 1.165, f + 0.045), (0.035, 0.016, 0.016), cream, 0.004)
    for i in range(12):
        x = -0.17 + 0.0105 * i
        with b.at(move(x, 0.975, f + 0.022), turn("z", 90), turn("x", 0)):
            b.lathe([(0, 0), (0.060, 0), (0.060, 0.004), (0, 0.004)], paint(["1a1a1d", "7a1f1c", "1a1a1d", "1d3b66"][i % 4], 0.3), 20)
    # title strips and buttons
    im, d = canvas(1024, 256, "f3ead2", 255)
    names = ["MOONLIGHT WALTZ", "RIVER STREET", "PAPER LANTERNS", "SLOW TRAIN HOME", "BLUE KITCHEN", "SUNDAY SHOES", "HARBOUR LIGHTS", "LAZY COMET", "TWO DIMES", "VELVET RAIN", "GREEN DOOR INN", "LAST CALL"]
    fo = font(25, "narrow")
    for i, n in enumerate(names):
        x, y = (i % 4) * 256, (i // 4) * 85
        d.rectangle([x + 5, y + 4, x + 250, y + 80], outline=(170, 40, 36, 255), width=4)
        d.text((x + 128, y + 42), n, font=fo, fill=(40, 34, 30, 255), anchor="mm")
        d.text((x + 22, y + 22), "ABCD"[i % 4] + str(i // 4 + 1), font=font(20, "narrow"), fill=(170, 40, 36, 255), anchor="mm")
    with b.at(move(0, 0.775, f + 0.035), turn("x", -34)):
        b.box((0, 0, 0), (0.46, 0.115, 0.03), chrome, 0.006, "x")
        b.box((0, 0.004, 0.012), (0.43, 0.090, 0.012), paint("f3ead2", 0.4), 0.002, "x")
    b.parts and None
    strips = decal(paint("f3ead2", 0.35), im, (-0.21, 0.735), (0.21, 0.815))
    with b.at(move(0, 0.775, f + 0.048), turn("x", -34)):
        b.box((0, 0.004, 0.008), (0.425, 0.092, 0.006), strips, 0.0, "x")
    b.box((0, 0.685, f + 0.045), (0.50, 0.075, 0.08), chrome, 0.012, "x")
    for i in range(12):
        x = (i - 5.5) * 0.037
        for j in range(2):
            b.box((x, 0.700 - 0.032 * j, f + 0.088), (0.026, 0.020, 0.018), paint(["f1e8cf", "c9302a"][j], 0.25, 0.1), 0.005, "x")
    # the grille: chrome ribs before red cloth, a fan of bars
    b.box((0, 0.40, f + 0.004), (0.47, 0.44, 0.012), cloth("9c2320", 0.3, 0.012), 0.0)
    for s in (-1, 1):
        for i in range(7):
            x = s * (0.02 + 0.0335 * i)
            top_ = 0.62
            b.sweep(curve([(0.35 * x, 0.18, f + 0.020), (0.6 * x, 0.30, f + 0.030), (x, 0.46, f + 0.026), (x * 1.04, top_, f + 0.018)], 17), rect(0.010, 0.012, 0.003), chrome, up=(0, 0, 1))
    b.box((0, 0.40, f + 0.022), (0.018, 0.46, 0.022), chrome, 0.004)
    for y in (0.18, 0.62):
        b.box((0, y, f + 0.018), (0.52, 0.028, 0.040), chrome, 0.008, "x")
    with b.at(move(0, 0.30, f + 0.036), turn("x", 90)):
        b.lathe([(0, 0), (0.055, 0), (0.060, 0.006), (0.050, 0.014), (0.030, 0.012), (0, 0.022)], chrome, 40)
        b.lathe([(0, 0.0135), (0.028, 0.0135), (0.020, 0.024), (0, 0.027)], glow("ff4a30", 0.8), 24)
    # shoulders and sides: chrome bands, a coin slot
    for z in (-0.18, 0.05):
        P = np.concatenate([[(-W / 2 - 0.004, y) for y in np.linspace(0.14, ti, 9)], arc(0, ti, W / 2 + 0.004, 180, 0, 33)[1:-1], [(W / 2 + 0.004, y) for y in np.linspace(ti, 0.14, 9)]])
        b.sweep(np.c_[P, np.full(len(P), z)], rect(0.014, 0.030, 0.005), chrome, up=(0, 0, 1))
    for sx in (-1, 1):
        for sz in (-1, 1):
            b.lathe([(0, 0), (0.035, 0), (0.042, 0.01), (0.030, 0.03), (0, 0.03)], chrome, 16, warp=lambda G, sx=sx, sz=sz: G + (sx * (W / 2 - 0.05), -0.01, sz * (D / 2 - 0.05)))


def _vu(name):
    """The face of a level meter."""
    im, d = canvas(400, 260, "f4e6b8", 255)
    ink, red = (30, 26, 22, 255), (196, 40, 32, 255)
    d.arc([40, 70, 360, 390], 218, 288, fill=ink, width=5)
    d.arc([40, 70, 360, 390], 288, 322, fill=red, width=11)
    for i, t in enumerate(("20", "10", "7", "5", "3", "0", "3")):
        a = np.radians(218 + (322 - 218) * (0, .27, .42, .54, .66, .80, .98)[i])
        c, s = np.cos(a), np.sin(a)
        d.line([(200 + 160 * c, 230 + 160 * s), (200 + 178 * c, 230 + 178 * s)], fill=red if i > 5 else ink, width=5)
        d.text((200 + 197 * c, 230 + 197 * s), t, font=font(24, "narrow"), fill=red if i > 5 else ink, anchor="mm")
    d.text((200, 170), "VU", font=font(44), fill=ink, anchor="mm")
    d.text((200, 235), name, font=font(20, "narrow"), fill=ink, anchor="mm")
    a = np.radians(256)
    d.line([(200, 260), (200 + 165 * np.cos(a), 260 + 165 * np.sin(a))], fill=ink, width=4)
    return im


def tape_deck(b):
    """A cassette deck of the late seventies: brushed front, the cassette behind its window, two level meters, five
    keys, knobs with a knurl."""
    alu = metal("c9ccce", 0.32, 0.6, grime=0.25, dents=0.05)
    black, case = paint("141416", 0.4, 0.4), paint("222326", 0.55, 0.4)
    knob = metal("d4d6d8", 0.22, 0.2, grime=0.3, brushed=1.0)
    W, H, D = 0.44, 0.15, 0.30
    im, d = canvas(2200, 750, "c9ccce", 0)
    ink = (40, 42, 46, 255)
    for x, y, t, s in ((200, 40, "STEREO CASSETTE DECK", 32), (1190, 520, "L", 40), (1560, 520, "R", 40), (1830, 95, "INPUT", 28), (1830, 395, "OUTPUT", 28), (2060, 95, "BIAS", 26), (2060, 300, "EQ", 26),
                       (2060, 505, "NOISE RED.", 26), (110, 640, "POWER", 24), (1110, 640, "PHONES", 24)):
        d.text((x, y), t, font=font(s, "narrow"), fill=ink, anchor="lm" if x == 200 else "mm")

    def brushed(p):
        r = alu(p)
        h = noise(np.stack([p.p[:, 0] * 14, p.p[:, 1] * 2600, 0 * p.ao], 1))
        r["col"] = r["col"] * (1 + 0.045 * h)[:, None]
        r["z"] = r["z"] + 0.00002 * h
        return r
    f = D / 2
    b.box((0, H / 2, -0.004), (W - 0.012, H - 0.012, D - 0.01), case, 0.004, "x")
    b.box((0, H / 2, f), (W, H, 0.010), decal(brushed, im, (-W / 2, 0), (W / 2, H), where=lambda p: p.n[:, 2] > 0.7), 0.002, "x")
    for i in range(9):                                           # louvres in the lid
        b.box((0.06, H - 0.005, -0.10 + 0.020 * i), (0.22, 0.003, 0.010), black, 0.001, "x")
    # the cassette bay
    x0, y0, w, h = -0.108, 0.086, 0.150, 0.098
    F = f + 0.005
    b.box((x0, y0, F + 0.002), (w, h, 0.012), black, 0.003, "x")
    b.box((x0, y0, F + 0.0085), (0.104, 0.066, 0.004), paint("e9e4d6", 0.4, 0.1), 0.002, "x")
    lab, d = canvas(900, 520, "efe9da", 255)
    for i, c in enumerate(("c8402c", "e08a2c", "e8c23a")):
        d.rectangle([0, 330 + i * 42, 900, 372 + i * 42], fill=tuple(int(v * 255) for v in rgb(c)) + (255,))
    d.rectangle([190, 200, 710, 330], fill=(24, 22, 24, 255))
    for y in (70, 125):
        d.line([(60, y), (840, y)], fill=(120, 130, 150, 255), width=4)
    d.text((64, 46), "A   NIGHT DRIVE  60", font=font(46, "narrow"), fill=(34, 40, 80, 255), anchor="lm")
    d.text((64, 160), "C-90   TYPE I", font=font(40, "narrow"), fill=(60, 56, 52, 255), anchor="lm")
    b.box((x0, y0 + 0.004, F + 0.011), (0.092, 0.050, 0.0016), decal(paint("efe9da", 0.45, 0.1), lab, (x0 - 0.046, y0 - 0.021), (x0 + 0.046, y0 + 0.029)), 0.0, "x")
    for s in (-1, 1):
        with b.at(move(x0 + s * 0.0215, y0 + 0.0035, F + 0.0118), turn("x", 90)):
            b.lathe([(0.0035, 0), (0.0066, 0), (0.0066, 0.0012), (0.0035, 0.0012), (0.0035, 0)], paint("f2f2ee", 0.4), 24)
            for i in range(6):
                with b.at(turn("y", 60 * i)):
                    b.box((0, 0.0009, 0.0031), (0.0011, 0.0016, 0.0016), paint("f2f2ee", 0.4), 0.0002)
    for q, sz in (((x0, y0 + h / 2 - 0.004, F + 0.013), (w, 0.008, 0.008)), ((x0, y0 - h / 2 + 0.004, F + 0.013), (w, 0.008, 0.008)),
                  ((x0 - w / 2 + 0.004, y0, F + 0.013), (0.008, h, 0.008)), ((x0 + w / 2 - 0.004, y0, F + 0.013), (0.008, h, 0.008))):
        b.box(q, sz, alu, 0.0015, "x" if sz[0] > sz[1] else "y")
    # keys
    for i in range(6):
        x = x0 - 0.0625 + 0.025 * i
        b.box((x, 0.019, F + 0.010), (0.0225, 0.018, 0.022), paint("c42a22", 0.3, 0.1) if i == 0 else knob if i != 5 else paint("2a2a2e", 0.35), 0.0025, "x")
        tri = [(-0.003, -0.003), (0.004, 0), (-0.003, 0.003)]
        with b.at(move(x, 0.019, F + 0.0212)):
            if i in (2, 3):
                b.plate(np.array(tri) * (1.0 if i == 3 else -1.0), 0.0006, black, back=False)
                b.plate(np.array(tri) * (1.0 if i == 3 else -1.0) + (0.0045 if i == 3 else -0.0045, 0), 0.0006, black, back=False)
            elif i == 1:
                b.plate(np.array(tri) * 1.2, 0.0006, black, back=False)
            elif i == 4:
                b.box((0, 0, 0), (0.0065, 0.0065, 0.0006), black)
            elif i == 0:
                b.lathe([(0, 0), (0.0033, 0), (0.0033, 0.0005), (0, 0.0005)], paint("f2ece0", 0.4), 16, warp=lambda G: np.stack([G[..., 0], -G[..., 2], G[..., 1]], -1))
    # meters
    for i, n in enumerate(("LEFT", "RIGHT")):
        x = 0.022 + 0.074 * i
        b.box((x, 0.098, F + 0.002), (0.068, 0.052, 0.008), black, 0.002, "x")
        b.box((x, 0.098, F + 0.0062), (0.060, 0.042, 0.001), decal(paint("f4e6b8", 0.25, 0.1), _vu(n), (x - 0.030, 0.077), (x + 0.030, 0.119), emis=0.35), 0.0, "x")
    for i in range(10):                                          # a row of lamps under them
        b.box((-0.004 + 0.0125 * i, 0.063, F + 0.001), (0.009, 0.005, 0.003), glow("3ddc5a" if i < 7 else "ff4030", 0.9), 0.001, "x")
    # knobs and switches
    for x, y, r in ((0.146, 0.110, 0.017), (0.146, 0.048, 0.017)):
        with b.at(move(x, y, F), turn("x", 90)):
            b.lathe([(0, 0), (r + 0.003, 0), (r + 0.003, 0.002), (r, 0.003)], black, 40)
            b.sweep([(0, 0.002, 0), (0, 0.021, 0)], np.concatenate([[(np.cos(a) * r * k, np.sin(a) * r * k) for k in (1.0, 0.965)] for a in np.linspace(0, 2 * np.pi, 48, endpoint=False)]).reshape(-1, 2) * (1, 1), knob, up=None)
            b.lathe([(0, 0.021), (r * 0.96, 0.021), (r * 0.90, 0.0225), (0, 0.0225)], knob, 40)
            b.box((0, 0.0228, -r * 0.6), (0.0014, 0.0008, r * 0.5), black)
    for i in range(3):
        y = 0.122 - 0.0415 * i
        b.box((0.192, y - 0.004, F + 0.001), (0.020, 0.009, 0.003), black, 0.001, "x")
        b.box((0.192 + 0.005 * (i - 1), y - 0.004, F + 0.007), (0.006, 0.007, 0.012), knob, 0.001, "z")
    for x, r in ((0.002, 0.0062), (0.022, 0.0062)):
        with b.at(move(x, 0.040, F), turn("x", 90)):
            b.lathe([(r * 0.55, 0.0005), (r * 0.55, 0.004), (r, 0.004), (r, 0)][::-1], knob, 24)
            b.lathe([(0, 0.0008), (r * 0.56, 0.0008)][::-1], black, 16)
    b.box((-0.197, 0.045, F + 0.006), (0.018, 0.012, 0.012), knob, 0.002, "x")
    for sx in (-1, 1):
        for sz in (-1, 1):
            b.lathe([(0, -0.012), (0.016, -0.012), (0.018, -0.008), (0.015, 0.002), (0, 0.002)], black, 20, warp=lambda G, sx=sx, sz=sz: G + (sx * 0.18, 0, sz * 0.11))
    # the back: a plate with sockets
    b.box((0, H / 2, -f - 0.001), (W - 0.06, H - 0.04, 0.004), alu, 0.001, "x")
    for i in range(4):
        with b.at(move(-0.15 + 0.03 * i, 0.085, -f - 0.003), turn("x", -90)):
            b.lathe([(0, 0), (0.006, 0), (0.006, 0.010), (0.0035, 0.010), (0.0035, 0.004), (0, 0.004)], knob, 18)


def modular(b):
    """A modular synthesizer: two rows of modules in an oak case, knobs, sockets, lamps, faders, a small screen, and the
    coloured cables that join them."""
    oak = wood("oak", 0.6, 0.45, 0.4)
    g = b.rng
    U, HP = 0.128, 0.00508
    W = 104 * HP
    capm = [paint("161618", 0.45, 0.1), paint("e9e6dd", 0.4, 0.1), paint("b8322a", 0.4, 0.1), paint("2c5f9e", 0.4, 0.1), paint("d8a024", 0.4, 0.1)]
    nut = metal("c6c9cc", 0.25, 0.1, grime=0.3)
    hole = paint("060606", 0.8)
    plates = ["c9ccce", "1c1c1f", "d8d4c6", "20262e", "b9bcbe", "2a2a2c", "e4e0d4"]
    rows = []
    sockets = []
    lean = -14
    for s in (-1, 1):                                            # the cheeks
        with b.at(move(s * (W / 2 + 0.012), 0, 0), turn("y", 90)):
            b.plate(np.array([(-0.118, 0.0), (0.118, 0.0), (0.124, 0.008), (0.122, 0.016), (0.052, 0.294), (0.046, 0.302), (0.038, 0.305), (-0.108, 0.305), (-0.115, 0.302), (-0.118, 0.295)]), 0.022, oak, bevel=0.003)
    b.box((0, 0.150, -0.070), (W, 0.29, 0.09), paint("17171a", 0.6, 0.3), 0.0, "x")
    b.box((0, 0.300, -0.036), (W, 0.010, 0.150), oak, 0.002, "x")
    b.box((0, 0.006, 0.0), (W, 0.012, 0.225), oak, 0.002, "x")
    f8 = font(26, "narrow")
    for row in range(2):
        base = move(0, 0.016 + 0.1415 * row, 0.1125 - 0.0355 * row)
        M = base @ turn("x", lean)
        with b.at(M):
            for y in (0.003, U + 0.003):
                b.box((0, y, -0.002), (W, 0.007, 0.010), nut, 0.001, "x")
        x = -52
        k = 0
        while x < 52:
            w = int(g.choice([4, 6, 8, 8, 10, 12, 14, 18]))
            if 52 - x - w < 4:
                w = 52 - x
            col = plates[int(g.integers(len(plates)))]
            dark = rgb(col).mean() < 0.4
            mw, cx = w * HP - 0.0004, (x + w / 2) * HP
            pw, ph = max(int(w * 36), 60), 910
            im, d = canvas(pw, ph, col, 255)
            ink = (232, 230, 222, 255) if dark else (30, 30, 34, 255)
            acc = tuple(int(v * 255) for v in rgb(str(g.choice(["d8452c", "2c8fb8", "e0a02c", "4fae5c", "b85fae"])))) + (255,)
            name = ["VCO", "VCF", "VCA", "LFO", "ENV", "MIX", "SEQ", "DELAY", "NOISE", "CLOCK", "RING", "FOLD", "QUANT", "S+H"][int(g.integers(14))]
            d.text((pw / 2, 44), name, font=font(34 if w > 5 else 24, "narrow"), fill=ink, anchor="mm")
            d.rectangle([0, 74, pw, 82], fill=acc)
            jobs = []
            nx = max(int(w // 4.2), 1)
            xs = (np.arange(nx) - (nx - 1) / 2) * mw / nx
            kind = g.random()
            y = 0.106
            if w >= 14 and kind < 0.6:
                jobs.append(("screen", 0, 0.094, min(mw * 0.62, 0.05)))
                y = 0.068
            elif w >= 10 and kind < 0.8:
                for q in np.linspace(-1, 1, max(int(w // 2.4), 3)):
                    jobs.append(("fader", q * (mw / 2 - 0.007), 0.088, 0))
                y = 0.060
            jacks = 2 if y > 0.08 or w > 8 else 1
            while y > 0.018 + 0.0145 * jacks:
                big = g.random() < 0.35
                for q in xs:
                    jobs.append(("knob", q, y, 0.0082 if big and nx < 4 else 0.0055))
                    if g.random() < 0.3:
                        jobs.append(("lamp", q + mw / nx * 0.36, y + 0.008, 0))
                y -= 0.0215 if big else 0.0175
            for j in range(jacks):
                for q in xs:
                    jobs.append(("jack", q, 0.014 + 0.0150 * j, 0))
            for t, q, yy, r in jobs:
                px, py = pw / 2 + q / mw * pw, ph - yy / U * ph
                s = pw / mw
                if t == "knob":
                    for a in np.radians(np.linspace(130, 410, 11)):
                        d.line([(px + np.cos(a) * (r + 0.0012) * s, py + np.sin(a) * (r + 0.0012) * s), (px + np.cos(a) * (r + 0.0026) * s, py + np.sin(a) * (r + 0.0026) * s)], fill=ink, width=2)
                if t == "jack" and yy < 0.02 and not dark:
                    d.rounded_rectangle([px - 0.0062 * s, py - 0.0066 * s, px + 0.0062 * s, py + 0.0066 * s], 8, fill=(40, 42, 48, 255))
            with b.at(M, move(cx, 0.006, 0.004)):
                lo = np.array([-mw / 2, 0.0, 0.0])
                # the picture is laid on in the plate's own frame: its corners are known there
                m = paint(col, 0.38, 0.4, dirt=0.3)
                arr = np.asarray(im, np.float32)[..., :3] / 255.0

                def face(p, arr=arr, mw=mw, m=m, T=np.linalg.inv(M @ move(cx, 0.006, 0.004))):
                    r = m(p)
                    q = p.p @ T[:3, :3].T + T[:3, 3]
                    u, v = np.clip(q[:, 0] / mw + 0.5, 0, 0.9999), np.clip(1 - q[:, 1] / U, 0, 0.9999)
                    c = np.stack([stuff.ndimage.map_coordinates(arr[..., i], [v * arr.shape[0] - 0.5, u * arr.shape[1] - 0.5], order=1, mode="nearest") for i in range(3)], 1)
                    r["col"] = r["col"] / rgb(col) * c if not dark else r["col"] * 0.15 + c * 0.9
                    return r
                b.box((0, U / 2, 0), (mw, U - 0.001, 0.002), face)
                for sx in (-1, 1):
                    for yy in (0.0035, U - 0.0035):
                        if w > 5 or sx < 0:
                            with b.at(move(sx * (mw / 2 - 0.0055) if w > 5 else 0, yy, 0.001), turn("x", 90)):
                                b.lathe([(0, 0), (0.0026, 0), (0.0024, 0.0010), (0, 0.0012)], nut, 10)
                for t, q, yy, r in jobs:
                    with b.at(move(q, yy, 0.001), turn("x", 90)):
                        if t == "knob":
                            c = capm[int(g.choice([0, 0, 0, 1, 2, 3, 4]))]
                            b.lathe([(0, 0), (r * 1.12, 0), (r * 1.08, 0.0025), (r * 0.94, 0.0035), (r * 0.80, 0.0125), (r * 0.70, 0.0135), (0, 0.0135)], c, 20)
                            with b.at(turn("y", float(g.uniform(-140, 140)))):
                                b.box((0, 0.0138, -r * 0.42), (0.0011, 0.0008, r * 0.62), capm[1] if c is not capm[1] else capm[0])
                        elif t == "jack":
                            b.lathe([(0.0017, 0.001), (0.0017, 0.0028), (0.0037, 0.0028), (0.0043, 0.0022), (0.0043, 0.0)][::-1], nut, 12)
                            b.lathe([(0, 0.0012), (0.0018, 0.0012)][::-1], hole, 8)
                            sockets.append((M @ move(cx, 0.006, 0.004) @ np.array([q, yy, 0.004, 1.0]))[:3])
                        elif t == "lamp":
                            b.lathe([(0, 0), (0.0014, 0), (0.0012, 0.0012), (0, 0.0018)], glow(str(g.choice(["ff3a28", "4dff6a", "ffb030", "50b4ff"])), 1.0), 8)
                        elif t == "fader":
                            b.box((0, 0.0004, 0), (0.0016, 0.0010, 0.052), hole)
                            b.box((0, 0.0045, float(g.uniform(-0.021, 0.021))), (0.0068, 0.008, 0.0095), capm[int(g.integers(5))], 0.0012)
                        elif t == "screen":
                            b.box((0, 0.0008, 0), (r + 0.006, 0.0030, 0.036), capm[0], 0.001)
                            wv = np.sin(np.linspace(0, 1, 200) * 6.283 * int(g.integers(2, 5))) * 0.35 * np.sin(np.linspace(0, 1, 200) * 3.1416)
                            si, sd = canvas(320, 210, "04140c", 255)
                            sd.line([(i * 1.6, 105 - 210 * wv[i] * 0.8) for i in range(200)], fill=(90, 255, 160, 255), width=5)
                            for gx in range(0, 320, 40):
                                sd.line([(gx, 0), (gx, 210)], fill=(10, 60, 40, 255))
                            sa = np.asarray(si, np.float32)[..., :3] / 255.0

                            def scr(p, sa=sa, r=r, T=np.linalg.inv(M @ move(cx, 0.006, 0.004) @ move(q, yy, 0))):
                                z = p.p @ T[:3, :3].T + T[:3, 3]
                                u, v = np.clip(z[:, 0] / r + 0.5, 0, 1), np.clip(0.5 - z[:, 1] / 0.030, 0, 1)
                                c = np.stack([stuff.ndimage.map_coordinates(sa[..., i], [v * 209, u * 319], order=1) for i in range(3)], 1)
                                return dict(col=c, rough=np.full(len(u), 0.12), emis=np.full(len(u), 1.0))
                            b.box((0, 0.0024, 0), (r, 0.0008, 0.030), scr)
            x += w
            k += 1
    # patch cables
    S = np.array(sockets)
    free = list(g.permutation(len(S)))
    tones = ["e8b21c", "d8342a", "2f7fd0", "3aa552", "e8e4da", "1b1b1e", "e0722a", "8b4fb8"]
    for i in range(15):
        a = S[free.pop()]
        c = min(free[:14], key=lambda j: abs(np.linalg.norm(S[j] - a) - g.uniform(0.06, 0.24)))
        free.remove(c)
        c = S[c]
        L = np.linalg.norm(c - a)
        out = np.array([0, 0.25, 0.97]) * (0.020 + 0.05 * g.random())
        sag = np.array([0, -1, 0]) * (0.012 + 0.32 * L * g.uniform(0.6, 1.2))
        m = paint(tones[i % 8], 0.4, 0.1)
        n0 = np.array([0, 0.24, 0.97])
        for e in (a, c):
            b.tube(e - n0 * 0.001, e + n0 * 0.016, 0.0040, m, 0.0032, 12)
        P = curve([a + n0 * 0.014, a + n0 * 0.026, a * 0.72 + c * 0.28 + out + 0.8 * sag, 0.5 * (a + c) + out * 1.25 + sag, a * 0.28 + c * 0.72 + out + 0.8 * sag, c + n0 * 0.026, c + n0 * 0.014], 41)
        P[:, 1] = np.maximum(P[:, 1], 0.020)                     # no lower than the case
        P[:, 2] = np.maximum(P[:, 2], 0.121 - (P[:, 1] - 0.016) * 0.245 + 0.004)      # before the panel, not through it
        b.pipe(P, 0.0019, m, 9)


THINGS = {
    "ConcertFork": (tuning_fork, 1024), "MetronomeCase": (metronome, 1024), "MetronomeRod": (metronome_rod, 512),
    "ChineseGong": (gong, 3072), "RideCymbal": (cymbal, 3072), "TongueDrum": (tongue_drum, 3072), "ChurchOrgan": (organ, 3072),
    "BubbleJukebox": (jukebox, 3072), "TapeDeck": (tape_deck, 3072), "PatchSynth": (modular, 3072)}
