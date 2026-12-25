#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""The workshop's geometry: an object as a heap of textured triangles, the shapes to build one from, and the .glb writer.

The shipyard (Tools/shipyard) covers kilometres of hull with a sheet of ready pictures.  Here an object is a thing of
its own -- an instrument, an animal, a carved stone -- and its surface is painted in SPACE: every texel of its sheet
knows where on the object it lies, and a material (stuff.py) answers with colour, roughness, metal and relief at that
point.  So wood keeps its rings round a corner and marble its veins, and there is no seam to see.

Axes: Y up, +Z the front.  Shapes are placed through a stack of transforms (with b.at(move(...)):).  A material is a
function of stuff.Point; it sees the point in the shape's own frame (q: a beam's grain runs along the beam) and in the
object's (p).
"""
import contextlib
import io
import json
import struct

import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

import stuff


# ---- transforms ---------------------------------------------------------------------------------------------------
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


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def frame_to(a, b):
    """The transform that lays the Y axis from a to b."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = unit(b - a)
    u = np.array([0.0, 0.0, 1.0]) if abs(d[2]) < 0.9 else np.array([1.0, 0.0, 0.0])
    s = unit(np.cross(d, u))
    m = np.eye(4)
    m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = s, d, np.cross(s, d), a
    return m


# ---- lines and outlines -------------------------------------------------------------------------------------------
def curve(p, n, closed=False):
    """n points of a Catmull-Rom curve through the points p, evenly spaced along it."""
    p = np.asarray(p, float)
    if closed:
        q = np.concatenate([p[-1:], p, p[:2]])
    else:
        q = np.concatenate([2 * p[:1] - p[1:2], p, 2 * p[-1:] - p[-2:-1]])
    k = len(q) - 3
    t = np.linspace(0, k, k * 24 + 1)
    i = np.minimum(t.astype(int), k - 1)
    f = (t - i)[:, None]
    a, b, c, d = q[i], q[i + 1], q[i + 2], q[i + 3]
    x = 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f ** 2 + (3 * b - a - 3 * c + d) * f ** 3)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(x, axis=0), axis=1))])
    u = np.linspace(0, s[-1], n)
    return np.stack([np.interp(u, s, x[:, j]) for j in range(p.shape[1])], 1)


def ring(n, r, ry=None, start=0.0):
    """A closed outline: n points of a circle or ellipse, counter-clockwise."""
    a = np.radians(start) + np.arange(n) * 2 * np.pi / n
    return np.stack([np.cos(a) * r, np.sin(a) * (r if ry is None else ry)], 1)


def rect(w, h, r=0.0, n=4):
    """A w x h rectangle with rounded corners, counter-clockwise."""
    x, y = w / 2 - r, h / 2 - r
    if r <= 0:
        return np.array([(x, -y), (x, y), (-x, y), (-x, -y)])
    a = np.linspace(0, np.pi / 2, n + 1)
    return np.concatenate([np.stack([cx * x + r * np.cos(a + o), cy * y + r * np.sin(a + o)], 1)
                           for cx, cy, o in ((1, -1, -np.pi / 2), (1, 1, 0), (-1, 1, np.pi / 2), (-1, -1, np.pi))])


def arc(cx, cy, r, a0, a1, n):
    """Points of a circular arc (degrees)."""
    a = np.radians(np.linspace(a0, a1, n))
    return np.stack([cx + r * np.cos(a), cy + r * np.sin(a)], 1)


def area2(p):
    x, y = p[:, 0], p[:, 1]
    return float(np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y))


def earclip(poly, holes=()):
    """Triangles (index triples) of a simple outline with holes, and its points."""
    P = [tuple(q) for q in (poly if area2(np.asarray(poly)) > 0 else poly[::-1])]
    pts = np.array(P)
    loop = list(range(len(P)))
    for h in sorted((np.asarray(h) for h in holes), key=lambda h: -h[:, 0].max()):
        h = h if area2(h) < 0 else h[::-1]                       # a hole runs clockwise
        base = len(pts)
        pts = np.concatenate([pts, h])
        m = int(np.argmax(h[:, 0]))
        q = h[m]
        # the bridge: the nearest point of the outline that sees the hole's rightmost point
        L = pts[loop]
        A, B = L, np.roll(L, -1, 0)
        best = None
        for j in np.argsort(np.sum((L - q) ** 2, 1)):
            w = L[j]
            d1 = _side(q, w, A) * _side(q, w, B)
            d2 = _side2(A, B, q) * _side2(A, B, w)
            if not np.any((d1 < -1e-18) & (d2 < -1e-18)):
                best = int(j)
                break
        hole = [base + (m + i) % len(h) for i in range(len(h))]
        loop = loop[:best + 1] + hole + [hole[0]] + loop[best:]
    T = []
    idx = list(loop)
    guard = 0
    i = 0
    while len(idx) > 3 and guard < 4 * len(idx) + 50:
        n = len(idx)
        a, b, c = idx[(i - 1) % n], idx[i % n], idx[(i + 1) % n]
        pa, pb, pc = pts[a], pts[b], pts[c]
        cr = (pb[0] - pa[0]) * (pc[1] - pa[1]) - (pb[1] - pa[1]) * (pc[0] - pa[0])
        ok = cr > 1e-14
        if ok:
            Q = pts[idx]
            s1, s2, s3 = _side(pa, pb, Q), _side(pb, pc, Q), _side(pc, pa, Q)
            same = np.all(Q == pa, 1) | np.all(Q == pb, 1) | np.all(Q == pc, 1)
            ok = not np.any((s1 >= 0) & (s2 >= 0) & (s3 >= 0) & ~same)
        if ok or guard > 2 * n + 20:
            if cr > 1e-14:
                T.append((a, b, c))
            idx.pop(i % n)
            guard = 0
            i += 1                                               # walk on: better triangles than a fan
        else:
            i += 1
            guard += 1
    if len(idx) == 3:
        T.append(tuple(idx))
    return np.array(T, int), pts


def _side(a, b, P):
    return (b[0] - a[0]) * (P[:, 1] - a[1]) - (b[1] - a[1]) * (P[:, 0] - a[0])


def _side2(A, B, p):
    return (B[:, 0] - A[:, 0]) * (p[1] - A[:, 1]) - (B[:, 1] - A[:, 1]) * (p[0] - A[:, 0])


