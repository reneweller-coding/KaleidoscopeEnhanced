# -*- coding: utf-8 -*-
"""The table of what a shader or a formula can read about the music (Source/AudioInputs.def), for the texts and checks.

The program makes its uniforms, slots, uploads and formula variables from that table, the preset editor its lists.
This tool makes the rest of it: the table in the authors' handbook (Tools/SHADER_AUTHORING.md, between two markers);
Tools/doc_shaders.py takes the comments of the shaders' uniforms from here, Tools/check_uniform_types.py the types,
and the checks that know fast from slow signals take them by their class (names()).

  python Tools/audio_inputs.py            # writes the handbook's table
  python Tools/audio_inputs.py --check    # writes nothing; exit code 1 if anything does not agree with the table
  python Tools/audio_inputs.py --list     # prints it

To add an input: a field in AudioFeatures, a row in Source/AudioInputs.def, then the first line above.

What --check finds:
  table      an id, a uniform or a variable twice, a class that does not exist, a sentence without its end
  handbook   the table there is not the one of the rows
  program    a HOST_INPUT nobody sets in EffectShader::applyAudioFeatures(), or with another type than its row says;
             a number of the table that is set there by hand as well
  shaders    a scene, overlay or transition that declares an audio... uniform without a row: nobody sets it, it
             stays 0 (until 25.12.2026 two views waited for a rotation under a name that never existed)
  generator  a compute stage that declares a HOST_INPUT which Scene3DShader::runGenerator() does not hand on (a hand
             list there left out the fade-out of the scene that is made of it)
  comments   a second description of an input in the tables of doc_shaders.py or glsl_doc_vars.py
"""
import argparse
import collections
import glob
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEF = os.path.join(ROOT, "Source", "AudioInputs.def")
HANDBOOK = os.path.join(ROOT, "Tools", "SHADER_AUTHORING.md")
BEGIN = "<!-- AUDIO INPUTS: written by Tools/audio_inputs.py from Source/AudioInputs.def, do not edit here -->"
END = "<!-- /AUDIO INPUTS -->"

# The macros' parameters by name, in the order of the rows.
FIELDS = {
    "AUDIO_INPUT": ("id", "uniform", "formula", "value", "speed", "range", "meaning"),
    "AUDIO_ARRAY": ("id", "uniform", "count", "value", "speed", "range", "meaning"),
    "AUDIO_VECTORS": ("id", "uniform", "count", "value", "speed", "range", "meaning"),
    "HOST_INPUT": ("id", "uniform", "type", "value", "speed", "range", "meaning"),
    "FORMULA_INPUT": ("id", "formula", "value", "speed", "range", "meaning"),
}
# The classes (audioinputs::SpeedE) in the order of the handbook: their heading and what a shader may do with them.
SPEEDS = collections.OrderedDict([
    ("CLOCK", ("Uhren", "laufen ohne Ende weiter und springen nie: fuer Winkel, Wege und jede Phase einer periodischen "
                        "Funktion; nie linear in eine Position (V7b)")),
    ("CYCLE", ("Umlaeufe", "laufen und fangen wieder von vorn an: nur in periodische Funktionen (V7e), "
                           "`audioSectionAge` nur als Blende vom Abschnitt davor")),
    ("SLOW", ("Langsam", "eine halbe bis einige Sekunden: was Formen folgen darf, der Bildrahmen nur `audioSwell` und "
                         "`audioBuildUp` (V7d)")),
    ("MEDIUM", ("Mittel", "eine fuenftel bis halbe Sekunde: Farbe, Licht, ein Ding im Bild, nie der Bildrahmen (V7d)")),
    ("FAST", ("Schnell", "folgen einem Schlag in einer zehntel Sekunde: nur Licht und Farbe (V7c, V7d)")),
    ("STEP", ("Stufen", "wechseln in einem Bild: nur hinter einer Blende (V7c)")),
    ("FIXED", ("Vom Programm", "kein Signal: Texturen, Zustaende der Maschine, einmal gewuerfelte Zahlen")),
])
# The GLSL types one glUniform call of the engine can set.
CALLS = {"glUniform1f": {"float"}, "glUniform1fv": {"float"}, "glUniform2f": {"vec2"}, "glUniform3f": {"vec3"},
         "glUniform4f": {"vec4"}, "glUniformMatrix4fv": {"mat4"},
         "glUniform1i": {"int", "sampler2D", "sampler2DShadow", "sampler2DArray", "sampler3D"}}
