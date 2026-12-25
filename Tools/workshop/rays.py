#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Rays against a model's triangles, for light that is painted into its sheet (see bench.painted, Body.lamps, Body.eyes).

The rays are cast by the Embree library that Blender brings along; only objects that ask for painted light need it.
Sixteen rays at a time, one thread."""
import ctypes as C
import glob
import os

import numpy as np

HOMES = [os.environ.get("BLENDER_SHARED", "")] + sorted(glob.glob(r"C:\Program Files\Blender Foundation\Blender *\blender.shared"), reverse=True)
_lib = None


def library():
    """The Embree 4 library, loaded once."""
    global _lib
    if _lib is None:
        for d in HOMES:
            f = os.path.join(d, "embree4.dll")
            if d and os.path.exists(f):
                os.add_dll_directory(d)
                _lib = C.CDLL(f)
                break
        else:
            raise RuntimeError("no embree4.dll: set BLENDER_SHARED to Blender's folder blender.shared")
        P, U, Z = C.c_void_p, C.c_uint, C.c_size_t
        for name, res, args in (("rtcNewDevice", P, [C.c_char_p]), ("rtcNewScene", P, [P]), ("rtcNewGeometry", P, [P, C.c_int]),
                                ("rtcSetSharedGeometryBuffer", None, [P, C.c_int, U, C.c_int, P, Z, Z, Z]), ("rtcCommitGeometry", None, [P]),
                                ("rtcAttachGeometry", U, [P, P]), ("rtcReleaseGeometry", None, [P]), ("rtcCommitScene", None, [P]),
                                ("rtcOccluded16", None, [P, P, P, P]), ("rtcReleaseScene", None, [P]), ("rtcReleaseDevice", None, [P]), ("rtcGetDeviceError", C.c_int, [P])):
            f = getattr(_lib, name)
            f.restype, f.argtypes = res, args
    return _lib


def aligned(shape, dtype=np.float32):
    """An array whose first number lies on a 64-byte border."""
    n = int(np.prod(shape)) * np.dtype(dtype).itemsize
    raw = np.zeros(n + 64, np.uint8)
    o = -raw.ctypes.data % 64
    return raw[o:o + n].view(dtype).reshape(shape)


class Rays:
    """Triangles (t,3,3) that stand in the way."""

    def __init__(self, T):
        L = library()
        self.V = aligned((len(T) * 3 + 2, 3))
        self.V[:len(T) * 3] = np.asarray(T, np.float32).reshape(-1, 3)
        self.I = aligned((len(T), 3), np.uint32)
        self.I[:] = np.arange(len(T) * 3, dtype=np.uint32).reshape(-1, 3)
        self.dev = L.rtcNewDevice(b"threads=1,set_affinity=0")
        if not self.dev:
            raise RuntimeError("Embree: no device, error %d" % L.rtcGetDeviceError(None))
        self.scene = L.rtcNewScene(self.dev)
        g = L.rtcNewGeometry(self.dev, 0)                        # RTC_GEOMETRY_TYPE_TRIANGLE
        L.rtcSetSharedGeometryBuffer(g, 1, 0, 0x9003, self.V.ctypes.data, 0, 12, len(T) * 3)  # vertices, FLOAT3
        L.rtcSetSharedGeometryBuffer(g, 0, 0, 0x5003, self.I.ctypes.data, 0, 12, len(T))      # corners, UINT3
        L.rtcCommitGeometry(g)
        L.rtcAttachGeometry(self.scene, g)
        L.rtcReleaseGeometry(g)
        L.rtcCommitScene(self.scene)
        e = L.rtcGetDeviceError(self.dev)
        if e:
            raise RuntimeError("Embree: error %d" % e)

    def blocked(self, O, D, near, far):
        """Does something lie between near and far on each ray O + t D?"""
        n = len(O)
        m = (n + 15) // 16
        R = aligned((m + 2, 12, 16))                             # the library reads a little past the last packet
        F = np.zeros((12, m * 16), np.float32)
        F[8] = -1.0
        F[0:3, :n], F[4:7, :n] = O.T, D.T
        F[3, :n], F[8, :n] = near, far
        R[:m] = F.reshape(12, m, 16).transpose(1, 0, 2)
        R.view(np.int32)[:, 9] = -1
        ok = aligned((16,), np.int32)
        ok[:] = -1
        f, v, s, a = library().rtcOccluded16, ok.ctypes.data, self.scene, R.ctypes.data
        for i in range(a, a + m * 768, 768):
            f(v, s, i, None)
        return R[:, 8].reshape(-1)[:n] < 0

    def close(self):
        """Give the library's memory back."""
        library().rtcReleaseScene(self.scene)
        library().rtcReleaseDevice(self.dev)


def lit(X, N, cast, lamps, lift=0.004, least=2e-4):
    """The light that places X (n,3) with normals N get from lamps past the triangles cast: a number per place.

    lamps: (place, direction or None, power, breadth).  With a direction the light leaves with the cosine to it, without
    one it leaves to all sides; it falls with r2 + breadth, r the distance, so that a broad lamp is not too hot close by."""
    R = Rays(cast)
    out = np.zeros(len(X), np.float32)
    for q, d, power, own in lamps:
        v = np.asarray(q, np.float32) - X
        r2 = (v * v).sum(1)
        r = np.sqrt(r2) + 1e-6
        v /= r[:, None]
        e = np.maximum((v * N).sum(1), 0) * power / (r2 + own)
        if d is not None:
            e *= np.maximum(-(v @ np.asarray(d, np.float32)), 0)
        i = np.nonzero(e > least)[0]
        if len(i):
            b = R.blocked(X[i] + N[i] * lift, v[i], 0.0, r[i] - 0.02)
            out[i] += e[i] * ~b
    R.close()
    return out


def seen(X, N, cast, points, lift=0.004):
    """Which part of the points each place sees, 0..1; a place that is turned away from a point does not see it."""
    R = Rays(cast)
    out = np.zeros(len(X), np.float32)
    for q in points:
        v = np.asarray(q, np.float32) - X
        r = np.linalg.norm(v, axis=1) + 1e-6
        v /= r[:, None]
        i = np.nonzero((v * N).sum(1) > 0.0)[0]
        if len(i):
            out[i] += ~R.blocked(X[i] + N[i] * lift, v[i], 0.0, r[i] - 0.02)
    R.close()
    return out / len(points)
