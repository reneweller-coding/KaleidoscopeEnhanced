# -*- coding: utf-8 -*-
r"""next_hash_probe.py -- is f( k + 1.0 ) on this GPU the value f( k ) has one step later?

The measurement behind Tools/check_next_step.py (docs/engine-internals.md (82), 02.12.2026).  For each hash form the
catalogue cross-fades with, a probe shader is rendered twice with the editor -- the "next" value at step offset 0,
the "current" value at offset 1 (a uniform, so the compiler cannot see that the two are meant to agree) -- and the
pixels that differ are counted.  Each form once with `k + 1.0` and once with `float( int( k ) + 1 )`.

    python Tools/next_hash_probe.py

On the reference machine (NVIDIA): the plain forms agree; where the step is scaled inside a sum
(K * 1.7 + seed) 29 % of the handovers differ with `k + 1.0` and none through the integer.
Needs the built editor (PresetEditor/build/Release/PresetEditor.exe) and Qt's bin folder on the PATH (QTDIR).
"""
import io
import os
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ED = os.path.join(ROOT, "PresetEditor", "build", "Release", "PresetEditor.exe")
SIN = "float h( float n ) { return fract( sin( n * 127.1 ) * 43758.5453 ); }"
HOUSE = ("float h( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 );"
         " return fract( ( p3.x + p3.y ) * p3.z ); }")
DOT = "float h( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }"
# name: (helpers, the value at step K; K is replaced by the step's expression)
FORMS = [
    ("hash( K )", SIN, "h( K )"),
    ("hash( vec2( K, id ) ), sin-dot", DOT, "h( vec2( K, cid ) )"),
    ("hash21( vec2( K, id ) ), house", HOUSE, "h( vec2( K, cid ) )"),
    ("hash( id * 17.0 + K )", SIN, "h( cid * 17.0 + K )"),
    ("hash( n * 12.9898 + c ) inside", "float h( float n ) { return fract( sin( n * 12.9898 + 78.233 ) * 43758.5453 ); }",
     "h( K )"),
    ("hash( id * 7.3 + K * 1.7 )", SIN, "h( cid * 7.3 + K * 1.7 )"),
    ("hash21( vec2( K * 1.7 + seed, c ) ), the labs' walk", HOUSE, "h( vec2( K * 1.7 + cid, 2.1 ) )"),
]


def render(frag, png, off, pick, env):
    """One editor frame of the probe; the picture as an integer array."""
    if os.path.exists(png):
        os.remove(png)
    r = subprocess.run([ED, "--render", os.path.basename(frag), "CombinePlain.frag", png, "640", "360", "--time", "1",
                        "--param", "offP=%g" % off, "--param", "pickP=%g" % pick],
                       cwd=os.path.join(ROOT, "Release"), capture_output=True, text=True, timeout=180, env=env)
    if not os.path.exists(png):
        print((r.stdout + r.stderr)[-800:])
        raise SystemExit(1)
    return np.asarray(Image.open(png).convert("RGB")).astype(np.int32)


def main():
    qt = os.environ.get("QTDIR", r"C:\Qt\6.11.1\msvc2022_64")
    env = dict(os.environ, PATH=os.path.join(qt, "bin") + os.pathsep + os.environ["PATH"])
    frag = os.path.join(ROOT, "_probe_nexthash.frag")   # the editor finds a bare name in the root
    png = os.path.join(tempfile.gettempdir(), "next_hash_probe.png")
    bad = 0
    try:
        for name, helpers, expr in FORMS:
            res = []
            for nxt in ("( k + 1.0 )", "float( int( k ) + 1 )"):
                src = ("#version 330 core\nout vec4 fragColor;\nuniform vec2 resolution;\nuniform float offP;\n"
                       "uniform float pickP;\n" + helpers + """
void main()
{
    vec2  g = floor( gl_FragCoord.xy );
    float cid = g.x * 0.37 + 3.0;
    float k = floor( g.y / 3.0 ) + 2.0 + offP;
    float a = %s;
    float b = %s;
    float v = pickP > 0.5 ? a : b;
    fragColor = vec4( v, fract( v * 16.0 ), 0.25, 1.0 );
}
""" % (expr.replace("K", "k"), expr.replace("K", nxt)))
                io.open(frag, "w", encoding="utf-8", newline="\n").write(src)
                n = render(frag, png, 0.0, 0.0, env)      # the next value
                c = render(frag, png, 1.0, 1.0, env)      # the current value one step later
                res.append(100.0 * float((np.abs(n - c).max(axis=-1) > 1).mean()))
            bad += res[1] > 0.0
            print("%-52s k + 1.0: %6.2f %%   through an integer: %6.2f %%" % (name, res[0], res[1]))
    finally:
        for p in (frag, png):
            if os.path.exists(p):
                os.remove(p)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
