# -*- coding: utf-8 -*-
"""drum_light.py -- in which scenes a drum only makes something brighter (Engine/drum_light.tsv).

The music plays every scene's own knobs and constants (Source/MusicPatch.h) and leaves out the drums a scene shows
itself.  Until 26.12.2026 a scene counted as showing the kick as soon as its source used audioKick -- and in three of four
of them the kick does nothing but light a glow up.  A light is no answer in the scene's form, so such a drum does not count
as shown any more, and the scene gets a place for it.

A scene is read statement by statement: from the uniform on, everything computed from it is followed.  If it ends only as a
factor or a summand of a colour, the drum is light.  If it gets into the argument of a function together with something
else (a distance, an angle, a place on the photo), into a vec2, an if or a loop, it changes a form.  In doubt it is a form,
and the scene stays as it was.

    python Tools/drum_light.py            # writes the table
    python Tools/drum_light.py --check    # CI: is it the one the shaders give?
    python Tools/drum_light.py NAME ..    # what it says about these scenes
"""
import glob
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "Engine", "drum_light.tsv")
DRUMS = (("kick", ("audioKick", "audioBeat", "audioDownbeat")), ("snare", ("audioSnare", "audioOnset")), ("hat", ("audioHat",)))
STAGES = (".vert", ".tesc", ".tese", ".geom")
# Functions through which a value goes on as what it is, if nothing else stands beside it ...
CARRY = {"clamp", "min", "max", "mix", "pow", "sqrt", "abs", "float", "vec3", "vec4", "smoothstep", "sq", ""}
# ... and those that only scale it, whatever stands beside it.
SCALE = {"clamp", "min", "max", "mix", "float", "vec3", "vec4", ""}
CONST = re.compile(r"^(audio\w+|[A-Z]\w*)$")          # another level of the music, a constant
WORD = re.compile(r"[A-Za-z_]\w*")
ASSIGN = re.compile(r"^(?:const\s+)?(?:(float|vec2|vec3|vec4|int|bool|mat2|mat3)\s+)?([A-Za-z_]\w*)((?:\.\w+|\[[^\]]*\])*)\s*(=|\+=|\*=|-=|/=)(?!=)(.*)$", re.S)
HEAD = re.compile(r"^(void|float|vec2|vec3|vec4|int|bool|mat2|mat3)\s+(\w+)\s*\((.*)\)$", re.S)


def statements(text):
    """(function's type, its name, statement) of a source without comments and declarations of uniforms."""
    text = re.sub(r"/\*.*?\*/|//[^\n]*", " ", text, flags=re.S)
    text = re.sub(r"^\s*(?:uniform|in|out|layout|#|precision)[^;\n]*(?:;|$)", "", text, flags=re.M)
    out, now, depth, at, par = [], ("", ""), 0, 0, 0
    for i, c in enumerate(text):
        par += (c == "(") - (c == ")")
        if c not in ";{}" or (c == ";" and par > 0):
            continue
        s = text[at:i].strip()
        at = i + 1
        if c == "{":
            h = HEAD.match(s) if depth == 0 else None
            if h:
                now = (h.group(1), h.group(2))
                out += [now + (a.strip() + " = 0",) for a in re.sub(r"\b(?:in|out|inout|const)\s+", "", h.group(3)).split(",") if " " in a.strip()]   # its parameters' types
            elif s:
                out.append(now + (s,))
            depth += 1
            continue
        for part in re.split(r"(?<=\))\s+(?=[A-Za-z_][\w.]*\s*(?:[-+*/]?=)(?!=))", s) if s else ():       # if ( .. ) x = ..
            out.append(now + (part,))
        depth -= c == "}"
    return out


def pieces(s):
    """The parts of a declaration 'float a = .., b = ..' and of 'x = ..'."""
    m = re.match(r"^((?:const\s+)?(?:float|vec2|vec3|vec4|int|bool)\s+)", s)
    if not m:
        return [s]
    out, d, at, body = [], 0, 0, s[m.end():]
    for i, c in enumerate(body):
        d += (c in "([") - (c in ")]")
        if c == "," and d == 0:
            out.append(m.group(1) + body[at:i].strip())
            at = i + 1
    return out + [m.group(1) + body[at:].strip()]


