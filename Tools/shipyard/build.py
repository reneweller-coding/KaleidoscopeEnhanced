#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Build craft of the shipyard as .glb files.

    python Tools/shipyard/build.py OUT                  # every craft of yard.tsv into the folder OUT
    python Tools/shipyard/build.py OUT NAME [NAME ...]  # only these
    python Tools/shipyard/build.py OUT --class family_merchanter   # one hull of a class, for looking at
    ... --draft                                         # a coarser shade, three times as quick

The same row always gives the same file: all numbers come from the row's seed.
"""
import os
import sys
import time
from multiprocessing import Pool

os.environ.setdefault("OMP_NUM_THREADS", "2")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "2")
import numpy as np  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas        # noqa: E402
import ships        # noqa: E402
from core import Craft  # noqa: E402

import stations     # noqa: E402
import interiors    # noqa: E402
import grown        # noqa: E402
import kits         # noqa: E402
import rooms        # noqa: E402
import sites        # noqa: E402
import works        # noqa: E402
import wonders      # noqa: E402
import ways         # noqa: E402
import places       # noqa: E402
import dark         # noqa: E402
import below        # noqa: E402
import route        # noqa: E402
import yonder       # noqa: E402

YARDS = (ships, stations, interiors, grown, kits, works, sites, rooms, wonders, ways, places, dark, below, route, yonder)
CLASSES, LENGTHS = {}, {}
TEXELS = dict({k: 4600.0 for k in stations.CLASSES}, lander=1500.0)
PICTURES, SHADES = {}, {}                                    # classes with pictures or a way of shading of their own
for m in YARDS:
    for whole, name in ((CLASSES, "CLASSES"), (LENGTHS, "LENGTHS"), (TEXELS, "TEXELS"), (PICTURES, "PICTURES"), (SHADES, "SHADES")):
        whole.update(getattr(m, name, {}))

# (hull, accent, dark works, trim, lit) -- the families' liveries
LIVERIES = {
    "bone": dict(hull="b9b6ab", accent="8a3b2a", dark="2d2f34", trim="7d8084"),
    "slate": dict(hull="737c86", accent="c2872c", dark="23272e", trim="646b73"),
    "white": dict(hull="cfd2d2", accent="27506f", dark="2b3038", trim="8a9097"),
    "iron": dict(hull="5c5e61", accent="a8482c", dark="1f2125", trim="55585c"),
    "olive": dict(hull="86876f", accent="d1b24a", dark="272a26", trim="6a6d62"),
    "umber": dict(hull="8d7a68", accent="2f5b5b", dark="2a2522", trim="6e665e"),
    "steel": dict(hull="98a2aa", accent="3a4a8c", dark="262a31", trim="747c84"),
    "sand": dict(hull="b3a586", accent="5a2f3f", dark="2e2a26", trim="7b7468"),
    "ice": dict(hull="cfd2d2", accent="27506f", dark="2b3038", trim="8a9097", rock="d3e1ec"),
    "coal": dict(hull="b9b6ab", accent="b0702a", dark="2d2f34", trim="7d8084", rock="5a534c"),
    # what grows its own hull (grown.py): shell, wings, flesh, and what it shines with
    "pearl": dict(hull="cfc6dc", accent="8a2f5e", dark="2c1c34", bloom="58e8ff"),
    "jade": dict(hull="a9c8b8", accent="1f6f6a", dark="12282c", bloom="a4ff7a", lamps=("eaffd8", "ffe9a0", "ff7a5a", "7dff9a", "d8ff6a", "8affc8")),
    "flame": dict(hull="e6dac6", accent="a83a1c", dark="2e1a1c", bloom="ffc060", lamps=("fff2d8", "ffd9a0", "ff6a4a", "9dffb0", "ffb45a", "6ad8ff")),
    # what somebody else built (wonders.py): stone, metal, its light
    "basalt": dict(hull="4c4a52", accent="8a6a3a", dark="1c1b20", trim="3a3940", bloom="ffb45a"),
    "verdigris": dict(hull="4a5a56", accent="6f8f7a", dark="161f1f", trim="39463f", bloom="5af0d8"),
    # the worn and the lost (dark.py, below.py)
    "soot": dict(hull="6b6a66", accent="7a3a24", dark="1b1c1f", trim="4e4f50"),
    "frost": dict(hull="8f999f", accent="3f5a6e", dark="1f252b", trim="6d767c", rock="d6e6f2"),
    "wet": dict(hull="6a7068", accent="8f4a22", dark="1f231f", trim="555a52"),
    "seam": dict(hull="b9b6ab", accent="b0702a", dark="2d2f34", trim="7d8084", rock="57504a"),
    "dusk": dict(hull="8f8cc4", accent="33307e", dark="191634", bloom="ff7ae0", lamps=("ffe0fa", "ffc8f0", "ff5a9a", "9a8cff", "ff9ae8", "7aa8ff")),
}


DRAFT = "--draft" in sys.argv                                # a coarser shade, for looking at shapes


def build(row, out):
    """One craft; returns (triangles, bytes, seconds)."""
    t = time.time()
    cls, seed = row["class"], int(row["seed"])
    L = LENGTHS.get(cls, 800.0)
    c = Craft(seed, TEXELS.get(cls, 4200.0) / L, L)
    CLASSES[cls](c)
    spec = dict(LIVERIES[row["livery"]], name=row["title"], registry=row.get("registry", ""), port=row.get("port", ""),
                lit=float(row.get("lit", 0.5)), age=float(row.get("age", 1.0)))
    sheet = atlas.make(spec, np.random.default_rng(seed + 7))
    if cls in PICTURES:
        PICTURES[cls](sheet, spec, np.random.default_rng(seed + 9))
    images = atlas.compose(sheet)
    if cls in SHADES:
        ao = SHADES[cls](c, DRAFT)
    else:
        ao = c.shade(48, 700, 900000) if DRAFT else c.shade()
    p = os.path.join(out, row["name"] + ".glb")
    n = c.write(p, images, ao, row["name"])
    return n, os.path.getsize(p), time.time() - t


def job(x):
    return (x[0],) + build(*x)


def quiet():
    """A worker in the background: below normal priority, one thread."""
    if os.name == "nt":
        import ctypes
        ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x4000)


def rows():
    """The yard's list: yard.tsv, one craft a line."""
    with open(os.path.join(HERE, "yard.tsv"), encoding="utf-8") as f:
        ls = [l.rstrip("\n").split("\t") for l in f if l.strip() and not l.startswith("#")]
    return [dict(zip(ls[0], l)) for l in ls[1:]]


def main():
    out, a = sys.argv[1], [x for x in sys.argv[2:] if x != "--draft"]
    os.makedirs(out, exist_ok=True)
    if a and a[0] == "--class":
        keys = list(LIVERIES)
        todo = [{"name": k, "class": k, "seed": 11 + i, "livery": keys[i % len(keys)], "title": "Lantern of Vire", "registry": "AM-7714", "port": "Far Tessaly"}
                for i, k in enumerate(a[1:] or list(CLASSES))]
    else:
        todo = [r for r in rows() if not a or r["name"] in a]
    with Pool(min(4, len(todo)), quiet) as pool:
        for r, n, b, s in pool.imap_unordered(job, [(r, out) for r in todo]):
            print("%-28s %7d triangles  %5.1f MB  %5.1f s" % (r["name"], n, b / 1e6, s), flush=True)


if __name__ == "__main__":
    main()
