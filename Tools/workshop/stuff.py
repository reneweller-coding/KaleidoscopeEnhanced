#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""The workshop's materials: what a surface is made of, answered point by point in space.

A material is a function of a Point (many points at once) and returns a dict: col (n,3) 0..1, rough, metal, z (relief in
the object's units, outward) and emis (how much it shines by itself).  The makers below return such functions; their
size parameters are lengths in the object's units.
"""
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage
from scipy.spatial import cKDTree

_T = np.random.default_rng(77).random((64, 64, 64)).astype(np.float32) * 2 - 1


def rgb(h):
    """A colour from its hex string, 0..1."""
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], np.float32)


def mix(a, b, t):
    t = np.asarray(t, np.float32)
    a, b = np.asarray(a, np.float32), np.asarray(b, np.float32)
    if a.ndim > 1 or b.ndim > 1 or (a.ndim == 1 and a.shape == (3,)):
        t = t[..., None]
    return a + (b - a) * t


def step(a, b, x):
    """0 below a, 1 above b, soft between."""
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise(q):
    """Smooth noise -1..1, one cell a unit."""
    f = np.floor(q)
    t = q - f
    return ndimage.map_coordinates(_T, np.moveaxis(f + t * t * (3 - 2 * t), -1, 0), order=1, mode="grid-wrap")


def fbm(q, octaves=4, gain=0.5):
    """Noise of several sizes, about -1..1."""
    out, a, tot = 0.0, 1.0, 0.0
    for i in range(octaves):
        out = out + a * noise(q * 2.03 ** i + 11.7 * i)
        tot += a
        a *= gain
    return np.clip(out / tot * 1.7, -1.3, 1.3)


def ridge(q, octaves=4):
    """Noise with sharp crests, 0..1: veins, cracks."""
    out, a, tot = 0.0, 1.0, 0.0
    for i in range(octaves):
        out = out + a * (1 - np.abs(noise(q * 2.03 ** i + 5.3 * i)))
        tot += a
        a *= 0.5
    return out / tot


def cells(q, jitter=0.45, k=2, seed=3):
    """A field of grown cells, one a unit: distance to the nearest seed, to the border between the two nearest, and
    which cell it is."""
    base = np.unique(np.floor(q).astype(np.int32), axis=0)
    o = np.stack(np.meshgrid(*[[-1, 0, 1]] * 3, indexing="ij"), -1).reshape(-1, 3)
    c = np.unique((base[:, None] + o).reshape(-1, 3), axis=0)
    h = c.astype(np.int64) @ np.array([73856093, 19349663, 83492791])
    r = np.stack([np.modf(np.abs(np.sin((h + seed * 131 + i * 977) % 100003 * 12.9898) * 43758.5453))[0] for i in range(3)], 1)
    p = c + 0.5 + (r - 0.5) * 2 * jitter
    d, i = cKDTree(p).query(q, k=2)
    return d[:, 0].astype(np.float32), (d[:, 1] - d[:, 0]).astype(np.float32), (h[i[:, 0]] % 9973 / 9973.0).astype(np.float32)


class Point:
    """Many points of a surface: q in the shape's own frame, p in the object's, n outward, ao the sky it sees."""

    def __init__(self, q, p, n, ao, seed=1):
        self.q, self.p, self.n, self.ao, self.seed = q.astype(np.float32), p.astype(np.float32), n, ao.astype(np.float32), seed

    def part(self, s):
        return Point(self.q[s], self.p[s], self.n[s], self.ao[s], self.seed)


def _col(c, n):
    return np.broadcast_to(np.asarray(c, np.float32), (n, 3)).copy()


# ---- stone ----------------------------------------------------------------------------------------------------------
def marble(col="e6e3dd", vein="6f747c", s=1.0, rough=0.28, amount=1.0):
    """Polished marble: clouds and veins that run through the block."""
    c0, c1 = rgb(col), rgb(vein)

    def f(p):
        q = p.q / s
        w = np.stack([fbm(q * 1.3 + i * 9.1, 3) for i in range(3)], 1)
        v = ridge(q * 0.9 + 0.8 * w, 4)
        fine = ridge(q * 2.7 + 1.1 * w + 4, 3)
        a = amount * (0.85 * step(0.80, 0.97, v) + 0.45 * step(0.84, 0.98, fine)) * (0.35 + 0.65 * step(-0.5, 0.6, w[:, 0]))
        c = mix(_col(c0, len(q)), c1, np.clip(a, 0, 1)) * (0.97 + 0.05 * w[:, 1:2])
        return dict(col=c, rough=rough + 0.08 * a, z=-0.0006 * s * a)
    return f


def stone(col="b9b09c", dark="6e6657", s=1.0, grain=0.02, layers=0.0, pits=0.5, moss=None, rough=0.88, relief=1.0):
    """A dull stone: mottled, grained, pitted; layers > 0 gives it beds of sediment along y."""
    c0, c1 = rgb(col), rgb(dark)

    def f(p):
        q = p.q
        big, mid, fine = fbm(q * 0.8 / s, 4), fbm(q * 4.0 / s + 7, 4), fbm(q / grain, 3)
        t = 0.45 + 0.32 * big + 0.22 * mid
        z = 0.010 * s * mid + 0.30 * grain * fine
        if layers > 0:
            y = q[:, 1] / s + 0.10 * big + 0.02 * mid
            b = noise(np.stack([y * layers, y * 0, y * 0 + 3], 1)) + 0.6 * noise(np.stack([y * layers * 2.7, y * 0 + 5, y * 0], 1))
            t += 0.30 * b
            z = z + 0.012 * s * b
        if pits > 0:
            h = step(0.52, 0.75, fbm(q * 9.0 / s + 21, 3)) * pits
            t, z = t - 0.35 * h, z - 0.020 * s * h
        c = mix(_col(c1, len(q)), c0, np.clip(t, 0, 1)) * (1 + 0.09 * fine[:, None])
        r = np.full(len(q), rough, np.float32)
        if moss is not None:
            m = step(0.05, 0.5, 0.55 * p.n[:, 1] + 0.7 * big + 0.35 * mid - 0.15) * step(0.02, 0.35, 1.1 - p.ao)
            c = mix(c, rgb(moss) * (0.8 + 0.35 * fine[:, None]), 0.85 * m)
            z = z + m * (0.01 * s * (0.6 + 0.5 * fine))
        return dict(col=c, rough=r, z=z * relief)
    return f


# ---- metal ----------------------------------------------------------------------------------------------------------
def metal(col, rough=0.3, s=1.0, dirt="1e1a16", grime=0.6, dents=0.5, brushed=0.0, axis=1, metal_=1.0):
    """A plain metal, clean where it is touched and dark in its corners.  brushed > 0 draws hair lines round the
    axis."""
    c0, c1 = rgb(col), rgb(dirt)

    def f(p):
        q = p.q / s
        a, b = fbm(q * 2.2, 4), fbm(q * 19.0 + 3, 3)
        g = np.clip(grime * (step(0.75, 0.20, p.ao + 0.15 * a) + 0.05 * step(0.2, 0.9, a)), 0, 0.95)
        c = mix(_col(c0, len(q)) * (1 + 0.02 * a + 0.03 * b)[:, None], c1, g)
        z = 0.0025 * s * dents * a + 0.0004 * s * dents * b
        r = rough + 0.18 * rough * a + 0.15 * rough * b + 0.35 * g
        if brushed > 0:
            o = [i for i in range(3) if i != axis]
            rad = np.hypot(p.q[:, o[0]], p.q[:, o[1]])
            h = noise(np.stack([rad / s * 160, p.q[:, axis] / s * 160, rad * 0], 1))
            z = z + 0.0006 * s * brushed * h
            c = c * (1 + 0.05 * brushed * h)[:, None]
        return dict(col=c, rough=np.clip(r, 0.08, 0.95), metal=metal_ * (1 - 0.6 * g), z=z)
    return f


def bronze(col="7a5230", patina="3f7f6d", s=1.0, amount=0.7, rough=0.34, edge="c08a4a"):
    """Old bronze: brown, green where the rain runs and stands, bright on the edges hands reach."""
    c0, c1, c2 = rgb(col), rgb(patina), rgb(edge)

    def f(p):
        q = p.p / s
        a, b = fbm(q * 2.0, 5), fbm(q * 14 + 3, 4)
        run = fbm(q * np.float32([7, 0.8, 7]) + 9, 3)
        g = amount * np.clip(step(0.62, 0.15, p.ao + 0.10 * b) * 0.9 + 0.8 * step(0.15, 0.75, 0.6 * a + 0.5 * run + 0.25 * b), 0, 1)
        shine = step(0.86, 0.99, p.ao + 0.05 * b) * 0.55
        c = mix(mix(_col(c0, len(q)) * (0.92 + 0.14 * a[:, None]), c2, shine), c1 * (0.85 + 0.25 * b[:, None]), g)
        return dict(col=c, rough=np.clip(rough + 0.45 * g + 0.08 * b, 0.15, 0.95), metal=1 - 0.85 * g, z=0.0016 * s * (a + 0.4 * b + 1.2 * g))
    return f


def iron(col="2f2f31", rust="7a3f1e", s=1.0, amount=0.3, rough=0.55, hammer=1.0):
    """Forged or cast iron: black, hammered, rusty in patches."""
    c0, c1 = rgb(col), rgb(rust)

    def f(p):
        q = p.p / s
        a, b = fbm(q * 2.4, 4), fbm(q * 22 + 3, 4)
        h = noise(q * 9.0 + 1.3)
        g = np.clip(amount * 2.2 * step(0.05, 0.8, a + 0.35 * b + 0.3 * (0.6 - p.ao)), 0, 1)
        c = mix(_col(c0, len(q)) * (1 + 0.22 * a + 0.15 * h)[:, None], c1 * (0.8 + 0.35 * b[:, None]), g)
        return dict(col=c, rough=np.clip(rough + 0.3 * g + 0.10 * b, 0.2, 0.95), metal=0.9 - 0.75 * g, z=s * (0.0035 * hammer * h + 0.0012 * b * (0.4 + g)))
    return f


# ---- wood -----------------------------------------------------------------------------------------------------------
WOODS = {"oak": ("a9793f", "6d4420", 11, 0.9), "walnut": ("6a4229", "2f1a10", 8, 0.7), "spruce": ("d8b27a", "a8763c", 14, 0.35),
         "mahogany": ("8a3f22", "4a1c10", 7, 0.6), "ebony": ("2c2420", "120e0c", 9, 0.4), "teak": ("9a6536", "57341a", 9, 0.6),
         "grey": ("8d8579", "4c463e", 12, 1.3), "rosewood": ("5a2a1c", "1e0d0a", 12, 0.5)}


def wood(kind="oak", s=1.0, rough=0.5, gloss=0.0, wear=0.3):
    """Wood with rings about an axis beside the piece, so its sides show straight grain and its ends arcs; y is the
    grain."""
    c0, c1, rings, pores = WOODS[kind]
    c0, c1 = rgb(c0), rgb(c1)

    def f(p):
        q = p.q / s
        w = fbm(q * np.float32([0.9, 0.16, 0.9]), 3)
        x, z = q[:, 0] + 3.1 + 0.16 * w, q[:, 2] + 0.7 + 0.13 * fbm(q * np.float32([0.7, 0.12, 0.7]) + 5, 2)
        r = np.hypot(x, z) * rings + 0.25 * w
        t = r - np.floor(r)
        ring_ = t ** 2.2                                         # slow light growth, a sharp dark line
        ring_ = np.where(t > 0.93, (1 - t) / 0.07, ring_ / 0.93 ** 2.2)
        fib = fbm(q * np.float32([95, 3.0, 95]), 3)
        pore = step(0.35, 0.8, noise(q * np.float32([150, 5.0, 150]) + 2)) * (0.4 + 0.6 * ring_)
        d = np.clip(0.30 + 0.45 * ring_ + 0.16 * w + 0.14 * fib, 0, 1)
        c = mix(_col(c0, len(q)), c1, d) * (1 - 0.28 * pores * pore)[:, None]
        g = wear * step(0.75, 0.25, p.ao + 0.1 * w)
        c = c * (1 - 0.55 * g)[:, None]
        return dict(col=c, rough=np.clip(rough - 0.25 * gloss + 0.10 * fib + 0.2 * g, 0.12, 0.95),
                    z=s * (1 - 0.8 * gloss) * (0.0011 * fib - 0.0030 * pores * pore + 0.0012 * ring_))
    return f


# ---- made things ----------------------------------------------------------------------------------------------------
def paint(col, rough=0.35, s=1.0, chips=0.0, under="6a6a6a", metal_=0.0, dirt=0.4, orange=1.0):
    """Paint or lacquer or plain plastic; chips lay the ground bare on the edges."""
    c0, c1 = rgb(col) if isinstance(col, str) else np.float32(col), rgb(under)

    def f(p):
        q = p.p / s
        a, b = fbm(q * 2.0, 3), fbm(q * 24 + 3, 3)
        g = dirt * step(0.70, 0.15, p.ao + 0.12 * a)
        c = _col(c0, len(q)) * (1 + 0.04 * a - 0.55 * g)[:, None]
        z = 0.0003 * s * orange * b
        r = rough + 0.05 * b + 0.25 * g
        m = np.full(len(q), metal_, np.float32)
        if chips > 0:
            h = step(0.62, 0.70, 0.5 * a + 0.55 * b + 0.45 * chips * step(0.72, 1.0, p.ao) + 0.25 * chips)
            c, z, r, m = mix(c, c1 * (0.8 + 0.2 * b[:, None]), h), z - 0.0016 * s * h, r + 0.2 * h, m * (1 - h) + 0.7 * h
        return dict(col=c, rough=np.clip(r, 0.06, 0.95), metal=m, z=z)
    return f


def glow(col, power=1.0, rough=0.4):
    """Something that shines."""
    c0 = rgb(col)

    def f(p):
        return dict(col=_col(c0, len(p.q)), rough=np.full(len(p.q), rough), emis=np.full(len(p.q), power))
    return f


def wax(col="efe2c2", s=1.0):
    """Candle wax: pale, waxy, warmer towards the top and in its folds."""
    c0 = rgb(col)

    def f(p):
        a, b = fbm(p.p * 2.2 / s, 4), fbm(p.p * 15 / s, 3)
        c = _col(c0, len(p.q)) * (1 + 0.06 * a)[:, None] * mix(np.float32([1, 1, 1]) + 0 * p.p, np.float32([0.96, 0.80, 0.58]), step(0.85, 0.2, p.ao) * 0.8)
        return dict(col=c, rough=0.42 + 0.08 * b, z=s * (0.004 * a + 0.0008 * b))
    return f


def cloth(col, s=1.0, weave=0.012, rough=0.85, sheen=0.0):
    """Woven stuff."""
    c0 = rgb(col)

    def f(p):
        a = fbm(p.p * 2 / s, 3)
        q = p.q / weave
        w = np.sin(q[:, 0] * 6.283) * np.sin(q[:, 1] * 6.283)
        return dict(col=_col(c0, len(q)) * (1 + 0.10 * a + 0.08 * w)[:, None], rough=np.full(len(q), rough - 0.3 * sheen), z=0.12 * weave * w)
    return f


def over(base, layer):
    """A material with another painted on top of it: layer(point) returns (mask 0..1, dict); what it does not name
    stays the base's."""
    def f(p):
        r = base(p)
        m, l = layer(p)
        m = np.clip(m, 0, 1).astype(np.float32)
        for k, v in l.items():
            old = r.get(k, 0.6 if k == "rough" else 0.0)
            v = np.asarray(v, np.float32)
            if k == "col":
                r[k] = mix(old, np.broadcast_to(v, old.shape), m)
            else:
                r[k] = np.broadcast_to(np.asarray(old, np.float32), m.shape) * (1 - m) + v * m
        return r
    return f


# ---- pictures -------------------------------------------------------------------------------------------------------
def font(px, face="bold"):
    """A plain face of Windows, else whatever Pillow brings."""
    for f in {"bold": ("arialbd.ttf", "DejaVuSans-Bold.ttf"), "serif": ("georgiab.ttf", "DejaVuSerif-Bold.ttf"), "narrow": ("bahnschrift.ttf", "arialbd.ttf")}[face]:
        try:
            return ImageFont.truetype(f, px)
        except OSError:
            pass
    return ImageFont.load_default(px)


def canvas(w, h, col="000000", a=0):
    """An empty picture and its pencil: draw with Pillow, hand the picture to decal()."""
    c = tuple(int(x * 255) for x in rgb(col)) + (a,)
    im = Image.new("RGBA", (w, h), c)
    return im, ImageDraw.Draw(im)


def decal(base, im, lo, hi, axes=(0, 1), frame="p", where=None, **more):
    """A picture laid on a material: its left lower corner at lo, its right upper one at hi, in the plane of two axes of
    the object's frame (p) or the shape's (q).  where(point) says which of the points may carry it."""
    a = np.asarray(im.convert("RGBA"), np.float32) / 255.0
    h, w = a.shape[:2]

    def layer(p):
        x = getattr(p, frame)
        u, v = (x[:, axes[0]] - lo[0]) / (hi[0] - lo[0]), (x[:, axes[1]] - lo[1]) / (hi[1] - lo[1])
        ok = (u > 0) & (u < 1) & (v > 0) & (v < 1)
        if where is not None:
            ok &= where(p)
        c = np.zeros((len(x), 4), np.float32)
        q = np.stack([(1 - v[ok]) * h - 0.5, u[ok] * w - 0.5])
        for i in range(4):
            c[ok, i] = ndimage.map_coordinates(a[..., i], q, order=1, mode="nearest")
        return c[:, 3], dict(col=c[:, :3], **more)
    return over(base, layer)


def pick(fn, *mats):
    """Several materials on one skin: fn(point) says, for each point, which of them it is made of."""
    def f(p):
        k = np.asarray(fn(p)).astype(int)
        n = len(p.q)
        r = dict(col=np.zeros((n, 3), np.float32), rough=np.zeros(n, np.float32), metal=np.zeros(n, np.float32), z=np.zeros(n, np.float32), emis=np.zeros(n, np.float32))
        for i, m in enumerate(mats):
            s = np.nonzero(k == i)[0]
            if len(s):
                for key, v in m(p.part(s)).items():
                    r[key][s] = v
        return r
    return f
