# -*- coding: utf-8 -*-
r"""check_next_step.py -- no "next value" handed over as k + 1.0 into a hash that scales its step.

A cross-fade to the next random pick writes

    mix( pick( k ), pick( k + 1.0 ), fract( clock ) )          // k = floor( clock )

and relies on pick( k + 1.0 ) being the value pick( k ) has one step later.  On the GPU it is not, wherever pick()
multiplies its step inside a sum -- hash( k * 1.7 + seed ): the compiler folds the + 1.0 into that arithmetic, the
hash's argument differs in its last bit, and a hash is chaotic.  Measured on the reference machine (02.12.2026, the
jump screening of the labs, docs/engine-internals.md (82)): the form K * 1.7 + seed differed in 29 % of the
handovers, n * 12.9898 + c inside the hash in 1 %, the plain forms hash( k + 1.0 ) and hash( vec2( k + 1.0, id ) )
in none.  Every lab's walk of that time had it (labWalk: the variant a slot faded to was another one than it had an epoch later
in 23 % of the handovers, the class in 2 % -- the look jumped in the frame its cross-fade ended), the chain labs' own
walk, and the next track of a scene with railway switches.

A loop over the steps in view is the same sum: "k = floor( clock ) + float( i );" and then hash( k * 3.7 + 0.2 ) -- the
compiler unrolls the loop and folds i * 3.7 into the constant, and the ring that was number 2 has another hash as number 1
(26.12.2026: confetti, crystals and diatoms that changed at once when the next one came).  float( int( floor( clock ) ) + i ).

A cell's number has to be whole for the same reason: "cid = q - gv" is the middle of the hexagon a point lies in, but it
is a difference, and its last bit is another one from pixel to pixel; hash21( cid ) then draws stripes and speckles
(26.12.2026, four scenes).  floor( cid * 2.0 + 0.5 ) is the same everywhere in the cell.

The cure is to hand the next step over through an integer -- float( int( k ) + 1 ) -- which the compiler cannot fold
into float arithmetic.

This scan reports a call f( ..., k + 1.0, ... ) -- an argument that ends in "+ 1.0" and is no scaled coordinate --
whose function f multiplies that parameter inside a sum (directly, or in a function of the same file it hands it
to), and the literal form ( ... + 1.0 ) * a + b in a line with a hash.  The same holds between neighbours in
space: a lattice noise reads hash( i + vec3( 1.0, 0.0, 0.0 ) ) and the next cell reads that corner as hash( i ) -- with
such a hash the noise has a step at 0.7 % of its walls (22.12.2026, 50 shaders; Tools/noise_wall_probe.py measures it on
the GPU).  There the corner is vec3( i + ivec3( 1, 0, 0 ) ) with ivec3 i.  Hits that are no handover (a continuous
function of the argument, an id whose arithmetic is exact) are listed in KNOWN with the reason; anything else fails.

    python Tools/check_next_step.py            # exit code 1 on a new hit
    python Tools/check_next_step.py --all      # list the known ones too
"""
import glob
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATTERNS = ("Scene2D/*.frag", "Scene2D/*.vert", "Scene2D/*.comp", "Scene2D/*.geom", "Scene3D/*.frag", "Scene3D/*.vert",
            "Scene3D/*.comp", "Scene3D/*.geom", "FX/*.frag", "Transitions/*.frag", "Engine/*.frag", "Engine/*.comp",
            "Engine/ChainPass/*.frag")
# (file, function): why the + 1.0 there is no handover of a hashed pick
KNOWN = {
    ("ArpeggioSpiralSteps.frag", "treadAt"): "the tread's place, a continuous function of the age",
    ("BeadCurtainRefraction.frag", "curtain"): "a second curtain's sway offset, no pair",
    ("BesselRingWeave.frag", "besselJ"): "the Bessel function of the next order: continuous, not a hash",
    ("SteppedLeaderRace.frag", "leader"): "a leader's seed, no pair",
    ("RollerCoaster.vert", "trackPos"): "the track a step ahead: continuous",
    ("FoldingRings.vert", "line"): "the tunnel's line a metre ahead, for its direction: a sum of slow sines",
    ("NeonSignAlley.frag", "blade"): "the id's own arithmetic is exact (k * 2.0 + side, whole numbers)",
    ("TwinHelixTunnel.frag", "glowColour"): "a direction moved by one, no step",
    ("TextureConformalMorph.frag", "spiralSample"): "the photo's size, a continuous function of the number",
}
CORNER = r"\+\s*[iu]?vec[23]\(\s*(?=[^)]*1)[01](?:\.0?)?(?:\s*,\s*[01](?:\.0?)?)*\s*\)"   # + vec3( 1.0, 0.0, 0.0 ): a lattice cell's corner
CELL = re.compile(r"\bvec2\s+(\w+)\s*=\s*[^;=]{1,60}? - (\w+)\s*;")
LOOP_STEP = re.compile(r"\b(\w+)\s*=\s*floor\([^;]*\)\s*[+-]\s*(?:f[a-z]|float\(\s*\w\s*\))\s*;")
FUNC = re.compile(r"^(?:float|int|vec[234]|ivec[234]|void|bool|mat[234])\s+(\w+)\s*\(([^)]*)\)\s*\{", re.M)


def call_args(text, start):
    """The arguments of the call whose '(' ends at @p start (a crude split at depth 1)."""
    j, depth, arg, args = start, 1, "", []
    while j < len(text) and depth:
        ch = text[j]
        depth += ch == "("
        depth -= ch == ")"
        if depth == 1 and ch == ",":
            args.append(arg)
            arg = ""
        elif depth:
            arg += ch
        j += 1
    args.append(arg)
    return args


