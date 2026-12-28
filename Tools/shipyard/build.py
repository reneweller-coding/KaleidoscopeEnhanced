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
import glide        # noqa: E402
import drift        # noqa: E402
import claims       # noqa: E402
import havens       # noqa: E402
import nights       # noqa: E402
import reaches      # noqa: E402
import patina       # noqa: E402
import grand        # noqa: E402
import tangle       # noqa: E402
import thicket      # noqa: E402
import vast         # noqa: E402

YARDS = (ships, stations, interiors, grown, kits, works, sites, rooms, wonders, ways, places, dark, below, route, yonder, glide, drift, claims, havens, nights, reaches, patina, grand, tangle, thicket, vast)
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
    # the smooth ships and the land on them (glide.py)
    "silk": dict(hull="dcdad4", accent="2f6f86", dark="3a4048", bloom="bfe4ff", land=("6f8a42", "8fa050", "41653a"), sea="2f6f86"),
    "apricot": dict(hull="d9b79a", accent="2c6a78", dark="40342e", bloom="ffd49a", land=("8d9447", "b09a55", "4d6a3a"), sea="2c6a78"),
    "ink": dict(hull="3b4150", accent="1f4f66", dark="1c2028", bloom="9ab8ff", land=("4f7444", "6d8a4c", "2f5238"), sea="1f4f66"),
    "celadon": dict(hull="b4c6b8", accent="2a7a78", dark="2e3a36", bloom="a8ffe0", land=("7a9a4a", "a4ac5c", "3f6e44"), sea="2a7a78"),
    "rose": dict(hull="d2b4b6", accent="3a6684", dark="3e3236", bloom="ffc0d0", land=("86924c", "b48c6c", "55683e"), sea="3a6684"),
    "alp": dict(hull="cfd3d6", accent="35708c", dark="343a40", bloom="d0ecff", land=("76934a", "8ea257", "3a5e38"), sea="35708c", alps="1"),
    "autumn": dict(hull="d8cfc0", accent="3c6470", dark="3c3830", bloom="ffe2a8", land=("a07c3c", "b4622e", "7a4428"), sea="3c6470"),
    "field": dict(hull="a8a49a", accent="a4622e", dark="33353a", trim="6d7278", land=("6f8a42", "8fa050", "41653a"), sea="2f6f86"),
    "tangle": dict(hull="2b2a33", accent="4a2f6a", dark="17161d", bloom="8dffb8", lamps=("d8fbff", "ffd9a0", "ff5a6a", "8dffb8", "d58cff", "58a8ff")),
    "sails": dict(hull="8a5a3c", accent="b8402c", dark="3a2a20", bloom="ffd9a0", land=("6f8a42", "8fa050", "41653a"), sea="2f6f86", cloth="f0e6d0"),
    "tideway": dict(hull="cfd6d2", accent="2a6a7a", dark="2e363a", bloom="a8f0ff", land=("6f8a42", "8fa050", "41653a"), sea="2f6f86", cloth="d2e4e6"),
    "violet": dict(hull="8a6a96", accent="7fd8c8", dark="2a2032", trim="6d5a7c", rock="4a3a58"),
    "moth": dict(hull="d8b8c8", accent="ffd68a", dark="3a2a38", trim="a88a9a", rock="b06a8a"),
    "gabbro": dict(hull="8a857c", accent="c98a2a", dark="33312e", trim="77736c", rock="5a5450"),
    "lawn": dict(hull="b8bcc0", accent="c2872c", dark="2b3038", trim="7f868d", rock="8c7a5e"),
    "vellum": dict(hull="cbbfa6", accent="7a4a2a", dark="33291f", trim="8c7a60", rock="8a8278"),
    "abyss": dict(hull="9fb4b8", accent="d08a2a", dark="1e2a30", trim="6a7f86", rock="6f8a94"),
    "glacier": dict(hull="a9c6d6", accent="3f7fa6", dark="22303c", bloom="bfeaff", land=("a9c6d6", "c8dce6", "7fa8c0"), sea="3f7fa6", rock="9fbccb"),
    "coral": dict(rock="b9607e", hull="d98a72", accent="2a7a88", dark="5a3038", bloom="ffd0b8", land=("8a9a4c", "b0a05c", "4f7044"), sea="2a7a88"),
    # what floats and was not launched (drift.py)
    "moss": dict(hull="6f7f86", accent="b8705a", dark="c2b49c", bloom="8affc8", land=("5f7f3a", "7f9448", "35572f"), sea="2f6f86",
                 lamps=("d8fbff", "ffd9a0", "ff5a6a", "7dffb0", "ffb45a", "58c8ff")),
    "rainy": dict(hull="8a7f92", accent="5a7fae", dark="d0c4bc", bloom="a8d8ff", land=("4f7a5a", "6f8f7a", "2f5548"), sea="2f5f86",
                  lamps=("d8fbff", "ffd9a0", "ff5a6a", "9adcff", "ffb45a", "b48cff")),
    "paper": dict(hull="cfc4ae", accent="b8402c", dark="3a2c22", bloom="ffd9a0", land=("8d9447", "b09a55", "4d6a3a"), sea="2c6a78", paper="fff0d4", ink="6e1f14"),
    "dawn": dict(hull="e0d2c6", accent="2a7a8e", dark="3c3a40", bloom="ffd8b8", land=("7f9a48", "a8ac58", "476e3c"), sea="2a7a8e"),
    "lagoon": dict(hull="c6d2d0", accent="2f8a94", dark="2c363a", bloom="b8fff0", land=("6f9044", "98a452", "3a6a3e"), sea="2f8a94"),
    "opal": dict(hull="cfcbd8", accent="2f6f9a", dark="34323e", bloom="d8d0ff", land=("738c46", "94a454", "40663c"), sea="2f6f9a"),
    # lived in for too long (patina.py): rust, plates of other ships (odd), tubes of coloured light (neon)
    "knot": dict(hull="9a8f80", accent="9c4228", dark="231f1d", trim="786c62", drive="ffa860", grime=0.9, odd=("4a7f7a", "b88c2c", "7f342a", "50608a", "748040")),
    "wasp": dict(hull="b9a988", accent="d08a2a", dark="2a1c12", trim="7c684c", rock="5e5144", drive="ffb050", neon=("ffb040", "ffd070", "ff8a3a", "e8ff8a", "ffa060", "ffe0a0")),
    "barnacle": dict(hull="5c6d74", accent="d2562e", dark="1c2427", trim="4d5b60", rock="d9c9b2", moss="4f7a5a", drive="ffb468"),
    "garland": dict(hull="a5937c", accent="2f6f6a", dark="2a2420", trim="80735f", drive="ffc070", odd=("8a3f5f", "b08a2c", "7a2f2a", "3f5f8a", "6f7a3a")),
    "ossuary": dict(hull="74695c", accent="8a4a2a", dark="221d19", trim="5e554a", bone="d3c5a2", marrow="553a20", drive="ffc070"),
    "helix": dict(hull="8a7690", accent="b8482c", dark="201c26", trim="6a5c70", drive="ffa050", grime=0.75, odd=("2f8a86", "c8982c", "9a2f54", "5a54a0", "6a8a3a")),
    "driftwood": dict(hull="7f9a92", accent="b87a3c", dark="22282a", trim="6a7a76", drive="ffb060", grime=0.7, odd=("b0a078", "3f6f7a", "8a4a34", "c0a860", "586a58")),
    "gall": dict(hull="9aa65c", sack="b9756a", accent="c8d88a", dark="22251a", trim="62613f", rock="57552f", drive="b8ffa0", neon=("b8ff4a", "4fe8ff", "8affc8", "ffe04a", "d8ff8a", "6ad8ff")),
    "burr": dict(hull="8493a4", accent="d0842c", dark="1d2128", trim="66727f", drive="9ac8ff", grime=0.5, odd=("4f7a8a", "b0a07a", "8a4030", "5a5f8a", "88907a")),
    "clockwork": dict(hull="94744a", accent="3f6f6a", dark="261d15", trim="a07c48", drive="ffb060", odd=("6f8f86", "b89a4c", "6a3a26", "55607a", "7a7a46")),
    "alley": dict(hull="6c7886", accent="a83a4a", dark="1a1c22", trim="566070", drive="ffb060", grime=0.65, odd=("2f8a88", "c0983c", "8a3f6a", "4a5aa0", "7a8a4a")),
    "organ": dict(hull="6d5f68", accent="9c5a2c", dark="1e1a20", trim="55495a", bloom="ffc070", drive="ff9a40"),
    "willow": dict(hull="a68c5a", accent="7a3f2a", dark="2b2318", trim="7f6a44", foil="c2a872", drive="ffc070", odd=("5a7a5a", "c0983c", "7a3a2a", "4a6a7a", "8a8a4a")),
    "scrap": dict(hull="8c8a83", accent="a8482c", dark="222327", trim="64666a", drive="ff7a2a"),
    # tangle.py and thicket.py: hung up, overgrown, crept, crystallised, found
    "fairground": dict(hull="b08a62", accent="b0342e", dark="241c1a", trim="8a7a5c", drive="ffc070", grime=0.7, odd=("2f7f8a", "d0a02c", "7a2f5a", "4a6ab0", "e0d0a0")),
    "husk": dict(hull="7c8078", accent="9a6a42", dark="1f2120", trim="6a6c66", bloom="fff0cc", drive="ffb060", grime=0.95, odd=("5a7a80", "a8803a", "7a3a30", "8a8a70", "4a5a6a")),
    "overrun": dict(hull="8a867c", accent="6a4a34", dark="20221e", trim="6c6a60", drive="d8ffa0", grime=0.95, leaf=("3f7a34", "5a9440", "2c5f3a", "8aa83e", "c89a3a", "e0608a")),
    "bracket": dict(hull="6e6a70", accent="c86a24", dark="1c1a1e", trim="565058", bloom="7affc8", drive="8affc0", grime=0.9),
    "gossamer": dict(hull="7a7480", accent="e6dcc4", dark="1d1b22", trim="5e5866", rock="6a6070", silk="ece2cc", drive="ffd890", odd=("5a6a90", "a07ab0", "b08a5a", "4a7a7a", "80506a")),
    "digger": dict(hull="b8882e", accent="8c3a24", dark="221e18", trim="6a6458", rock="7a5a48", ore="ffb45a", drive="ffb060", grime=0.8, odd=("d0a848", "6a6a62", "8a4a2a", "50606a", "b0a080")),
    "motley": dict(hull="8a7258", accent="a8482c", dark="241c18", trim="7a6248", drive="ffb050",
                   cloths=(("b8432f", "d8b060", "3f6f8a", "e0d4b4", "8a2f4a"), ("d89a34", "4a7a5a", "c8c0a0", "7a3f6a", "b85a2a"), ("4a5fa0", "d8cca8", "a83a34", "6a9a8a", "caa040"))),
    "ragged": dict(hull="7a6e66", accent="b8a888", dark="221e1c", trim="6e6258", drive="ffc070",
                   cloths=(("d8c49a", "b06a4a", "e8dcc0", "8a5a5a", "caa06a"), ("c0553a", "e0b870", "7a3a44", "d8d0b8", "a87a4a"), ("8a9aa0", "d0c8b0", "5a6a86", "b88a6a", "e6dabc"))),
    "caravan": dict(hull="8c6f52", accent="3f7a78", dark="231d19", trim="6e5c48", rock="77675a", drive="ffb060", grime=0.85, odd=("c0902c", "8a2f2a", "4a5f90", "7a8a4a", "d8c8a0")),
    "kelp": dict(hull="6a7a72", accent="8a9a3a", dark="182420", trim="54625a", rock="4a5a58", blade="7a8a2e", blade2="b0842c", bloom="7affd8", drive="8affd0"),
    "mollusc": dict(hull="8a7a68", accent="c89a5a", dark="221e1a", trim="70685a", skin="5e5c50", hem="a8683e", shell=("a8875c", "5c3f2c", "c9b48e", "74503a", "9c805c"), drive="ffc070", grime=0.9),
    "termite": dict(hull="b07a4a", accent="8a4a2a", dark="231812", trim="7a5a40", rock="5e4a40", mud="b4713e", mud2="e0b078", drive="ffa050"),
    "relic": dict(hull="8f8d86", accent="33343c", dark="202226", trim="6a6c70", rock="7d6a5a", old="2c2e36", bloom="ffb04a", drive="ffc070", grime=0.8),
    "chimes": dict(hull="7f8a92", accent="5a8a80", dark="1e2226", trim="6c767c", drive="ffc890", grime=0.75, odd=("a86a4a", "c0a860", "5a5f8a", "7a3a4a", "90a088")),
    "salt": dict(hull="7a6a62", accent="9a4a34", dark="231f20", trim="62544e", salt="e8b0b8", salt2="9fd8dc", bloom="ffa868", drive="ffb070", grime=0.95),
    "counting": dict(hull="7c5c40", accent="b0842c", dark="221a16", trim="927048", drive="ffc070", grime=0.7, odd=("2f6f6a", "a83a2a", "d8c090", "4a4a7a", "6a8a4a")),
    # vast.py
    "arbour": dict(hull="d8d6c8", accent="2f7f86", dark="2e3430", bloom="d0ffd8", land=("6f8f42", "9aa24a", "3a6636"), sea="2f7f86", bark="6e5340"),
    "matron": dict(hull="d6cdb8", accent="3a7a9a", dark="38342e", bloom="ffd8a0", land=("8a9448", "a8a052", "52703a"), sea="3a7a9a"),
    "strait": dict(hull="d0d6dc", accent="1f5f86", dark="2a3038", bloom="a8e0ff", land=("6a8c48", "94a050", "38623c"), sea="1f6a90"),
    "orange": dict(hull="c9ccd4", accent="2a7a8a", dark="30323c", bloom="ffe0a8", land=("74963e", "a8a848", "3c6c36"), sea="2a7a8a"),
    "cascade": dict(hull="dcd4ce", accent="2a7f92", dark="343032", bloom="c0f0ff", land=("6a8e46", "9ca04c", "3c6640"), sea="2a7f92"),
    "seed": dict(hull="8a6a44", accent="c8a468", dark="4a3a28", bloom="fff2dc", land=("8d9447", "b09a55", "4d6a3a"), sea="2c6a78"),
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