def shapes(ex, taint):
    """True if a tainted name stands in ex where it changes more than a strength: in a function with something else."""
    stack, at = [], 0
    tokens = [(m.group(0), m.start()) for m in re.finditer(r"[A-Za-z_]\w*|[()\[\]?]|\d[\w.]*", ex)]
    calls = []                                                     # (name, the words inside)
    prev = ""
    if "?" in ex:
        return True
    for t, _ in tokens:
        if t in "([":
            stack.append((prev if t == "(" and WORD.fullmatch(prev or "0") else "" if t == "(" else "[", []))
        elif t in ")]":
            if stack:
                calls.append(stack.pop())
        elif WORD.fullmatch(t):
            for c in stack:
                c[1].append(t)
        prev = t
    for name, words in calls:
        if name in taint or not any(w in taint for w in words) or name in SCALE:
            continue
        rest = [w for w in words if w not in taint and w not in CARRY and not CONST.match(w)]
        if name in CARRY and not rest:
            continue
        if name in ("vec2", "[") or rest or name not in CARRY:
            return True
    return False


def only_light(stat, unis):
    """'' where no uniform of the drum is used, 'light' or 'form'."""
    if not any(re.search(r"\b(%s)\b" % "|".join(unis), s) for _, _, s in stat):
        return ""
    types, taint = {}, set(unis)
    rows = [(ft, fn, p) for ft, fn, s in stat for p in pieces(s)]
    for _, _, s in rows:
        m = ASSIGN.match(s)
        if m and m.group(1):
            types.setdefault(m.group(2), set()).add(m.group(1))
    for _ in range(12):
        grew = False
        for ft, fn, s in rows:
            words = WORD.findall(s)
            if not any(w in taint for w in words):
                continue
            m = ASSIGN.match(s)
            if m:
                ty, name, part, op, ex = m.groups()
                if not any(w in taint for w in WORD.findall(ex)):
                    if any(w in taint for w in WORD.findall(part or "")):
                        return "form"
                    continue                                       # a brightness gets its next factor
                ty = {ty} if ty else types.get(name, {"?"})
                if shapes(ex, taint):
                    return "form"
                if ty & {"vec2", "int", "bool", "mat2", "mat3"} or name.startswith("gl_"):
                    return "form"
                if "float" in ty and name not in taint:
                    taint.add(name)
                    grew = True
                continue
            r = re.match(r"^return\b(.*)$", s, re.S)
            if r:
                if shapes(r.group(1), taint) or ft not in ("float", "vec3", "vec4"):
                    return "form"
                if ft == "float" and fn not in taint:
                    taint.add(fn)
                    grew = True
                continue
            if re.match(r"^finish\s*\(", s) and not shapes(s[s.index("(") + 1:s.rindex(")")] if ")" in s else s, taint):
                continue
            return "form"                                          # an if, a loop, a call
        if not grew:
            return "light"
    return "form"


def judge(path):
    """What each drum does in a scene: {drum: 'light' / 'form'}."""
    stat = []
    for p in [path] + [path[:-5] + e for e in STAGES]:
        if os.path.exists(p):
            stat += statements(io.open(p, encoding="utf-8", errors="replace").read())
    return {d: r for d, u in DRUMS for r in [only_light(stat, u)] if r}


def table():
    """The table's text, and how many scenes use each drum how."""
    rows, n = [], {}
    for folder in ("Scene2D", "Scene3D"):
        for p in sorted(glob.glob(os.path.join(ROOT, folder, "*.frag")), key=lambda q: os.path.basename(q)):
            r = judge(p)
            for d, w in r.items():
                n[d, w] = n.get((d, w), 0) + 1
            light = [d for d, _ in DRUMS if r.get(d) == "light"]
            if light:
                rows.append("%s/%s\t%s" % (folder, os.path.basename(p)[:-5], ",".join(light)))
    head = ("# The drums that only light a scene up (written by Tools/drum_light.py): the shader, the drums.  They do not count\n"
            "# as shown, so the music gives them a place in the scene itself (Source/MusicPatch.h, ownVoices()).\n")
    return head + "\n".join(rows) + "\n", n


def main():
    names = [a for a in sys.argv[1:] if not a.startswith("--")]
    if names:
        for a in names:
            for f in ("Scene2D", "Scene3D"):
                p = os.path.join(ROOT, f, a + ".frag")
                if os.path.exists(p):
                    print(f, a, judge(p))
        return 0
    text, n = table()
    if "--check" in sys.argv:
        was = io.open(OUT, encoding="utf-8").read() if os.path.exists(OUT) else ""
        a, b = set(was.splitlines()), set(text.splitlines())
        for l in sorted(a ^ b)[:20]:
            print("differs:", l)
        print("drum_light: %d scenes" % (text.count("\n") - 2), "-- as the table says" if a == b else "-- run Tools/drum_light.py")
        return 0 if a == b else 1
    io.open(OUT, "w", encoding="utf-8", newline="\n").write(text)
    for d, _ in DRUMS:
        print("%-6s light only in %4d scenes, in the form of %4d" % (d, n.get((d, "light"), 0), n.get((d, "form"), 0)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
