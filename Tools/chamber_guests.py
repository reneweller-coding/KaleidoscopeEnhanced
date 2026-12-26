# -*- coding: utf-8 -*-
"""chamber_guests.py -- which scenes make a good picture for a kaleidoscope's chamber (Source/LiveChamber.h).

Mirrors show a small part of the picture many times over: a ship before soft clouds gives them mostly nothing to mirror,
and the kaleidoscope is a grey smear.  A guest's picture needs drawing -- crisp edges in many of its parts --, contrast
and light.  Judged from the catalogue's three pictures of each scene (docs/Catalog/img/NAME_A/B/C.jpg): each, at
160 x 100 pixels, is cut into 8 x 5 tiles; a tile has drawing if its dozen steepest steps between neighbouring pixels
are above EDGE.  The middle one of the three pictures counts.  (26.12.2026, eight kaleidoscopes looked at with guests:
the only bad one had an edge in 0.15 of its tiles, the good ones in 0.38 and more.)

    python Tools/chamber_guests.py            # writes Engine/chamber_guests.tsv (name, edges, contrast, light)
    python Tools/chamber_guests.py --dry      # the numbers only
"""
import io
import os
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG = os.path.join(ROOT, "docs", "Catalog", "img")
OUT = os.path.join(ROOT, "Engine", "chamber_guests.tsv")

EDGE = 28.0            # a step between two neighbouring pixels (0..255, the channel that changes most)
LEAST_EDGES = 0.35     # share of tiles with drawing a guest needs
LEAST_CONTRAST = 20.0  # standard deviation of the brightness
LEAST_LIGHT = 18.0     # its mean


def measure(path):
    """(share of tiles with drawing, contrast, light) of one picture."""
    im = Image.open(path)
    im.draft("RGB", (160, 100))
    a = np.asarray(im.convert("RGB").resize((160, 100), Image.BOX), dtype=np.float32)
    y = a @ np.array([0.299, 0.587, 0.114], np.float32)
    e = np.zeros((100, 160), np.float32)
    e[:99, :159] = np.maximum(np.abs(np.diff(a, axis=1)).max(2)[:99], np.abs(np.diff(a, axis=0)).max(2)[:, :159])
    t = np.sort(e.reshape(5, 20, 8, 20).transpose(0, 2, 1, 3).reshape(40, -1), 1)[:, -12:].mean(1)
    return float((t > EDGE).mean()), float(y.std()), float(y.mean())


def main():
    names = {}
    for f in os.listdir(IMG):
        if f[-6:] in ("_A.jpg", "_B.jpg", "_C.jpg"):
            names.setdefault(f[:-6], []).append(os.path.join(IMG, f))
    order = sorted(names, key=str.lower)
    with ThreadPoolExecutor(2) as pool:
        got = list(pool.map(lambda n: np.median([measure(p) for p in names[n]], axis=0), order, chunksize=16))
    rows = [(n, float(m[0]), float(m[1]), float(m[2])) for n, m in zip(order, got)]
    good = [r for r in rows if r[1] >= LEAST_EDGES and r[2] >= LEAST_CONTRAST and r[3] >= LEAST_LIGHT]
    print("%d scenes with pictures, %d make a good guest" % (len(rows), len(good)))
    if "--dry" not in sys.argv:
        with io.open(OUT, "w", encoding="utf-8", newline="\n") as f:
            f.write(u"# Scenes whose picture fills a kaleidoscope's chamber (Tools/chamber_guests.py; read by LiveChamber)\n"
                    u"# name\tedges\tcontrast\tlight\n")
            for r in good:
                f.write(u"%s\t%.2f\t%.0f\t%.0f\n" % r)
    return rows, good


if __name__ == "__main__":
    main()
