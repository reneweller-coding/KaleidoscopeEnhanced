# -*- coding: utf-8 -*-
r"""A clock that only grows must not be multiplied by a level of the music (Tools/SHADER_AUTHORING.md, V7p).

audioAdvance, audioPhase, audioHarmAdvance, sceneTime and time grow for as long as the music or the scene runs.  A
product of one of them with a level -- 0.05 * audioAdvance * tension, ( 0.8 + 0.8 * audioSpread ) * sceneTime --
moves by the clock times the level's change: after some minutes of music the advance stands at several hundred, and
a level that rises by a hundredth turns the whole picture by a radian.  BuildUpFunnelRelease did (a third of a
radian a frame where a snare roll raised the tension: five jumps on the bench with the event piece, 03.12.2026) and
WaterfallTunnel (its water raced or ran backwards with every change of the spread).  The jump bench sees it only
late in a chunk, when the clocks are large, and only where the level moves -- so this looks for the form:

    a statement in which one of the clocks stands as a factor of its own -- not inside a call -- beside a factor
    that holds a level of the music, directly or through a variable of the same function that was assigned one
    (and no clock).

What a level may do to a clock is its speed, and that is the host's to integrate (audioAdvance and audioPhase are
such integrals); inside a shader the level belongs on the amplitude, or on a bounded function of the clock
( T * sin( 0.05 * audioAdvance ) ).  A level times a clock inside sin() or cos() is the same fault and is found the
same way, one level of parentheses down.

    python Tools/check_phase_products.py            # every scene, overlay and transition; exit code 1 on a finding
    python Tools/check_phase_products.py --list     # also the statements KNOWN excuses
"""
import glob
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CLOCK = r"(?:audioAdvance|audioPhase|audioHarmAdvance|audioMelAdvance|sceneAdvance|sceneTime|time|iTime)"
LEVEL = (r"audio(?:Kick|Beat|Onset|Snare|Hat|Bass|SubBass|Level|Drop|High|Flux|Mid|LowMid|UpperMid|Centroid|Swell|"
         r"BuildUp|Energy|Valence|Arousal|Spread|Roughness|Flatness|Rolloff|BassSlow|MidSlow|HighSlow|Mode|Tension|"
         r"HarmChange|Presence|Sharpness|Ambient|Downbeat)")
PATTERNS = ("Scene2D/*.frag", "Scene3D/*.frag", "Scene3D/*.vert", "Scene3D/*.tese", "Scene2D/*.comp", "Scene3D/*.comp",
            "FX/*.frag", "Transitions/*.frag", "Engine/*.frag")
# (file, a piece of the statement) -> why it is no finding
KNOWN = {
    ("Scene2D/FidenzaStrokes.frag", "hash11( band )"):
        "the factor is a hash of the ribbon's number: one speed per ribbon, carried with it (the spread only sets "
        "how many ribbons there are)",
    ("Scene2D/TextureTelescopeRings.frag", "spd * sceneTime"):
        "spd and h are hashes of the ring's number: one speed per ring, carried with it (the spread only sets the "
        "rings' width)",
}


def strip_comments(text):
    """Removes // and /* */ comments, keeping every newline."""
    text = re.sub(r"/\*.*?\*/", lambda m: "\n" * m.group(0).count("\n"), text, flags=re.S)
    return re.sub(r"//[^\n]*", "", text)


def functions(code):
    """(name, body) of every function, and ("", what stands outside every function)."""
    out, rest, i = [], [], 0
    head = re.compile(r"\b(\w+)\s*\(([^;{}()]*)\)\s*\{")
    while True:
        m = head.search(code, i)
        if not m:
            rest.append(code[i:])
            break
        rest.append(code[i:m.start()])
        depth, j = 1, m.end()
        while j < len(code) and depth:
            depth += code[j] == "{"
            depth -= code[j] == "}"
            j += 1
        out.append((m.group(1), m.group(2) + ";" + code[m.end():j - 1]))
        i = j
    out.append(("", "".join(rest)))
    return out