def scaled_in_sum(expr, p):
    """True if the name @p p is multiplied inside a sum in @p expr: p * a + b, b + a * p, b - p * a ..."""
    p = re.escape(p)
    return bool(re.search(r"\b%s\b\s*\*\s*[\w.]+\s*[+-]" % p, expr) or re.search(r"[+-]\s*[\w.]+\s*\*\s*\b%s\b" % p, expr)
                or re.search(r"[+-]\s*\b%s\b\s*\*" % p, expr) or re.search(r"\*\s*\b%s\b\s*[+-]" % p, expr))


def scan(path):
    """The hits of one file: (line, function or 'literal', the line's text)."""
    src = io.open(path, encoding="utf-8", errors="replace").read()
    src = re.sub(r"//[^\n]*", "", src)
    src = re.sub(r"/\*.*?\*/", lambda m: "\n" * m.group(0).count("\n"), src, flags=re.S)
    funcs = {}
    for m in FUNC.finditer(src):
        depth, i = 1, m.end()
        while i < len(src) and depth:
            depth += src[i] == "{"
            depth -= src[i] == "}"
            i += 1
        params = [p.strip().split()[-1] for p in m.group(2).split(",") if p.strip() and p.strip() != "void"]
        funcs.setdefault(m.group(1), []).append((params, src[m.end():i]))

    def scaled(fn, k, seen=()):
        for params, body in funcs.get(fn, []):
            if k >= len(params):
                continue
            if scaled_in_sum(body, params[k]):
                return True
            for c in re.finditer(r"\b(\w+)\s*\(", body):
                g = c.group(1)
                if g in funcs and g not in seen and g != fn:
                    for q, a in enumerate(call_args(body, c.end())):
                        if re.search(r"\b%s\b" % re.escape(params[k]), a) and (scaled_in_sum(a + " ", params[k])
                                                                              or scaled(g, q, seen + (fn,))):
                            return True
        return False

    out = []
    # the steps of a loop: k = floor( ... ) + float( i ), and a hash that multiplies k
    steps = "|".join({re.escape(m.group(1)) for m in LOOP_STEP.finditer(src)})
    for ln, line in enumerate(src.split("\n") if steps else [], 1):
        for m in re.finditer(r"\b\w*(?:hash|rnd|rand|dice)\w*\s*\(", line, re.I):
            if re.search(r"\b(?:%s)\b\s*\*|\*\s*(?:%s)\b" % (steps, steps), ",".join(call_args(line, m.end()))):
                out.append((ln, "loop", line.strip()))
    # a cell's middle as a difference, handed to a hash as it is
    for m in CELL.finditer(src):
        if not re.search(r"\b%s\s*=[^;]*(?:\bmod\b|\?)" % re.escape(m.group(2)), src[:m.start()]):
            continue
        cell, first = re.escape(m.group(1)), src[:m.end()].count("\n") + 1
        for k, line in enumerate(src[m.end():].split("\n")):
            if re.search(r"\b%s\s*=[^=]" % cell, line):
                break
            if (re.search(r"\bhash\w*\(\s*(?:floor\(\s*%s\s*(?:\*\s*[\d.]+\s*)?\)|%s\b)" % (cell, cell), line)
                    or re.search(r"sin\(\s*dot\(\s*%s\b" % cell, line)):
                out.append((first + k, "cell", line.strip()))
    for ln, line in enumerate(src.split("\n"), 1):
        corner = re.search(CORNER, line)
        if "+ 1.0" not in line and "+1.0" not in line and not corner:
            continue
        if re.search(r"\+\s*1\.0\s*\)\s*\*\s*[\w.]+\s*[+-]", line) and re.search(r"hash|rand|noise", line, re.I):
            out.append((ln, "literal", line.strip()))
            continue
        for m in re.finditer(r"\b(\w+)\s*\(", line):
            if m.group(1) in funcs:
                for q, a in enumerate(call_args(line, m.end())):
                    # the argument ends in "+ 1.0" and is no scaled coordinate (p * 3.0 + 1.0: an offset)
                    end = r"\+\s*1\.0\s*$" + ("|" + CORNER + r"\s*$" if re.search(r"hash|rnd|rand|dice", m.group(1), re.I) else "")
                    if re.search(end, a) and not re.search(r"[*/]", a) and scaled(m.group(1), q):
                        out.append((ln, m.group(1), line.strip()))
    return out


def main():
    show_all = "--all" in sys.argv
    new = known = 0
    for pat in PATTERNS:
        for path in sorted(glob.glob(os.path.join(ROOT, pat))):
            seen = set()
            for ln, fn, line in scan(path):
                if (ln, fn) in seen:
                    continue
                seen.add((ln, fn))
                why = KNOWN.get((os.path.basename(path), fn))
                if why:
                    known += 1
                    if show_all:
                        print("known  %s:%d  %s( k + 1.0 ): %s" % (os.path.relpath(path, ROOT), ln, fn, why))
                else:
                    new += 1
                    print("NEXT   %s:%d  %s\n       %s" % (os.path.relpath(path, ROOT), ln, fn, line[:140]))
    print("next step: %d new hit(s), %d known" % (new, known))
    if new:
        print("hand the next step over as float( int( k ) + 1 ), a cell's number whole -- see this file's head")
    return 1 if new else 0


if __name__ == "__main__":
    sys.exit(main())
