# -*- coding: utf-8 -*-
"""One small fragment shader per chain transform: Engine/ChainPass/<stage><branch>.frag.

The chain labs used to evaluate the whole chain in ONE shader that holds every
class of every stage (119 classes): the GPU reserved registers for the
heaviest branch on every pixel, a cold compile took seconds, and a variant
with fewer classes still stalled the picture for ~0.8 s on NVIDIA.

A chain is a composition of coordinate maps, and every stage needs only the
coordinate of its own pixel -- so it runs as passes (EffectShader's chain
runner): pass A writes A(uv) for every pixel into an RG32F texture, pass B
reads it and writes B(...), and so on; the lab's own shader then reads the
final coordinate (CHAIN_TEX).  Each pass shader here holds one class and only
the library functions it calls (a call graph over the built lab), so it
compiles in milliseconds, once.

Pass contract (uniforms set by the app):
  texIn      the previous coordinate (RG32F), read at this pixel
  firstPass  1: start from the screen (screenP() * 0.5 + 0.5) instead of texIn
  foldIn     how far beyond the photo the coordinate is taken over, bits 0 and 1 for texIn, bits 2 and 3 for texB
             (foldUV()): 0 mirrored into it, 1 as it is, 2 mirrored one photo beyond it on either side
  subV       the class's sub-variant 0..1 (mirrors, arms, lattice ...)
  resolution, sceneTime, audioAdvance, audioPhase, audioSwell, speedP
             the same values the lab receives (they drive gT, gRot, gCw ...)
Special passes: Id (identity, only the fold: carries a 'none' stage through a
fade), Mix (texIn and texB folded and mixed by mixF -- a stage fade or an order
fade), Fallback (the calm hexagonal lattice faded in by mixF where the chain
is too weak, as in runChain)."""
import io, os, re, sys

SG = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(SG, "..", "..")
OUT = os.path.join(ROOT, "Engine", "ChainPass")

STAGE_FN = {"A": ("stageAk", "orda"), "B": ("stageBk", "ordb"), "C": ("stageCk", "ordc"), "D": ("stageDk", "ordd")}

def strip_comments(s):
    s = re.sub(r"/\*.*?\*/", "", s, flags=re.S)
    return re.sub(r"//[^\n]*", "", s)

def top_level_items(src):
    """(kind, name, text) for every top-level item: 'func', 'decl', 'pp'."""
    items = []
    i, n = 0, len(src)
    while i < n:
        while i < n and src[i] in " \t\r\n":
            i += 1
        if i >= n:
            break
        if src[i] == "#":
            j = src.find("\n", i)
            j = n if j < 0 else j
            items.append(("pp", None, src[i:j]))
            i = j
            continue
        # up to the first ';' or '{' at this depth
        j = i
        while j < n and src[j] not in ";{":
            j += 1
        if j >= n:
            break
        if src[j] == ";":
            text = src[i:j + 1]
            names = re.findall(r"\b([A-Za-z_]\w*)\s*(?:\[[^\]]*\])?\s*(?=[,;=])", text)
            items.append(("decl", names, text))
            i = j + 1
            continue
        head = src[i:j]
        m = re.search(r"([A-Za-z_]\w*)\s*\([^()]*\)\s*$", head)
        depth, k = 0, j
        while k < n:
            if src[k] == "{":
                depth += 1
            elif src[k] == "}":
                depth -= 1
                if depth == 0:
                    break
            k += 1
        text = src[i:k + 1]
        if m:
            items.append(("func", m.group(1), text))
        else:                                   # struct or initialiser block
            k2 = src.find(";", k)
            text = src[i:k2 + 1]
            items.append(("decl", re.findall(r"\b([A-Za-z_]\w*)\b", text), text))
            k = k2
        i = k + 1
    return items

def idents(text):
    return set(re.findall(r"\b[A-Za-z_]\w*\b", text))

def branch_bodies(src, fn):
    """branch index -> statement body (without the 'if (k == N)') of a stage dispatch function."""
    i = src.index("vec2 %s(vec2 uv, int k, float v)" % fn)
    j = src.index("\n}\n", i)
    lines = src[i:j].split("\n")[2:]           # skip the header and '{'
    out, default, k = {}, None, 0
    while k < len(lines):
        l = lines[k]
        m = re.match(r"\s*if \(k == (\d+)\)\s*(.*)$", l)
        if m:
            idx, rest = int(m.group(1)), m.group(2)
            depth = l.count("{") - l.count("}")
            block = [rest]
            k += 1
            while depth > 0 and k < len(lines):
                depth += lines[k].count("{") - lines[k].count("}")
                block.append(lines[k])
                k += 1
            out[idx] = "\n".join(block)
            continue
        if re.match(r"\s*return ", l):
            default = l.strip()
        k += 1
    return out, default

class _DocFile:
    """Writes a generated shader with the Doxygen comments of Tools/doc_shaders.py (LF line ends)."""
    def __init__(self, path):
        self.path = path
    def write(self, text):
        sys.path.insert(0, os.path.join(ROOT, "Tools"))
        import doc_shaders
        import cgvr_glsl_names
        text = cgvr_glsl_names.layout_and_names(doc_shaders.annotate(text, self.path), self.path)
        io.open(self.path, "w", encoding="utf-8", newline="\n").write(text)


def lab_source(rel):
    """The chain lab Scene2D|FX/<name>.frag as gen.py assembles it, before Tools/cgvr_format.py lays it out.

    The text surgery here (IMG_SS_OLD, the fin_main patterns, "void main()", "int orda(int i) {") is written
    against that generated layout, so the labs are read from the generator and not from the formatted file."""
    import gen
    return gen.assemble(os.path.splitext(os.path.basename(rel))[0])[1]

# How a coordinate that leads beyond the photo is taken over from the pass before.
FOLD_UV = """// A coordinate as the next step takes it over: how 0 mirrored into the photo, 1 as it is, 2 mirrored one photo beyond it on
// either side.  The last keeps a map away from the far places where maps turn to grain, and yet no edge of the photo becomes a
// mirror; mirrored into the photo afterwards all three are the same place.
vec2 foldUV(vec2 c, int how) { return how == 1 ? c : (how == 2 ? 2.0 - abs(mod(c + 1.0, 6.0) - 3.0) : mirrorUV(c)); }
"""

