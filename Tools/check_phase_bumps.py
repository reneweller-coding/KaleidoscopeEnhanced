# -*- coding: utf-8 -*-
r"""A bump that travels on a musical phase must be gone where the phase wraps (Tools/SHADER_AUTHORING.md, V7e).

audioBeatPhase, audioBarPhase and audioPhrasePos run from 0 to 1 and start over.  A ring or a wave whose place is
such a phase -- exp( -abs( r - audioBeatPhase * 1.35 ) * 22.0 ) -- stands at the far end of its way in one frame and
at the start in the next: unless its strength is 0 at both ends, something leaves the picture and something else
appears in it from one frame to the next, once a beat.  HarmonicRings' shock ring did (a frame a third brighter than
both its neighbours when a kick came early: the one flicker frame the screening of 02.12.2026 left over), and with it
BeatLattice, HelixTower, ParticleGalaxy and PlanetRings.  The jump screening (Tools/jump_screen.py) does not see such
a ring -- it is a small share of the frame -- so this looks for the form:

    a statement with exp( ... ) whose argument holds one of the phases, directly or through a variable that was
    assigned an expression linear in one ( float ring_r = audioBeatPhase * 1.15; ), and that has no window on the
    phase in the same statement: a smoothstep( ..., phase ) or a sin( ... phase ... ).

A phase inside sin() or cos() is periodic and no finding, and so is one inside fract() that it enters unscaled
( fract( u - audioBeatPhase ): the wave runs round, the wrap maps it onto itself ).  A window may also be a variable
of its own ( float pulse_w = sin( 3.1415927 * pulse_h ); ) that the statement multiplies by.  What is fine for
another reason stands in KNOWN with that reason.

    python Tools/check_phase_bumps.py            # every scene, overlay and transition; exit code 1 on a finding
    python Tools/check_phase_bumps.py --list     # also print what KNOWN excuses
"""
import glob
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PHASE = r"\b(?:audioBeatPhase|audioBarPhase|audioPhrasePos)\b"
STATE = ("written into the scene's state pass as the beat's impulse (stateStep()): the simulation answers it, no "
         "pixel shows it")
# (file, the variable the statement assigns, or "return"): why the wrap shows nothing
KNOWN = {
    ("FxPulse.frag", "wave"): "scales the sampling radius: nothing at the centre, where the ring is born, and at the "
                              "wrap it lies beyond the corners with the beat's envelope gone",
    ("BeatLattice.frag", "db_ring"): "lit by audioDownbeat, which rises from 0 at the bar's start and is gone long "
                                     "before its end",
    ("PhraseClockRosette.frag", "hand"): "the hand is drawn twice, a turn apart: the wrap maps it onto itself",
    ("BellFieldRings.frag", "return"): STATE,
    ("OstinatoRings.frag", "return"): STATE,
    ("PyrosomeInterior.frag", "return"): STATE,
    ("ReverbLightReflections.frag", "return"): STATE,
    ("SeaPenLightWaves.frag", "return"): STATE,
}


def statements(src):
    """The source's statements without comments: (line number of the statement's end, text)."""
    src = re.sub(r"/\*.*?\*/", lambda m: "\n" * m.group(0).count("\n"), src, flags=re.S)
    src = re.sub(r"//[^\n]*", "", src)
    out, start, line = [], 0, 1
    for i, ch in enumerate(src):
        if ch == "\n":
            line += 1
        elif ch in ";{}":
            text = src[start:i].strip()
            if text:
                out.append((line, " ".join(text.split())))
            start = i + 1
    return out


def call_end(text, start):
    """Index just past the bracket that closes the call whose argument list starts at `start`."""
    depth, j = 1, start
    while j < len(text) and depth:
        depth += text[j] == "("
        depth -= text[j] == ")"
        j += 1
    return j


