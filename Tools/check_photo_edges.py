# -*- coding: utf-8 -*-
r"""A photo goes there and back: nothing cuts it at its edge with a fract() or a mod().

The photos' textures are GL_MIRRORED_REPEAT: beyond its edge a photo runs back, and no edge is seen.  A coordinate that
went through fract() first starts over instead, and the photo's right edge stands beside its left one as a line through the
picture -- 300 scenes did that until the evening of 25.12.2026, in both directions or in one alone.

Flagged, in Scene2D/*.frag and Scene3D's stages, is a photo lookup (img(), imgLod(), imgB(), imgGrad(), and texture() and
its kin on tex0, tex1 or the second photo) whose place

  - has a fract() or a mod() in it: img( fract( E ) ), img( vec2( fract( a ), b ) ),
  - or is a variable that was given one.

The fold itself, abs( fract( E ) * 2.0 - 1.0 ) and 1.0 - abs( fract( 0.5 * E ) * 2.0 - 1.0 ), is what a coordinate wants that
comes from an angle or ends in a round.  What is fine for another reason -- a number that is one for a whole tile, a bead, a
ring -- stands in Tools/photo_edges_baseline.tsv: file, name or "direct", and the expression.  A scene whose fract() is
new or another one is reported.

    python Tools/check_photo_edges.py             # exit code 1 on a finding
    python Tools/check_photo_edges.py --accept    # take what is found into the baseline, after reading it
"""
import glob
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.path.join(ROOT, "Tools", "photo_edges_baseline.tsv")
LOOKUP = re.compile(r"\b(?:img|imgLod|imgB|imgGrad|(?:texture|textureLod|textureGrad)\s*(?=\(\s*tex(?:0|1|PhotoB0|PhotoB1)\b))\s*\(")
WRAP = re.compile(r"\b(?:fract|mod)\s*\(")
FOLD = re.compile(r"abs\(fract\((?:[^()]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))*\)\*2\.0-1\.0\)"
                  r"|abs\(1\.0-2\.0\*fract\([^()]*\)\)")
HASH = re.compile(r"fract\(sin\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)\*43758\.\d+\)")


def closing(text, i):
    """The index of the bracket that closes the one before i."""
    depth = 1
    while depth and i < len(text):
        depth += (text[i] == "(") - (text[i] == ")")
        i += 1
    return i - 1


def first_place(args):
    """A lookup's place: its first argument, or the second one of a texture()."""
    parts, depth, last = [], 0, 0
    for i, ch in enumerate(args):
        depth += (ch == "(") - (ch == ")")
        if ch == "," and depth == 0:
            parts.append(args[last:i])
            last = i + 1
    parts.append(args[last:])
    return parts[1] if re.match(r"tex\w+$", parts[0]) and len(parts) > 1 else parts[0]


def wrapped(expression):
    """Whether a fract() or mod() is left once the folds and the random numbers are taken out."""
    return bool(WRAP.search(HASH.sub("0.0", FOLD.sub("0.0", expression))))


def findings(path):
    """The cut places of one shader: (name or "direct", expression without blanks)."""
    src = io.open(path, encoding="utf-8-sig").read()
    src = re.sub(r"/\*.*?\*/|//[^\n]*", " ", src, flags=re.S)
    src = re.sub(r"(?<=[^\w])\s+|\s+(?=[^\w])", "", src)
    out, names = set(), set()
    for m in LOOKUP.finditer(src):
        if re.search(r"vec[34] $", src[max(0, m.start() - 5):m.start()]):
            continue  # the function itself
        place = first_place(src[m.end():closing(src, m.end())])
        if wrapped(place):
            out.add(("direct", place))
        else:
            names |= set(re.findall(r"(?<![\w.])[A-Za-z_]\w*(?![\w(])", place))
    for m in re.finditer(r"(?<![\w.])(\w+)(?:\.[xyst]{1,2})?=([^=;][^;]*);", src):
        # what makes a place: a vec2 or one of its two numbers, not a sum on which it stands
        if m.group(1) in names and wrapped(m.group(2)) and re.match(r"(?:fract|mod|vec2)\(", m.group(2)):
            out.add((m.group(1), m.group(2)))
    return sorted(out)


def main():
    known = set()
    if os.path.exists(BASE):
        known = {tuple(l.rstrip("\n").split("\t")) for l in io.open(BASE, encoding="utf-8") if l.strip() and l[0] != "#"}
    rows = []
    for path in sorted(sum((glob.glob(os.path.join(ROOT, *p)) for p in (("Scene2D", "*.frag"), ("Scene3D", "*.*"))), [])):
        rows += [(os.path.relpath(path, ROOT).replace("\\", "/"),) + f for f in findings(path)]
    if "--accept" in sys.argv:
        with io.open(BASE, "w", encoding="utf-8", newline="\n") as f:
            f.write("# photo places with a fract() or mod() that shows no edge of the photo, read one by one (Tools/check_photo_edges.py)\n")
            f.writelines("\t".join(r) + "\n" for r in rows)
        print("photo edges: %d places accepted" % len(rows))
        return 0
    new = [r for r in rows if r not in known]
    for r in new:
        print("%s: %s = %s" % r)
    print("photo edges: %d new, %d known" % (len(new), len(rows) - len(new)))
    return 1 if new else 0


if __name__ == "__main__":
    sys.exit(main())