# The chain read in the lab's last pass.  On a coarser grid (chainScale < 1)
# bilinear between the four nearest coordinates -- unless they straddle a seam
# (a fold edge, a Droste step), where mixing would invent coordinates: there
# the nearest one (a step of one coarse pixel along the seam).  On a doubled
# grid (chainScale 2: a class that sparkles is on screen) chain() is the pixel's
# centre and chainSub() its four sub-samples, which imgChain averages.
CHAIN_READ = r"""vec2 chain(vec2 p)
{
    vec2 fp = gl_FragCoord.xy - chainOff;
    if (chainScale <= 0.0 || (chainScale >= 0.999 && chainScale < 1.5)) return texelFetch(texChain, ivec2(fp), 0).xy;
    vec2 q = fp * chainScale - 0.5;
    ivec2 i0 = ivec2(floor(q)), mx = textureSize(texChain, 0) - 1;
    vec2 f = q - vec2(i0);
    vec2 a = texelFetch(texChain, clamp(i0, ivec2(0), mx), 0).xy;
    vec2 b = texelFetch(texChain, clamp(i0 + ivec2(1, 0), ivec2(0), mx), 0).xy;
    vec2 c = texelFetch(texChain, clamp(i0 + ivec2(0, 1), ivec2(0), mx), 0).xy;
    vec2 d = texelFetch(texChain, clamp(i0 + ivec2(1, 1), ivec2(0), mx), 0).xy;
    float gap = max(max(length(a - b), length(a - c)), max(length(b - d), length(c - d)));
    if (gap > 0.08) return f.y < 0.5 ? (f.x < 0.5 ? a : b) : (f.x < 0.5 ? c : d);
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
/// @brief Sub-sample i (0..3) of this pixel on the doubled grid (chainScale 2).
vec2 chainSub(int i)
{
    ivec2 b = ivec2(gl_FragCoord.xy - chainOff) * 2 + ivec2(i & 1, i >> 1);
    return texelFetch(texChain, clamp(b, ivec2(0), textureSize(texChain, 0) - 1), 0).xy;
}"""
# imgChain on the doubled grid: the photo at the four sub-samples, each with
# half the pixel's footprint (one mip level finer), averaged.
IMG_SS_OLD = "    vec3 col = imgLod(c0, lod);"
IMG_SS_NEW = """    vec3 col;
    if (chainScale > 1.5) {
        float ls = max(lod - 1.0, 0.0);
        col = 0.25 * (imgLod(chainSub(0), ls) + imgLod(chainSub(1), ls) + imgLod(chainSub(2), ls) + imgLod(chainSub(3), ls));
    } else {
        col = imgLod(c0, lod);
    }"""

def endless(text):
    """A lab's text (comments stripped) with the photo lookups of endless_lib.glsl, which know what lies beyond a photo's
    edge, in the place of the library's of the same names."""
    lib = top_level_items(strip_comments(io.open(os.path.join(SG, "endless_lib.glsl"), encoding="utf-8").read()))
    new = {it[1]: it[2] for it in lib if it[0] == "func"}
    old = {it[1]: it[2] for it in top_level_items(text) if it[0] == "func" and it[1] in new}
    assert "imgLod" in old and "photoTap" not in old
    # what the lookups share stands before the first of them
    head = [it[2] for it in lib if it[0] != "func" or it[1] not in ("imgLod", "imgB", "photoDepthLod", "imgDepthOff")]
    for name, was in old.items():
        assert text.count(was) == 1, name
        text = text.replace(was, "\n".join((head if name == "imgLod" else []) + [new[name]]))
    return text

def write_final(rel, name, bake=0, acts=None):
    """The lab's own last pass: its main as it is, the chain read from texChain.
    Only what main reaches is kept (the stage machinery is not), and the walk
    uniforms stay referenced: the app finds a lab's stages by their locations.
    acts: "worlds", the 2D lab's two worlds in one picture (act_lib.glsl replaces worldCol()), or "tube", the tunnel's
    sections (tube_lib.glsl replaces the functions of the tube and its wall by its own of the same names)."""
    lab = lab_source(rel)
    body = strip_comments(lab)
    body = re.sub(r"#ifdef SPEC_.*?#endif\n", "", body, flags=re.S)
    if acts:                                    # (FxChain bends the picture of a scene, which has nothing beyond its edge)
        body = endless(body)
    items = [it for it in top_level_items(body) if not (it[0] == "pp" and it[2].startswith("#version"))]
    if acts == "tube":
        lib = top_level_items(strip_comments(io.open(os.path.join(SG, "tube_lib.glsl"), encoding="utf-8").read()))
        # what the sections need from the shared library and the tunnel lab itself does not: the second photo, the noise
        have = {n for k, nm, _ in items if k != "pp" for n in ([nm] if k == "func" else nm)}
        more = []
        for it in top_level_items(endless(strip_comments(lab_source("Scene2D/ChainLab2D.frag")))):
            names = [it[1]] if it[0] == "func" else (list(it[1]) if it[0] == "decl" else [])
            if any(n in ("imgB", "texPhotoB0", "texPhotoB1", "photoBMix", "valueNoise2", "hash21", "hash22") and n not in have for n in names):
                more.append(it)
        own = {it[1] for it in lib if it[0] == "func"}
        at = next(i for i, it in enumerate(items) if it[0] == "func" and it[1] == "tubeR")
        gone = lambda it: it[0] == "func" and it[1] in own
        items = [it for it in items[:at] if not gone(it)] + more + lib + [it for it in items[at:] if not gone(it)]
    elif acts:
        act = strip_comments(io.open(os.path.join(SG, "act_lib.glsl"), encoding="utf-8").read())
        items = [it for it in items if not (it[0] == "func" and it[1] in ("worldCol", "imgChain", "chain"))] + top_level_items(act)
    fin_funcs = {}
    for kind, nm, text in items:
        if kind == "func":
            fin_funcs.setdefault(nm, []).append(text)
    mt = fin_funcs.pop("main")[0]
    if acts:
        pass                                    # act_lib.glsl's acChain() and tube_lib.glsl's chain() read the coordinates
    elif bake:
        # the chain baked over its input square [0,1]^2 (stored mirrored, sampled
        # with mirrored repeat): every use of it here mirrors anyway
        fin_funcs["chain"] = ["vec2 chain(vec2 p)\n{\n    return texture(texChain, p).xy;\n}"]
    else:
        fin_funcs["chain"] = [CHAIN_READ]
        if "imgChain" in fin_funcs:
            fin_funcs["imgChain"] = [t.replace(IMG_SS_OLD, IMG_SS_NEW) for t in fin_funcs["imgChain"]]
    i = mt.rstrip().rfind("finish(")
    assert i > 0, rel
    walks = [w for w in ("walkA", "walkB", "walkC", "walkD", "walkO", "walkPiece") if re.search(r"\b%s\b" % w, body.split("void main()")[0])]
    mt = mt[:i] + ("if (walkHost < -1.0) col += vec3(%s);   // keeps the walk uniforms\n    " % " + ".join(w + ".x" for w in walks)
                   + mt[i:])
    need = idents(mt) | (set() if acts else {"chain"})
    keep_f, frontier = set(), set(n for n in need if n in fin_funcs)
    while frontier:
        f = frontier.pop()
        if f in keep_f:
            continue
        keep_f.add(f)
        for t in fin_funcs[f]:
            frontier |= set(n for n in idents(t) if n in fin_funcs and n not in keep_f)
    used = set(need)
    for f in keep_f:
        for t in fin_funcs[f]:
            used |= idents(t)
    out = ["#version 330 core",
           "// GENERATED by Tools/scenegen/make_chainpass.py from %s -- the lab with its chain" % rel,
           "// run as passes by the app (EffectShader chain runner); the chain coordinate comes from texChain.",
           "uniform sampler2D texChain;", "uniform vec2 chainOff;"] + (["// @chainbake %d" % bake] if bake else
                                                                      ["uniform float chainScale;   // the chain's grid relative to the frame (0 = 1)"])
    if re.search(r"^// @depth\s*$", lab, re.M):     # the lab writes the photo's depth: the app reads it here
        out.insert(3, "// @depth")
    done_f = set()
    for kind, nm, text in items:
        if kind == "pp":
            if text.startswith("#define") and text.split()[1] in used:
                out.append(text)
        elif kind == "decl":
            if any(n in used for n in nm):
                out.append(text.strip())
        elif nm in keep_f and nm not in done_f and (nm != "chain" or acts == "tube"):
            done_f.add(nm)
            out.extend(t.strip() for t in fin_funcs[nm])
    out.append(mt.strip())
    if not acts:
        # chain() before the first function: imgChain calls it early in the file
        first_fn = next(i for i, o in enumerate(out) if i > 4 and o.rstrip().endswith("}"))
        out.insert(first_fn, fin_funcs["chain"][0])
    _DocFile(os.path.join(OUT, "Final_%s.frag" % name)).write("\n".join(out) + "\n")