def terms(expr):
    """The expression's top-level summands (split at + and - outside parentheses)."""
    out, depth, cur = [], 0, ""
    for ch in expr:
        if ch in "([":
            depth += 1
        elif ch in ")]":
            depth -= 1
        if depth == 0 and ch in "+-" and cur.strip() and not re.search(r"[*/(,=?:<>]\s*$", cur):
            out.append(cur)
            cur = ""
        else:
            cur += ch
    out.append(cur)
    return out


def factors(term):
    """The term's top-level factors."""
    out, depth, cur = [], 0, ""
    for ch in term:
        if ch in "([":
            depth += 1
        elif ch in ")]":
            depth -= 1
        if depth == 0 and ch in "*/":
            out.append(cur)
            cur = ""
        else:
            cur += ch
    out.append(cur)
    return out


def inner(factor):
    """The expressions inside a factor's outermost parentheses (a call's arguments, or a group)."""
    i = factor.find("(")
    if i < 0:
        return []
    depth, cur, out = 0, "", []
    for ch in factor[i:]:
        if ch in "([":
            depth += 1
            if depth == 1:
                continue
        elif ch in ")]":
            depth -= 1
            if depth == 0:
                out.append(cur)
                cur = ""
                continue
        if depth == 1 and ch == ",":
            out.append(cur)
            cur = ""
        elif depth >= 1:
            cur += ch
    return out


def found(expr, lvl, clk):
    """A bare clock and a level as factors of one product, at any depth of the expression."""
    for term in terms(expr):
        fs = factors(term)
        bare = [x for x in fs if re.fullmatch(r"\s*\(?\s*%s\s*\)?\s*" % CLOCK, x)]
        level = [x for x in fs if lvl.search(x) and not clk.search(x)]
        if len(fs) >= 2 and bare and level:
            return True
        for x in fs:
            for sub in inner(x):
                if clk.search(sub) and lvl.search(sub) and found(sub, lvl, clk):
                    return True
    return False


def scan(path):
    """The statements of one file in which a clock is multiplied by a level."""
    code = strip_comments(io.open(path, encoding="utf-8", errors="replace").read())
    clk = re.compile(r"\b%s\b" % CLOCK)
    hits = []
    for _, body in functions(code):
        stmts = re.split(r"[;{}]", body)
        alias = set()                            # this function's variables that hold a level and no clock
        for _ in range(2):
            for s in stmts:
                m = re.match(r"\s*(?:const\s+)?(?:float|vec[234])\s+(.*)$", s.strip(), re.S)
                if not m:
                    continue
                for part in re.split(r",(?![^()]*\))", m.group(1)):
                    mm = re.match(r"\s*(\w+)\s*=\s*(.+)$", part.strip(), re.S)
                    if not mm:
                        continue
                    rhs = mm.group(2)
                    held = re.search(r"\b%s\b" % LEVEL, rhs) or any(re.search(r"(?<![.\w])%s\b" % re.escape(a), rhs)
                                                                    for a in alias)
                    if held and not clk.search(rhs):
                        alias.add(mm.group(1))
        # (a name after a dot is a component -- attrB.z, tang.y --, not the variable of that name)
        lvl = re.compile(r"(?<![.\w])(?:%s%s)\b" % (LEVEL, "".join("|" + re.escape(a) for a in sorted(alias))))
        for s in stmts:
            if not clk.search(s) or not lvl.search(s):
                continue
            rhs = s.split("=", 1)[1] if "=" in s else s
            if found(rhs, lvl, clk):
                hits.append(" ".join(s.split()))
    return hits


def main():
    show_known = "--list" in sys.argv
    files = []
    for pat in PATTERNS:
        files += glob.glob(os.path.join(ROOT, pat))
    findings = known = 0
    for f in sorted(files):
        rel = os.path.relpath(f, ROOT).replace(os.sep, "/")
        for h in scan(f):
            why = next((w for (kf, piece), w in KNOWN.items() if kf == rel and piece in h), None)
            if why:
                known += 1
                if show_known:
                    print("known  %s\n       %s\n       (%s)" % (rel, h[:200], why))
            else:
                findings += 1
                print("%s\n    %s" % (rel, h[:220]))
    print("check_phase_products: %d files, %d finding(s), %d known" % (len(files), findings, known))
    return 1 if findings else 0


if __name__ == "__main__":
    sys.exit(main())
