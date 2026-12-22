#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""The material atlas of the shipyard: one 3072x3072 sheet per craft, drawn from numbers.

Every surface of a craft takes its picture from one of the regions below (a "trim sheet"), so a hull a kilometre long
still shows single windows: the engine loads one material per model, up to 3072 texels a side.  The sheet carries
  albedo      base colour
  height      relief in texels, turned into a tangent-space normal map
  rough/metal the glTF metallic-roughness pair
  emis        what shines by itself: windows, bay lights, running lights, drives

The numbers are chosen for size: a deck is DECK texels high and a window a few texels wide.  A builder maps metres to
texels with one factor (ppm, core.Craft), and the small windows are what says how large the hull is.
"""
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

SIZE = 3072
DECK = 24
# name: (x, y, w, h) in texels; the origin is the top left corner, as in the image file
REGIONS = {
    "plate": (0, 0, 1536, 1536),       # hull plating
    "deck": (0, 1536, 1536, 768),      # inhabited hull: rows of windows
    "dark": (0, 2304, 1536, 768),      # machinery: pipes, vents, boxes
    "rad": (1536, 0, 768, 384),        # radiator ribs
    "vane": (1536, 384, 768, 384),     # jump vanes: dark cells between bright conductors
    "can": (2304, 0, 768, 768),        # 3 x 3 cargo cans
    "truss": (1536, 768, 768, 384),    # bare frame metal
    "pipe": (1536, 1152, 768, 384),    # lagged pipes and foil
    "dock": (2304, 768, 768, 768),     # 2 x 2 dock faces
    "name": (1536, 1536, 1536, 512),   # the ship's name and registry on plating
    "accent": (1536, 2048, 768, 768),  # plating in the family's colour
    "solar": (2304, 2048, 768, 512),   # solar cells
    "glow": (2304, 2560, 384, 384),    # a drive seen from astern
    "light": (2688, 2560, 384, 384),   # 3 x 2 plain lamps
    "hazard": (1536, 2816, 768, 128),  # warning stripes
    "digit": (1536, 2944, 768, 128),   # the figures 0..9, for berths and hold doors
    "rock": (2304, 2944, 768, 128),    # asteroid regolith (stretched over large faces)
}
CANS = (3, 3)
DOCKS = (2, 2)
LAMPS = ("white", "warm", "red", "green", "amber", "blue")
PAD = 5                                 # texels kept clear of a region's border, against bleeding


def rgb(h):
    """A colour from its hex string, 0..1."""
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)])


class Canvas:
    """One region while it is drawn: the maps as float arrays and a few ways to change rectangles of them."""

    def __init__(self, w, h, col, rough=0.6, metal=0.4):
        self.w, self.h = w, h
        self.a = np.ones((h, w, 3)) * np.asarray(col)
        self.z = np.zeros((h, w))
        self.r = np.full((h, w), rough)
        self.m = np.full((h, w), metal)
        self.e = np.zeros((h, w))

    def rect(self, x, y, w, h, col=None, mul=None, dz=None, z=None, rough=None, metal=None, emis=None):
        x0, y0, x1, y1 = max(int(x), 0), max(int(y), 0), min(int(x + w), self.w), min(int(y + h), self.h)
        if x1 <= x0 or y1 <= y0:
            return
        s = (slice(y0, y1), slice(x0, x1))
        if col is not None:
            self.a[s] = col
        if mul is not None:
            self.a[s] *= mul
        if dz is not None:
            self.z[s] += dz
        if z is not None:
            self.z[s] = z
        if rough is not None:
            self.r[s] = rough
        if metal is not None:
            self.m[s] = metal
        if emis is not None:
            self.e[s] = emis

    def frame(self, x, y, w, h, t, **k):
        """The border of a rectangle, t texels wide."""
        self.rect(x, y, w, t, **k)
        self.rect(x, y + h - t, w, t, **k)
        self.rect(x, y + t, t, h - 2 * t, **k)
        self.rect(x + w - t, y + t, t, h - 2 * t, **k)

    def disc(self, cx, cy, r, r0=0.0, **k):
        """A disc or, with r0, an annulus."""
        x0, y0, x1, y1 = max(int(cx - r), 0), max(int(cy - r), 0), min(int(cx + r + 1), self.w), min(int(cy + r + 1), self.h)
        if x1 <= x0 or y1 <= y0:
            return
        yy, xx = np.mgrid[y0:y1, x0:x1]
        d = np.hypot(xx - cx, yy - cy)
        q = (d <= r) & (d >= r0)
        s = (slice(y0, y1), slice(x0, x1))
        for arr, v in ((self.a, k.get("col")), (self.r, k.get("rough")), (self.m, k.get("metal")), (self.e, k.get("emis"))):
            if v is not None:
                arr[s][q] = v
        if k.get("mul") is not None:
            self.a[s][q] *= k["mul"]
        if k.get("dz") is not None:
            self.z[s][q] += k["dz"]

    def mask(self, m, col, rough=None, metal=None, emis=None, alpha=1.0):
        """Paint through a mask 0..1."""
        q = (m * alpha)[..., None]
        self.a = self.a * (1 - q) + np.asarray(col) * q
        if rough is not None:
            self.r = self.r * (1 - q[..., 0]) + rough * q[..., 0]
        if metal is not None:
            self.m = self.m * (1 - q[..., 0]) + metal * q[..., 0]
        if emis is not None:
            self.e = np.maximum(self.e, q[..., 0] * emis)


def noise(rng, h, w, cell, octaves=4):
    """Smooth noise 0..1, its coarsest cells `cell` texels wide."""
    out, amp, tot = np.zeros((h, w)), 1.0, 0.0
    for _ in range(octaves):
        gh, gw = int(np.ceil(h / cell)) + 3, int(np.ceil(w / cell)) + 3
        g = rng.random((gh, gw))
        yy = np.arange(h) / cell + 1
        xx = np.arange(w) / cell + 1
        out += amp * ndimage.map_coordinates(g, np.meshgrid(yy, xx, indexing="ij"), order=1)
        tot += amp
        amp *= 0.55
        cell = max(cell / 2.1, 1.5)
    return out / tot


def split(rng, x, y, w, h, lo, module, out):
    """Cut a rectangle into panels on a module grid, down to about `lo` texels."""
    can_x, can_y = w >= 2 * lo, h >= 2 * lo
    big = max(w, h)
    if (not can_x and not can_y) or (big < 5 * lo and rng.random() < 0.22):
        out.append((x, y, w, h))
        return
    along_x = can_x and (not can_y or rng.random() < w / (w + h))
    n = (w if along_x else h) // module
    k = int(np.clip(round(n * rng.choice([0.5, 0.5, 0.33, 0.66, 0.25])), 1, n - 1)) * module
    if along_x:
        split(rng, x, y, k, h, lo, module, out)
        split(rng, x + k, y, w - k, h, lo, module, out)
    else:
        split(rng, x, y, w, k, lo, module, out)
        split(rng, x, y + k, w, h - k, lo, module, out)


def font(px):
    """A plain stencil-like face; Windows' Bahnschrift, else whatever Pillow brings."""
    for f in ("bahnschrift.ttf", "arialbd.ttf", "DejaVuSans-Bold.ttf"):
        try:
            return ImageFont.truetype(f, px)
        except OSError:
            pass
    return ImageFont.load_default(px)