def preprocess(text, defined, undefined):
    """Resolves #ifdef/#ifndef/#else/#endif on the names in `defined` / `undefined`;
    every other directive (and its block) is kept as it is."""
    out, stack = [], []        # stack entries: (kept_by_us, active)
    active = True
    for line in text.split("\n"):
        t = line.strip()
        m = re.match(r"#(ifdef|ifndef)\s+(\w+)", t)
        if m and (m.group(2) in defined or m.group(2) in undefined):
            on = (m.group(2) in defined) == (m.group(1) == "ifdef")
            stack.append(("ours", active, on))
            active = active and on
            continue
        if re.match(r"#if", t):
            stack.append(("theirs", active, True))
            if active:
                out.append(line)
            continue
        if t.startswith("#else") and stack and stack[-1][0] == "ours":
            kind, outer, on = stack[-1]
            stack[-1] = (kind, outer, not on)
            active = outer and not on
            continue
        if t.startswith("#endif") and stack:
            kind, outer, on = stack.pop()
            active = outer
            if kind == "ours":
                continue
        if active:
            out.append(line)
    return "\n".join(out)

def assemble(text, main_text, header, title, replace=None):
    """A shader from `text` (a lab, comments stripped): the declarations and the
    functions main_text reaches (call graph), then main_text."""
    items = [it for it in top_level_items(text) if not (it[0] == "pp" and it[2].startswith("#version"))]
    funcs = {}
    for kind, nm, t in items:
        if kind == "func":
            funcs.setdefault(nm, []).append(t)
    funcs.pop("main", None)
    for k, v in (replace or {}).items():
        funcs[k] = [v]
    need = idents(strip_comments(main_text))
    keep_f, frontier = set(), set(n for n in need if n in funcs)
    while frontier:
        f = frontier.pop()
        if f in keep_f:
            continue
        keep_f.add(f)
        for t in funcs[f]:
            frontier |= set(n for n in idents(t) if n in funcs and n not in keep_f)
    used = set(need)
    for f in keep_f:
        for t in funcs[f]:
            used |= idents(t)
    out = ["#version 330 core", "// GENERATED by Tools/scenegen/make_chainpass.py -- " + title] + header
    done = set()
    for kind, nm, t in items:
        if kind == "pp":
            if t.startswith("#define") and t.split()[1] in used:
                out.append(t)
        elif kind == "decl":
            proto = re.match(r"\s*\w+\s+(\w+)\s*\(", t)          # a prototype: kept with its function
            if proto:
                if proto.group(1) in keep_f:
                    out.append(t.strip())
            elif any(n in used for n in nm) and not t.strip().startswith("out "):
                out.append(t.strip())
        elif nm in keep_f and nm not in done:
            done.add(nm)
            out.extend(x.strip() for x in funcs[nm])
    out.append(main_text.strip())
    return "\n".join(out) + "\n"