SCENE_DIRS = ("Scene2D", "Scene3D", "FX", "Transitions")
STAGES = (".frag", ".vert", ".comp", ".tesc", ".tese", ".geom")
DECL = re.compile(r"^\s*uniform\s+(?:(?:lowp|mediump|highp)\s+)?(\w+)\s+(\w+)\s*(\[[^\]]*\])?\s*;", re.M)

Row = collections.namedtuple("Row", "kind id uniform type count formula value speed range meaning")


def read(*path):
    """A text of the project with plain line ends."""
    return io.open(os.path.join(ROOT, *path), encoding="utf-8", errors="replace").read()


def arguments(s, i):
    """The arguments of a macro call whose opening parenthesis stands at i, as written."""
    out, cur, depth, quoted = [], "", 0, False
    for c in s[i:]:
        if quoted:
            cur += c
            quoted = c != '"'
            continue
        if c == '"':
            quoted = True
        elif c == "(":
            depth += 1
            if depth == 1:
                continue
        elif c == ")":
            depth -= 1
            if depth == 0:
                return [" ".join(a.split()) for a in out + [cur]]
        elif c == "," and depth == 1:
            out.append(cur)
            cur = ""
            continue
        cur += c
    raise ValueError("a row of AudioInputs.def does not end")


_rows = None


def rows():
    """The rows of the table in their order (Row; count: a number; type: of one element)."""
    global _rows
    if _rows is not None:
        return _rows
    sizes = dict(re.findall(r"static const int +(\w+) = (\d+);", read("Source", "AudioFeatures.h")))
    src = read("Source", "AudioInputs.def")
    out = []
    for m in re.finditer(r"^(\w+)\( ", src, re.M):
        if m.group(1) not in FIELDS:
            continue
        a = [x[1:-1] if x.startswith('"') else x for x in arguments(src, m.end(1))]
        if len(a) != len(FIELDS[m.group(1)]):
            raise ValueError("%s( %s: %d arguments" % (m.group(1), a[0], len(a)))
        r = dict(uniform="", type="vec4" if m.group(1) == "AUDIO_VECTORS" else "float", count="1", formula="")
        r.update(zip(FIELDS[m.group(1)], a))
        r["count"] = int(sizes.get(r["count"].split("::")[-1], r["count"]))
        out.append(Row(kind=m.group(1), **r))
    _rows = out
    return out


def uniforms():
    """{uniform: its row}"""
    return {r.uniform: r for r in rows() if r.uniform}


def meanings():
    """{uniform: the sentence that describes it}: the comments of the shaders."""
    return {r.uniform: r.meaning for r in rows() if r.uniform}


def names(*speeds, formula=False):
    """The uniforms (or with formula the variables of the formulas) of these classes, in the table's order."""
    return [r.formula if formula else r.uniform for r in rows()
            if r.speed in speeds and (r.formula if formula else r.uniform)]


def declared(path_dirs=SCENE_DIRS):
    """(file relative to the root, GLSL type, name, "[...]" or "") of every uniform the shaders declare."""
    for d in path_dirs:
        for path in sorted(glob.glob(os.path.join(ROOT, d, "*.*"))):
            if path.endswith(STAGES):
                rel = os.path.relpath(path, ROOT).replace("\\", "/")
                for gtype, name, arr in DECL.findall(io.open(path, encoding="utf-8", errors="replace").read()):
                    yield rel, gtype, name, arr


# ---------------------------------------------------------------------------------------------------------------
#  The handbook
# ---------------------------------------------------------------------------------------------------------------

def handbook_table():
    """The table as the handbook shows it: one per class, the numbers first."""
    out = [BEGIN, ""]
    for speed, (title, use) in SPEEDS.items():
        rs = [r for r in rows() if r.speed == speed]
        rs.sort(key=lambda r: (not r.uniform, r.kind == "HOST_INPUT"))
        out += ["**%s** -- %s:" % (title, use), "", "| Uniform | in Formeln | Werte | Bedeutung |", "|---|---|---|---|"]
        for r in rs:
            decl = "`%s`" % (r.uniform + ("[%d]" % r.count if r.count > 1 else "")) if r.uniform else "--"
            if r.type != "float":
                decl += " (%s)" % r.type
            text = r.meaning.replace(", %s" % r.range, "", 1) if ".." in r.range else r.meaning
            out.append("| %s | %s | %s | %s |" % (decl, "`%s`" % r.formula if r.formula else "--", r.range,
                                                  text.replace("|", "\\|")))
        out.append("")
    return "\n".join(out + [END])