# ---- a soft body ----------------------------------------------------------------------------------------------------
class Field:
    """A distance field on a grid: soft bodies are blended together in it, and skinned afterwards (Body.skin)."""

    def __init__(self, lo, hi, n):
        lo, hi = np.asarray(lo, float), np.asarray(hi, float)
        self.h = float((hi - lo).max()) / n
        self.lo = lo
        m = np.ceil((hi - lo) / self.h).astype(int) + 1
        self.ax = [np.float32(lo[i] + np.arange(m[i]) * self.h) for i in range(3)]
        self.d = np.full(tuple(m), 9.0, np.float32)

    def block(self, lo, hi, pad):
        s = []
        for i in range(3):
            a = int(np.clip(np.floor((lo[i] - pad - self.lo[i]) / self.h), 0, self.d.shape[i]))
            b = int(np.clip(np.ceil((hi[i] + pad - self.lo[i]) / self.h) + 1, 0, self.d.shape[i]))
            s.append(slice(a, b))
        return tuple(s)

    def put(self, fn, lo, hi, k=0.0, cut=False):
        """Join (or, with cut, take away) the body fn(x, y, z) < 0 that lies in the box lo..hi; k is the blend's width."""
        s = self.block(np.minimum(lo, hi), np.maximum(lo, hi), k + 4 * self.h)
        if min(self.d[s].shape) == 0:
            return self
        x = self.ax[0][s[0]][:, None, None]
        y = self.ax[1][s[1]][None, :, None]
        z = self.ax[2][s[2]][None, None, :]
        b = np.broadcast_to(fn(x, y, z), self.d[s].shape).astype(np.float32)
        a = self.d[s]
        if cut:
            a, b = -a, b
        if k > 0:
            h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
            r = b + (a - b) * h - k * h * (1 - h)
        else:
            r = np.minimum(a, b)
        self.d[s] = -r if cut else r
        return self

    def ball(self, c, r, k=0.0, m=None, cut=False):
        """An ellipsoid: centre, radii (one or three), m a 3x3 matrix whose columns are its axes."""
        c = np.asarray(c, float)
        r = np.broadcast_to(np.asarray(r, float), 3)
        R = np.eye(3) if m is None else np.asarray(m, float)
        ext = np.abs(R) @ r

        def fn(x, y, z):
            u = [((x - c[0]) * R[0, i] + (y - c[1]) * R[1, i] + (z - c[2]) * R[2, i]) for i in range(3)]
            k0 = np.sqrt((u[0] / r[0]) ** 2 + (u[1] / r[1]) ** 2 + (u[2] / r[2]) ** 2)
            k1 = np.sqrt((u[0] / r[0] ** 2) ** 2 + (u[1] / r[1] ** 2) ** 2 + (u[2] / r[2] ** 2) ** 2)
            return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
        return self.put(fn, c - ext, c + ext, k, cut)

    def limb(self, a, b, ra, rb=None, k=0.0, cut=False, flat=None):
        """A tapering round limb from a to b.  flat = (direction, factor) presses it flat along a direction."""
        a, b = np.asarray(a, float), np.asarray(b, float)
        rb = ra if rb is None else rb
        d = b - a
        L2 = max(float(d @ d), 1e-12)
        f = None if flat is None else (unit(flat[0]), float(flat[1]))

        def fn(x, y, z):
            px, py, pz = x - a[0], y - a[1], z - a[2]
            t = np.clip((px * d[0] + py * d[1] + pz * d[2]) / L2, 0, 1)
            qx, qy, qz = px - d[0] * t, py - d[1] * t, pz - d[2] * t
            if f is not None:
                w = (qx * f[0][0] + qy * f[0][1] + qz * f[0][2]) * (1 / f[1] - 1)
                qx, qy, qz = qx + f[0][0] * w, qy + f[0][1] * w, qz + f[0][2] * w
            return np.sqrt(qx * qx + qy * qy + qz * qz) - (ra + (rb - ra) * t)
        r = max(ra, rb)
        return self.put(fn, np.minimum(a, b) - r, np.maximum(a, b) + r, k, cut)

    def chain(self, P, R, k=0.0, cut=False, flat=None):
        """Limbs along a line of points."""
        P = np.asarray(P, float)
        R = np.broadcast_to(np.asarray(R, float), len(P))
        for i in range(len(P) - 1):
            self.limb(P[i], P[i + 1], R[i], R[i + 1], k, cut, flat)
        return self

    def box(self, c, s, r=0.0, k=0.0, m=None, cut=False):
        """A box with rounded edges: centre, full size, edge radius."""
        c, h = np.asarray(c, float), np.asarray(s, float) / 2 - r
        R = np.eye(3) if m is None else np.asarray(m, float)
        ext = np.abs(R) @ (h + r)

        def fn(x, y, z):
            u = [np.abs((x - c[0]) * R[0, i] + (y - c[1]) * R[1, i] + (z - c[2]) * R[2, i]) - h[i] for i in range(3)]
            o = np.sqrt(sum(np.maximum(v, 0) ** 2 for v in u))
            return o + np.minimum(np.maximum(np.maximum(u[0], u[1]), u[2]), 0) - r
        return self.put(fn, c - ext, c + ext, k, cut)

    def rough(self, amount, freq, octaves=4, seed=0, fn=None):
        """Push the skin in and out by noise."""
        X, Y, Z = np.meshgrid(*self.ax, indexing="ij")
        near = np.abs(self.d) < 6 * self.h + 2 * abs(amount)
        q = np.stack([X[near], Y[near], Z[near]], 1)
        n = stuff.fbm(q * freq + seed * 17.3, octaves) if fn is None else fn(q)
        self.d[near] += (n * amount).astype(np.float32)
        return self

    def sample(self, P):
        return ndimage.map_coordinates(self.d, ((P - self.lo) / self.h).T, order=1, mode="nearest")

    def slope(self, P, e=1.0):
        e *= self.h
        g = np.empty_like(P)
        for i in range(3):
            o = np.zeros(3)
            o[i] = e
            g[:, i] = self.sample(P + o) - self.sample(P - o)
        return unit(g)

    def mesh(self):
        """The surface as quads: (points, quads, normals), by surface nets."""
        d = self.d
        d = np.pad(d, 1, constant_values=9.0)                    # whatever touches the border is closed there
        lo = self.lo - self.h
        s = d < 0
        n = s[:-1, :-1, :-1].astype(np.int8)
        for i in range(1, 8):
            a, b, c = i & 1, (i >> 1) & 1, (i >> 2) & 1
            n = n + s[a:a + s.shape[0] - 1, b:b + s.shape[1] - 1, c:c + s.shape[2] - 1]
        I = np.argwhere((n > 0) & (n < 8))
        ident = np.full(n.shape, -1, np.int32)
        ident[tuple(I.T)] = np.arange(len(I))
        acc, cnt = np.zeros((len(I), 3)), np.zeros(len(I))
        for ax in range(3):
            o1, o2 = [i for i in range(3) if i != ax]
            for u in (0, 1):
                for v in (0, 1):
                    A = I.copy()
                    A[:, o1] += u
                    A[:, o2] += v
                    B = A.copy()
                    B[:, ax] += 1
                    da, db = d[tuple(A.T)], d[tuple(B.T)]
                    q = (da < 0) != (db < 0)
                    t = np.where(q, da / np.where(q, da - db, 1), 0)
                    p = A.astype(float)
                    p[:, ax] += t
                    acc[q] += p[q]
                    cnt[q] += 1
        P = acc / cnt[:, None] * self.h + lo
        Q = []
        for ax in range(3):
            o1, o2 = (ax + 1) % 3, (ax + 2) % 3
            sl0, sl1 = [slice(1, -1)] * 3, [slice(1, -1)] * 3
            sl0[ax], sl1[ax] = slice(0, -1), slice(1, None)
            a, b = s[tuple(sl0)], s[tuple(sl1)]
            E = np.argwhere(a != b)
            if not len(E):
                continue
            up = a[tuple(E.T)]
            E = E + 1
            E[:, ax] -= 1
            c = []
            for u, v in ((-1, -1), (0, -1), (0, 0), (-1, 0)):
                f = E.copy()
                f[:, o1] += u
                f[:, o2] += v
                c.append(ident[tuple(f.T)])
            c = np.stack(c, 1)
            c[~up] = c[~up][:, ::-1]
            Q.append(c)
        Q = np.concatenate(Q)
        for _ in range(3):                                       # onto the surface itself
            P = P - np.clip(self.sample(P), -self.h, self.h)[:, None] * self.slope(P)
        return P, Q, self.slope(P, 1.3)