def periodic_only(text, name):
    """True if every use of the name in the text lies inside a sin( or cos( call, or unscaled inside a fract( call."""
    for m in re.finditer(name, text):
        depth, i, inside = 0, m.start(), False
        scaled = bool(re.search(r"[*/]\s*$", text[:m.start()]) or re.match(r"\s*[*/]", text[m.end():]))
        while i > 0:
            i -= 1
            if text[i] == ")":
                depth += 1
            elif text[i] == "(":
                if depth == 0:
                    if re.search(r"\b(?:sin|cos)\s*$", text[:i]) or (
                            not scaled and re.search(r"\bfract\s*$", text[:i])):
                        inside = True
                        break
                    # one level up: a product around the bracket scales what is in it
                    scaled = scaled or bool(re.search(r"[*/]\s*$", text[:i]))
                else:
                    depth -= 1
        if not inside:
            return False
    return True


def findings(path):
    """The file's bumps on a phase without a window: (line, variable, statement)."""
    src = io.open(path, encoding="utf-8", errors="replace").read()
    carriers = []  # variables linear in a phase
    windows = []   # variables that are a window on a phase
    out = []
    for line, st in statements(src):
        m = re.match(r"(?:const\s+)?(?:float|vec2)\s+(\w+)\s*=\s*(.*)$", st)
        rhs = m.group(2) if m else st
        names = [PHASE] + [r"\b%s\b" % re.escape(c) for c in carriers]
        flat = st.replace(" ", "")
        if m and any(re.search(n, rhs) for n in names) and "exp(" not in flat:
            if re.search(r"\b(?:sin|smoothstep)\s*\(", rhs):
                windows.append(m.group(1))
            # a carrier is assigned from the phase itself: what is derived from a carrier in turn (a ring's age, a
            # distance round a loop) is no longer the phase's sawtooth as a rule, and following it flagged only
            # scenes that hand a ring on to the next one at the wrap
            elif re.search(PHASE, rhs) and not re.search(r"\b(?:cos|pow|step|mod|length|vec2|vec3)\s*\(", rhs):
                if not periodic_only(rhs, PHASE):
                    carriers.append(m.group(1))
            continue
        if "exp(" not in flat:
            continue
        used = [n for n in names if re.search(n, st)]
        if not used or all(periodic_only(st, n) for n in used):
            continue
        # is one of them inside an exp( ... )?  (a phase only in a factor beside the exp is no travelling bump)
        inside_exp = False
        for e in re.finditer(r"\bexp\s*\(", st):
            arg = st[e.end():call_end(st, e.end())]
            if any(re.search(n, arg) and not periodic_only(arg, n) for n in used):
                inside_exp = True
        if not inside_exp:
            continue
        # a window on the phase: in the same statement, or a variable of its own that the statement uses
        window = any(re.search(r"\b%s\b" % re.escape(v), st) for v in windows)
        for w in re.finditer(r"\b(?:smoothstep|sin)\s*\(", st):
            if any(re.search(n, st[w.end():call_end(st, w.end())]) for n in names):
                window = True
        if not window:
            var = re.match(r"(?:const\s+)?(?:\w+\s+)?(\w+)\s*[+*-]?=", st)
            out.append((line, "return" if re.search(r"\breturn\b", st) else var.group(1) if var else "?", st))
    return out


def main():
    show = "--list" in sys.argv
    files = []
    for pat in ("Scene2D/*.frag", "Scene3D/*.frag", "Scene3D/*.vert", "Scene3D/*.tese", "Scene3D/*.geom", "FX/*.frag",
                "Transitions/*.frag"):
        files += sorted(glob.glob(os.path.join(ROOT, pat)))
    bad = excused = 0
    for path in files:
        for line, var, st in findings(path):
            key = (os.path.basename(path), var)
            if key in KNOWN:
                excused += 1
                if show:
                    print("known  %s:%d  %s -- %s" % (os.path.relpath(path, ROOT), line, var, KNOWN[key]))
                continue
            bad += 1
            print("%s:%d  a bump on a phase with no window at the wrap:\n    %s" % (os.path.relpath(path, ROOT), line,
                                                                                 st[:240]))
    print("check_phase_bumps: %d files, %d finding(s), %d known" % (len(files), bad, excused))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