def text_mask(w, h, items):
    """Text as a mask 0..1: items are (text, x, y, height in texels[, anchor])."""
    im = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(im)
    for it in items:
        d.text((it[1], it[2]), it[0], font=font(it[3]), fill=255, anchor=it[4] if len(it) > 4 else "la")
    return np.asarray(im, float) / 255.0


def vents(c, x, y, w, h, vertical=False, pitch=6):
    """A sunken field of slats."""
    c.rect(x, y, w, h, mul=0.55, dz=-3, rough=0.7)
    for t in range(2, (w if vertical else h) - 3, pitch):
        if vertical:
            c.rect(x + t, y + 2, pitch // 2, h - 4, mul=1.6, dz=2.5)
        else:
            c.rect(x + 2, y + t, w - 4, pitch // 2, mul=1.6, dz=2.5)


def windows(c, rng, x, y, w, h, lit, tone, pitch=(9, 14), ww=(3, 6), gain=1.0):
    """One row of windows in a strip: runs of equal panes, some dark, some blank wall between."""
    px = x + int(rng.integers(2, 10))
    while px < x + w - 12:
        run = int(rng.integers(3, 22))
        p, pw = int(rng.integers(*pitch)), int(rng.integers(*ww))
        hh = max(int(h * rng.choice([0.3, 0.36, 0.42])), 4)
        yy = y + (h - hh) // 2
        mood = rng.random()
        for _ in range(run):
            if px + pw > x + w - 4:
                break
            on = rng.random() < lit * (1.35 if mood > 0.35 else 0.35)
            if on:
                t = tone[int(rng.integers(len(tone)))] * rng.uniform(0.75, 1.0)
                c.rect(px, yy, pw, hh, col=t, dz=-1.5, rough=0.2, metal=0.0, emis=gain * rng.uniform(0.35, 1.0))
            else:
                c.rect(px, yy, pw, hh, col=(0.035, 0.045, 0.06), dz=-1.5, rough=0.12, metal=0.0)
            px += p
        px += int(rng.integers(8, 70))


def plating(rng, w, h, col, tone, lo=48, patch=0.05, patch_col=None, detail=0.6, win=0.05, seam=0.62):
    """Hull plating: panels of many sizes, seams, a few hatches, vents, conduits and lonely windows."""
    c = Canvas(w, h, col, 0.55, 0.45)
    ps = []
    split(rng, 0, 0, w, h, lo, 16, ps)
    for x, y, pw, ph in ps:
        k = rng.uniform(0.86, 1.08)
        kw = dict(mul=k, dz=rng.choice([0, 0, 1.2, -1.2, 2.2]), rough=float(np.clip(rng.normal(0.55, 0.09), 0.3, 0.8)))
        c.rect(x, y, pw, ph, **kw)
        if rng.random() < patch and patch_col is not None:
            c.rect(x, y, pw, ph, col=patch_col[int(rng.integers(len(patch_col)))] * rng.uniform(0.8, 1.05))
        c.frame(x, y, pw, ph, 1, mul=seam, dz=-2.0, rough=0.8)
        q = rng.random()
        if q < detail * 0.22 and min(pw, ph) > 40:       # a second, inset plate
            i = int(rng.integers(5, 12))
            c.rect(x + i, y + i, pw - 2 * i, ph - 2 * i, mul=rng.uniform(0.9, 1.1), dz=rng.choice([-1.6, 1.6]))
        elif q < detail * 0.36 and min(pw, ph) > 36:     # louvres
            vw, vh = int(min(pw * 0.6, 90)), int(min(ph * 0.6, 60))
            vents(c, x + (pw - vw) // 2, y + (ph - vh) // 2, vw, vh, rng.random() < 0.4)
        elif q < detail * 0.46 and min(pw, ph) > 30:     # a round hatch
            r = min(pw, ph) * rng.uniform(0.18, 0.3)
            c.disc(x + pw / 2, y + ph / 2, r, mul=0.8, dz=1.5)
            c.disc(x + pw / 2, y + ph / 2, r, r - 2, mul=0.6, dz=-2)
        elif q < detail * 0.62:                          # conduits along the panel
            for i in range(int(rng.integers(1, 5))):
                yy = y + 6 + i * 6
                if yy < y + ph - 6:
                    c.rect(x + 3, yy, pw - 6, 3, mul=rng.uniform(0.7, 1.15), dz=2.6)
        elif q < detail * 0.62 + win and pw > 60:        # a watch room
            c.rect(x + 6, y + ph // 2 - 8, pw - 12, 16, mul=0.7, dz=-1)
            windows(c, rng, x + 6, y + ph // 2 - 8, pw - 12, 16, 0.7, tone)
        elif q > 0.93:                                   # rivet lines
            for xx in range(x + 5, x + pw - 5, 9):
                c.rect(xx, y + 4, 2, 2, mul=0.75, dz=1.2)
                c.rect(xx, y + ph - 6, 2, 2, mul=0.75, dz=1.2)
    return c, ps


def wear(c, rng, amount=1.0):
    """Age: broad stains, fine speckle, pale scuffs on the raised edges."""
    n = noise(rng, c.h, c.w, 190, 5)
    f = noise(rng, c.h, c.w, 14, 3)
    c.a *= (1.0 - amount * 0.42 * np.clip(n - 0.42, 0, 1) - amount * 0.16 * (f - 0.4))[..., None]
    gy, gx = np.gradient(ndimage.gaussian_filter(c.z, 0.8))
    edge = np.clip(np.hypot(gx, gy) - 0.35, 0, 1.2) * (f > 0.55)
    c.a = c.a * (1 - 0.28 * amount * edge[..., None]) + 0.28 * amount * edge[..., None] * 0.75
    c.r = np.clip(c.r + 0.18 * (n - 0.5) + 0.10 * (f - 0.5), 0.12, 0.95)


def machinery(rng, w, h, col, tone):
    """Dark works between the plating: blocks of pipes, louvres, boxes and drums."""
    c = Canvas(w, h, col, 0.5, 0.75)
    ps = []
    split(rng, 0, 0, w, h, 64, 16, ps)
    for x, y, pw, ph in ps:
        k = rng.uniform(0.7, 1.35)
        c.rect(x, y, pw, ph, mul=k, dz=rng.choice([-2, 0, 0, 2]))
        c.frame(x, y, pw, ph, 2, mul=0.45, dz=-3)
        q = rng.random()
        if q < 0.36:                                     # a bank of pipes
            vert = rng.random() < 0.5
            span, t = (pw if vert else ph), 4
            while t < span - 10:
                d = int(rng.choice([6, 8, 12, 18]))
                if t + d > span - 3:
                    break
                prof = np.sqrt(np.clip(1 - ((np.arange(d) + 0.5) / d * 2 - 1) ** 2, 0, 1))
                ton = col * rng.uniform(0.8, 2.0) if rng.random() < 0.8 else rgb(str(rng.choice(["8a5a34", "7b7f86", "a49a84"])))
                for i in range(d):
                    kw = dict(col=ton * (0.55 + 0.5 * prof[i]), dz=prof[i] * d * 0.42, metal=0.8, rough=0.4)
                    if vert:
                        c.rect(x + t + i, y + 3, 1, ph - 6, **kw)
                    else:
                        c.rect(x + 3, y + t + i, pw - 6, 1, **kw)
                for _ in range(int(rng.integers(0, 4))):  # clamps
                    o = int(rng.integers(6, max((ph if vert else pw) - 12, 7)))
                    if vert:
                        c.rect(x + t - 1, y + o, d + 2, 5, mul=0.6, dz=1.5)
                    else:
                        c.rect(x + o, y + t - 1, 5, d + 2, mul=0.6, dz=1.5)
                t += d + int(rng.integers(1, 7))
        elif q < 0.52:
            vents(c, x + 5, y + 5, pw - 10, ph - 10, rng.random() < 0.5, int(rng.choice([6, 8, 10])))
        elif q < 0.82:                                   # boxes on boxes
            for _ in range(int(pw * ph / 700)):
                bw, bh = int(rng.integers(6, 34)), int(rng.integers(6, 26))
                bx, by = x + int(rng.integers(3, max(pw - bw - 3, 4))), y + int(rng.integers(3, max(ph - bh - 3, 4)))
                c.rect(bx, by, bw, bh, mul=rng.uniform(0.75, 1.35), dz=rng.uniform(1, 4))
                c.frame(bx, by, bw, bh, 1, mul=0.7)
        else:                                            # a drum end
            r = min(pw, ph) * 0.42
            cx, cy = x + pw / 2, y + ph / 2
            c.disc(cx, cy, r, mul=1.3, dz=4)
            for f in (0.9, 0.66, 0.42):
                c.disc(cx, cy, r * f, r * f - 3, mul=0.5, dz=-3)
        if rng.random() < 0.10 and pw > 30:              # a service light
            c.rect(x + pw // 2, y + 5, 5, 3, col=tone[0], emis=1.0, metal=0.0)
    wear(c, rng, 1.1)
    return c


def decks(rng, w, h, col, tone, lit):
    """Inhabited hull: deck after deck of windows, broken by plain bands, galleries and pilasters."""
    c = Canvas(w, h, col, 0.55, 0.4)
    y = 0
    while y < h:
        kind = rng.random()
        if kind < 0.18:                                  # a structural band
            bh = DECK
            for x in range(0, w, 64):
                c.rect(x, y, 64, bh, mul=rng.uniform(0.8, 1.0), dz=1.5)
                c.frame(x, y, 64, bh, 1, mul=0.6, dz=-2)
        else:
            c.rect(0, y, w, DECK, mul=rng.uniform(0.9, 1.05))
            if kind > 0.94:                              # a gallery: one tall lit band
                c.rect(0, y + 3, w, DECK - 6, mul=0.7, dz=-2)
                windows(c, rng, 0, y, w, DECK, min(lit * 1.5, 0.95), tone, (8, 10), (6, 8))
            else:
                windows(c, rng, 0, y, w, DECK, lit, tone)
        c.rect(0, y, w, 1, mul=0.55, dz=-2)
        y += DECK
    for x in range(0, w, 128):                           # frames every so many metres
        if rng.random() < 0.75:
            c.rect(x, 0, 7, h, col=col * 0.8, dz=3, emis=0.0)
            c.rect(x + 7, 0, 1, h, mul=0.5)
    wear(c, rng, 0.8)
    return c


def make(spec, rng):
    """All regions of a craft's sheet.  spec: hull, accent, trim, cans (hex colours), name, registry, lit, age, tone."""
    hull, accent, dark = rgb(spec["hull"]), rgb(spec["accent"]), rgb(spec.get("dark", "2b2e34"))
    tone = [rgb(t) for t in spec.get("tone", ("ffd9a0", "ffe9cc", "dfe9ff"))]
    lit, age = spec.get("lit", 0.5), spec.get("age", 1.0)
    patches = [rgb(t) for t in spec.get("patches", ("8d8f90", "6f7478", "a39a88"))]
    out = {}

    c, _ = plating(rng, 1536, 1536, hull, tone, patch=0.05 + 0.10 * max(age - 0.8, 0), patch_col=patches)
    wear(c, rng, age)
    out["plate"] = c
    out["deck"] = decks(rng, 1536, 768, hull * 0.92, tone, lit)
    out["dark"] = machinery(rng, 1536, 768, dark, tone)

    c, _ = plating(rng, 768, 768, accent, tone, lo=64, detail=0.4, win=0.0)
    wear(c, rng, age * 1.2)
    out["accent"] = c

    c = Canvas(768, 384, rgb(spec.get("radiator", "b9bcc0")), 0.35, 0.6)
    for x in range(0, 768, 8):
        c.rect(x, 0, 3, 384, mul=0.62, dz=-3)
    for y in range(0, 384, 96):
        c.rect(0, y, 768, 5, col=hull * 0.6, dz=4)
    for x in range(0, 768, 192):
        c.rect(x, 0, 8, 384, col=hull * 0.6, dz=4)
    wear(c, rng, 0.7)
    out["rad"] = c

    vc = rgb(spec.get("vane", "30343c"))
    c = Canvas(768, 384, vc, 0.3, 0.85)
    for x in range(0, 768, 64):
        for y in range(0, 384, 48):
            c.rect(x, y, 64, 48, mul=rng.uniform(0.75, 1.3), dz=rng.choice([0, 1.5]))
            c.frame(x, y, 64, 48, 2, mul=0.5, dz=-2.5)
            c.rect(x + 8, y + 22, 48, 3, mul=1.8, dz=2)
    glow = rgb(spec.get("vane_glow", "7fb4ff"))
    for y in range(0, 384, 96):                          # the conductors, faintly charged
        c.rect(0, y + 46, 768, 4, col=glow, dz=3, emis=0.35, metal=0.0)
    wear(c, rng, 0.6)
    out["vane"] = c

    c = Canvas(768, 768, hull, 0.65, 0.35)
    tints = [rgb(t) for t in spec.get("cans", ("9a4b32", "3f5f7d", "b38a3a", "5c6b52", "8c8f92", "6d3f3a", "c9c6bd", "46525c", "a86a3c"))]
    for i in range(9):
        x, y, col = (i % 3) * 256, (i // 3) * 256, tints[i % len(tints)]
        c.rect(x, y, 256, 256, col=col, rough=0.62, metal=0.3)
        for t in range(12, 244, 12):
            c.rect(x + t, y + 14, 6, 228, mul=0.86, dz=-3)
        c.frame(x, y, 256, 256, 12, col=col * 0.62, dz=4)
        c.rect(x + 120, y, 10, 256, col=col * 0.62, dz=4)
        m = text_mask(768, 768, [("%s %03d" % (str(rng.choice(list("ACDFKLMRSTV"))), rng.integers(1000)), x + 26, y + 32, 42)])
        c.mask(m, (0.86, 0.84, 0.78), alpha=0.75)
        c.rect(x + 160, y + 190, 62, 34, col=(0.82, 0.78, 0.66), dz=0.5)
        if rng.random() < 0.4:
            c.rect(x + 28, y + 196, 40, 28, col=(0.85, 0.62, 0.10))
    wear(c, rng, 1.0 + 0.3 * age)
    out["can"] = c

    c = Canvas(768, 384, rgb(spec.get("trim", "777b80")), 0.45, 0.8)
    for x in range(0, 768, 48):
        c.rect(x, 0, 2, 384, mul=0.6, dz=-2)
        c.rect(x + 20, 0, 8, 384, mul=rng.uniform(0.85, 1.15), dz=1)
    wear(c, rng, 1.2)
    out["truss"] = c

    c = Canvas(768, 384, rgb(spec.get("foil", "b7a27a")), 0.4, 0.55)
    c.a *= (0.72 + 0.55 * noise(rng, 384, 768, 26, 3))[..., None]
    for x in range(0, 768, 64):
        c.rect(x, 0, 6, 384, col=rgb("6c7077"), dz=3, metal=0.9)
        if rng.random() < 0.25:
            c.rect(x + 6, 0, 58, 384, col=rgb("8b9096") * rng.uniform(0.7, 1.1))
    wear(c, rng, 0.8)
    out["pipe"] = c

    out["dock"] = dock_faces(rng, hull, accent, tone)
    out["name"] = name_plate(rng, spec, hull, tone, age)

    c = Canvas(768, 512, rgb("16203c"), 0.18, 0.5)
    for x in range(0, 768, 32):
        for y in range(0, 512, 32):
            c.rect(x, y, 32, 32, mul=rng.uniform(0.75, 1.35))
            c.frame(x, y, 32, 32, 1, col=(0.35, 0.38, 0.42), dz=-1)
    for x in range(0, 768, 256):
        c.rect(x, 0, 7, 512, col=(0.55, 0.56, 0.58), dz=3)
    for y in range(0, 512, 256):
        c.rect(0, y, 768, 7, col=(0.55, 0.56, 0.58), dz=3)
    out["solar"] = c

    dg = rgb(spec.get("drive", "a8ccff"))
    yy, xx = np.mgrid[0:384, 0:384]
    d = np.hypot(xx - 191.5, yy - 191.5) / 192.0
    core = np.clip(1.25 - 1.25 * d, 0, 1) ** 1.2
    c = Canvas(384, 384, dark, 0.4, 0.5)
    ang = np.arctan2(yy - 191.5, xx - 191.5)
    ribs = 0.78 + 0.22 * np.cos(ang * 24)
    c.a = (dg * (0.55 + 0.45 * core[..., None]) + 0.35 * core[..., None] ** 3) * ribs[..., None]
    c.a = np.clip(c.a, 0, 1)
    c.e = np.clip(core * ribs + 0.12, 0, 1)
    c.m[:] = 0.0
    out["glow"] = c

    c = Canvas(384, 384, (0, 0, 0), 0.5, 0.0)
    cols = {"white": "f4f7ff", "warm": "ffcf8a", "red": "ff3020", "green": "38ff7a", "amber": "ffa21e", "blue": "5a9cff"}
    for i, n in enumerate(LAMPS):
        c.rect((i % 3) * 128, (i // 3) * 192, 128, 192, col=rgb(cols[n]), emis=1.0)
    out["light"] = c

    c = Canvas(768, 128, (0.80, 0.60, 0.07), 0.6, 0.2)
    yy, xx = np.mgrid[0:128, 0:768]
    c.a[((xx + yy) // 32) % 2 == 0] = (0.05, 0.05, 0.05)
    wear(c, rng, 1.6)
    out["hazard"] = c

    c = Canvas(768, 128, rgb(spec["accent"]) * 0.55, 0.6, 0.2)
    c.mask(text_mask(768, 128, [(str(i), 38 + i * 76, 62, 112, "mm") for i in range(10)]), (0.92, 0.90, 0.82), alpha=0.95)
    wear(c, rng, 0.7)
    out["digit"] = c

    rc = rgb(spec.get("rock", "6b625a"))
    n = noise(rng, 128, 768, 60, 5)
    c = Canvas(768, 128, rc, 0.95, 0.0)
    c.a *= (0.55 + 0.9 * n)[..., None]
    c.z = n * 26
    out["rock"] = c
    return out


def dock_faces(rng, hull, accent, tone):
    """Four faces of a ship's berth: the lit bay, the closed door, the collar for a ship's probe, the control rooms."""
    c = Canvas(768, 768, hull * 0.8, 0.55, 0.4)
    warm, cold = rgb("ffd29a"), rgb("e6efff")
    for i in range(4):
        x, y = (i % 2) * 384, (i // 2) * 384
        c.frame(x, y, 384, 384, 14, mul=0.7, dz=3)
        if i == 0:                                       # the open bay, floodlit
            c.rect(x + 34, y + 60, 316, 270, col=cold * 0.55, dz=-14, emis=0.55, metal=0.0)
            for k in range(6):                           # gantries in front of the light
                gx = x + 40 + k * 54
                c.rect(gx, y + 60, 7, 270, col=(0.08, 0.09, 0.10), dz=6, emis=0.0)
            for yy in range(y + 84, y + 330, 48):
                c.rect(x + 34, yy, 316, 5, col=(0.10, 0.10, 0.11), dz=6, emis=0.0)
            for _ in range(26):
                c.rect(x + int(rng.integers(40, 330)), y + int(rng.integers(70, 316)), int(rng.integers(8, 26)), 5, col=warm, emis=1.0)
            c.frame(x + 24, y + 50, 336, 290, 10, col=(0.72, 0.54, 0.08), dz=5, emis=0.0)
        elif i == 1:                                     # the closed door
            for yy in range(y + 50, y + 334, 36):
                c.rect(x + 30, yy, 324, 34, col=accent * rng.uniform(0.75, 1.0), dz=-2)
                c.rect(x + 30, yy + 34, 324, 2, col=(0.06, 0.06, 0.06), dz=-6)
            c.rect(x + 188, y + 50, 8, 288, col=(0.06, 0.06, 0.06), dz=-6)
            for yy in (y + 60, y + 316):                 # its guide rails
                c.rect(x + 30, yy, 324, 6, col=(0.72, 0.54, 0.08), dz=2)
        elif i == 2:                                     # the collar
            cx, cy = x + 192, y + 192
            for r, k, z in ((165, 0.7, 6), (138, 1.15, 5), (106, 0.55, -6), (70, 1.3, 6)):
                c.disc(cx, cy, r, mul=k, dz=z)
            c.disc(cx, cy, 44, col=cold, emis=0.8, metal=0.0)
            c.disc(cx, cy, 152, 144, col=(0.8, 0.6, 0.08))
            for a in np.linspace(0, 2 * np.pi, 12, endpoint=False):
                c.disc(cx + 122 * np.cos(a), cy + 122 * np.sin(a), 6, col=rgb("ff9a30"), emis=1.0, metal=0.0)
        else:                                            # the control rooms over the dock
            for r in range(9):
                windows(c, rng, x + 22, y + 26 + r * 37, 340, 32, 0.75, tone, (10, 16), (6, 11))
                c.rect(x + 14, y + 24 + r * 37, 356, 2, mul=0.5, dz=-3)
    wear(c, rng, 0.9)
    return c


def name_plate(rng, spec, hull, tone, age):
    """The name along the hull, its registry and home below; the letters are painted, so they wear with the plates."""
    c, _ = plating(rng, 1536, 512, hull, tone, detail=0.25, win=0.0)
    accent = rgb(spec["accent"])
    c.rect(0, 292, 1536, 26, col=accent, rough=0.5, metal=0.2)
    c.rect(0, 326, 1536, 8, col=accent, rough=0.5, metal=0.2)
    name = spec["name"].upper()
    px = 230
    while font(px).getlength(name) > 1440:
        px -= 6
    dark = hull.mean() > 0.38
    ink = (0.07, 0.08, 0.10) if dark else (0.88, 0.87, 0.82)
    m = text_mask(1536, 512, [(name, 768, 150, px, "mm"), (spec.get("registry", ""), 48, 372, 72),
                              (spec.get("port", ""), 1488, 372, 72, "ra")])
    c.mask(m, ink, rough=0.5, metal=0.1, alpha=0.93)
    wear(c, rng, age * 1.1)
    return c


def compose(regions):
    """The sheet's images (uint8): base colour, metallic-roughness, normal, emissive."""
    a = np.ones((SIZE, SIZE, 3)) * 0.12
    n = np.zeros((SIZE, SIZE, 3))
    n[..., 2] = 1.0
    mr = np.zeros((SIZE, SIZE, 3))
    mr[..., 1] = 0.7
    e = np.zeros((SIZE, SIZE))
    for k, (x, y, w, h) in REGIONS.items():
        c = regions[k]
        s = (slice(y, y + h), slice(x, x + w))
        a[s] = c.a
        e[s] = c.e
        mr[s + (1,)] = c.r
        mr[s + (2,)] = c.m
        z = ndimage.gaussian_filter(c.z, 0.7)
        gy, gx = np.gradient(z)
        v = np.stack([-gx * 0.55, gy * 0.55, np.ones_like(gx)], -1)      # glTF: +Y points up the image
        n[s] = v / np.linalg.norm(v, axis=-1, keepdims=True)
        # a little of the relief as shade: the hollows are darker whatever the light does
        a[s] *= np.clip(1.0 + 0.05 * (z - ndimage.gaussian_filter(z, 9)), 0.6, 1.12)[..., None]
    em = np.clip(a * e[..., None], 0, 1)
    to8 = lambda q: (np.clip(q, 0, 1) * 255 + 0.5).astype(np.uint8)
    return to8(a), to8(mr), to8(n * 0.5 + 0.5), to8(em), to8(e)
