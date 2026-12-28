#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""The shipyard's geometry: a craft as a heap of textured quads, the shapes to build one from, and the .glb writer.

Axes: metres; a ship lies along Z with its nose at +Z and its top at +Y, a station turns about Y.  Everything is
placed through a stack of transforms (with craft.at(move(...)):).  Every surface takes its picture from a region of
the craft's sheet (atlas.py) at `ppm` texels a metre, cut into patches no larger than the region.

The ambient shade is worked out per vertex from the sky a point can see (Craft.shade) and written as COLOR_0, which
the loader (Source/MeshImport.cpp) puts into the length of the normal: a kilometre of open frame reads as deep only
when its inside is dark.
"""
import contextlib
import io
import json
import struct

import numpy as np
from PIL import Image

import atlas


# ---- transforms -------------------------------------------------------------------------------------------------
def move(x=0.0, y=0.0, z=0.0):
    m = np.eye(4)
    m[:3, 3] = (x, y, z)
    return m


def turn(axis, deg):
    """A right-handed rotation about x, y or z."""
    a = np.radians(deg)
    c, s = np.cos(a), np.sin(a)
    i, j = {"x": (1, 2), "y": (2, 0), "z": (0, 1)}[axis]
    m = np.eye(4)
    m[i, i] = m[j, j] = c
    m[i, j], m[j, i] = -s, s
    return m


def size(x, y=None, z=None):
    y, z = (x, x) if y is None else (y, z)
    return np.diag([x, y, z, 1.0])


def basis(d, up=(0.0, 1.0, 0.0)):
    """Two unit vectors square to d (and to each other): side, up."""
    d = np.asarray(d, float) / np.linalg.norm(d)
    u = np.asarray(up, float)
    if abs(d @ u) > 0.95:
        u = np.array([1.0, 0.0, 0.0])
    s = np.cross(u, d)
    s /= np.linalg.norm(s)
    return s, np.cross(d, s)


def ngon(n, r, turn_deg=0.0, sx=1.0, sy=1.0):
    """A regular polygon, counter-clockwise seen from +Z."""
    a = np.radians(turn_deg) + np.arange(n) * 2 * np.pi / n
    return np.stack([np.cos(a) * r * sx, np.sin(a) * r * sy], 1)


def slab(w, h, c):
    """A w x h rectangle with its corners cut by c, counter-clockwise seen from +Z."""
    x, y = w / 2, h / 2
    return np.array([(x, -y + c), (x, y - c), (x - c, y), (-x + c, y), (-x, y - c), (-x, -y + c), (-x + c, -y), (x - c, -y)])


class Craft:
    """A craft under construction."""

    def __init__(self, seed, ppm, length):
        self.rng = np.random.default_rng(seed)
        self.ppm = float(ppm)               # texels a metre
        self.cell = length / 90.0           # longest side of a quad, for the shade between its corners
        self.length = length
        self.m = np.eye(4)
        self.P, self.N, self.T = [], [], []
        self.frame = None                   # (centre, length) to scale the file by, instead of the craft's own box
        self.inside = None                  # the rim's radius, for a hall inside a wheel (interiors.py)

    @contextlib.contextmanager
    def at(self, *ms):
        """Work inside a transform: at(a, b) is a * b, b nearest the shape."""
        old = self.m
        for x in ms:
            self.m = self.m @ x
        yield self
        self.m = old

    # ---- quads ---------------------------------------------------------------------------------------------------
    def quads(self, P, T, N=None):
        """Quads (n,4,3) with texel coordinates (n,4,2); counter-clockwise seen from outside.  N: (n,4,3) or flat."""
        P = np.asarray(P, float).reshape(-1, 4, 3)
        T = np.asarray(T, float).reshape(-1, 4, 2)
        if N is None:
            n = np.cross(P[:, 2] - P[:, 0], P[:, 3] - P[:, 1])
            n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
            N = np.repeat(n[:, None], 4, 1)
        else:
            N = np.asarray(N, float).reshape(-1, 4, 3)
        r = self.m[:3, :3]
        P = P @ r.T + self.m[:3, 3]
        N = N @ np.linalg.inv(r)
        N = N / np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-12)
        if np.linalg.det(r) < 0:
            P, N, T = P[:, ::-1], N[:, ::-1], T[:, ::-1]
        self.P.append(P.astype(np.float32))
        self.N.append(N.astype(np.float32))
        self.T.append(T.astype(np.float32))

    def add(self, other, *ms, spare=0.0):
        """Another craft's quads (it shares the sheet), placed by the transforms; spare drops that share of them."""
        with self.at(*ms):
            P, N, T = other.arrays()
            r, t = self.m[:3, :3], self.m[:3, 3]
            k = abs(np.linalg.det(r)) ** (1 / 3)
            self.P.append((P @ r.T + t).astype(np.float32))
            self.N.append((N @ (r.T / k)).astype(np.float32))
            self.T.append(T)

    def arrays(self):
        return np.concatenate(self.P), np.concatenate(self.N), np.concatenate(self.T)

    # ---- the sheet -----------------------------------------------------------------------------------------------
    def spot(self, reg, w, h, n=1):
        """Origins (n,2) of w x h texel patches inside a region, on its grid, and the shrink that makes them fit."""
        x, y, rw, rh = atlas.REGIONS[reg]
        q = atlas.PAD
        rw, rh = rw - 2 * q, rh - 2 * q
        k = min(1.0, rw / max(w, 1e-6), rh / max(h, 1e-6))
        gx, gy = {"deck": (128, atlas.DECK), "plate": (16, 16), "dark": (16, 16), "vane": (64, 48), "rad": (8, 96),
                  "truss": (48, 1), "pipe": (64, 1), "solar": (32, 32)}.get(reg, (1, 1))
        fx, fy = max(rw - w * k, 0), max(rh - h * k, 0)
        ox = np.floor(self.rng.random(n) * (fx // gx + 1)) * gx
        oy = np.floor(self.rng.random(n) * (fy // gy + 1)) * gy
        return np.stack([x + q + np.minimum(ox, fx), y + q + np.minimum(oy, fy)], 1), k

    @staticmethod
    def window(reg, cell=None):
        """A whole region, or one cell of the cans, docks and lamps, as (x, y, w, h)."""
        x, y, w, h = atlas.REGIONS[reg]
        nx, ny = {"can": atlas.CANS, "dock": atlas.DOCKS, "light": (3, 2), "digit": (10, 1),
                  "solar": (3, 2), "vane": (3, 4), "rad": (2, 2)}.get(reg, (1, 1))
        if cell is None:
            return x + 2, y + 2, w - 4, h - 4
        w, h = w // nx, h // ny
        return x + (cell % nx) * w + 2, y + (cell // nx) * h + 2, w - 4, h - 4

    # ---- shapes --------------------------------------------------------------------------------------------------
    def face(self, a, b, c, d, reg, swap=False, fit=None, ppm=None, cell=None):
        """A flat (or slightly twisted) patch a b c d, counter-clockwise seen from outside.  The picture's rows run
        along a -> b, its top at d -> c; swap turns it a quarter.  fit = "all" or a cell number stretches the whole
        region or that cell over it."""
        a, b, c, d = (np.asarray(v, float) for v in (a, b, c, d))
        if swap:
            a, b, c, d = b, c, d, a
        lu = 0.5 * (np.linalg.norm(b - a) + np.linalg.norm(c - d))
        lv = 0.5 * (np.linalg.norm(d - a) + np.linalg.norm(c - b))
        if lu < 1e-6 or lv < 1e-6:
            return
        pm, cl = ppm or self.ppm, cell or self.cell
        x, y, rw, rh = atlas.REGIONS[reg]
        if fit is None:
            nu = int(np.ceil(lu * pm / (rw - 2 * atlas.PAD)))
            nv = int(np.ceil(lv * pm / (rh - 2 * atlas.PAD)))
        else:
            nu = nv = 1
        for i in range(nu):
            for j in range(nv):
                if fit is None:
                    w, h = lu * pm / nu, lv * pm / nv
                    o, k = self.spot(reg, w, h)
                    ox, oy, w, h = o[0, 0], o[0, 1], w * k, h * k
                else:
                    ox, oy, w, h = self.window(reg, None if fit == "all" else fit)
                mu, mv = max(int(np.ceil(lu / nu / cl)), 1), max(int(np.ceil(lv / nv / cl)), 1)
                s = np.linspace(i / nu, (i + 1) / nu, mu + 1)
                t = np.linspace(j / nv, (j + 1) / nv, mv + 1)
                S, U = np.meshgrid(s, t)
                G = ((1 - S) * (1 - U))[..., None] * a + (S * (1 - U))[..., None] * b + (S * U)[..., None] * c + \
                    ((1 - S) * U)[..., None] * d
                uu, vv = np.meshgrid(np.linspace(0, 1, mu + 1), np.linspace(1, 0, mv + 1))
                self.grid(G, np.stack([ox + uu * w, oy + vv * h], -1))

    def grid(self, G, T, N=None):
        """A grid of points (rows, columns, 3) as quads."""
        def q(X):
            return np.stack([X[:-1, :-1], X[:-1, 1:], X[1:, 1:], X[1:, :-1]], 2).reshape(-1, 4, X.shape[-1])
        self.quads(q(G), q(T), None if N is None else q(N))

    def box(self, c, s, reg="plate", bevel=0.0, fit=None, skip="", **k):
        """A box: centre, full size.  reg is one region or a dict with keys x y z +x -x ... ; skip names faces to
        leave out ("-z").  The picture's rows run along Z on the sides, along X on the ends."""
        c, h = np.asarray(c, float), np.asarray(s, float) / 2
        b = min(bevel, *(0.45 * h))
        reg = reg if isinstance(reg, dict) else {"": reg}

        def pick(sg, ax):
            for key in (sg + ax, ax, ""):
                if key in reg:
                    return reg[key]
            return "plate"

        def pt(x, y, z):
            return c + np.array([x, y, z])
        X, Y, Z = h
        x, y, z = h - b
        if "+x" not in skip:
            self.face(pt(X, -y, z), pt(X, -y, -z), pt(X, y, -z), pt(X, y, z), pick("+", "x"), fit=fit, **k)
        if "-x" not in skip:
            self.face(pt(-X, -y, -z), pt(-X, -y, z), pt(-X, y, z), pt(-X, y, -z), pick("-", "x"), fit=fit, **k)
        if "+y" not in skip:
            self.face(pt(x, Y, z), pt(x, Y, -z), pt(-x, Y, -z), pt(-x, Y, z), pick("+", "y"), fit=fit, **k)
        if "-y" not in skip:
            self.face(pt(-x, -Y, z), pt(-x, -Y, -z), pt(x, -Y, -z), pt(x, -Y, z), pick("-", "y"), fit=fit, **k)
        if "+z" not in skip:
            self.face(pt(-x, -y, Z), pt(x, -y, Z), pt(x, y, Z), pt(-x, y, Z), pick("+", "z"), fit=fit, **k)
        if "-z" not in skip:
            self.face(pt(x, -y, -Z), pt(-x, -y, -Z), pt(-x, y, -Z), pt(x, y, -Z), pick("-", "z"), fit=fit, **k)
        if b <= 0:
            return
        e = "truss" if fit is not None else pick("", "e") if "e" in reg else "plate"
        for sx in (1, -1):
            for sy in (1, -1):
                q = [pt(sx * X, sy * y, z), pt(sx * X, sy * y, -z), pt(sx * x, sy * Y, -z), pt(sx * x, sy * Y, z)]
                self.face(*(q if sx * sy > 0 else q[::-1]), e, **k)
            for sz in (1, -1):
                q = [pt(sx * X, -y, sz * z), pt(sx * X, y, sz * z), pt(sx * x, y, sz * Z), pt(sx * x, -y, sz * Z)]
                self.face(*(q if sx * sz > 0 else q[::-1]), e, **k)
        for sy in (1, -1):
            for sz in (1, -1):
                q = [pt(x, sy * y, sz * Z), pt(x, sy * Y, sz * z), pt(-x, sy * Y, sz * z), pt(-x, sy * y, sz * Z)]
                self.face(*(q if sy * sz > 0 else q[::-1]), e, **k)
        for sx in (1, -1):
            for sy in (1, -1):
                for sz in (1, -1):
                    q = [pt(sx * X, sy * y, sz * z), pt(sx * x, sy * Y, sz * z), pt(sx * x, sy * y, sz * Z)]
                    q = q if sx * sy * sz > 0 else q[::-1]
                    o, _ = self.spot("truss", 4, 4)
                    self.quads([[q[0], q[1], q[2], q[2]]], [[o[0], o[0] + (4, 0), o[0] + (4, 4), o[0] + (4, 4)]])

    def boxes(self, C, H, reg, R=None, top=None, base=True):
        """Many small boxes at once: centres (n,3), half sizes (n,3), frame R (3,3) as columns; each face takes a
        spot of its own.  base = False leaves out the -y faces (they sit on something)."""
        C, H = np.atleast_2d(C).astype(float), np.atleast_2d(H).astype(float)
        n = len(C)
        if n == 0:
            return
        R = np.eye(3) if R is None else np.asarray(R, float)
        F = [((1, 0, 0), (0, 0, -1), (0, 1, 0)), ((-1, 0, 0), (0, 0, 1), (0, 1, 0)), ((0, 1, 0), (0, 0, -1), (-1, 0, 0)),
             ((0, 0, 1), (1, 0, 0), (0, 1, 0)), ((0, 0, -1), (-1, 0, 0), (0, 1, 0))]
        if base:
            F.append(((0, -1, 0), (0, 0, -1), (1, 0, 0)))
        for f, u, v in F:
            f, u, v = np.array(f, float), np.array(u, float), np.array(v, float)
            r = top if (top and f[1] > 0) else reg
            hu, hv = np.abs(H @ u), np.abs(H @ v)
            w, h = 2 * hu * self.ppm, 2 * hv * self.ppm
            rw, rh = atlas.REGIONS[r][2] - 12, atlas.REGIONS[r][3] - 12
            w, h = np.minimum(w, rw), np.minimum(h, rh)
            O = np.stack([atlas.REGIONS[r][0] + 6 + self.rng.random(n) * (rw - w), atlas.REGIONS[r][1] + 6 + self.rng.random(n) * (rh - h)], 1)
            P, T = [], []
            for su, sv in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                L = H * f + su * H * np.abs(u) * np.sign(u.sum()) + sv * H * np.abs(v) * np.sign(v.sum())
                P.append(C + L @ R.T)
                T.append(O + np.stack([(su + 1) / 2 * w, (1 - sv) / 2 * h], 1))
            self.quads(np.stack(P, 1), np.stack(T, 1))

    def loft(self, secs, regs="plate", caps=("dark", "dark"), swap=False):
        """A hull through cross-sections [(z, polygon)], z falling or rising; polygons counter-clockwise from +Z and
        of one length.  regs: a region, or one for each side of the polygon."""
        secs = sorted(secs, key=lambda s: s[0])
        n = len(secs[0][1])
        for (z0, p0), (z1, p1) in zip(secs[:-1], secs[1:]):
            for i in range(n):
                j = (i + 1) % n
                r = regs if isinstance(regs, str) else regs[i % len(regs)]
                if r is None:
                    continue
                a, b = np.r_[p0[i], z0], np.r_[p0[j], z0]
                c, d = np.r_[p1[j], z1], np.r_[p1[i], z1]
                self.face(d, a, b, c, r, swap=swap)          # rows along the ship
        if caps[0]:
            self.cap(secs[0][1][::-1], secs[0][0], caps[0], -1)
        if caps[1]:
            self.cap(secs[-1][1], secs[-1][0], caps[1], 1)

    def cap(self, poly, z, reg, sign, fit=None):
        """A flat end on a polygon (counter-clockwise seen from outside)."""
        poly = np.asarray(poly, float)
        c = poly.mean(0)
        lo, hi = poly.min(0), poly.max(0)
        w, h = (hi - lo) * self.ppm
        if fit is None:
            o, k = self.spot(reg, w, h)
            ox, oy, w, h = o[0, 0], o[0, 1], w * k, h * k
        else:
            ox, oy, w, h = self.window(reg, None if fit == "all" else fit)

        def uv(p):
            q = (p - lo) / np.maximum(hi - lo, 1e-9)
            return np.stack([ox + (q[..., 0] if sign > 0 else 1 - q[..., 0]) * w, oy + (1 - q[..., 1]) * h], -1)
        m = max(int(np.ceil(np.linalg.norm(hi - lo) / 2 / self.cell / 2)), 1)
        for f0, f1 in zip(np.linspace(0, 1, m + 1)[:-1], np.linspace(0, 1, m + 1)[1:]):
            A, B = c + (poly - c) * f0, c + (poly - c) * f1
            q = np.stack([A, B, np.roll(B, -1, 0), np.roll(A, -1, 0)], 1)
            P = np.concatenate([q, np.full(q.shape[:2] + (1,), z)], -1)
            self.quads(P, uv(q), np.broadcast_to((0.0, 0.0, float(sign)), P.shape))

    def lathe(self, prof, n=48, regs="plate", arc=(0.0, 360.0), closed=False, smooth=False, swap=False, ends=None, ppm=None):
        """A body of revolution about Z: profile points (z, r), the outside to the left walking along them for rising z
        (outside = larger r).  closed joins the last to the first (a ring of any section).  regs: a region or one per
        profile segment.  The picture's rows run round the axis; swap runs them along it.  smooth rounds the profile."""
        prof = np.asarray(prof, float)
        m = len(prof) if closed else len(prof) - 1
        d = np.roll(prof, -1, 0) - prof
        nn = np.stack([-d[:, 1], d[:, 0]], 1)                  # (z, r) normal: left of the walk
        nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-12)
        a0, a1 = np.radians(arc)
        pm = ppm or self.ppm
        for i in range(m):
            r = regs if isinstance(regs, str) else regs[i % len(regs)]
            if r is None:
                continue
            p, q = prof[i], prof[(i + 1) % len(prof)]
            n0 = n1 = nn[i]
            if smooth:
                if closed or i > 0:
                    n0 = nn[i] + nn[i - 1]
                if closed or i < m - 1:
                    n1 = nn[i] + nn[(i + 1) % len(prof)]
                n0, n1 = n0 / np.linalg.norm(n0), n1 / np.linalg.norm(n1)
            L = np.linalg.norm(q - p)
            if L < 1e-9:
                continue
            rm = max(p[1], q[1], 1e-6)
            rw, rh = atlas.REGIONS[r][2] - 2 * atlas.PAD, atlas.REGIONS[r][3] - 2 * atlas.PAD
            tw, th = (rh, rw) if swap else (rw, rh)
            around = (a1 - a0) * rm
            na = min(max(int(np.ceil(around * pm / tw)), 1), n)     # patches around
            while n % na:
                na += 1
            nz = max(int(np.ceil(L * pm / th)), 1)
            sa = n // na
            sz = max(int(np.ceil(L / nz / self.cell)), 1)
            for ia in range(na):
                th_ = np.linspace(a0 + (a1 - a0) * ia / na, a0 + (a1 - a0) * (ia + 1) / na, sa + 1)
                ct, st = np.cos(th_), np.sin(th_)
                for iz in range(nz):
                    f = np.linspace(iz / nz, (iz + 1) / nz, sz + 1)
                    zz, rr = p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f
                    G = np.stack([rr[:, None] * ct, rr[:, None] * st, np.repeat(zz[:, None], sa + 1, 1)], -1)
                    nz_, nr_ = n0[0] + (n1[0] - n0[0]) * f, n0[1] + (n1[1] - n0[1]) * f
                    N = np.stack([nr_[:, None] * ct, nr_[:, None] * st, np.repeat(nz_[:, None], sa + 1, 1)], -1)
                    w, h = around * pm / na, L * pm / nz
                    if swap:
                        w, h = h, w
                    o, k = self.spot(r, w, h)
                    uu, vv = np.meshgrid(np.linspace(0, 1, sa + 1), np.linspace(1, 0, sz + 1))
                    if swap:
                        uu, vv = vv, uu
                    T = np.stack([o[0, 0] + uu * w * k, o[0, 1] + vv * h * k], -1)
                    self.grid(G, T, N)
        if ends and closed:                                   # an open arc's two cut faces
            z, rr = prof[:, 0], prof[:, 1]
            for a, sg in ((a0, -1), (a1, 1)):
                with self.at(turn("z", np.degrees(a)), turn("x", 90)):
                    poly = np.stack([rr, z], 1)
                    e, f = poly[1] - poly[0], poly[2] - poly[1]
                    if (e[0] * f[1] - e[1] * f[0] > 0) != (sg < 0):
                        poly = poly[::-1]
                    self.cap(poly, 0.0, ends, 1 if sg < 0 else -1)

    def tube(self, a, b, r, reg="pipe", n=10, r1=None, caps=None):
        """A round bar from a to b."""
        a, b = np.asarray(a, float), np.asarray(b, float)
        d = b - a
        L = np.linalg.norm(d)
        if L < 1e-9:
            return
        s, u = basis(d)
        M = np.eye(4)
        M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = s, u, d / L, a
        r1 = r if r1 is None else r1
        with self.at(M):
            self.lathe([(0, r), (L, r1)], n, reg, swap=True)
            if caps:
                self.cap(ngon(n, r)[::-1], 0, caps, -1)
                self.cap(ngon(n, r1), L, caps, 1)

    def struts(self, A, B, r, reg="truss"):
        """Many square bars at once, from A (n,3) to B (n,3)."""
        A, B = np.atleast_2d(A).astype(float), np.atleast_2d(B).astype(float)
        D = B - A
        L = np.linalg.norm(D, axis=1)
        ok = L > 1e-6
        A, B, D, L = A[ok], B[ok], D[ok], L[ok]
        if len(A) == 0:
            return
        D = D / L[:, None]
        U = np.where(np.abs(D[:, 1:2]) > 0.9, (1.0, 0.0, 0.0), (0.0, 1.0, 0.0))
        S = np.cross(U, D)
        S /= np.linalg.norm(S, axis=1, keepdims=True)
        V = np.cross(D, S)
        r = np.broadcast_to(np.asarray(r, float), L.shape)[:, None]
        x, y, rw, rh = atlas.REGIONS[reg]
        w = np.minimum(L * self.ppm, rw - 12)
        k = [(1, 1), (-1, 1), (-1, -1), (1, -1)]
        for i in range(4):
            p, q = k[i], k[(i + 1) % 4]
            e0, e1 = (S * p[0] + V * p[1]) * r, (S * q[0] + V * q[1]) * r
            ox = x + 6 + self.rng.random(len(L)) * (rw - 12 - w)
            oy = y + 6 + self.rng.random(len(L)) * (rh - 40)
            hh = np.clip(2 * r[:, 0] * self.ppm, 1.5, 24)
            P = np.stack([A + e0, A + e1, B + e1, B + e0], 1)
            T = np.stack([np.stack([ox, oy], 1), np.stack([ox, oy + hh], 1), np.stack([ox + w, oy + hh], 1), np.stack([ox + w, oy], 1)], 1)
            self.quads(P, T)

    def truss(self, a, b, w, h=None, bays=None, r=None, up=(0.0, 1.0, 0.0), reg="truss"):
        """A four-boom lattice girder from a to b, w wide and h high."""
        a, b = np.asarray(a, float), np.asarray(b, float)
        h = h or w
        L = np.linalg.norm(b - a)
        bays = bays or max(int(round(L / max(w, h))), 1)
        r = r or 0.05 * min(w, h)
        s, u = basis(b - a, up)
        k = [s * w / 2 + u * h / 2, -s * w / 2 + u * h / 2, -s * w / 2 - u * h / 2, s * w / 2 - u * h / 2]
        t = np.linspace(0, 1, bays + 1)[:, None]
        X = [a + (b - a) * t + c for c in k]
        for x in X:
            self.struts(x[:-1], x[1:], r * 1.35, reg)
        for i in range(4):
            p, q = X[i], X[(i + 1) % 4]
            self.struts(p, q, r, reg)
            z = np.arange(bays) % 2 == 0
            self.struts(np.where(z[:, None], p[:-1], q[:-1]), np.where(z[:, None], q[1:], p[1:]), r * 0.75, reg)

    def ball(self, c, r, reg="plate", n=32, squash=1.0, swap=False):
        """A sphere (squash along Z)."""
        a = np.linspace(-np.pi / 2, np.pi / 2, n // 2 + 1)
        with self.at(move(*c)):
            self.lathe(np.stack([np.sin(a) * r * squash, np.maximum(np.cos(a) * r, 1e-4)], 1), n, reg, smooth=True, swap=swap)

    def lamp(self, c, s, colour="white"):
        """A running light: a small plain bright ball, s across."""
        i = atlas.LAMPS.index(colour)
        x, y, w, h = self.window("light", i)
        c, s = np.asarray(c, float), s / 2.0
        n = 17 if self.inside or self.length < 60 else self.__dict__.get("bead", 9)   # the lamps of halls and rooms are passed close by
        a, b = np.linspace(0, 2 * np.pi, n), np.linspace(-0.5 * np.pi, 0.5 * np.pi, n // 2 + 1)
        q = np.stack([np.cos(b)[:, None] * np.cos(a), np.cos(b)[:, None] * np.sin(a), np.repeat(np.sin(b)[:, None], n, 1)], -1)
        P = np.stack([q[:-1, :-1], q[:-1, 1:], q[1:, 1:], q[1:, :-1]], 2).reshape(-1, 4, 3) * 1.12 * s + c
        t = [(x + w * .4, y + h * .6), (x + w * .6, y + h * .6), (x + w * .6, y + h * .4), (x + w * .4, y + h * .4)]
        self.quads(P, np.broadcast_to(np.array(t, float), (len(P), 4, 2)).copy())

    def greeble(self, a, eu, ev, n, tall, reg="dark", lo=0.02, hi=0.12, pipes=0):
        """Boxes and pipes strewn over the parallelogram a + s*eu + t*ev, standing up to `tall` off it.  Sizes are a
        share of its shorter side."""
        a, eu, ev = np.asarray(a, float), np.asarray(eu, float), np.asarray(ev, float)
        lu, lv = np.linalg.norm(eu), np.linalg.norm(ev)
        U, V = eu / lu, ev / lv
        W = np.cross(U, V)
        W /= np.linalg.norm(W)
        g = self.rng
        m = min(lu, lv)
        n = int(n)
        if n:
            su, sv = g.uniform(lo, hi, n) * m, g.uniform(lo, hi, n) * m
            long_ = g.random(n) < 0.3
            su = np.where(long_, su * g.uniform(1.5, 4, n), su)
            su, sv = np.minimum(su, lu * 0.45), np.minimum(sv, lv * 0.45)
            tt = tall * g.beta(1.3, 3.2, n) + tall * 0.06
            x, y = su + g.random(n) * (lu - 2 * su), sv + g.random(n) * (lv - 2 * sv)
            C = a + x[:, None] * U + y[:, None] * V + (tt / 2)[:, None] * W
            R = np.stack([V, W, U], 1)                        # local x = V, y = out, z = U
            self.boxes(C, np.stack([sv, tt / 2, su], 1), reg, R, base=False)
        for _ in range(int(pipes)):
            y, r = g.random() * lv, tall * g.uniform(0.05, 0.14)
            x0 = g.random() * lu * 0.6
            x1 = min(x0 + g.uniform(0.25, 0.9) * lu, lu)
            q = a + V * y + W * r * 1.3
            self.tube(q + U * x0, q + U * x1, r, "pipe", 6)

    def dish(self, c, d, r, reg="plate"):
        """A dish aerial: the bowl, its feed on three legs and a stem."""
        d = np.asarray(d, float) / np.linalg.norm(d)
        s, u = basis(d)
        M = np.eye(4)
        M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = s, u, d, np.asarray(c, float)
        t = np.linspace(0, 1, 7)
        with self.at(M):
            p = np.stack([0.32 * r * t ** 2, np.maximum(r * t, 1e-3)], 1)
            self.lathe(p[::-1], 28, reg, smooth=True)                       # the hollow side
            self.lathe(p - (0.05 * r, 0), 28, "dark", smooth=True)
            self.lathe([(0.27 * r, r), (0.32 * r, r)], 28, "truss")
            a = np.radians([90, 210, 330])
            f = np.stack([0.75 * r * np.cos(a), 0.75 * r * np.sin(a), np.full(3, 0.2 * r)], 1)
            self.struts(f, np.repeat([[0, 0, 0.75 * r]], 3, 0), 0.012 * r)
            self.tube((0, 0, 0.68 * r), (0, 0, 0.8 * r), 0.06 * r, "dark", 8, caps="dark")
            self.tube((0, 0, -0.5 * r), (0, 0, 0), 0.09 * r, "truss", 8)

    # ---- the shade ------------------------------------------------------------------------------------------------
    def shade(self, dirs=112, res=900, points=2600000):
        """The sky each quad corner sees, 0..1: depth maps of the craft from many sides, made from points strewn over
        its surface.  Corners are judged a little inside their quad, so an edge that touches another body is not black."""
        P, N, _ = self.arrays()
        lo, hi = P.reshape(-1, 3).min(0), P.reshape(-1, 3).max(0)
        c, R = (lo + hi) / 2, float(np.linalg.norm(hi - lo)) / 2
        px = 2 * R / res
        g = np.random.default_rng(1)
        tri = np.concatenate([P[:, (0, 1, 2)], P[:, (0, 2, 3)]])
        ar = 0.5 * np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1).astype(np.float64)
        want = np.minimum(np.ceil(ar / ar.sum() * points + 0.5 * (ar / px ** 2) ** 0.5), 200000).astype(int)
        idx = np.repeat(np.arange(len(tri)), want)
        u, v = g.random(len(idx), np.float32), g.random(len(idx), np.float32)
        f = u + v > 1
        u[f], v[f] = 1 - u[f], 1 - v[f]
        t = tri[idx]
        S = (t[:, 0] + u[:, None] * (t[:, 1] - t[:, 0]) + v[:, None] * (t[:, 2] - t[:, 0]) - c).astype(np.float32)
        del t
        Q = (P * 0.84 + P.mean(1, keepdims=True) * 0.16 + N * px * 1.6 - c).reshape(-1, 3).astype(np.float32)
        M = N.reshape(-1, 3).astype(np.float32)
        i = np.arange(dirs) + 0.5
        ph, z = i * np.pi * (3 - np.sqrt(5)), 1 - 2 * i / dirs
        r = np.sqrt(1 - z * z)
        D = np.stack([r * np.cos(ph), r * np.sin(ph), z], 1).astype(np.float32)
        num, den = np.zeros(len(Q), np.float32), np.zeros(len(Q), np.float32)
        for d in D:
            s, up = basis(d)
            s, up = s.astype(np.float32), up.astype(np.float32)
            ix = np.clip(((S @ s + R) / px).astype(np.int32), 0, res - 1)
            iy = np.clip(((S @ up + R) / px).astype(np.int32), 0, res - 1)
            dep = np.full(res * res, -np.inf, np.float32)
            np.maximum.at(dep, iy * res + ix, S @ d)
            w = np.maximum(M @ d, 0.0)
            q = np.nonzero(w > 0.02)[0]
            jx = np.clip(((Q[q] @ s + R) / px).astype(np.int32), 0, res - 1)
            jy = np.clip(((Q[q] @ up + R) / px).astype(np.int32), 0, res - 1)
            free = dep[jy * res + jx] <= Q[q] @ d + px * (1.2 + 1.5 * np.sqrt(1 - w[q] ** 2) / w[q].clip(0.15))
            num[q] += w[q] * free
            den[q] += w[q]
        ao = (num / np.maximum(den, 1e-6)).reshape(-1, 4)
        return np.clip(ao, 0.0, 1.0)

    # ---- the file --------------------------------------------------------------------------------------------------
    def write(self, path, images, ao, name, quality=90):
        """The .glb: one mesh, one material.  The longest side becomes one unit, the middle the origin, as the loader's
        other models are.  It is written mirrored in x: Kaleidoscope's world is left-handed (z runs away from the
        camera), so it shows every glTF model mirrored -- which nobody saw until these carried their names on the hull.
        In any other viewer the names read backwards."""
        P, N, T = self.arrays()
        lo, hi = P.reshape(-1, 3).min(0), P.reshape(-1, 3).max(0)
        mid, k = (lo + hi) / 2, 1.0 / float((hi - lo).max())
        if self.frame:
            mid, k = self.frame[0], 1.0 / self.frame[1]
        P = ((P - mid) * k).reshape(-1, 3).astype(np.float32) * np.float32([-1, 1, 1])
        n8 = np.zeros((len(P), 4), np.int8)
        n8[:, :3] = np.round(np.clip(N.reshape(-1, 3) * [-1, 1, 1], -1, 1) * 127)
        t16 = np.round(np.clip(T.reshape(-1, 2) / atlas.SIZE, 0, 1) * 65535).astype(np.uint16)
        c8 = np.full((len(P), 4), 255, np.uint8)
        c8[:, :3] = np.round(ao.reshape(-1, 1) * 255)
        q = np.arange(len(P) // 4, dtype=np.uint32)[:, None] * 4
        Q = P.reshape(-1, 4, 3)
        t1, t2 = q + np.array([0, 2, 1], np.uint32), q + np.array([0, 3, 2], np.uint32)
        a1 = np.linalg.norm(np.cross(Q[:, 1] - Q[:, 0], Q[:, 2] - Q[:, 0]), axis=1) > 1e-14
        a2 = np.linalg.norm(np.cross(Q[:, 2] - Q[:, 0], Q[:, 3] - Q[:, 0]), axis=1) > 1e-14
        I = np.concatenate([t1[a1], t2[a2]]).ravel()
        col, mr, nrm, em = images[:4]
        blobs = [I.tobytes(), P.tobytes(), n8.tobytes(), t16.tobytes(), c8.tobytes()]
        for im, ql in ((col, quality), (mr, 82), (nrm, 88), (em, 85)):
            b = io.BytesIO()
            Image.fromarray(im).save(b, "JPEG", quality=ql, subsampling=0 if ql >= 88 else 2, optimize=True)
            blobs.append(b.getvalue())
        views, off = [], 0
        for i, b in enumerate(blobs):
            v = {"buffer": 0, "byteOffset": off, "byteLength": len(b)}
            if i < 5:
                v["target"] = 34963 if i == 0 else 34962
            views.append(v)
            off += (len(b) + 3) // 4 * 4
        js = {
            "asset": {"version": "2.0", "generator": "Kaleidoscope shipyard"},
            "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"],
            "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0, "name": name}],
            "meshes": [{"name": name, "primitives": [{"attributes": {"POSITION": 1, "NORMAL": 2, "TEXCOORD_0": 3, "COLOR_0": 4},
                                                      "indices": 0, "material": 0}]}],
            "accessors": [
                {"bufferView": 0, "componentType": 5125, "count": len(I), "type": "SCALAR"},
                {"bufferView": 1, "componentType": 5126, "count": len(P), "type": "VEC3", "min": P.min(0).tolist(), "max": P.max(0).tolist()},
                {"bufferView": 2, "componentType": 5120, "normalized": True, "count": len(P), "type": "VEC3"},
                {"bufferView": 3, "componentType": 5123, "normalized": True, "count": len(P), "type": "VEC2"},
                {"bufferView": 4, "componentType": 5121, "normalized": True, "count": len(P), "type": "VEC4"}],
            "materials": [{"name": "sheet", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 1}},
                           "normalTexture": {"index": 2}, "emissiveTexture": {"index": 3}, "emissiveFactor": [1, 1, 1]}],
            "textures": [{"source": i, "sampler": 0} for i in range(4)],
            "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
            "images": [{"bufferView": 5 + i, "mimeType": "image/jpeg"} for i in range(4)],
            "bufferViews": views, "buffers": [{"byteLength": off}]}
        views[2]["byteStride"] = 4
        j = json.dumps(js, separators=(",", ":")).encode()
        j += b" " * (-len(j) % 4)
        with open(path, "wb") as f:
            f.write(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(j) + 8 + off))
            f.write(struct.pack("<II", len(j), 0x4E4F534A) + j)
            f.write(struct.pack("<II", off, 0x004E4942))
            for b in blobs:
                f.write(b + b"\0" * (-len(b) % 4))
        return len(I) // 3
