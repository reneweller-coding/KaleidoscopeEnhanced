# -*- coding: utf-8 -*-
"""Does every generated shader still say what its generator source says?

A fix made in Scene2D/<Name>.frag alone is lost the next time Tools/scenegen/gen.py builds <Name> -- and gen.py runs
whenever the shared library or a source changes.  On 03.12.2026, 740 of 1530 generated shaders differed from what
gen.py would write today; almost all of it was layout and comments, but 25 sources lacked a fix their shader had got
on its own (the phrase clock's fallback in 17, FlatTorusUnfold's glass walls, WhipPanSmear's periodic pulse, ...).

This compares the logic only: comments, whitespace and line breaks, uniform declarations, and what one side alone
defines -- a helper function (by its signature: overloads count apart) or a top-level variable the other does
without -- are left out.  A helper whose body changed is compared; one whose parameters changed shows in its calls.
Names are compared as they are spelled, after the generator's own renaming: since the evening of 03.12.2026 gen.py
leaves out what a scene never calls and every scene was built again, so the tree is the generator's output (until
then slotBirth and slot_birth counted as one name -- which hid a source that declared phiC and used phi_c,
FordCirclesCascade: it did not compile when it was built).  Nothing is written.

Usage:
    python Tools/check_scenegen_drift.py              every source; exit code 1 if any differs
    python Tools/check_scenegen_drift.py Name ...     these
    python Tools/check_scenegen_drift.py --show Name  the differing lines of one
"""
import collections
import difflib
import io
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
sys.path.insert(0, os.path.join(ROOT, "Tools", "scenegen"))


def strip_comments(s):
    """The text without // and /* */ comments, a statement that follows another on its line on a line of its own
    (vec2 gPos[4]; vec2 gDir[4]; -- the formatter splits them, the generator does not)."""
    s = re.sub(r"/\*.*?\*/", " ", s, flags=re.S)
    s = re.sub(r"//[^\n]*", " ", s)
    return re.sub(r";[ \t]+(?=\S)", ";\n", s)


FUNC = re.compile(r"^[A-Za-z_][\w]*\s+([A-Za-z_]\w*)\s*\(([^;{]*)\)\s*\{", re.M)
CALL = re.compile(r"\b([A-Za-z_]\w*)\s*\(")
# a declaration, not a prototype: the name is followed by = ; [ or , (vec4 gVa = vec4( 0.5 ); vec2 a, b;)
GLOBAL = re.compile(r"^(?:const\s+)?(?:float|int|bool|uint|[biu]?vec[234]|mat[234])\s+([A-Za-z_]\w*)\s*[=;\[,][^{\n]*;",
                    re.M)


def signature(name, params):
    """A function's name and its parameters' types: overloads count apart."""
    types = []
    for prm in params.split(","):
        w = [x for x in re.split(r"\s+", prm.strip()) if x and x not in ("in", "out", "inout", "const")]
        types.append(w[0] if w else "")
    return "%s(%s)" % (name, ",".join(types))


def functions(s):
    """{signature: (start, end)} of the top-level function definitions in comment-free text."""
    out = {}
    for m in FUNC.finditer(s):
        i = s.index("{", m.start())
        depth, j = 0, i
        while j < len(s):
            if s[j] == "{":
                depth += 1
            elif s[j] == "}":
                depth -= 1
                if depth == 0:
                    break
            j += 1
        out.setdefault(signature(m.group(1), m.group(2)), (m.start(), j + 1))
    return out


def globals_(s):
    """The names of the top-level variables in comment-free text (outside every function)."""
    body = s
    for a, b in sorted(functions(s).values(), reverse=True):
        body = body[:a] + body[b:]
    return {m.group(1) for m in GLOBAL.finditer(body)}


def logic(s, drop, drop_vars):
    """The text as a list of statements: no comments, no uniforms, no functions in @p drop (signatures), no top-level
    variables in @p drop_vars, names folded."""
    s = strip_comments(s)
    fns = functions(s)
    for a, b in sorted((fns[n] for n in drop if n in fns), reverse=True):
        s = s[:a] + s[b:]
    # and what nothing calls, to the end: a helper called only by an uncalled helper goes with it
    while True:
        fns = functions(s)
        gone = uncalled(s)
        if not gone:
            break
        for a, b in sorted((fns[n] for n in gone), reverse=True):
            s = s[:a] + s[b:]
    s = "\n".join(l for l in s.split("\n") if not re.match(r"\s*uniform\s", l))
    if drop_vars:
        s = GLOBAL.sub(lambda m: "" if m.group(1) in drop_vars else m.group(0), s)
    s = re.sub(r"\s+", "", s)
    # one statement per line, for a readable diff
    return [x for x in re.split(r"(?<=[;{}])", s) if x]


def uncalled(s):
    """The function signatures in comment-free @p s whose name is never called there (main aside): a library helper
    the scene does not use says nothing about the scene (PenroseParquet carries an older imgChain it never calls)."""
    fns = functions(s)
    calls = collections.Counter(m.group(1) for m in CALL.finditer(s))   # a definition counts as one
    defs = collections.Counter(sig.split("(", 1)[0] for sig in fns)
    return {sig for sig in fns
            if sig.split("(", 1)[0] != "main" and calls[sig.split("(", 1)[0]] <= defs[sig.split("(", 1)[0]]}


def alone(s, other):
    """What @p s alone defines: (function signatures, top-level variable names) that @p other does not define."""
    a, b = strip_comments(s), strip_comments(other)
    return set(functions(a)) - set(functions(b)), globals_(a) - globals_(b)


def compare(name):
    """None if the logic agrees, else the differing statements (generated '-', tree '+')."""
    import gen
    folder, text = gen.assemble(name)
    path = os.path.join(ROOT, folder, name + ".frag")
    # the generator's renaming without its layout (gen.build lays out with clang-format; the comparison ignores
    # layout, and the formatter was two thirds of the time)
    made = gen._cgvr.rename_text(text, path)
    if not os.path.exists(path):
        return ["missing: " + path]
    have = io.open(path, encoding="utf-8").read()
    a = logic(made, *alone(made, have))
    b = logic(have, *alone(have, made))
    if a == b:
        return None
    return [l for l in difflib.unified_diff(a, b, "generated", "in the tree", n=0, lineterm="")
            if not l.startswith(("@@", "---", "+++"))]


def main():
    args = sys.argv[1:]
    show = "--show" in args
    args = [x for x in args if x != "--show"]
    src = os.path.join(ROOT, "Tools", "scenegen", "src")
    names = args or sorted(f[:-5] for f in os.listdir(src) if f.endswith(".glsl"))
    os.chdir(ROOT)
    bad = []
    for n in names:
        d = compare(n)
        if d:
            bad.append(n)
            if show or len(names) <= 5:
                print("== %s" % n)
                print("\n".join(d[:60]))
    print("%d sources, %d whose shader says something else%s" % (len(names), len(bad),
                                                                 (": " + " ".join(bad)) if bad else ""))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
