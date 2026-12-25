#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Build the workshop's objects as .glb files.

    python Tools/workshop/build.py OUT                  # everything into the folder OUT
    python Tools/workshop/build.py OUT NAME [NAME ...]  # only these
    ... --draft                                         # a smaller sheet and a coarser shade, for looking at shapes

The same name always gives the same file: all numbers come from the name's seed.  Four at a time, below normal
priority.
"""
import importlib
import os
import sys
import time
import traceback
import zlib
from multiprocessing import Pool

for k in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(k, "1")

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bench  # noqa: E402

SHOPS = [m for m in ("sound", "craft", "works", "form", "ground", "wild", "figures", "machines", "detector", "bridge", "aloft", "heavens", "tune", "kelp", "fair", "flaps", "vault", "synth", "marbles", "folds", "shoal", "grove") if os.path.exists(os.path.join(HERE, m + ".py"))]
DRAFT = "--draft" in sys.argv


def things():
    """Every object: name -> (builder, sheet size)."""
    r = {}
    for m in SHOPS:
        r.update(importlib.import_module(m).THINGS)
    return r


def job(a):
    name, out = a
    t = time.time()
    try:
        fn, sheet = things()[name][:2]
        b = bench.Body(zlib.crc32(name.encode()) % 100000)
        fn(b)
        t1 = time.time()
        mesh, images, info = bench.bake(b, sheet // 2 if DRAFT and sheet > 1024 else sheet, dirs=32 if DRAFT else 72)
        p = os.path.join(out, name + ".glb")
        n = bench.write(p, mesh, images, name)
        return "%-24s %7d triangles  %5.1f MB  %5.1f + %5.1f s   %s" % (name, n, os.path.getsize(p) / 1e6, t1 - t, time.time() - t1, info)
    except Exception:                                            # one broken object must not stop the others
        return "%-24s FAILED\n%s" % (name, traceback.format_exc())


def quiet():
    """A worker in the background: below normal priority."""
    if os.name == "nt":
        import ctypes
        ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x4000)


def main():
    out, a = sys.argv[1], [x for x in sys.argv[2:] if not x.startswith("--")]
    os.makedirs(out, exist_ok=True)
    todo = a or list(things())
    with Pool(min(4, len(todo)), quiet) as pool:
        for r in pool.imap_unordered(job, [(n, out) for n in todo]):
            print(r, flush=True)


if __name__ == "__main__":
    main()