def thin(P, T, most):
    """Fewer triangles, taken where a surface is flat: edges are drawn together in the order of the error that makes
    (quadric error, Garland and Heckbert 1997), many at a time as long as they do not touch."""
    P = P.copy()
    p = P[T]
    n = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    w = np.linalg.norm(n, axis=1)
    n = n / np.maximum(w, 1e-20)[:, None]
    q = np.concatenate([n, -(n * p[:, 0]).sum(1)[:, None]], 1)
    I = [(i, j) for i in range(4) for j in range(i, 4)]
    K = np.stack([q[:, i] * q[:, j] * w for i, j in I], 1)
    Q = np.stack([np.bincount(T.ravel(), np.repeat(K[:, i], 3), len(P)) for i in range(10)], 1)
    sym = np.zeros((4, 4), int)
    for k, (i, j) in enumerate(I):
        sym[i, j] = sym[j, i] = k
    scale = np.linalg.norm(P.max(0) - P.min(0))
    share = 0.25
    while len(T) > most:
        V = len(P)
        E = np.sort(np.concatenate([T[:, (0, 1)], T[:, (1, 2)], T[:, (2, 0)]]), 1).astype(np.int64)
        E = np.unique(E[:, 0] * V + E[:, 1])
        a, b = E // V, E % V
        M = (Q[a] + Q[b])[:, sym.ravel()].reshape(-1, 4, 4)
        mid = 0.5 * (P[a] + P[b])
        eps = 1e-3 * np.trace(M[:, :3, :3], axis1=1, axis2=2) + 1e-18
        x = np.linalg.solve(M[:, :3, :3] + eps[:, None, None] * np.eye(3), (eps[:, None] * mid - M[:, :3, 3])[..., None])[..., 0]
        L2 = ((P[a] - P[b]) ** 2).sum(1)
        far = ((x - mid) ** 2).sum(1) > L2
        x[far] = mid[far]
        h = np.concatenate([x, np.ones((len(x), 1))], 1)
        cost = np.einsum("ni,nij,nj->n", h, M, h) + 1e-7 * L2 ** 2 / scale ** 0
        rank = np.empty(len(a), np.int64)
        rank[np.argsort(cost, kind="stable")] = np.arange(len(a))
        lo = np.full(V, len(a), np.int64)
        np.minimum.at(lo, a, rank), np.minimum.at(lo, b, rank)
        lo2 = lo.copy()
        np.minimum.at(lo2, a, lo[b]), np.minimum.at(lo2, b, lo[a])
        s = np.flatnonzero((rank == lo2[a]) & (rank == lo2[b]) & (rank < share * len(a)))
        s = s[np.argsort(rank[s])][:max((len(T) - most) // 2 + 1, 1)]
        A = coo_matrix((np.ones(2 * len(a), np.int32), (np.r_[a, b], np.r_[b, a])), (V, V)).tocsr()
        s = s[np.asarray(A[a[s]].multiply(A[b[s]]).sum(1)).ravel() == 2]        # nothing may be pinched off
        for _ in range(2):
            to, own, X = np.arange(V), np.full(V, -1, np.int64), P.copy()
            to[b[s]] = a[s]
            own[a[s]] = own[b[s]] = np.arange(len(s))
            X[a[s]] = x[s]
            R = to[T]
            live = (R[:, 0] != R[:, 1]) & (R[:, 1] != R[:, 2]) & (R[:, 2] != R[:, 0])
            o, r = P[T], X[R]
            n0, n1 = np.cross(o[:, 1] - o[:, 0], o[:, 2] - o[:, 0]), np.cross(r[:, 1] - r[:, 0], r[:, 2] - r[:, 0])
            turned = live & ((n0 * n1).sum(1) <= 0.35 * np.linalg.norm(n0, axis=1) * np.linalg.norm(n1, axis=1))
            bad = np.unique(own[T[turned]])
            bad = bad[bad >= 0]
            if not len(bad):
                break
            s = np.delete(s, bad)
        else:
            to, X = np.arange(V), P.copy()
            to[b[s]] = a[s]
            X[a[s]] = x[s]
            R = to[T]
            live = (R[:, 0] != R[:, 1]) & (R[:, 1] != R[:, 2]) & (R[:, 2] != R[:, 0])
        if len(s) < 0.002 * len(a):
            if share >= 1:
                break
            share = min(1.0, share * 1.7)
        Q[a[s]] += Q[b[s]]
        T = R[live]
        used, T = np.unique(T, return_inverse=True)
        T = T.reshape(-1, 3)
        P, Q = X[used], Q[used]
    return P, T


# ---- the object -----------------------------------------------------------------------------------------------------
class Body:
    """An object under construction."""

    def __init__(self, seed=1):
        self.rng = np.random.default_rng(seed)
        self.seed = seed
        self.m = np.eye(4)
        self.parts = []                                          # (P, N, Q, U, chart, material, kind) of triangle soups
        self.mats = []
        self.nchart = 0
        self.kind = (1.0, 0, True)                               # of what comes next: see part()
        self.near = {}                                           # group -> [(group, matrix)]: what else stands round it
        self.lamps = {}                                          # group -> lamps whose light is painted: see rays.lit
        self.eyes = {}                                           # group -> points; how many of them a place sees is painted
        self.bounce = 0                                          # places that hand the lamps' light on

    @contextlib.contextmanager
    def at(self, *ms):
        """Work inside a transform: at(a, b) is a * b, b nearest the shape."""
        old = self.m
        for x in ms:
            self.m = self.m @ x
        yield self
        self.m = old

    @contextlib.contextmanager
    def part(self, fine=None, group=None, casts=None):
        """What is added inside gets paint that much finer than the rest, belongs to a group (groups do not shade each
        other, but see near) and throws shade or not."""
        old = self.kind
        self.kind = tuple(o if x is None else x for x, o in zip((fine, group, casts), old))
        yield self
        self.kind = old

    def add(self, P, N, U, mat, Q=None, chart=None, shift=True):
        """Triangles: corners (t,3,3), normals, chart coordinates (t,3,2) in the object's units, their chart numbers."""
        P = np.asarray(P, float)
        t = len(P)
        if t == 0:
            return
        N, U = np.asarray(N, float), np.asarray(U, float)
        Q = P if Q is None else np.asarray(Q, float)
        chart = np.zeros(t, int) if chart is None else np.asarray(chart)
        if mat not in self.mats:
            self.mats.append(mat)
        r = self.m[:3, :3]
        W = P @ r.T + self.m[:3, 3]
        N = unit(N @ np.linalg.inv(r))
        k = abs(np.linalg.det(r)) ** (1 / 3)
        if np.linalg.det(r) < 0:
            W, N, Q, U = W[:, ::-1], N[:, ::-1], Q[:, ::-1], U[:, ::-1]
        o = self.rng.uniform(-40, 40, 3) if shift else 0.0       # no two beams of the same piece of wood
        ar = np.linalg.norm(np.cross(W[:, 1] - W[:, 0], W[:, 2] - W[:, 0]), axis=1)
        q = ar > 1e-14
        self.parts.append((W[q].astype(np.float32), N[q].astype(np.float32), (Q[q] * k + o).astype(np.float32),
                           (U[q] * k).astype(np.float32), chart[q] + self.nchart, self.mats.index(mat), self.kind))
        self.nchart += int(chart.max()) + 1

    # ---- shapes ----------------------------------------------------------------------------------------------------
    def grid(self, G, mat, N=None, flip=False, Q=None, shift=True, long=5.0, beside=None):
        """A surface from a grid of points (rows, columns, 3), its outside where (along a row) x (up the rows) points;
        flip turns it round.  N: its normals, else worked out from the grid.  beside = (offset, rows' strips): it lies in
        one chart with its neighbours, the offset further along the rows (the caller closes the chart)."""
        G = np.asarray(G, float)
        m, n = G.shape[0] - 1, G.shape[1] - 1
        if N is None:
            du, dv = np.gradient(G, axis=1), np.gradient(G, axis=0)
            if np.abs(G[:, 0] - G[:, -1]).max() < 1e-7:
                du[:, 0] = du[:, -1] = 0.5 * (G[:, 1] - G[:, -2])
            if np.abs(G[0] - G[-1]).max() < 1e-7:
                dv[0] = dv[-1] = 0.5 * (G[1] - G[-2])
            N = np.cross(du, dv)
            L = np.linalg.norm(N, axis=-1)
            for i in range(m + 1):                               # a row drawn together to a point
                if L[i].max() < 1e-9 * max(L.max(), 1e-12) or np.abs(G[i] - G[i, :1]).max() < 1e-9:
                    j = 1 if i == 0 else i - 1
                    N[i] = N[j].mean(0)
            N = unit(N)
        if flip:
            N = -N
        su, sv = np.linalg.norm(np.diff(G, axis=1), axis=-1).mean(0), np.linalg.norm(np.diff(G, axis=0), axis=-1).mean(1)
        su, sv = np.maximum(su, 1e-6), np.maximum(sv, 1e-6)
        u, v = np.concatenate([[0], np.cumsum(su)]), np.concatenate([[0], np.cumsum(sv)])
        if beside is None:
            cu, cv = _strips(u, v[-1] * long), _strips(v, u[-1] * long)
        else:
            cu, cv, u = np.zeros(n, int), beside[1], u + beside[0]
        U = np.stack(np.broadcast_arrays(u[None], v[:, None]), -1)
        i, j = np.meshgrid(np.arange(m), np.arange(n), indexing="ij")
        i, j = i.ravel(), j.ravel()
        ch = cv[i] * (cu.max() + 1) + cu[j]
        a, b, c, d = (i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)
        T = [(a, b, c), (a, c, d)]
        if flip:
            T = [(c, b, a), (d, c, a)]
        for t in T:
            self.add(*(np.stack([X[k] for k in t], 1) for X in (G, N, U)), mat, None if Q is None else np.stack([Q[k] for k in t], 1), ch, shift=False)
            self.nchart -= int(ch.max()) + 1                     # both halves lie in the same charts
        if beside is None:
            self.nchart += int(ch.max()) + 1
        if shift:
            o = np.float32(self.rng.uniform(-40, 40, 3))
            for k in (-1, -2):
                p = self.parts[k]
                self.parts[k] = p[:2] + (p[2] + o,) + p[3:]

    def lathe(self, prof, mat, n=64, crease=32.0, arc=(0.0, 360.0), soft=False, warp=None):
        """A body of revolution about Y: profile points (r, y), walked with the outside on the right hand (up the outer
        wall, down the inner one).  Corners sharper than crease stay sharp.  warp(points) bends it afterwards."""
        prof = np.asarray(prof, float)
        d = np.diff(prof, axis=0)
        L = np.linalg.norm(d, axis=1)
        keep = np.concatenate([[True], L > 1e-9])
        prof = prof[keep]
        d = np.diff(prof, axis=0)
        nn = unit(np.stack([d[:, 1], -d[:, 0]], 1))
        cos = np.cos(np.radians(crease))
        starts = [0] + [i for i in range(1, len(d)) if not soft and nn[i] @ nn[i - 1] < cos] + [len(d)]
        a = np.radians(np.linspace(arc[0], arc[1], n + 1))
        full = abs(arc[1] - arc[0]) >= 360
        shift = np.float32(self.rng.uniform(-40, 40, 3))
        for s, e in zip(starts[:-1], starts[1:]):
            p = prof[s:e + 1]
            k = nn[s:e]
            m = np.concatenate([k[:1], k[1:] + k[:-1], k[-1:]])
            m = unit(m)
            ct, st = np.sin(a), np.cos(a)                        # starts at the front (+Z), so (row) x (up) points out
            if full:
                ct[-1], st[-1] = ct[0], st[0]
            G = np.stack([p[:, :1] * ct, np.repeat(p[:, 1:], n + 1, 1), p[:, :1] * st], -1)
            N = np.stack([m[:, :1] * ct, np.repeat(m[:, 1:], n + 1, 1), m[:, :1] * st], -1)
            Q = G + shift * 0
            if warp is not None:
                G, N = warp(G), None
            self.grid(G, mat, N, Q=Q + shift * np.array([0, 1, 0]), shift=False)

    def sweep(self, line, sec, mat, scale=1.0, up=None, closed=False, caps=True, crease=32.0, twist=0.0, soft=False):
        """An outline (counter-clockwise, seen against the walk) drawn along a line of points.  scale: one number, one
        for each point, or a pair for each point.  up: the direction the outline's second axis leans to."""
        line = np.asarray(line, float)
        n = len(line)
        if closed:
            d = unit(np.roll(line, -1, 0) - np.roll(line, 1, 0))
        else:
            d = unit(np.gradient(line, axis=0))
        S, V = np.empty((n, 3)), np.empty((n, 3))
        if up is None:
            u = np.array([0.31, 0.93, 0.21])
            s = unit(np.cross(u, d[0]))
            for i, q in enumerate(d):                            # carried along, so it does not twist
                s = unit(s - q * (s @ q))
                S[i], V[i] = s, np.cross(q, s)
            if closed:
                s0 = unit(S[0] - d[-1] * (S[0] @ d[-1]))
                e = np.arctan2(s0 @ V[-1], s0 @ S[-1])           # what it turned by in one round is spread over it
                a = np.linspace(0, e, n)[:, None]
                S, V = S * np.cos(a) + V * np.sin(a), V * np.cos(a) - S * np.sin(a)
        else:
            u = np.broadcast_to(np.asarray(up, float), (n, 3))
            S = unit(np.cross(u, d))
            V = np.cross(d, S)
        if np.any(np.asarray(twist) != 0):
            a = np.radians(np.broadcast_to(twist, n) if np.ndim(twist) else np.linspace(0, twist, n))[:, None]
            S, V = S * np.cos(a) + V * np.sin(a), V * np.cos(a) - S * np.sin(a)
        scale = np.asarray(scale, float)
        k = np.broadcast_to(scale.reshape(-1, 1) if scale.ndim < 2 else scale, (n, 2))
        sec = np.asarray(sec, float)
        m = len(sec)
        e = np.roll(sec, -1, 0) - sec
        en = unit(np.stack([e[:, 1], -e[:, 0]], 1))
        cos = np.cos(np.radians(crease))
        cr = [i for i in range(m) if not soft and en[i] @ en[i - 1] < cos]
        runs = [(cr[i], cr[(i + 1) % len(cr)]) for i in range(len(cr))] if cr else [(0, 0)]
        shift = np.float32(self.rng.uniform(-40, 40, 3))
        s_ = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
        idx = list(range(n)) + ([0] if closed else [])
        ys = s_ if not closed else np.append(s_, s_[-1] + np.linalg.norm(line[0] - line[-1]))
        edge = np.linalg.norm(e, axis=1) * float(np.sqrt(np.abs(k[:, 0] * k[:, 1]).mean()))
        strips, off = _strips(ys, edge.sum() * 5.0), 0.0
        for a, b in runs:
            c = (b - a) % m or m
            j = [(a + q) % m for q in range(c + 1)]
            q = sec[j]
            nn = np.empty((c + 1, 2))
            for i in range(c + 1):
                l, r = en[(a + i - 1) % m], en[(a + i) % m]
                nn[i] = r if (i == 0 and cr) else l if (i == c and cr) else l + r
            nn = unit(nn)
            G = np.stack([line[i] + (q[:, :1] * k[i, 0]) * S[i] + (q[:, 1:] * k[i, 1]) * V[i] for i in idx])
            N = np.stack([unit((nn[:, :1] / max(k[i, 0], 1e-6)) * S[i] + (nn[:, 1:] / max(k[i, 1], 1e-6)) * V[i]) for i in idx])
            Q = np.stack([np.stack([q[:, 0] * k[i, 0], np.full(c + 1, ys[t]), q[:, 1] * k[i, 1]], 1) for t, i in enumerate(idx)])
            w = np.linalg.norm(np.diff(G, axis=1), axis=-1).mean(0)
            self.grid(G, mat, N, Q=Q + shift, shift=False, beside=(off, strips))
            off += float(np.maximum(w, 1e-6).sum())
        self.nchart += int(strips.max()) + 1
        if caps and not closed:
            T, pts = earclip(sec)
            for i, sg in ((0, -1), (n - 1, 1)):
                if k[i].max() < 1e-5:
                    continue
                p = line[i] + pts[:, :1] * k[i, 0] * S[i] + pts[:, 1:] * k[i, 1] * V[i]
                t = T if sg > 0 else T[:, ::-1]
                self.add(p[t], np.broadcast_to(sg * d[i], (len(t), 3, 3)), (pts * k[i])[t], mat, shift=False,
                         Q=np.stack([pts[:, 0] * k[i, 0], np.full(len(pts), ys[i]), pts[:, 1] * k[i, 1]], 1)[t] + shift)

    def tube(self, a, b, r, mat, r1=None, n=20, caps=True):
        """A round bar from a to b."""
        r1 = r if r1 is None else r1
        L = float(np.linalg.norm(np.asarray(b, float) - np.asarray(a, float)))
        p = [(r, 0), (r1, L)]
        if caps:
            p = [(0, 0)] + p + [(0, L)]
        with self.at(frame_to(a, b)):
            self.lathe(p, mat, n)

    def pipe(self, line, r, mat, n=14, closed=False, caps=True, **k):
        """A round bar along a line; r one radius or one for each point."""
        line = np.asarray(line, float)
        r = np.broadcast_to(np.asarray(r, float), len(line))
        self.sweep(line, ring(n, 1.0), mat, r, closed=closed, caps=caps, soft=True, **k)

    def ball(self, c, r, mat, n=40):
        """A ball or an ellipsoid (r three numbers)."""
        r = np.broadcast_to(np.asarray(r, float), 3)
        a = np.linspace(-np.pi / 2, np.pi / 2, max(n // 2, 6) + 1)
        with self.at(move(*c), size(*r)):
            self.lathe(np.stack([np.maximum(np.cos(a), 0), np.sin(a)], 1), mat, n, soft=True)

    def flat(self, poly, mat, holes=(), y=0.0, down=False):
        """A flat face on an outline in the x-z plane, looking up (or down)."""
        T, p = earclip(np.asarray(poly, float), holes)
        P = np.stack([p[:, 0], np.full(len(p), y), -p[:, 1]], 1)
        T = T if not down else T[:, ::-1]
        self.add(P[T], np.broadcast_to((0.0, -1.0 if down else 1.0, 0.0), (len(T), 3, 3)), p[T], mat)

    def plate(self, poly, depth, mat, holes=(), bevel=0.0, crease=32.0, back=True):
        """An outline in the x-y plane made a plate of a depth along z, its front at +depth/2, edges bevelled."""
        poly = np.asarray(poly, float)
        poly = poly if area2(poly) > 0 else poly[::-1]
        holes = [np.asarray(h, float) for h in holes]
        holes = [h if area2(h) < 0 else h[::-1] for h in holes]
        shift = np.float32(self.rng.uniform(-40, 40, 3))
        z = depth / 2
        cos = np.cos(np.radians(crease))
        inner = []
        for p in [poly] + holes:
            e = np.roll(p, -1, 0) - p
            en = unit(np.stack([e[:, 1], -e[:, 0]], 1))
            vn = unit(en + np.roll(en, 1, 0))
            k = 1 / np.maximum(np.sum(vn * en, 1), 0.35)
            q = p - vn * (bevel * k)[:, None]
            inner.append(q)
            m = len(p)
            rows = [(q, -z), (p, -z + bevel), (p, z - bevel), (q, z)] if bevel > 0 else [(p, -z), (p, z)]
            if not back:
                rows = rows[-3:] if bevel > 0 else rows
            cr = [i for i in range(m) if en[i] @ en[i - 1] < cos]
            runs = [(cr[i], cr[(i + 1) % len(cr)]) for i in range(len(cr))] if cr else [(0, 0)]
            for a, b in runs:
                c = (b - a) % m or m
                j = [(a + i) % m for i in range(c + 1)]
                nn = np.stack([en[j[i]] if (i == 0 and cr) else en[j[i] - 1] if (i == c and cr) else en[j[i]] + en[j[i] - 1] for i in range(c + 1)])
                nn = unit(nn)
                for (p0, z0), (p1, z1) in zip(rows[:-1], rows[1:]):
                    G = np.stack([np.concatenate([x[j], np.full((c + 1, 1), w)], 1) for x, w in ((p0, z0), (p1, z1))])
                    w = 0.0 if abs(z0) == abs(z1) else np.sign(z0 + z1)
                    N = unit(np.concatenate([nn, np.full((c + 1, 1), w)], 1))
                    self.grid(G, mat, np.stack([N, N]), Q=G + shift, shift=False)
        T, p = earclip(inner[0], inner[1:])
        for sg in ((1, -1) if back else (1,)):
            P = np.concatenate([p, np.full((len(p), 1), sg * z)], 1)
            t = T if sg > 0 else T[:, ::-1]
            self.add(P[t], np.broadcast_to((0.0, 0.0, float(sg)), (len(t), 3, 3)), p[t], mat, Q=P[t] + shift, shift=False)

    def box(self, c, s, mat, bevel=0.0, grain="y"):
        """A box: centre, full size; the material's long axis (y) laid along grain."""
        s = np.asarray(s, float)
        b = min(bevel, 0.45 * s.min())
        M = {"y": np.eye(4), "x": turn("z", -90), "z": turn("x", 90)}[grain]
        w, h, d = {"y": (s[0], s[1], s[2]), "x": (s[1], s[0], s[2]), "z": (s[0], s[2], s[1])}[grain]
        with self.at(move(*c), M):
            if b <= 0:
                self.plate(rect(w, h), d, mat)
            else:
                self.plate(rect(w, h, b, 2), d, mat, bevel=b * 0.8)

    def sheet(self, G, thick, mat, back=None, flip=False):
        """A thin skin: a grid of points, given a thickness (one number, or one for each point) both ways, closed at
        its rims."""
        G = np.asarray(G, float)
        du, dv = np.gradient(G, axis=1), np.gradient(G, axis=0)
        N = np.cross(du, dv)
        L = np.linalg.norm(N, axis=-1, keepdims=True)
        N = np.where(L > 1e-12, N / np.maximum(L, 1e-12), 0)
        t = np.broadcast_to(np.asarray(thick, float), G.shape[:2])[..., None] / 2
        A, B = G + N * t, G - N * t
        shift = np.float32(self.rng.uniform(-40, 40, 3))
        self.grid(A, mat, Q=G + shift, shift=False)
        self.grid(B, back or mat, flip=True, Q=G + shift, shift=False)
        rim = np.concatenate([np.stack([A[0], B[0]], 1), np.stack([A[1:, -1], B[1:, -1]], 1), np.stack([A[-1, -2::-1], B[-1, -2::-1]], 1), np.stack([A[-2::-1, 0], B[-2::-1, 0]], 1)])
        q = np.concatenate([G[0], G[1:, -1], G[-1, -2::-1], G[-2::-1, 0]])
        if np.linalg.norm(rim[:, 0] - rim[:, 1], axis=1).max() > 1e-6:
            self.grid(rim.transpose(1, 0, 2)[::-1], mat, Q=np.stack([q, q]) + shift, shift=False)

    def skin(self, field, mat, fine=0.33, most=150000):
        """A Field's surface, of at most so many triangles.  Its picture is cut into pieces that each lie flat enough to
        be projected."""
        P, F, _ = field.mesh()
        if not len(F):
            return
        a, b = np.linalg.norm(P[F[:, 0]] - P[F[:, 2]], axis=1), np.linalg.norm(P[F[:, 1]] - P[F[:, 3]], axis=1)
        d = (a <= b)[:, None]
        F = np.concatenate([np.where(d, F[:, (0, 1, 2)], F[:, (0, 1, 3)]), np.where(d, F[:, (0, 2, 3)], F[:, (1, 2, 3)])])
        if len(F) > most:
            P, F = thin(P, F, most)
        N = field.slope(P, 1.3)
        fn = unit(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]))
        nf = len(F)
        E = np.sort(np.stack([F, np.roll(F, -1, 1)], -1).reshape(-1, 2), 1)
        key = E[:, 0].astype(np.int64) * len(P) + E[:, 1]
        o = np.argsort(key, kind="stable")
        same = key[o][1:] == key[o][:-1]
        fa, fb = o[:-1][same] // 3, o[1:][same] // 3             # neighbours across an edge
        S = coo_matrix((np.ones(2 * len(fa)), (np.r_[fa, fb], np.r_[fb, fa])), (nf, nf)).tocsr()
        g = fn.copy()
        for _ in range(10):
            g = unit(g + S @ g)
        ax = np.concatenate([np.eye(3), -np.eye(3)])
        lab = np.argmax(g @ ax.T + 4 * np.minimum(fn @ ax.T - 0.25, 0), 1)
        ext = P.max(0) - P.min(0)
        cell = np.floor((P[F].mean(1) - P.min(0)) / (fine * ext.max())).astype(int)
        for last in (0, 0, 0, 1):                                # crumbs join the piece they lie in
            lab2 = lab * 4096 + cell @ np.array([1, 16, 256])
            eq = lab2[fa] == lab2[fb]
            nc, comp = connected_components(coo_matrix((np.ones(eq.sum()), (fa[eq], fb[eq])), (nf, nf)), directed=False)
            small = np.bincount(comp, minlength=nc)[comp] < 60
            if last or not small.any():
                break
            votes = np.zeros((nf, 6))
            for i in range(6):
                votes[:, i] = S @ ((lab == i) & ~small).astype(float)
            votes[(fn @ ax.T) < 0.12] = -1
            best = votes.argmax(1)
            ok = small & (votes.max(1) > 0)
            lab[ok] = best[ok]
        uax = np.array([(2, 1), (0, 2), (0, 1), (2, 1), (0, 2), (0, 1)])[lab]
        sg = np.where(np.isin(lab, (0, 1, 5)), -1.0, 1.0)
        U = np.stack([np.take_along_axis(P[F], uax[:, None, None, 0].repeat(3, 1), 2)[..., 0] * sg[:, None],
                      np.take_along_axis(P[F], uax[:, None, None, 1].repeat(3, 1), 2)[..., 0]], -1)
        self.add(P[F], N[F], U, mat, chart=comp, shift=False)

    def soup(self):
        """All triangles: P, N, Q, U, chart, material."""
        r = [np.concatenate([p[i] for p in self.parts]) for i in range(5)]
        return r + [np.concatenate([np.full(len(p[0]), p[5]) for p in self.parts])]


def _strips(u, most):
    """Which strip each step of a line belongs to, when no strip may be longer than most."""
    n = max(int(np.ceil(u[-1] / max(most, 1e-9))), 1)
    k = np.minimum((0.5 * (u[1:] + u[:-1]) / u[-1] * n).astype(int), n - 1)
    return np.unique(k, return_inverse=True)[1]


# ---- the sheet ------------------------------------------------------------------------------------------------------
def pack(w, h, size_, pad):
    """Shelves: places for rectangles w x h (texels, whole numbers) in a square sheet, or None if they do not fit."""
    o = np.argsort(-h, kind="stable")
    X, Y = np.empty(len(w), int), np.empty(len(w), int)
    x = y = pad
    row = 0
    for i in o:
        if w[i] + 2 * pad > size_:
            return None
        if x + w[i] + pad > size_:
            x, y, row = pad, y + row + pad, 0
        if y + h[i] + pad > size_:
            return None
        X[i], Y[i] = x, y
        x += w[i] + pad
        row = max(row, h[i])
    return X, Y


def shade(P, N, dirs=72, res=560, points=900000, base=False, cast=None):
    """The sky each corner sees, 0..1, from depth maps of the object from many sides (as the shipyard's does).  cast:
    the triangles that stand in the way, if they are not the object itself."""
    V = np.concatenate([P.reshape(-1, 3), N.reshape(-1, 3)], 1)
    key = np.round(V * np.r_[np.full(3, 2e4 / np.abs(P).max()), np.full(3, 60)]).astype(np.int32)
    _, first, inv = np.unique(np.ascontiguousarray(key).view([("", np.int32)] * 6).ravel(), return_index=True, return_inverse=True)
    C = np.repeat(P.mean(1), 3, 0)[first]
    lo, hi = P.reshape(-1, 3).min(0), P.reshape(-1, 3).max(0)
    if cast is not None:
        lo, hi = np.minimum(lo, cast.reshape(-1, 3).min(0)), np.maximum(hi, cast.reshape(-1, 3).max(0))
        P = cast
    c, R = (lo + hi) / 2, float(np.linalg.norm(hi - lo)) / 2
    px = 2 * R / res
    g = np.random.default_rng(1)
    ar = 0.5 * np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1).astype(np.float64)
    want = np.minimum(np.ceil(ar / ar.sum() * points), 200000).astype(int)
    idx = np.repeat(np.arange(len(P)), want)
    u, v = g.random(len(idx), np.float32), g.random(len(idx), np.float32)
    f = u + v > 1
    u[f], v[f] = 1 - u[f], 1 - v[f]
    t = P[idx]
    S = (t[:, 0] + u[:, None] * (t[:, 1] - t[:, 0]) + v[:, None] * (t[:, 2] - t[:, 0]) - c).astype(np.float32)
    M = V[first, 3:].astype(np.float32)
    Q = (V[first, :3] * 0.9 + C * 0.1 + M * px * 1.5 - c).astype(np.float32)
    i = np.arange(dirs) + 0.5
    ph, z = i * np.pi * (3 - np.sqrt(5)), 1 - 2 * i / dirs
    r = np.sqrt(1 - z * z)
    num, den = np.zeros(len(Q), np.float32), np.zeros(len(Q), np.float32)
    for d in np.stack([r * np.cos(ph), z, r * np.sin(ph)], 1).astype(np.float32):
        if base and d[1] < -0.05:                                # it stands on a floor
            w = np.maximum(M @ d, 0)
            den += w * 0.6
            continue
        m = frame_to((0, 0, 0), d)
        s, up = m[:3, 0].astype(np.float32), m[:3, 2].astype(np.float32)
        ix = np.clip(((S @ s + R) / px).astype(np.int32), 0, res - 1)
        iy = np.clip(((S @ up + R) / px).astype(np.int32), 0, res - 1)
        dep = np.full(res * res, -np.inf, np.float32)
        np.maximum.at(dep, iy * res + ix, S @ d)
        w = np.maximum(M @ d, 0.0)
        q = np.nonzero(w > 0.02)[0]
        jx = np.clip(((Q[q] @ s + R) / px).astype(np.int32), 0, res - 1)
        jy = np.clip(((Q[q] @ up + R) / px).astype(np.int32), 0, res - 1)
        free = dep[jy * res + jx] <= Q[q] @ d + px * (1.2 + 1.5 * np.sqrt(np.maximum(1 - w[q] ** 2, 0)) / w[q].clip(0.15))
        num[q] += w[q] * free
        den[q] += w[q]
    ao = np.clip(num / np.maximum(den, 1e-6), 0, 1)
    return ao[inv.ravel()].reshape(-1, 3)


def raster(U, tris, S):
    """Which triangle covers each texel and where in it: owner (S*S), two of its corner weights."""
    owner = np.full(S * S, -1, np.int32)
    wa, wb = np.zeros(S * S, np.float32), np.zeros(S * S, np.float32)
    lo = np.floor(U.min(1) - 0.5).astype(int)
    hi = np.ceil(U.max(1) - 0.5).astype(int)
    span = (hi - lo).max(1) + 1
    e1, e2 = U[:, 1] - U[:, 0], U[:, 2] - U[:, 0]
    det = e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]
    good = np.abs(det) > 1e-12
    k = 2
    done = np.zeros(len(U), bool)
    while not done.all():
        q = np.nonzero(~done & (span <= k))[0]
        done[q] = True
        q = q[good[q]]
        step = max(int(6e6 // (k * k)), 1)
        for i in range(0, len(q), step):
            t = q[i:i + step]
            yy, xx = np.mgrid[0:k, 0:k]
            X = lo[t, 0][:, None] + xx.ravel()
            Y = lo[t, 1][:, None] + yy.ravel()
            dx, dy = X + 0.5 - U[t, 0, 0][:, None], Y + 0.5 - U[t, 0, 1][:, None]
            b = (dx * e2[t, 1][:, None] - dy * e2[t, 0][:, None]) / det[t][:, None]
            c = (dy * e1[t, 0][:, None] - dx * e1[t, 1][:, None]) / det[t][:, None]
            e = 1e-4
            m = (b >= -e) & (c >= -e) & (b + c <= 1 + e) & (X >= 0) & (Y >= 0) & (X < S) & (Y < S)
            j = (Y * S + X)[m]
            owner[j] = np.broadcast_to(t[:, None], m.shape)[m]
            wa[j], wb[j] = b[m], c[m]
        k *= 2
    return owner, wa, wb


def bake(body, S=3072, ao_low=0.42, base=False, pad=4, dirs=72):
    """Paint an object: returns its triangles with sheet coordinates, and the four pictures."""
    P, N, Q, U, ch, mt = body.soup()
    nc = int(ch.max()) + 1
    lo, hi = np.full((nc, 2), np.inf), np.full((nc, 2), -np.inf)
    np.minimum.at(lo, ch, U.min(1))
    np.maximum.at(hi, ch, U.max(1))
    use = np.isfinite(lo[:, 0])
    fine = np.ones(nc)
    for p in body.parts:
        fine[p[4]] = p[6][0]
    wh = np.where(use[:, None], hi - lo, 0.0)
    rot = wh[:, 1] > wh[:, 0]                                    # all charts lie down
    a, b = np.where(rot, wh[:, 1], wh[:, 0]), np.where(rot, wh[:, 0], wh[:, 1])
    d = 1.15 * S / np.sqrt(max((a * b * fine ** 2).sum(), 1e-12))
    most = S - 2 * pad - 4
    while True:
        k = np.minimum(d * fine, most / np.maximum(a, 1e-9))     # a chart too long for the sheet is painted coarser
        w, h = np.ceil(a * k).astype(int) + 2, np.ceil(b * k).astype(int) + 2
        at = pack(w[use], h[use], S, pad)
        if at is not None:
            break
        d *= 0.965
    X, Y = np.zeros(nc), np.zeros(nc)
    X[use], Y[use] = at
    q = (U - lo[ch][:, None]) * k[ch][:, None, None]
    q = np.where(rot[ch][:, None, None], q[..., ::-1], q)
    T = q + np.stack([X, Y], 1)[ch][:, None] + 1.0
    grp = np.concatenate([np.full(len(p[0]), p[6][1]) for p in body.parts])
    wall = around(body, P, grp)
    if wall is None:
        ao = shade(P, N, dirs=dirs, base=base)
    else:
        ao = np.ones(P.shape[:2], np.float32)
        for g, T3 in ((g, T3) for g, T3 in wall.items() if len(T3)):
            ao[grp == g] = shade(P[grp == g], N[grp == g], dirs=dirs, base=base, cast=T3, res=1000 if dirs > 50 else 560, points=3000000 if dirs > 50 else 900000)
    owner, wa, wb = raster(T, None, S)
    j = np.nonzero(owner >= 0)[0]
    o, u, v = owner[j], wa[j][:, None], wb[j][:, None]

    def mix(A):
        return A[o, 0] * (1 - u - v) + A[o, 1] * u + A[o, 2] * v
    sm = stuff.Point(mix(Q), mix(P), unit(mix(N)).astype(np.float32), np.clip(mix(ao[..., None])[:, 0], 0, 1), body.seed)
    n = len(j)
    out = dict(col=np.empty((n, 3), np.float32), rough=np.empty(n, np.float32), metal=np.empty(n, np.float32), z=np.empty(n, np.float32), emis=np.empty(n, np.float32))
    for i, m in enumerate(body.mats):
        s = np.nonzero(mt[o] == i)[0]
        if not len(s):
            continue
        r = m(sm.part(s))
        for key, dv in (("col", None), ("rough", 0.6), ("metal", 0.0), ("z", 0.0), ("emis", 0.0)):
            out[key][s] = r.get(key, dv)
    dens = k[ch[o]]
    light = painted(body, sm, wall, grp[o], out, dens) if body.lamps else None
    sight = np.zeros(n, np.float32) if body.eyes else None
    for g in body.eyes:
        import rays
        s = np.nonzero(grp[o] == g)[0]
        sight[s] = rays.seen(sm.p[s], sm.n[s], wall[g], body.eyes[g])
    full = owner.reshape(S, S) >= 0
    near = ndimage.distance_transform_edt(~full, return_distances=False, return_indices=True)
    near = (near[0] * S + near[1]).ravel()

    def picture(x, fill=0.0):
        im = np.full((S * S,) + x.shape[1:], fill, np.float32)
        im[j] = x
        return im[near].reshape((S, S) + x.shape[1:])
    z = picture(out["z"] * dens)                                 # relief in texels
    gy, gx = np.gradient(z)
    edge = np.hypot(gx, gy)
    f = np.minimum(1, 1.6 / np.maximum(edge, 1e-6))              # a cliff in the relief stays a slope
    nrm = np.stack([-gx * f, gy * f, np.ones_like(gx)], -1)      # glTF: +Y points up the picture
    nrm = nrm / np.linalg.norm(nrm, axis=-1, keepdims=True)
    occ = ao_low + (1 - ao_low) * sm.ao ** 0.8
    col = picture(np.clip(out["col"], 0, 1) * occ[:, None])
    em = picture(np.clip(out["col"], 0, 1) * out["emis"][:, None])
    mr = np.zeros((S, S, 3), np.float32)
    mr[..., 1], mr[..., 2] = picture(out["rough"]), picture(out["metal"])
    to8 = lambda x: (np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8)
    info = "%4.0f texels a unit, %2.0f%% used, %d charts" % (d, 100.0 * n / S / S, int(use.sum()))
    if light is not None:                                        # the lamps' light: its root in the colour's alpha
        col = np.concatenate([col, picture(np.sqrt(light))[..., None]], -1)
        info += ", light %.3f %.3f %.3f (half, 90%%, 99%%)" % tuple(np.percentile(light, (50, 90, 99)))
    if sight is not None:                                        # which part of the eyes it sees: the normal's third number
        nrm[..., 2] = picture(sight) * 2 - 1
    return (P, N, T / S), (to8(col), to8(mr), to8(nrm * 0.5 + 0.5), to8(em) if out["emis"].max() > 0 else None), info


def around(body, P, grp):
    """For each group the triangles that shade it, or None if the object simply shades itself."""
    cast = np.concatenate([np.full(len(p[0]), p[6][2]) for p in body.parts])
    if not body.near and cast.all() and (grp == grp[0]).all():
        return None if not (body.lamps or body.eyes) else {int(grp[0]): P}
    r = {}
    for g in np.unique(grp):
        T3 = [P[(grp == g) & cast]]
        for h, m in body.near.get(int(g), ()):
            T3.append((P[(grp == h) & cast] @ m[:3, :3].T + m[:3, 3]).astype(np.float32))
        r[int(g)] = np.concatenate(T3)
    return r


def painted(body, sm, wall, grp, out, dens):
    """The light of the body's lamps on every painted place, and what bright places hand on to their neighbours."""
    import rays
    light = np.zeros(len(grp), np.float32)
    for g, lamps in body.lamps.items():
        s = np.nonzero(grp == g)[0]
        light[s] = rays.lit(sm.p[s], sm.n[s], wall[g], lamps)
    if body.bounce:
        g0 = np.random.default_rng(body.seed)
        first = light.copy()
        for g in body.lamps:
            s = np.nonzero(grp == g)[0]
            w = (first[s] * out["col"][s].mean(1) / dens[s] ** 2).astype(np.float64)
            q = s[g0.choice(len(s), body.bounce, p=w / w.sum())]
            power = w.sum() / np.pi / body.bounce
            more = [(sm.p[i], sm.n[i], power, 0.6) for i in q]
            for h, m in body.near.get(g, ()):                    # its like, further along
                if h == g:
                    more += [(m[:3, :3] @ sm.p[i] + m[:3, 3], m[:3, :3] @ sm.n[i], power, 0.6) for i in q]
            light[s] += rays.lit(sm.p[s], sm.n[s], wall[g], more)
    return light


def write(path, mesh, images, name, quality=90):
    """The .glb: one mesh, one material.  The longest side becomes one unit, the middle the origin.  Written mirrored in
    x: Kaleidoscope's world is left-handed and shows every glTF model mirrored, so writing on these reads right there
    and backwards in any other viewer."""
    P, N, T = mesh
    lo, hi = P.reshape(-1, 3).min(0), P.reshape(-1, 3).max(0)
    P = (P - (lo + hi) / 2) / float((hi - lo).max()) * np.float32([-1, 1, 1])
    N = N * np.float32([-1, 1, 1])
    rec = np.zeros(len(P) * 3, [("p", np.float32, 3), ("n", np.int8, 4), ("t", np.uint16, 2)])
    rec["p"] = P.reshape(-1, 3)
    rec["n"][:, :3] = np.round(np.clip(N.reshape(-1, 3), -1, 1) * 127)
    rec["t"] = np.round(np.clip(T.reshape(-1, 2), 0, 1) * 65535)
    _, first, inv = np.unique(rec.view(np.dtype((np.void, rec.dtype.itemsize))), return_index=True, return_inverse=True)
    V = rec[first]
    I = inv.reshape(-1, 3)[:, ::-1]                              # mirrored: the corners run the other way round
    I = I[(I[:, 0] != I[:, 1]) & (I[:, 1] != I[:, 2]) & (I[:, 0] != I[:, 2])].astype(np.uint32)
    blobs = [I.tobytes(), V["p"].tobytes(), V["n"].tobytes(), V["t"].tobytes()]
    maps = [(im, q) for im, q in zip(images, (quality, 84, 88, 85)) if im is not None]
    webp = images[0].shape[2] == 4                               # a colour with painted light in its alpha
    for i, (im, ql) in enumerate(maps):
        b = io.BytesIO()
        if webp and i == 0:
            Image.fromarray(im).save(b, "WEBP", quality=min(ql + 3, 100), alpha_quality=92, method=5)
        else:
            Image.fromarray(im).save(b, "JPEG", quality=ql, subsampling=0 if ql >= 88 else 2, optimize=True)
        blobs.append(b.getvalue())
    views, off = [], 0
    for i, b in enumerate(blobs):
        v = {"buffer": 0, "byteOffset": off, "byteLength": len(b)}
        if i < 4:
            v["target"] = 34963 if i == 0 else 34962
        views.append(v)
        off += (len(b) + 3) // 4 * 4
    views[2]["byteStride"] = 4
    mat = {"name": "sheet", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 1}}, "normalTexture": {"index": 2}}
    if len(maps) == 4:
        mat["emissiveTexture"], mat["emissiveFactor"] = {"index": 3}, [1, 1, 1]
    p = V["p"]
    js = {"asset": {"version": "2.0", "generator": "Kaleidoscope workshop"},
          "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"],
          "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0, "name": name}],
          "meshes": [{"name": name, "primitives": [{"attributes": {"POSITION": 1, "NORMAL": 2, "TEXCOORD_0": 3}, "indices": 0, "material": 0}]}],
          "accessors": [{"bufferView": 0, "componentType": 5125, "count": I.size, "type": "SCALAR"},
                        {"bufferView": 1, "componentType": 5126, "count": len(V), "type": "VEC3", "min": p.min(0).tolist(), "max": p.max(0).tolist()},
                        {"bufferView": 2, "componentType": 5120, "normalized": True, "count": len(V), "type": "VEC3"},
                        {"bufferView": 3, "componentType": 5123, "normalized": True, "count": len(V), "type": "VEC2"}],
          "materials": [mat], "textures": [{"source": i, "sampler": 0} for i in range(len(maps))],
          "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
          "images": [{"bufferView": 4 + i, "mimeType": "image/jpeg"} for i in range(len(maps))],
          "bufferViews": views, "buffers": [{"byteLength": off}]}
    if webp:
        js["images"][0]["mimeType"] = "image/webp"
        js["textures"][0] = {"sampler": 0, "extensions": {"EXT_texture_webp": {"source": 0}}}
        js["extensionsUsed"].append("EXT_texture_webp")
        js["extensionsRequired"].append("EXT_texture_webp")
    j = json.dumps(js, separators=(",", ":")).encode()
    j += b" " * (-len(j) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(j) + 8 + off))
        f.write(struct.pack("<II", len(j), 0x4E4F534A) + j)
        f.write(struct.pack("<II", off, 0x004E4942))
        for b in blobs:
            f.write(b + b"\0" * (-len(b) % 4))
    return len(I)