def handbook(write):
    """Writes the handbook's table, or only says whether it is the present one."""
    s = io.open(HANDBOOK, encoding="utf-8", newline="").read()
    i, j = s.find(BEGIN), s.find(END)
    if i < 0 or j < i:
        raise SystemExit("%s: the two markers of the table are gone" % os.path.relpath(HANDBOOK, ROOT))
    new = s[:i] + handbook_table().replace("\n", "\r\n" if "\r\n" in s else "\n") + s[j + len(END):]
    if new != s and write:
        io.open(HANDBOOK, "w", encoding="utf-8", newline="").write(new)
    return new == s


# ---------------------------------------------------------------------------------------------------------------
#  The check
# ---------------------------------------------------------------------------------------------------------------

def check():
    """What does not agree with the table, as (kind, text)."""
    bad = []
    rs = rows()
    for field in ("id", "uniform", "formula"):
        for v, n in collections.Counter(getattr(r, field) for r in rs).items():
            if v and n > 1:
                bad.append(("table", "%s \"%s\" stands in %d rows" % (field, v, n)))
    for r in rs:
        if r.speed not in SPEEDS:
            bad.append(("table", "%s: no class \"%s\"" % (r.id, r.speed)))
        if not r.meaning.endswith("."):
            bad.append(("table", "%s: the meaning is no sentence" % r.id))
    if not handbook(write=False):
        bad.append(("handbook", "its table is not the one of Source/AudioInputs.def: run python Tools/audio_inputs.py"))

    # the program: what applyAudioFeatures() sets by hand
    src = read("Source", "EffectShader.cpp")
    body = src[src.index("void EffectShader::applyAudioFeatures("):]
    body = body[:body.index("\n}\n")]
    by_id = {r.id: r for r in rs}
    sent = collections.defaultdict(set)
    for call, aid in re.findall(r"(glUniform\w+)\(\s*locs\[(?:audioinputs::)?AL_(\w+)\]", body):
        sent[aid] |= CALLS.get(call, set())
    for aid in re.findall(r"putAudio\( locs, kept, (?:audioinputs::)?AL_(\w+),", body):
        sent[aid].add("float")
    for r in rs:
        if r.kind == "HOST_INPUT" and r.type not in sent.get(r.id, ()):
            bad.append(("program", "%s (%s): applyAudioFeatures() %s" % (
                r.uniform, r.type, "sends %s" % "/".join(sorted(sent[r.id])) if sent.get(r.id) else "does not set it")))
    for aid in sent:
        if aid in by_id and by_id[aid].kind != "HOST_INPUT":
            bad.append(("program", "%s: set by hand beside the table" % by_id[aid].uniform))

    # the shaders, and the compute stages, which get their uniforms from another place
    known = uniforms()
    gen = read("Source", "Scene3DShader.cpp")
    gen = gen[gen.index("void Scene3DShader::runGenerator("):]
    handed = {by_id[i].uniform for i in re.findall(r"\blocs\[(?:audioinputs::)?AL_(\w+)\]", gen[:gen.index("\n}\n")])}
    for path, _, name, _ in declared():
        if name.startswith("audio") and name not in known:
            bad.append(("shaders", "%s: nobody sets %s" % (path, name)))
        elif path.endswith(".comp") and name in known and known[name].kind == "HOST_INPUT" and name not in handed:
            bad.append(("generator", "%s: runGenerator() does not hand on %s" % (path, name)))

    import doc_shaders
    import glsl_doc_vars
    for name in known:
        for table, where in ((doc_shaders.OWN_VARS, "doc_shaders.py"), (glsl_doc_vars.VAR_DOCS, "glsl_doc_vars.py")):
            if name in table:
                bad.append(("comments", "%s describes %s a second time" % (where, name)))
    return bad


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true", help="write nothing; exit code 1 if anything does not agree")
    ap.add_argument("--list", action="store_true", help="print the table")
    a = ap.parse_args()
    rs = rows()
    count = "%d inputs of the shaders, %d variables of the formulas" % (
        sum(bool(r.uniform) for r in rs), sum(bool(r.formula) for r in rs))
    if a.list:
        for r in rs:
            print("%-6s %-22s %-12s %-12s %s" % (r.speed, r.uniform or "--", r.formula or "--", r.range, r.meaning))
        print(count)
    elif a.check:
        bad = check()
        for kind, text in bad:
            print("%-9s %s" % (kind, text))
        print("audio inputs: %s; %d finding(s)" % (count, len(bad)))
        return 1 if bad else 0
    else:
        print("the handbook's table %s (%s)" % ("was up to date" if handbook(write=True) else "written", count))
    return 0


if __name__ == "__main__":
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    sys.exit(main())
