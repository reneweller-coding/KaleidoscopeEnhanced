# -*- coding: utf-8 -*-
r"""check_pass_uniforms.py -- both chain runners set every uniform the shared pass shaders declare.

The pass shaders of Engine/ChainPass are compiled once and shared by every chain lab (s_passProgs in
Source/EffectShader.cpp), and a GL program keeps its uniforms from one draw to the next.  The flat labs' runner
(EffectShader::runChainPasses) never set `useStart`; the 3D labs' runner (runChain3D) sets it to 1 for the first pass
of a chain.  A flat lab whose first stage used a pass a 3D lab had started a chain with then read that lab's stale
start texture instead of the screen: an empty, flickering picture (ChainLabTunnel after ChainLab3D, the jump
screening of the labs, 02.12.2026, docs/engine-internals.md (82)).

This check reads the source: every uniform a pass shader declares has a location in passProg(), and each of the two
pass lambdas uploads every one of them.  (The start pass of the 3D labs, Start3D.frag, has its own three uniforms
and its own code; they are left out.  So have the three of the tunnel's wall, Tube.frag: the flat labs' runner alone
draws it, and must set them; the same holds for those of Kaleido.frag, the real kaleidoscope, which reads the photos
itself.  A helper a runner calls with the pass, bindParts( p, ... ), counts as its own code.)  A pass that no line of
the runners' source names yet is drawn by nobody and waits: the check begins with the runner that draws it.

    python Tools/check_pass_uniforms.py       # exit code 1 if a runner leaves one out
"""
import glob
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OWN = {"texGPos", "plane", "solidP"}     # Start3D.frag's own, set where it is drawn
FLAT_ONLY = {"flightW", "tubeW", "hallW",   # Tube.frag's own: no other runner draws that pass
             "glassW", "glassK", "glassP", "tex0", "tex1", "texPhotoB0", "texPhotoB1", "interpolation", "photoBMix"}   # Kaleido.frag's
HELPERS = ("bindParts",)                 # functions that set uniforms of the pass they are given


def main():
    declared = set()
    named = {}                               # the passes with a name of their own, not a class's (passFile() makes those)
    for path in glob.glob(os.path.join(ROOT, "Engine", "ChainPass", "*.frag")):
        base = os.path.basename(path)
        if base.startswith("Final_") or base.startswith("Geom_"):
            continue    # a lab's own last pass and geometry: one program per lab, set by that lab every frame
        into = declared if re.match(r"[A-Z]\d+\.frag$", base) else named.setdefault(base, set())
        src = io.open(path, encoding="utf-8", errors="replace").read()
        for m in re.finditer(r"^uniform\s+\w+\s+([^;]+);", src, re.M):
            for name in m.group(1).split(","):
                into.add(name.strip())
    declared -= OWN
    cpp = io.open(os.path.join(ROOT, "Source", "EffectShader.cpp"), encoding="utf-8", errors="replace").read()
    member = dict((u, mm) for mm, u in re.findall(r'p\.(\w+)\s*=\s*glGetUniformLocation\(\s*p\.prog,\s*"(\w+)"\s*\)', cpp))
    for base in sorted(named):
        if base in cpp:
            declared |= named[base] - OWN
        else:
            print("%s: no runner draws it yet" % base)
    bad = 0
    for u in sorted(declared - set(member)):
        print("PASS   uniform %s of the pass shaders has no location in passProg()" % u)
        bad += 1
    for fn in ("runChainPasses", "runChain3D"):
        a = cpp.index("void EffectShader::%s(" % fn)
        a += re.search(r"auto\s+pass = \[&\]", cpp[a:]).start()     # the formatter lines the names up
        b = cpp.index("glDrawArrays", a)
        body = cpp[a:b]
        for h in HELPERS:
            if re.search(r"\b%s\(\s*p\b" % h, body):
                k = cpp.index("void %s(" % h)
                body += re.sub(r"if \( (p\.\w+) < 0 \)", r"\1 >= 0", cpp[k:cpp.index("\n}", k)])
        for u in sorted((declared - (FLAT_ONLY if fn == "runChain3D" else set())) & set(member)):
            if not re.search(r"\bp\.%s\b\s*>=\s*0" % re.escape(member[u]), body):
                print("PASS   %s() does not set %s (p.%s): a shared program keeps what the other runner left" % (
                    fn, u, member[u]))
                bad += 1
    print("pass uniforms: %d declared, %d left out" % (len(declared), bad))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