def write_3d(base="ChainLab3D"):
    """The 3D lab in three parts (EffectShader's chain runner, "// @chain3d"):
    Geom_ChainLab3D -- the camera, the march, normal and AO into a G-buffer
    (its world classes as #if selections on SPEC_SP/CO/BO: the app builds one
    small variant per world through ShaderForge); Start3D -- one projection
    plane's chain input and time offset from the G-buffer; Final_ChainLab3D --
    colour (three chain coordinates), relief, light, rim and fog."""
    lab = lab_source("Scene2D/" + base + ".frag")
    slice_ = base == "ChainSlice3D"
    fieldF, normalF = ("fieldS", "normalS") if slice_ else ("fieldD", "normal3")
    body = endless(strip_comments(lab))
    mt = body[body.index("void main()"):]
    pre = mt[mt.index("{") + 1:mt.index("    vec3 ro;")]
    cam = mt[mt.index("    vec3 ro;"):mt.index("    float t = 0.05;")]
    march = mt[mt.index("    float t = 0.05;"):mt.index("    vec3 lc = ")]
    # Geometry: the world variant (SPEC_SP0 defined: fieldK_0/_1 with #if selections)
    geo_src = preprocess(body, {"SPEC_SP0"}, {"SPEC_A0", "SPEC_B0", "SPEC_C0", "SPEC_D0"})
    # One call site of the field for march, normal and AO (the driver's first-draw code generation
    # goes with the code size: seven inlined worlds -> one, 130-180 ms -> 45 ms cold).  The lab's
    # own march is checked, so a change there cannot slip past this rewrite.
    for piece in (() if slice_ else ("for (int i = 0; i < 100; ++i) {", "d = fieldD(ro + rd * t);",
                  "if (abs(d) < 0.0015 * t) { hit = true; fp = gP; fdr = gDR; break; }",
                  "t += d * 0.8;", "if (t > 30.0) break;")):
        assert piece in march, "3D geometry: the lab's march changed (" + piece + ")"
    one_site = r"""    int z0 = min(int(sceneTime), 0);       // a start the compiler cannot see: the loop stays a loop
    float t = 0.05; bool hit = false; vec3 fp = vec3(0.0);
    vec3 q = vec3(0.0), n = vec3(0.0), e = vec3(0.0);
    float ao = 0.0;
    int stage = 0;                         // 0 march, 1..4 normal taps (tetrahedron), 5..6 AO taps
    for (int i = z0; i < 107; ++i) {
        vec3 pos = ro + rd * t;
        if (stage > 4) pos = q + n * (0.06 * float(stage - 4));
        else if (stage > 0) {
            int k = stage - 1;
            e = 0.5773 * (2.0 * vec3(float(((k + 3) >> 1) & 1), float((k >> 1) & 1), float(k & 1)) - 1.0);
            pos = q + 0.0015 * e;
        }
        float d = fieldD(pos);
        if (stage == 0) {
            if (abs(d) < 0.0015 * t) { hit = true; fp = gP; q = pos; stage = 1; continue; }
            t += d * 0.8;
            if (t > 30.0 || i >= 99) break;
        } else if (stage <= 4) {
            n += e * d;
            if (stage == 4) n = normalize(n);
            ++stage;
        } else {
            float h = 0.06 * float(stage - 4);
            ao += (h - d) / h;
            if (stage == 6) break;
            ++stage;
        }
    }
"""
    if slice_:
        # The cut: planes 1..8 until one cuts matter (the last always shown), then the
        # normal and AO taps -- one call site.
        for piece in ("int nl = 1 + int(clamp(layerP, 0.0, 1.0) * 7.99);", "t = 1.0 + sDz * float(i);"):
            assert piece in march, "slice geometry: the lab's cut changed (" + piece + ")"
        one_site = r"""    int z0 = min(int(sceneTime), 0);
    int nl = 1 + int(clamp(layerP, 0.0, 1.0) * 7.99);
    float t = 1.0; bool hit = false; vec3 fp = vec3(0.0); float dHit = 0.0;
    vec3 q = vec3(0.0), n = vec3(0.0), e = vec3(0.0);
    float ao = 0.0;
    int stage = 0, layer = 0;              // stage 0 the planes, 1..4 normal taps, 5..6 AO taps
    for (int i = z0; i < 14; ++i) {
        vec3 pos = ro + rd * t;
        if (stage > 4) pos = q + n * (0.06 * float(stage - 4));
        else if (stage > 0) {
            int k = stage - 1;
            e = 0.5773 * (2.0 * vec3(float(((k + 3) >> 1) & 1), float((k >> 1) & 1), float(k & 1)) - 1.0);
            pos = q + 0.0015 * e;
        }
        float d = fieldS(pos);
        if (stage == 0) {
            if (d < 0.0 || layer >= nl - 1) { hit = true; fp = gP; q = pos; dHit = d; stage = 1; continue; }
            ++layer; t = 1.0 + sDz * float(layer);
        } else if (stage <= 4) {
            n += e * d;
            if (stage == 4) n = normalize(n + vec3(1e-7));
            ++stage;
        } else {
            float h = 0.06 * float(stage - 4);
            ao += (h - d + dHit) / h;              // relative to the cut point
            if (stage == 6) break;
            ++stage;
        }
    }
    ao = clamp(1.0 - 0.4 * ao, 0.2, 1.0) * sliceShade(dHit, sPx);
"""
        # the cut point's distance (iso lines) rides in the normal's length: 2 + d/(|d|+view), in (1, 3)
        geo_main = ("void main()\n{\n" + pre + cam + one_site +
                    "    gbPos = vec4(fp, t);\n    gbNrm = vec4(n * (2.0 + dHit / (abs(dHit) + sView)), ao);\n}\n")
    else:
      geo_main = ("void main()\n{\n" + pre + cam + one_site +
                "    if (!hit) { gbPos = vec4(0.0, 0.0, 0.0, -1.0); gbNrm = vec4(0.0, 0.0, 1.0, 1.0); return; }\n"
                "    gbPos = vec4(fp, t);\n    gbNrm = vec4(n, clamp(1.0 - 0.4 * ao, 0.2, 1.0));\n}\n")
    # A variant without a fade has no second world: fieldK_1 only where a stage fades.
    i0 = geo_src.index("float field3(vec3 p)")
    a = geo_src.index("    if (f <= 0.0) return d0;", i0)
    b = geo_src.index("    return mix(d0, d1, f);", a)
    b = geo_src.index("\n", b) + 1
    geo_src = (geo_src[:a] + "#if SPEC_SP0 == SPEC_SP1 && SPEC_CO0 == SPEC_CO1 && SPEC_BO0 == SPEC_BO1 && !defined(SPEC_VARIANT)\n    return d0;\n#else\n"
               + geo_src[a:b] + "#endif\n" + geo_src[b:])
    _DocFile(os.path.join(OUT, "Geom_" + base + ".frag")).write(assemble(
        geo_src, geo_main, ["layout(location = 0) out vec4 gbPos;   // folded hit point, distance (-1: no hit)",
                            "layout(location = 1) out vec4 gbNrm;   // normal, ambient occlusion",
                            "// world classes: SPEC_SP0/1, SPEC_CO0/1, SPEC_BO0/1 (branch numbers), set by the app"],
        "the 3D lab's geometry pass (G-buffer)"))
    # Start: one projection plane's chain input (uv) and time offset (depth along the normal, solid look)
    start_main = r"""void main()
{
    vec4 g = texelFetch(texGPos, ivec2(gl_FragCoord.xy), 0);
    vec3 fp = g.xyz;
    float sd = solidP >= 0.5 ? 1.0 : 0.0;
    vec2 uv = plane == 0 ? fp.yz : (plane == 1 ? fp.zx : fp.xy);
    float depth = plane == 0 ? fp.x : (plane == 1 ? fp.y : fp.z);
    fragColor = vec4(uv * 0.35 + 0.5, depth * sd, 0.0);
}
"""
    _DocFile(os.path.join(OUT, "Start3D.frag")).write(
        "#version 330 core\n// GENERATED by Tools/scenegen/make_chainpass.py -- the 3D lab: one plane's chain input\n"
        "out vec4 fragColor;\nuniform sampler2D texGPos;\nuniform int plane;\nuniform float solidP;\n" + start_main)
    # Final: colour, relief, light, rim, fog from the G-buffer and the three chain coordinates
    shade = mt[mt.index("    vec3 lc = "):mt.rindex("}")]
    i0 = shade.index("    if (hit) {")
    head, rest = shade[:i0], shade[i0:]
    fin_main = ("void main()\n{\n" + pre + cam +
        "    ivec2 ip = ivec2(gl_FragCoord.xy - chainOff);\n"
        "    vec4 gp = texelFetch(texGPos, ip, 0), gn = texelFetch(texGNrm, ip, 0);\n"
        "    float t = gp.w; bool hit = t >= 0.0;\n"
        "    vec3 fp = gp.xyz;\n" +
        ("    float gU = length(gn.xyz) - 2.0;                       // the cut point's distance, packed by the geometry pass\n"
         "    float dHit = gU * sView / max(1.0 - abs(gU), 1e-6);\n" if slice_ else "") + head +
        "    // colour and relief for every pixel: the derivatives must not sit in a pixel branch\n"
        "    vec3 q = ro + rd * max(t, 0.0);\n"
        "    vec3 n = normalize(gn.xyz + vec3(1e-6));\n"
        "    float lod = clamp(log2(max(t, 0.05) * gWorldK * 2.0) + 1.5 * (1.0 - clamp(detailP, 0.0, 1.0)), 0.0, 7.0);\n" +
        ("    vec3 nGeo = cutNormal(ip, n);                           // the photo lies in the cut, not on the body's side\n" if slice_ else
         "    vec3 nGeo = n;                                          // texture on the geometric normal, light on the bumped one\n") +
        "    float shade = gn.w;\n"
        "    vec3 nCalm = n;\n"
        "    float dust = hit ? calmDust(ip, rd, nCalm, shade) : 0.0;\n"
        "    lod = mix(lod, 12.0, dust);                             // dust has no picture, only the photo's mean colour\n"
        "    vec3 tex0 = colour3T(nGeo, lod, chainPal());\n"
        "    // relief: the colour chain's brightness as height; its slope on the surface from the\n"
        "    // screen-space derivatives (bump mapping without tangents, Mikkelsen 2010)\n"
        "    float hgt = luma(tex0);\n"
        "    vec3 dpx = dFdx(q), dpy = dFdy(q);\n"
        "    float dhx = dFdx(hgt), dhy = dFdy(hgt);\n"
        "    if (!chainPhotoOnly && reliefP > 0.3) {\n"
        "        vec3 r1 = cross(dpy, n), r2 = cross(n, dpx);\n"
        "        float det = dot(dpx, r1);\n"
        "        vec3 sg = (dhx * r1 + dhy * r2) / (abs(det) > 1e-14 ? det : 1e-14);\n"
        "        sg = sg / max(1.0, length(sg) * 0.1);                    // silhouettes: no spikes\n"
        "        n = normalize(n - sg * 0.05 * smoothstep(0.3, 1.0, reliefP));\n"
        "    }\n" + rest +
        "    // keeps the walk uniforms: the app finds the lab's stages by their locations\n"
        "    if (walkHost < -1.0) col += vec3(walkA.x + walkB.x + walkC.x + walkD.x + walkS.x + walkPiece.x + walkSpace.x + walkCore.x + walkBody.x);\n"
        "    finish(col);\n}\n")
    # inside the hit branch: the G-buffer replaces the march results
    _nline = "        vec3 n = normalS(q);\n" if slice_ else "        vec3 n = normal3(q);\n"
    assert ("        vec3 q = ro + rd * t;\n" + _nline) in fin_main, "3D final: the hit point lines changed"
    fin_main = fin_main.replace("        vec3 q = ro + rd * t;\n" + _nline, "")
    fin_main = re.sub(r"        float lod = clamp\(log2\(t \* (gWorldK \* )?2\.0\).*?\n", "", fin_main)
    fin_main = fin_main.replace("        vec3 nGeo = n;                                          // texture on the geometric normal, light on the bumped one\n", "")
    k0 = fin_main.index("        if (!chainPhotoOnly && reliefP > 0.3) {")
    k1 = fin_main.index("        vec3 tex = colour3(")
    fin_main = fin_main[:k0] + fin_main[k1:]
    fin_main = re.sub(r"        vec3 tex = colour3\(fp, nGeo, lod, [^;]*\);", "        float ao = shade;\n        n = nCalm;\n        vec3 tex = tex0;", fin_main)
    fin_main = re.sub(r"        float ao = 0\.0;\n        for \(int k = 1; k <= 2; \+\+k\) \{[^\n]*\n        ao = clamp\([^\n]*\n",
                      "", fin_main)
    assert "n = nCalm;" in fin_main, "3D final: the photo's line not found"
    assert fieldF not in fin_main and normalF not in fin_main and "colour3(" not in fin_main, "3D final: march code left"
    colour3t = r"""// How far the surface at this pixel is dust, finer than a pixel (far folds), 0..1: there every pixel hits another facet in
// every frame, and its light and its photo were noise.  A pixel of dust stands out from its neighbours in all four
// directions, one and three pixels away (at one distance alone a pair fits by chance, and that pixel sparkled on); an edge
// or a thin line runs on in one direction and stays sharp.  n and ao take a steady light with a little of the neighbours' mean, not normalised: the light
// of the mean normal is the mean of the lights.
float calmDust(ivec2 ip, vec3 rd, inout vec3 n, inout float ao)
{
    ivec2 m = textureSize(texGNrm, 0) - 1;
    vec4 s = vec4(n, ao);
    vec4 r = vec4(0.0);
    for (int k = 0; k < 8; ++k) {
        if (k == 4 && min(min(r.x, r.y), min(r.z, r.w)) < 0.12 && length(s.xyz) > 8.1) return 0.0;   // smooth all round
        ivec2 d = (k & 3) == 0 ? ivec2(1, 0) : (k & 3) == 1 ? ivec2(0, 1) : (k & 3) == 2 ? ivec2(1, 1) : ivec2(1, -1);
        d *= k < 4 ? 1 : 3;
        vec4 a = texelFetch(texGNrm, clamp(ip + d, ivec2(0), m), 0), b = texelFetch(texGNrm, clamp(ip - d, ivec2(0), m), 0);
        a = dot(a.xyz, a.xyz) < 0.25 ? vec4(n, ao) : vec4(normalize(a.xyz), a.w);      // (haze has no normal)
        b = dot(b.xyz, b.xyz) < 0.25 ? vec4(n, ao) : vec4(normalize(b.xyz), b.w);
        r[k & 3] = max(r[k & 3], length(a.xyz + b.xyz - 2.0 * n) + abs(a.w + b.w - 2.0 * ao));
        s += a + b;
    }
    s /= 17.0;
    float f = smoothstep(0.3, 0.7, min(min(r.x, r.y), min(r.z, r.w)));
    s = mix(vec4(n, ao), mix(vec4(-0.6 * rd, 0.6), s, 0.35), f);
    n = s.xyz;
    ao = s.w;
    return f;
}
// The light on a plane's pieces of the photo and their dark joints (stage P; pieceK: how far they have come).
float skinLight(sampler2D t, ivec2 ip, float lod)
{
    if (pieceK <= 0.0) return 1.0;
    vec2 i = texelFetch(t, ip, 0).xy;
    float s = max(0.022, 0.002 * exp2(lod));                    // softer where a pixel covers more of the surface
    float l = mix(i.y, 0.8, smoothstep(6.0, 9.0, lod));
    return mix(1.0, l * mix(1.0, mix(0.12, 1.0, smoothstep(0.0, s, i.x)), clamp(0.05 / s, 0.0, 1.0)), pieceK);
}
// The mip level that keeps a magnified spot calm, as acCalmLod() in the flat lab: where a surface shows a few texels over a
// wide area, an edge of the photo passing there swept it within a frame or two, a flash.  Where an edge would cross the
// picture in less than a third of a second, the photo is read as coarse as it moves in a quarter of a second.
float calmLod(int plane, vec2 c0, float slope, float lod)
{
    if (prevRate <= 0.0) return lod;
    ivec2 g = textureSize(texPrev3, 0) / ivec2(3, 1);
    vec2 m0 = mirrorUV(c0);
    ivec2 i0 = ivec2(floor((gl_FragCoord.xy - chainOff) / resolution * vec2(g) - 0.5));
    float d = 9.0;                        // the smallest step of the four around: a seam that passes is no motion
    for (int k = 0; k < 4; ++k)
        d = min(d, distance(m0, mirrorUV(texelFetch(texPrev3, clamp(i0 + ivec2(k & 1, k >> 1), ivec2(0), g - 1) + ivec2(plane * g.x, 0), 0).xy)));
    float v = max(d - 3.0 * slope, 0.0) * prevRate;     // photos per second (less what the coarse grid itself adds)
    float sweep = v / max(slope * resolution.y, 1e-6);  // picture heights per second
    return max(lod, mix(lod, min(log2(max(v * 256.0, 1.0)), 7.0), smoothstep(1.2, 3.5, sweep)));
}
// The mip level at which a plane's chain coordinate is calm: the photo is read as coarse as the coordinate runs from pixel
// to pixel (per axis the shorter of the two steps: a seam is no run).  With the level of the distance alone every pixel of
// a map that squeezes the photo hit another spot of it, and the surface was grain that changed with every frame.
float chainLod(sampler2D t, ivec2 ip, vec2 c0, float lod, int plane)
{
    ivec2 m = textureSize(t, 0) - 1;
    vec2 a = texelFetch(t, min(ip + ivec2(1, 0), m), 0).xy - c0, b = c0 - texelFetch(t, max(ip - ivec2(1, 0), ivec2(0)), 0).xy;
    vec2 d = texelFetch(t, min(ip + ivec2(0, 1), m), 0).xy - c0, e = c0 - texelFetch(t, max(ip - ivec2(0, 1), ivec2(0)), 0).xy;
    float s = max(min(dot(a, a), dot(b, b)), min(dot(d, d), dot(e, e)));
    lod = clamp(max(lod, 0.5 * log2(max(s, 1e-12)) + 10.0), 0.0, max(lod, 9.0));    // a photo is some 1024 texels
    return calmLod(plane, c0, sqrt(s), lod);
}
// What one plane shows: the photo at the end of its chain, lit as its pieces are.
vec3 planeCol(sampler2D t, sampler2D ti, ivec2 ip, float lod, float pal, int plane)
{
    vec2 c = texelFetch(t, ip, 0).xy;
    return chainPlaneC(c, chainLod(t, ip, c, lod, plane), pal) * skinLight(ti, ip, lod);
}
vec3 colour3T(vec3 n, float lod, float pal)
{
    // the three projection planes' chain coordinates, weighted by the normal (tiny weights skipped)
    vec3 w = max(pow(abs(n), vec3(4.0)) - 0.03, 0.0); w /= (w.x + w.y + w.z);
    ivec2 ip = ivec2(gl_FragCoord.xy - chainOff);
    vec3 c = vec3(0.0);
    gMirror = mirrorW.x;
    if (w.x > 0.0) c += planeCol(texChain0, texSkin0, ip, lod, pal, 0) * w.x;
    if (w.y > 0.0) c += planeCol(texChain1, texSkin1, ip, lod, pal, 1) * w.y;
    if (w.z > 0.0) c += planeCol(texChain2, texSkin2, ip, lod, pal, 2) * w.z;
    return c;
}"""
    cp = body[body.index("vec3 chainPlane(vec2 uv, float lod, float pal)"):]
    cp = cp[:cp.index("\n}\n") + 3]
    cpc = cp.replace("vec3 chainPlane(vec2 uv, float lod, float pal)", "vec3 chainPlaneC(vec2 c, float lod, float pal)").replace("    vec2 c = chain(uv);\n", "")
    fin_src = preprocess(body, set(), {"SPEC_SP0", "SPEC_A0", "SPEC_B0", "SPEC_C0", "SPEC_D0"})
    cut = r"""// The cut's own normal in the folded space, from the neighbours' points (per axis the nearer one: a fold's seam is no
// slope).  The body's normal lies in the cut as often as not, and a photo projected along it was drawn out into stripes.
vec3 cutNormal(ivec2 ip, vec3 n)
{
    ivec2 m = textureSize(texGPos, 0) - 1;
    vec3 c = texelFetch(texGPos, ip, 0).xyz;
    vec3 a = texelFetch(texGPos, min(ip + ivec2(1, 0), m), 0).xyz - c, b = c - texelFetch(texGPos, max(ip - ivec2(1, 0), ivec2(0)), 0).xyz;
    vec3 d = texelFetch(texGPos, min(ip + ivec2(0, 1), m), 0).xyz - c, e = c - texelFetch(texGPos, max(ip - ivec2(0, 1), ivec2(0)), 0).xyz;
    vec3 r = cross(dot(a, a) < dot(b, b) ? a : b, dot(d, d) < dot(e, e) ? d : e);
    float l = length(r);
    return l > 1e-14 ? r / l : n;
}
""" if slice_ else ""
    fin_main = cpc + "\n" + colour3t + "\n" + cut + fin_main
    _DocFile(os.path.join(OUT, "Final_" + base + ".frag")).write(assemble(
        fin_src, fin_main, ["// @chain3d", "out vec4 fragColor;", "uniform sampler2D texGPos, texGNrm;   // the geometry pass",
                            "uniform sampler2D texChain0, texChain1, texChain2;   // the colour chain per projection plane",
                            "uniform sampler2D texSkin0, texSkin1, texSkin2;   // per projection plane the pieces: joint distance, light",
                            "uniform float pieceK;   // how far the surface has broken into pieces, 0..1",
                            "uniform sampler2D texPrev3;   // the planes' chain coordinates one frame ago, side by side, on a quarter of the grid",
                            "uniform float prevRate;   // one over the frame's length in seconds, 0: no frame before",
                            "uniform vec2 chainOff;"],
        "the 3D lab's last pass: colour, relief, light and fog from the G-buffer"))

