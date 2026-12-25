# -*- coding: utf-8 -*-
r"""A value that moves while a scene runs, as a factor of a clock that only grows -- read with the modulation scan's own
analysis (Source/ShaderModScan.h, modscan::Scan::clockUses(); Kaleidoscope.exe --knobclock).

The product moves by the whole clock so far times every change of the value: more the longer the scene or the show has
run, so a bench of a minute sees little of it and an evening sees it all.  Found 04.12.2026 with CyberRibbonHighway
(the presets bind twistP to the swell; the shader multiplied it with the distance flown, and the whole bundle turned
with every change of the swell: eight times the motion where the swell moved, the change between the two within three
frames).  check_clock_music.py follows the same rule by regular expressions; this check asks the scanner the
modulation uses, which follows a value through variables, parameters, return values and globals, and it asks it for
three kinds of value:

  * every audio uniform a stage declares that is no clock itself (audioSwell, audioSpread, audioKick, ...),
  * every knob a preset binds to a formula that moves while the scene runs (anything but the rolled seeds),
  * a transition's progress (`interpolation`): the envelope of a fade times a clock -- an unwrapped hue, a swirl by
    the clock -- spun the frame through every fade the more, the longer the show had run (55 transitions turned their
    colours by audioChromaHue x the envelope; WormholeSpaceFold its swirl by the clock x the envelope).

The scanner errs towards "not free" (a light term whose ray marched from a moving eye counts as a clock's), so the
accepted findings are listed in Tools/knob_clock_baseline.tsv, one line per stage, value and statement; the check is
red only for a finding that is not there.  What to do with a real one: the music on an amplitude or a bounded push,
never on the pace of a clock (a twist on the stretch before the eye, z_rel, not on the distance flown); a period that
does not follow the music (the music shapes the thing instead); the key's hue through sin() or a cross-fade.

    python Tools/check_knob_clock.py                          # against the baseline; exit code 1 on a new finding
    python Tools/check_knob_clock.py --list                   # every finding
    python Tools/check_knob_clock.py --write-baseline         # accept the present findings (after reading them)

Needs Release/Kaleidoscope.exe (built); without it the check says so and passes.
"""
import glob
import io
import os
import re
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import audio_inputs                                         # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXE = os.path.join(ROOT, "Release", "Kaleidoscope.exe")
BASELINE = os.path.join(ROOT, "Tools", "knob_clock_baseline.tsv")
DIRS = ("Scene2D", "Scene3D", "FX", "Transitions", "Engine")
STAGES = (".frag", ".vert", ".comp", ".geom", ".tesc", ".tese")
# the clocks themselves: a clock times a clock is a clock.  And a section's age, which runs like one and starts over:
# the scenes take it as the weight of the fade from the look before (smoothstep( 0, 4 to 6 s )), which the scanner
# cannot tell from a factor (80 statements in 28 scenes, read on 25.12.2026; none is a clock times it).
CLOCKS = set(audio_inputs.names("CLOCK")) | {"audioSectionAge"}
# what a formula may hold and still stand still while the scene runs
STILL = {"seed1", "seed2", "seed3", "clamp", "sin", "cos", "abs", "min", "max", "mix", "pow", "sqrt", "floor", "fract",
         "smoothstep", "step", "exp", "log", "tanh", "sign", "mod", "pi"}
AUDIO = re.compile(r"uniform\s+float\s+(audio\w+)\s*;")


def moving_knobs():
    """Per shader base path (without extension), the knobs a preset binds to a formula that moves."""
    out = {}
    for p in sorted(glob.glob(os.path.join(ROOT, "Presets", "*.xml"))):
        text = io.open(p, encoding="utf-8", errors="replace").read()
        for m in re.finditer(r'<(\w+)\s+file="([^"]+)"[^>]*>(.*?)</\1>', text, re.S):
            rel = m.group(2).replace("\\\\", "\\").replace("\\", "/")
            base = os.path.splitext(os.path.normpath(os.path.join(ROOT, "Presets", rel)))[0]
            for e in re.finditer(r'<expr name="([^"]+)" formula="([^"]*)"', m.group(3)):
                if set(re.findall(r"[A-Za-z_][A-Za-z_0-9]*", e.group(2))) - STILL:
                    out.setdefault(base, set()).add(e.group(1))
    return out


def jobs():
    """(stage path, [names]) for every shader stage."""
    knobs = moving_knobs()
    out = []
    for d in DIRS:
        for ext in STAGES:
            for f in sorted(glob.glob(os.path.join(ROOT, d, "*" + ext))):
                src = io.open(f, encoding="utf-8", errors="replace").read()
                names = set(AUDIO.findall(src)) - CLOCKS
                names |= knobs.get(os.path.splitext(os.path.normpath(f))[0], set())
                if d == "Transitions" and re.search(r"\binterpolation\b", src):
                    names.add("interpolation")
                if names:
                    out.append((f, sorted(names)))
    return out


def scan():
    """The findings: (stage relative to the root, value, statement)."""
    todo = jobs()
    fd, path = tempfile.mkstemp(suffix=".tsv", prefix="knobclock_")
    with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as o:
        for f, names in todo:
            o.write("\t".join([f] + names) + "\n")
    env = dict(os.environ)
    qt = env.get("QT_ROOT_DIR") or env.get("QTDIR")
    if qt:
        env["PATH"] = os.path.join(qt, "bin") + os.pathsep + env.get("PATH", "")
    try:
        r = subprocess.run([EXE, "--knobclock", path], capture_output=True, text=True, encoding="utf-8",
                           errors="replace", env=env, cwd=os.path.dirname(EXE))
    finally:
        os.remove(path)
    if r.returncode != 0:
        raise SystemExit("check_knob_clock: Kaleidoscope.exe --knobclock failed (%d): %s" % (r.returncode, r.stderr[-400:]))
    found = []
    for line in r.stdout.splitlines():
        c = line.split("\t")
        if len(c) == 3:
            rel = os.path.relpath(c[0], ROOT).replace(os.sep, "/")
            found.append((rel, c[1], re.sub(r"\s+", " ", c[2]).strip()))
    return found, len(todo)


def key(f):
    return "%s\t%s\t%s" % (f[0], f[1], f[2][:220])


def main():
    if not os.path.exists(EXE):
        print("check_knob_clock: Release/Kaleidoscope.exe is not built -- skipped")
        return 0
    found, n = scan()
    if "--write-baseline" in sys.argv:
        io.open(BASELINE, "w", encoding="utf-8", newline="\n").write(
            "# Accepted findings of Tools/check_knob_clock.py: stage, value, statement (04.12.2026).  Screened: light\n"
            "# amplitudes on a term whose ray marched from a moving eye, hashes of a cell, bounded functions of the clock;\n"
            "# the real ones -- a music value or a moving knob as a factor of a growing clock -- were repaired first.\n"
            + "".join(sorted({key(f) + "\n" for f in found})))
        print("check_knob_clock: %d findings written to the baseline" % len(found))
        return 0
    known = set()
    if os.path.exists(BASELINE):
        known = {l.rstrip("\n") for l in io.open(BASELINE, encoding="utf-8") if l.strip() and not l.startswith("#")}
    new = [f for f in found if key(f) not in known]
    for f in (found if "--list" in sys.argv else new):
        print("%s  %s:  %s" % (f[0], f[1], f[2][:200]))
    print("check_knob_clock: %d stages, %d finding(s), %d known, %d new" % (n, len(found), len(found) - len(new),
                                                                          len(new)))
    return 1 if new else 0


if __name__ == "__main__":
    sys.exit(main())
