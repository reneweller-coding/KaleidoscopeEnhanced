# -*- coding: utf-8 -*-
r"""A pulse that a sawtooth of the clock starts over must not start at full strength (Tools/SHADER_AUTHORING.md, V7p).

A ripple, a spark, an ember or a light packet whose life is a fract() of the clock -- ph = fract( clock * rate +
seed ) -- and whose strength is a one-sided shape of it -- ( 1.0 - ph ), exp( -k * ph ), pow( 1.0 - ph, n ) -- goes
from nothing to full in one frame wherever and whenever the sawtooth wraps.  CosmicStringHyperspaceWeb's light packet
did it four times a second on every strand (113 frames with a tile that blinked in place on the catalogue bench,
03.12.2026); the search found 30 more (rain rings, sparks, embers, the beams of traffic, a lightning stroke, the
glints of a crystal switched by floor()).  A shape that is zero at both ends is fine: ( 1.0 - ph ) * smoothstep( 0.0,
a, ph ) with a chosen from the phase's pace (some frames), v * exp( -k v ), sin( pi v ), pow( 0.5 + 0.5 cos( 2 pi v ),
n ).

Per stage: the float variables assigned fract( .. ) of a clock (or of a variable holding one), and the statements
that shape one of them one-sidedly without an envelope on its rising side in the same statement; also an inline
exp( -k * fract( .. clock .. ) ).  The accepted findings (a beat's own flash, a lifecycle that fades elsewhere) are
in Tools/sawtooth_baseline.tsv; the check is red only for one that is not there.

    python Tools/check_sawtooth_pulse.py                     # against the baseline; exit code 1 on a new finding
    python Tools/check_sawtooth_pulse.py --list              # every finding
    python Tools/check_sawtooth_pulse.py --write-baseline    # accept the present findings (after reading them)
"""
import glob
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "Tools"))
import check_phase_products as cp  # noqa: E402

BASELINE = os.path.join(ROOT, "Tools", "sawtooth_baseline.tsv")
CLOCK = r"(?:audioAdvance|audioPhase|audioHarmAdvance|sceneAdvance|sceneTime|time|iTime|audioBeatPhase|audioBarPhase)"


def scan():
    files = []
    for pat in cp.PATTERNS + ("Scene3D/*.geom",):
        files += glob.glob(os.path.join(ROOT, pat))
    out = []
    for f in sorted(set(files)):
        code = cp.strip_comments(io.open(f, encoding="utf-8", errors="replace").read())
        rel = os.path.relpath(f, ROOT).replace(os.sep, "/")
        clocks = {m.group(1) for m in re.finditer(r"\b(?:float\s+)?(\w+)\s*=\s*[^;]*\b%s\b[^;]*;" % CLOCK, code)}
        cl = "|".join([CLOCK] + [re.escape(c) for c in clocks])
        saw = {m.group(1) for m in re.finditer(r"\bfloat\s+(\w+)\s*=\s*fract\s*\(([^;]*)\)\s*;", code)
               if re.search(r"\b(?:%s)\b" % cl, m.group(2))}
        statements = [" ".join(st.split()) for st in code.split(";")]
        for s in statements:
            for v in sorted(saw):
                ve = re.escape(v)
                if not re.search(r"\b%s\b" % ve, s) or re.match(r"(?:float\s+)?%s\s*=\s*fract" % ve, s):
                    continue
                one_sided = re.search(r"exp\s*\(\s*-\s*(?:[\d.]+\s*\*\s*)?%s\b|exp\s*\(\s*-\s*%s\s*\*|"
                                      r"pow\s*\(\s*(?:1\.0\s*-\s*)?%s\b|\(\s*1\.0\s*-\s*%s\s*\)" % (ve, ve, ve, ve), s)
                env = re.search(r"smoothstep\s*\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*%s\s*\)|\b%s\s*\*\s*exp|\bsin\s*\([^)]*\b%s\b"
                                % (ve, ve, ve), s)
                if one_sided and not env:
                    out.append((rel, v, s))
            if re.search(r"exp\s*\(\s*-\s*(?:[\d.]+\s*\*\s*)?fract\s*\([^)]*\b(?:%s)\b" % cl, s):
                out.append((rel, "inline", s))
    return out, len(files)


def key(f):
    return "%s\t%s\t%s" % (f[0], f[1], f[2][:200])


def main():
    found, n = scan()
    if "--write-baseline" in sys.argv:
        io.open(BASELINE, "w", encoding="utf-8", newline="\n").write(
            "# Accepted findings of Tools/check_sawtooth_pulse.py: stage, phase variable, statement (read one by one, "
            "04.12.2026)\n" + "".join(sorted({key(f) + "\n" for f in found})))
        print("check_sawtooth_pulse: %d findings written to the baseline" % len(found))
        return 0
    known = set()
    if os.path.exists(BASELINE):
        known = {l.rstrip("\n") for l in io.open(BASELINE, encoding="utf-8") if l.strip() and not l.startswith("#")}
    new = [f for f in found if key(f) not in known]
    for f in (found if "--list" in sys.argv else new):
        print("%s  [%s]  %s" % (f[0], f[1], f[2][:170]))
    print("check_sawtooth_pulse: %d files, %d finding(s), %d known, %d new" % (n, len(found), len(found) - len(new),
                                                                                len(new)))
    return 1 if new else 0


if __name__ == "__main__":
    sys.exit(main())