def main():
    lab = lab_source("Scene2D/ChainLab2D.frag")
    src2 = io.open(os.path.join(SG, "src", "ChainLab2D.glsl"), encoding="utf-8").read()
    body = strip_comments(lab)
    body = re.sub(r"#ifdef SPEC_.*?#endif\n", "", body, flags=re.S)   # the specialised copies are not needed
    items = [it for it in top_level_items(body) if not (it[0] == "pp" and it[2].startswith("#version"))]
    funcs = {}
    for kind, name, text in items:
        if kind == "func":
            funcs.setdefault(name, []).append(text)
    lab_main = funcs.pop("main")[0]              # the lab's own main is never part of a pass

    PRE = """    gT = (0.03 + 0.06 * clamp(speedP, 0.0, 1.0)) * sceneTime + 0.25 * audioAdvance;
    gSpread = clamp(audioSwell, 0.0, 1.0);
    gRot = 0.02 * sceneTime + 0.2 * audioPhase;
    gCw = vec2(0.5) + 0.15 * vec2(sin(0.017 * sceneTime), cos(0.013 * sceneTime));
    gCt = vec2(0.5) + vec2(0.22 * sin(0.023 * sceneTime + 0.3 * sin(0.011 * sceneTime)), 0.16 * cos(0.019 * sceneTime));
    if (useStart == 0 && tiltP > 0.0) {       // the time tilt (chainTiltZ): the same shift in every pass of this pixel
        vec2 sp0 = ((gl_FragCoord.xy / (passScale > 0.0 ? passScale : 1.0) + chainOff) / resolution - 0.5) * vec2(resolution.x / resolution.y, 1.0);
        float tz = chainTiltZ(bakeSize > 0.0 ? gl_FragCoord.xy / bakeSize * 2.0 - 1.0 : sp0);
        gT += tz; gRot += 0.5 * tz;
    }
"""
    # The pieces (stage P) keep one clock over the picture -- the time tilt would bend their edges -- and hand on, beside
    # the coordinate, the distance to the nearest joint, the light on the piece and which photo it shows.
    PRE_P = PRE[:PRE.index("    if (useStart == 0")]
    P_MAIN = """    vec2 fc = gl_FragCoord.xy / (passScale > 0.0 ? passScale : 1.0) + chainOff;   // the lab's own pixel position (screenP)
    vec2 at = (fc / resolution - 0.5) * vec2(resolution.x / resolution.y, 1.0);
    if (useStart == 1) at = (texelFetch(texStart, ivec2(gl_FragCoord.xy), 0).xy - 0.5) * 2.4;   // a 3D lab's body
    if (bakeSize > 0.0) at = (gl_FragCoord.xy / bakeSize - 0.5) * vec2(2.784, 2.4);   // the tunnel's wall, once round and RingLap further (tube_lib.glsl)
FOLD_AT    vec2 uv = cls(at, subV);
    fragColor = vec4(uv, 0.0, 1.0);
    pieceOut = vec4(gPcD, gPcS, gPcB, useStart == 1 ? texelFetch(texStart, ivec2(gl_FragCoord.xy), 0).w : 1.0);   // w: the light of a tunnel's wall
"""
    # The coordinate a pass takes over.  Near a pole a map leaps over whole photos from pixel to pixel; mirrored, such a
    # leap can look like a flat patch, and it blinked.  There the coordinate changes to and fro between two fixed points
    # from pixel to pixel: whatever follows, the photo is read there in its coarsest level, its mean colour (acWorld()).
    # The 3D labs' points on a surface and the baked grid keep the coordinate as it is.
    # Three classes divide the frame itself: beyond it there is nothing, so on the wall the frame is mirrored.
    FOLD_AT = """    if (bakeSize > 0.0 || useStart == 1) { vec2 h = vec2(0.5 * resolution.x / resolution.y, 0.5); at = h - abs(mod(at + h, 4.0 * h) - 2.0 * h); }
"""
    MOTIF = ("pcMotifTurn", "pcMotifHalf", "pcMotifDepth", "pcMotifStay")
    FRAMED = ("pcCorners", "pcMondrian", "pcGolden") + MOTIF
    CALM = """vec2 passInput(sampler2D t, int how)
{
    ivec2 i = ivec2(gl_FragCoord.xy), m = textureSize(t, 0) - 1;
    int o = passScale > 1.5 ? 2 : 1;           // a pixel of the picture, whatever the grid of the passes
    vec2 c = texelFetch(t, i, 0).xy;
    vec2 w = foldUV(c, how);
    if (useStart == 1 || bakeSize > 0.0) return w;
    vec2 a = texelFetch(t, min(i + ivec2(o, 0), m), 0).xy - c, b = c - texelFetch(t, max(i - ivec2(o, 0), ivec2(0)), 0).xy;
    vec2 d = texelFetch(t, min(i + ivec2(0, o), m), 0).xy - c, e = c - texelFetch(t, max(i - ivec2(0, o), ivec2(0)), 0).xy;
    float s = max(min(dot(a, a), dot(b, b)), min(dot(d, d), dot(e, e)));     // per axis the shorter step: a seam is no leap
    vec2 still = vec2(((i.x / o + i.y / o) & 1) == 0 ? 0.25 : 0.75, 0.5);
    return mix(w, still, smoothstep(0.3, 0.8, sqrt(s) * (passScale > 0.0 ? passScale : 1.0) / float(o)));
}
"""
    def shader(cls_body, extra_uniforms, main_body, title, br=None, PRE=PRE):
        var = "    chainSetVar(v, %d);\n" % br if br is not None else ""      # the class's variant (round 7's classes read it)
        cls = "vec2 cls(vec2 uv, float v)\n{\n%s    %s\n    return uv;\n}\n" % (var, strip_comments(cls_body).strip())
        main = "void main()\n{\n" + PRE + main_body + "}\n"
        need = idents(strip_comments(cls + main)) | {"mirrorUV", "screenP"}
        keep_f = set()
        frontier = set(n for n in need if n in funcs)
        while frontier:
            f = frontier.pop()
            if f in keep_f:
                continue
            keep_f.add(f)
            for t in funcs[f]:
                frontier |= set(n for n in idents(t) if n in funcs and n not in keep_f)
        used = set(need)
        for f in keep_f:
            for t in funcs[f]:
                used |= idents(t)
        out = ["#version 330 core", "// GENERATED by Tools/scenegen/make_chainpass.py from Scene2D/ChainLab2D.frag -- " + title,
               "out vec4 fragColor;", "uniform sampler2D texIn;", "uniform int firstPass;", "uniform int foldIn;", "uniform float subV;",
               "uniform vec2 chainOff;   // the target viewport's origin (gl_FragCoord of the lab = pass pixel + chainOff)",
               "uniform float bakeSize;  // > 0: the chain baked over [0,1]^2 (a lab that reads it at arbitrary points)",
               "uniform sampler2D texStart;  // useStart: the chain's input per pixel (xy) and its time offset (z)",
               "uniform int useStart;",
               "uniform float passScale;   // the pass grid relative to the frame (chainScale; 0 = 1)",
               extra_uniforms]
        for kind, name, text in items:
            if kind == "pp":
                if text.startswith("#define") and text.split()[1] in used:
                    out.append(text)
            elif kind == "decl":
                if any(n in used for n in name) and "sampler" not in text and not text.strip().startswith("out "):
                    out.append(text.strip())
            elif name in keep_f:
                out.append(text.strip())
        if "foldUV(" in main or "passInput(" in main:
            out.append(FOLD_UV)
        if "passInput(" in main:
            out.append(CALM)
        out.append(cls)
        out.append(main)
        return "\n".join(o for o in out if o) + "\n"

    os.makedirs(OUT, exist_ok=True)
    std_main = """    vec4 st = useStart == 1 ? texelFetch(texStart, ivec2(gl_FragCoord.xy), 0) : vec4(0.0);
    gT += 0.3 * st.z;                          // the solid look: the depth along the normal is the chain's time
    gRot += 0.15 * st.z;
    vec2 fc = gl_FragCoord.xy / (passScale > 0.0 ? passScale : 1.0) + chainOff;   // the lab's own pixel position (screenP)
    vec2 sp = (fc / resolution - 0.5) * vec2(resolution.x / resolution.y, 1.0);
    vec2 uv0 = useStart == 1 ? st.xy : (bakeSize > 0.0 ? gl_FragCoord.xy / bakeSize : sp * 0.5 + 0.5);
    vec2 uv = firstPass == 1 ? foldUV(uv0, foldIn & 3) : passInput(texIn, foldIn & 3);
    fragColor = vec4(cls(uv, subV), 0.0, 1.0);
"""
    written = 0
    names = {}
    sys.path.insert(0, SG)
    import chain_classes as cc
    for st, (fn, ordf) in STAGE_FN.items():
        bodies, default = branch_bodies(src2, fn)
        m = re.search(r"int %s\(int i\) \{(.*?)\}" % ordf, src2)
        order = [int(x) for x in re.findall(r"return (\d+);", m.group(1))]
        knob = "chain%sP" % st
        for pos, br in enumerate(order):
            title = "stage %s, branch %d: %s" % (st, br, cc.CLASSES[knob][pos] or "none")
            if br in bodies:
                b = bodies[br]
                if b.strip().startswith("{"):
                    b = b.strip()[1:]
                    b = b[:b.rstrip().rfind("}")]
                code = b
            else:
                code = default
            main_body = std_main
            if st == "D" and br not in (0, 1, 5):     # the warp breathes with the swell (stageDs)
                main_body = std_main.replace("fragColor = vec4(cls(uv, subV), 0.0, 1.0);",
                                             "fragColor = vec4(mix(uv, cls(uv, subV), 0.55 + 0.45 * clamp(audioSwell, 0.0, 1.0)), 0.0, 1.0);")
                assert main_body != std_main
            _DocFile(os.path.join(OUT, "%s%d.frag" % (st, br))).write(
                shader(code, "", main_body, title, br))
            written += 1
    for k, fn in enumerate(cc.PIECE_FN, 1):                 # stage P: the photo taken apart
        text = shader("return %s(uv, v);" % fn, "layout(location = 1) out vec4 pieceOut;   // joint distance, light, share of the other photo"
                      + ("\nuniform sampler2D texParts0;   // the parts of the photo in tex0\nuniform sampler2D texParts1;   // the parts of the photo in tex1" if fn in MOTIF else ""),
                      P_MAIN.replace("FOLD_AT", FOLD_AT if fn in FRAMED else ""), "stage P, branch %d: %s" % (k, cc.CLASSES["pieceP"][k]), PRE=PRE_P)
        assert text.count("\nout vec4 fragColor;") == 1
        _DocFile(os.path.join(OUT, "P%d.frag" % k)).write(text.replace("\nout vec4 fragColor;", "\nlayout(location = 0) out vec4 fragColor;"))
        written += 1
    # identity (a 'none' stage inside a fade), mix, fallback
    _DocFile(os.path.join(OUT, "Id.frag")).write(
        shader("return uv;", "", std_main, "identity"))
    _DocFile(os.path.join(OUT, "Mix.frag")).write(
        shader("return uv;", "uniform sampler2D texB;\nuniform float mixF;",
               """    fragColor = vec4(mix(passInput(texIn, foldIn & 3), passInput(texB, foldIn >> 2), mixF), 0.0, 1.0);
""", "mix of two coordinates (a stage or order fade)"))
    _DocFile(os.path.join(OUT, "Fallback.frag")).write(
        shader("return tHex(tRot(mirrorUV(uv), gCw, 0.5 * gRot), 2.5);", "uniform float mixF;",
               """    vec2 a = passInput(texIn, foldIn & 3);
    fragColor = vec4(mix(a, mirrorUV(cls(a, 0.0)), mixF), 0.0, 1.0);
""", "the calm lattice faded in where the chain is too weak"))
    # the photo whole again between two worlds (EffectShader's rest)
    _DocFile(os.path.join(OUT, "Rest.frag")).write(
        shader("return uv;", "uniform float mixF;",
               """    vec2 fc = gl_FragCoord.xy / (passScale > 0.0 ? passScale : 1.0) + chainOff;   // the lab's own pixel position (screenP)
    vec2 at = (fc / resolution - 0.5) * vec2(resolution.x / resolution.y, 1.0);
    vec2 whole = 0.5 + 0.9 * (rot2(0.02 * sin(0.05 * sceneTime)) * at) * vec2(resolution.y / resolution.x, 1.0)
                 + 0.02 * vec2(sin(0.041 * sceneTime), cos(0.053 * sceneTime));
    fragColor = vec4(mix(passInput(texIn, foldIn & 3), whole, mixF), 0.0, 1.0);
""", "a world's coordinate on its way to the whole photo and back"))
    _DocFile(os.path.join(OUT, "Tube.frag")).write(
        "#version 330 core\n// GENERATED by Tools/scenegen/make_chainpass.py from Tools/scenegen/flight_lib.glsl -- a tunnel's wall as the start of a chain\n"
        + io.open(os.path.join(SG, "flight_lib.glsl"), encoding="utf-8").read())
    # a real kaleidoscope: kaleido_lib.glsl with those of the exact mirrors it calls
    import gen
    mirrors = io.open(os.path.join(SG, "mirror_lib.glsl"), encoding="utf-8").read()
    kaleido = io.open(os.path.join(SG, "kaleido_lib.glsl"), encoding="utf-8").read().replace("//@mirrors\n", mirrors)
    _DocFile(os.path.join(OUT, "Kaleido.frag")).write(
        "#version 330 core\n// GENERATED by Tools/scenegen/make_chainpass.py from Tools/scenegen/kaleido_lib.glsl and mirror_lib.glsl -- a real kaleidoscope as a world of the lab\n"
        + gen.strip_unused(kaleido))
    for rel, name, bake in (("Scene2D/ChainLab2D.frag", "ChainLab2D", 0), ("FX/FxChain.frag", "FxChain", 0),
                            ("Scene2D/ChainLabTunnel.frag", "ChainLabTunnel", 2048)):
        write_final(rel, name, bake, acts={"ChainLab2D": "worlds", "ChainLabTunnel": "tube"}.get(name))
    write_3d()
    if os.path.exists(os.path.join(ROOT, "Scene2D", "ChainSlice3D.frag")):
        write_3d("ChainSlice3D")
    print("chain passes:", written, "+ Id, Mix, Fallback, Final_ChainLab2D, Final_FxChain ->", OUT)

if __name__ == "__main__":
    main()
