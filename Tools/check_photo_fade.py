# -*- coding: utf-8 -*-
r"""A scene reads the photo through both slots: a function that samples tex0 must sample tex1 as well.

The photos change by a cross-fade (RenderPipeline::updateImageState()): tex0 is the photo on screen, tex1 the one
coming, `interpolation` runs from 1 to 0, and at its end the two slots are swapped in one frame -- tex0 is the new
photo, interpolation 1 again.  What reads the mix ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) *
texture( tex1, uv ) ) never notices the swap.  What reads tex0 alone shows the old photo to the cross-fade's last
frame and the new one from the next: ClothDrape's fabric did, and the picture changed in one frame in the middle of a
scene fade (the Ambient show measured by Tools/fade_screen.py, 02.12.2026; on the review bench a scene's 25 s seldom
hold a photo's change, so Tools/jump_screen.py had not met it).

This flags, in the scenes (Scene2D/*.frag, Scene3D's stages), every function that samples tex0 -- texture(),
textureLod(), texelFetch(), textureGrad() with tex0 as the sampler -- and names tex1 nowhere.  A function that only
asks for tex0's size is none.  What is fine for another reason stands in KNOWN with that reason.

It also flags a function that samples tex1 and names neither `interpolation` nor a weight `w1` handed in: such a
function takes the two slots for two pictures of its own (SchwarzschildWormholeTunnel's two universes,
LenticularFlip's two prints, 03.12.2026), and at the swap each of them is another photo.  A scene's second picture is
the second photo: texPhotoB0 and texPhotoB1, mixed by photoBMix.

    python Tools/check_photo_fade.py             # exit code 1 on a finding
    python Tools/check_photo_fade.py --list      # also print what KNOWN excuses
"""
import glob
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAMPLE = re.compile(r"\b(?:texture|textureLod|texelFetch|textureGrad|textureOffset|textureLodOffset)\s*\(\s*tex0\b")
SAMPLE1 = re.compile(r"\b(?:texture|textureLod|texelFetch|textureGrad|textureOffset|textureLodOffset)\s*\(\s*tex1\b")
# (file, function): why reading tex0 alone shows no swap
KNOWN = {
}


def functions(src):
    """The source's top-level function bodies without comments: (name, line of the opening brace, body)."""
    src = re.sub(r"/\*.*?\*/", lambda m: "\n" * m.group(0).count("\n"), src, flags=re.S)
    src = re.sub(r"//[^\n]*", "", src)
    out, depth, start, i = [], 0, -1, 0
    while i < len(src):
        ch = src[i]
        if ch == "{":
            if depth == 0:
                start = i
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0 and start >= 0:
                head = src[max(0, start - 300):start]
                m = re.search(r"(\w+)\s*\([^()]*\)\s*$", head)
                if m:
                    out.append((m.group(1), src.count("\n", 0, start) + 1, src[start:i + 1]))
                start = -1
        i += 1
    return out


def findings(path):
    """The file's functions that sample tex0 and never name tex1, or tex1 without its weight: (function, line, why)."""
    src = io.open(path, encoding="utf-8", errors="replace").read()
    if not re.search(r"\buniform\s+sampler2D\s+tex1\b", src):
        # a scene that declares one slot only shows the old photo to the cross-fade's last frame and the new one from
        # the next -- until 03.12.2026 this was passed as "another matter", and eight scenes read tex0 alone
        # (EventHorizon's sky changed in one frame on the catalogue bench)
        return [(name, line, "samples tex0, and the scene does not declare tex1: the photo changes in one frame")
                for name, line, body in functions(src) if SAMPLE.search(body)]
    out = [(name, line, "samples tex0 and not tex1: the photo's cross-fade ends in a jump there")
           for name, line, body in functions(src) if SAMPLE.search(body) and not re.search(r"\btex1\b", body)]
    # ... and a function that samples the slots without their weight takes them for two pictures of its own: at the
    # swap each becomes another photo (SchwarzschildWormholeTunnel's two universes, LenticularFlip's two prints,
    # 03.12.2026).  The second photo is texPhotoB0/texPhotoB1 with photoBMix.
    out += [(name, line, "samples tex1 without `interpolation`: the slots are one photo's cross-fade, not two photos")
            for name, line, body in functions(src)
            if SAMPLE1.search(body) and not re.search(r"\binterpolation\b|\bw1\b", body)]  # (w1: the weight handed in)
    return out


def main():
    show = "--list" in sys.argv
    files = []
    for pat in ("Scene2D/*.frag", "Scene3D/*.frag", "Scene3D/*.vert", "Scene3D/*.tese", "Scene3D/*.geom"):
        files += sorted(glob.glob(os.path.join(ROOT, pat)))
    bad = excused = 0
    for path in files:
        for name, line, why in findings(path):
            key = (os.path.basename(path), name)
            if key in KNOWN:
                excused += 1
                if show:
                    print("known  %s:%d  %s() -- %s" % (os.path.relpath(path, ROOT), line, name, KNOWN[key]))
                continue
            bad += 1
            print("%s:%d  %s() %s" % (os.path.relpath(path, ROOT), line, name, why))
    print("check_photo_fade: %d files, %d finding(s), %d known" % (len(files), bad, excused))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
