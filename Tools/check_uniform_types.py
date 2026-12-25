#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Find uniforms whose XML type does not match their GLSL type.

    python Tools/check_uniform_types.py [config.xml ...]      (default: Komplett.xml)

Why this matters, and why it is not visible without help: Uniform.cpp uploads
<int> and <bool> with glUniform1i and <float> with glUniform1f. Point one at a
GLSL uniform of the other kind and the driver rejects the call with
GL_INVALID_OPERATION -- but RenderPipeline::checkGLErrors() is a no-op unless
KALEIDO_GL_DEBUG is set, so nothing is printed, and the uniform silently keeps
its default of 0.

That is not log noise, it is a visual defect. TunnelPlain declared
<float name="sides"> against `uniform int sides`, so its kaleidoscope fold
count sat at 0 forever; TunnelReverse declared <bool name="rotate"> against
`uniform float rotate`, so its rotation never switched on. Both raised one GL
error per frame (236 and 245 over a five second probe) that no normal run
would ever show.

The same holds for the uniforms the ENGINE sets (Source/AudioInputs.def: audioBass, audioStereoL, texDepth0 ...): each
is uploaded with one glUniform call, and a shader that declares it with another type gets nothing.  Five scenes
declared audioStereoL/R as float while the engine sends a vec3 (low, mid, high) -- their stereo reaction stood at 0,
two GL errors a frame (found 16.10.2026 by the snapshot run's error lines).  Every shader file is checked against
the type the table gives each of those names; that the engine's calls are of that type is checked by
Tools/audio_inputs.py --check.

Exit code is 1 if any mismatch is found, so this can gate a build.
"""
import os
import re
import sys
import glob

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import audio_inputs                                         # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# How Uniform.cpp actually uploads each declared kind.
UPLOAD = {"float": "f", "int": "i", "bool": "i"}
# What the GLSL side must therefore be.
GLSL_KIND = {"float": "f", "int": "i", "bool": "i", "uint": "i"}

DECL = re.compile(r"<(float|int|bool)\s+name=\"([^\"]+)\"", re.I)
SHADER = re.compile(
    r"<(TextureShader|CombineShader|TransitionShader)\s+file=\"([^\"]+)\"(.*?)</\1>",
    re.S | re.I)
UNIFORM = re.compile(r"^\s*uniform\s+(float|int|uint|bool)\s+([A-Za-z_][A-Za-z0-9_]*)\s*;",
                     re.M)


def frag_path(raw):
    """Resolve a config file= path. Entries carry ..\\Dir\\X.frag, and some are
    written with DOUBLED backslashes -- a trap that has silently broken lookups
    in this repo before, so normalise before resolving."""
    p = raw.replace("\\\\", "\\").replace("\\", "/")
    p = re.sub(r"^\.\./", "", p)
    return os.path.join(ROOT, p)


DECL_ANY = re.compile(r"^\s*uniform\s+(?:(?:lowp|mediump|highp)\s+)?(\w+)\s+(\w+)\s*(\[[^\]]*\])?\s*;", re.M)


def engine_checks():
    """Every shader file's declarations of the engine's uniforms against the types it sends; returns the mismatches."""
    want = {r.uniform: r.type + ("[]" if r.count > 1 else "") for r in audio_inputs.uniforms().values()}
    bad = []
    files = []
    for d in ("Scene2D", "Scene3D", "FX", "Transitions", "Engine"):
        for ext in ("frag", "vert", "geom", "comp", "tesc", "tese"):
            files += glob.glob(os.path.join(ROOT, d, "**", "*." + ext), recursive=True)
    for path in files:
        src = open(path, encoding="utf-8", errors="replace").read()
        for gtype, name, arr in DECL_ANY.findall(src):
            kind = gtype + ("[]" if arr else "")
            if name in want and kind != want[name] and (kind, want[name]) != ("bool", "int"):
                bad.append((os.path.relpath(path, ROOT), name, want[name], kind))
    return len(files), len(want), bad


def main():
    nfiles, nnames, ebad = engine_checks()
    print("engine uniforms: %d names, %d shader file(s)" % (nnames, nfiles))
    for f, n, e, g in sorted(ebad):
        print("  %-48s %-18s engine %-14s shader %s" % (f, n, e, g))
    if ebad:
        print("%d engine uniform(s) declared with a type the engine does not send: they stay 0." % len(ebad))
    cfgs = sys.argv[1:] or [os.path.join(ROOT, "Presets", "Komplett.xml")]
    seen, bad, missing = {}, [], []

    for cfg in cfgs:
        if not os.path.isfile(cfg):
            print("no such config: %s" % cfg)
            return 2
        # Well-formedness first. This checker is regex-based, so without this
        # it will happily bless a config that no XML parser accepts -- which is
        # exactly how a mismatched closing tag (<int ...></float>) slipped
        # through once: the regexes matched, the app's and verify.ps1's XML
        # parsers failed, and every probe silently fell back to a synthetic
        # geom="points" tag.
        try:
            import xml.dom.minidom
            xml.dom.minidom.parse(cfg)
        except Exception as e:
            print("MALFORMED XML: %s -> %s" % (cfg, e))
            return 1
        text = open(cfg, encoding="utf-8", errors="replace").read()
        for _tag, rawfile, body in SHADER.findall(text):
            path = frag_path(rawfile)
            if not os.path.isfile(path):
                missing.append(rawfile)
                continue
            src = seen.get(path)
            if src is None:
                src = seen[path] = open(path, encoding="utf-8", errors="replace").read()
            gl = {n: t for t, n in UNIFORM.findall(src)}
            for xtype, name in DECL.findall(body):
                gtype = gl.get(name)
                if gtype is None:
                    continue          # declared in XML, absent from GLSL: harmless
                if GLSL_KIND[gtype.lower()] != UPLOAD[xtype.lower()]:
                    bad.append((os.path.basename(path), name, xtype.lower(), gtype.lower()))

    print("checked %d shader file(s) from %d config(s)" % (len(seen), len(cfgs)))
    if missing:
        print("  (%d config entries pointed at a missing .frag)" % len(missing))
    if not bad:
        print("no uniform type mismatches")
        return 1 if ebad else 0

    print("")
    print("%-40s %-22s %-10s %s" % ("shader", "uniform", "XML says", "GLSL says"))
    print("-" * 88)
    for f, n, x, g in sorted(set(bad)):
        print("%-40s %-22s %-10s %s" % (f, n, x, g))
    print("")
    print("%d mismatch(es): the upload is rejected and the uniform stays 0."
          % len(set(bad)))
    return 1


if __name__ == "__main__":
    sys.exit(main())
