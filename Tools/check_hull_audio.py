# -*- coding: utf-8 -*-
r"""No position on a fast audio value -- followed through the variables (Tools/SHADER_AUTHORING.md, V7d and V7p).

In a vertex, tessellation or geometry stage, what reaches gl_Position (or gl_PointSize) places a thing on screen.
The drums' envelopes, the drop's pulse and the band levels stand at their value within a frame or a few: a place, a
size or a height on one of them is elsewhere from one frame to the next, with every hit.  shake_scan.py looks for
that line by line (category HULL) and so misses the common spelling

    float jolt = sin( z * 0.15 - time * 8.0 ) * audioKick * 2.2;
    ...
    pos.y += jolt;

This check follows the variables of each function back from gl_Position, and a helper function's return value
into its callers, and lists every statement in which a fast value enters that chain.  On 03.12.2026 it found 64
such statements in 44 stages (CrystalMonoliths: every monolith two units outward with each kick; OrbitalDrop: the
orbits from 61 units to 6 within five frames of a drop) that no bench and no scan had named.

What a shape may follow instead: the slow band of its register (audioBassSlow, audioMidSlow, audioHighSlow), the
swell, the eased drop (audioDropSlow), the slow spectrum (audioSpectrumSlow[32]).  Where ONE variable carries the
fast value into the shape and into the light, the shape gets a slow twin and the light keeps the fast value.

    python Tools/check_hull_audio.py            # every stage; exit code 1 on a finding
    python Tools/check_hull_audio.py --list     # also the statements KNOWN excuses

The fragment stages are not covered: there everything ends in the colour, and what places a thing has to be told
from what lights it by the functions it passes (sin, fract, a texture lookup ...) -- too many false alarms for a
gate; shake_scan.py's FRAME category and the jump bench hold that side.
"""
import glob
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "Tools"))
import check_phase_products as cp  # noqa: E402  (its comment stripper and function splitter)

FAST_NAMES = ("Kick", "Beat", "Onset", "Snare", "Hat", "Clap", "Drop", "Bass", "SubBass", "Mid", "LowMid", "UpperMid",
              "High", "Level", "Flux", "Downbeat", "BassRel", "MidRel", "TrebRel")
FAST = re.compile(r"\baudio(?:%s)\b|\baudioSpectrum\s*\[" % "|".join(FAST_NAMES))
ASSIGN = re.compile(r"\s*([A-Za-z_]\w*)(?:\s*\[[^\]]*\])?(?:\.\w+)?\s*([+\-*/]?=)(?!=)\s*(.+)$", re.S)
POSITION = ("gl_Position", "gl_PointSize")
PATTERNS = ("Scene3D/*.vert", "Scene3D/*.tese", "Scene3D/*.tesc", "Scene3D/*.geom")
# (file, a piece of the statement) -> why it is no finding
KNOWN = {
    ("Scene3D/Fireworks.vert", "B = ( 0.5 + 0.8 * audioKick )"):
        "B is a spark's brightness; its sprite's size follows it -- that is the firework's flash, a light",
    ("Scene3D/Fireworks.vert", "pop = smoothstep( 0.0, 0.04, ub )"):
        "the burst's pop is its brightness (see B)",
    ("Scene3D/Fireworks.vert", "B *= 1.0 + 1.6 * audioDrop"):
        "the sparks' brightness at a drop (see B)",
}


def parts_of(stmt):
    """The assignments of one statement: (left variable, right side, the text)."""
    s = stmt.strip()
    m = re.match(r"(?:const\s+)?(?:float|int|vec[234]|mat[234])\s+(.*)$", s, re.S)
    decl = m.group(1) if m else s
    out = []
    for part in re.split(r",(?![^()]*\))", decl):
        mm = ASSIGN.match(part)
        if mm:
            out.append((mm.group(1), mm.group(3), " ".join(part.split())))
    return out


def names_in(expr):
    """The identifiers of an expression (a name after a dot is a component, not a variable)."""
    return set(re.findall(r"(?<![.\w])([A-Za-z_]\w*)", expr))


def analyse(path):
    """The statements of one file in which a fast audio value enters what reaches a position: [(function, text)]."""
    code = cp.strip_comments(io.open(path, encoding="utf-8", errors="replace").read())
    funcs = cp.functions(code)
    hits = []
    # helper functions whose result depends on a fast value: a call of one is a fast source in its caller
    fast_fn = set()
    for _ in range(3):
        for name, body in funcs:
            if not name or name == "main":
                continue
            tainted = set()
            stmts = re.split(r"[;{}]", body)
            for _ in range(3):
                for s in stmts:
                    for lhs, rhs, _t in parts_of(s):
                        if FAST.search(rhs) or names_in(rhs) & (tainted | fast_fn):
                            tainted.add(lhs)
            rets = [s for s in stmts if re.match(r"\s*return\b", s)]
            if any(FAST.search(r) or names_in(r) & (tainted | fast_fn) for r in rets):
                fast_fn.add(name)
    for name, body in funcs:
        stmts = re.split(r"[;{}]", body)
        assigns = [a for s in stmts for a in parts_of(s)]
        returns = [s for s in stmts if re.match(r"\s*return\b", s)]
        helper = name not in ("", "main")
        reach = set(POSITION)                    # the variables that reach a position ...
        if helper:
            for r in returns:                    # ... or, in a helper, its return value (a caller may place by it)
                reach |= names_in(r)
        for _ in range(6):
            for lhs, rhs, _t in assigns:
                if lhs in reach:
                    reach |= names_in(rhs)
        for lhs, rhs, text in assigns:
            if FAST.search(rhs) and lhs in reach:
                hits.append((name, text))
        if helper:
            for r in returns:
                if FAST.search(r):
                    hits.append((name, " ".join(r.split())))
    return hits


def main():
    show_known = "--list" in sys.argv
    files = []
    for pat in PATTERNS:
        files += glob.glob(os.path.join(ROOT, pat))
    findings = known = 0
    for f in sorted(files):
        rel = os.path.relpath(f, ROOT).replace(os.sep, "/")
        for fn, text in analyse(f):
            why = next((w for (kf, piece), w in KNOWN.items() if kf == rel and piece in text), None)
            if why:
                known += 1
                if show_known:
                    print("known  %s\n       %s\n       (%s)" % (rel, text[:200], why))
            else:
                findings += 1
                print("%s [%s]\n    %s" % (rel, fn or "-", text[:220]))
    print("check_hull_audio: %d files, %d finding(s), %d known" % (len(files), findings, known))
    return 1 if findings else 0


if __name__ == "__main__":
    sys.exit(main())
