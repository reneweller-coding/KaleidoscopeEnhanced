# -*- coding: utf-8 -*-
r"""noise_wall_probe.py -- do the cells of the shaders' lattice noises agree at their walls on this GPU?

A value noise reads a hash at the corners of a cell: hash( i ), hash( i + vec3( 1, 0, 0 ) ) ...  The next cell reads
the same corner as hash( i ).  When the hash scales its argument in a sum (i * 0.318 + 0.71), the compiler may fold the
+ 1 into that sum; the last bit differs, the hash is chaotic, and the noise has a step at that wall -- a shard with
straight edges, and a jump when the pattern drifts (docs/engine-internals.md (82) and (101), 22.12.2026).

The tool collects every noise of the tree (float f( vec2 | vec3 ) whose helpers are hashes), once per distinct text,
and compares it on both sides of 230,400 cell walls each.

    python Tools/noise_wall_probe.py            the table
    python Tools/noise_wall_probe.py --files    with the files of each form that fails

Needs the built editor (PresetEditor/build/Release/PresetEditor.exe) and Qt's bin folder (QTDIR).
"""
import collections
import concurrent.futures as cf
import glob
import io
import os
import re
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ED = os.path.join(ROOT, "PresetEditor", "build", "Release", "PresetEditor.exe")
FUNC = re.compile(r"^(float|vec2|vec3|vec4|uint|uvec2|uvec3|int)\s+(\w+)\(([^)]*)\)\s*\{", re.M)
W, H = 640, 360


def functions(text):
    """name -> (result, parameters, whole text) of a shader's functions."""
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    text = re.sub(r"//[^\n]*", "", text)
    out = {}
    for m in FUNC.finditer(text):
        i, depth = m.end(), 1
        while depth and i < len(text):
            depth += {"{": 1, "}": -1}.get(text[i], 0)
            i += 1
        out.setdefault(m.group(2), (m.group(1), m.group(3).strip(), re.sub(r"\s+", " ", text[m.start():i])))
    return out


def noises():
    """(argument, name, source) -> files."""
    found = collections.defaultdict(list)
    for f in sorted(sum((glob.glob(os.path.join(ROOT, d, "*.*")) for d in ("Scene2D", "Scene3D", "Transition", "Overlay", "Combine")), [])):
        if os.path.splitext(f)[1] not in (".frag", ".vert", ".comp", ".glsl", ".tese"):
            continue
        F = functions(io.open(f, encoding="utf-8", errors="replace").read())
        for n, (res, par, src) in F.items():
            p = re.fullmatch(r"(?:in\s+|const\s+)?(vec[23])\s+\w+", par)
            if res != "float" or not p or "floor(" not in src or not re.search(r"\w*(hash|rnd|rand|dice)\w*\(", src, re.I):
                continue
            need, todo = [], [n]
            while todo:
                k = todo.pop()
                if k in need or k not in F:
                    continue
                need.append(k)
                todo += [c for c in re.findall(r"\b(\w+)\s*\(", F[k][2]) if c in F and c != k]
            if len(need) > 5:
                continue
            found[(p.group(1), n, "\n".join(F[k][2] for k in reversed(need)))].append(os.path.relpath(f, ROOT))
    return found


def probe(job):
    """Renders one form; returns the share of walls that step (percent) and the error if it does not compile."""
    k, arg, name, src = job
    three = arg == "vec3"
    fs = ("#version 430 core\nout vec4 fragColor;\nuniform float time;\nuniform vec2 resolution;\n" + src + """
void main()
{
    vec2  g = floor( gl_FragCoord.xy );
    float axis = floor( g.y / %s );
    vec3  c = vec3( g.x - 320.0, g.y - 180.0, mod( g.x * 7.0 + g.y * 3.0, 41.0 ) - 20.0 ), e = vec3( axis == 0.0, axis == 1.0, axis == 2.0 );
    vec3  in_ = fract( vec3( 0.37, 0.61, 0.83 ) * ( g.x + 3.0 * g.y ) + 0.1 ) * 0.8 + 0.1;
    vec3  p = c + mix( in_, vec3( 1.0 ), e );
    float a = %s, b = %s;
    fragColor = vec4( step( 0.02, abs( a - b ) ), 0.5 + 0.5 * a, 1.0, 1.0 );
}
""" % (("120.0" if three else "180.0",) + tuple("%s( ( p %s 0.0004 * e )%s )" % (name, s, "" if three else ".xy") for s in "-+")))
    frag, png = os.path.join(ROOT, "_probe_wall%d.frag" % k), os.path.join(tempfile.gettempdir(), "noise_wall%d.png" % k)
    qt = os.environ.get("QTDIR", r"C:\Qt\6.11.1\msvc2022_64")
    env = dict(os.environ, PATH=os.path.join(qt, "bin") + os.pathsep + os.environ["PATH"])
    try:
        io.open(frag, "w", encoding="utf-8", newline="\n").write(fs)
        r = subprocess.run([ED, "--render", os.path.basename(frag), "CombinePlain.frag", png, str(W), str(H), "--time", "1"],
                           cwd=os.path.join(ROOT, "Release"), capture_output=True, text=True, errors="replace", timeout=120, env=env)
        if not os.path.exists(png):
            return None, (r.stdout + r.stderr)[-200:].replace("\n", " ")
        im = np.asarray(Image.open(png).convert("RGB"))
        if im[..., 2].min() < 200:                               # not our picture: the shader did not run
            e = [l for l in (r.stdout + r.stderr).splitlines() if "error" in l.lower()]
            return None, (e or ["no picture"])[0][:120]
        return 100.0 * float((im[..., 0] > 127).mean()), ""
    finally:
        for p in (frag, png):
            if os.path.exists(p):
                os.remove(p)


def main():
    N = sorted(noises().items(), key=lambda kv: -len(kv[1]))
    print("%d forms in %d files" % (len(N), len({f for _, v in N for f in v})), flush=True)
    bad = 0
    with cf.ThreadPoolExecutor(4) as pool:
        for ((arg, name, src), files), (worst, err) in zip(N, pool.map(probe, [(i,) + k for i, (k, _) in enumerate(N)])):
            if worst is None:                                    # it leans on something else of its shader
                print("  ??  %-14s %3d files  does not stand alone: %s  %s" % (name, len(files), err, files[0]))
                continue
            worst = 0.0 if worst < 0.01 else worst               # a cell pattern whose nearest point lies two cells off
            bad += worst > 0.0
            print("%s %-14s %3d files  %7.3f %% of the walls step   %s" % ("FAIL" if worst else " ok ", name, len(files), worst, files[0]))
            if worst and "--files" in sys.argv:
                print("       " + " ".join(files))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
