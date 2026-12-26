# -*- coding: utf-8 -*-
"""Write 3D chain scenes (raymarched fields built from composed space folds).

Behind its scenes (25.12.2026): five of them were edited in src/ since; a run takes those edits back.
"""
import io, os
SP = os.path.dirname(os.path.abspath(__file__))
SPECS = [
 ("Chain3DKifsTetra", "a Sierpinski-tetrahedron fractal: tetrahedral mirror folds, a turning axis and a doubling scale, repeated three times, the photo laid over the whole structure (17.10.2026: four rounds and a texture per block were restless)",
  ["p = fScale(p, 0.45, vec3(0.0));", "p = fRepeat(p, vec3(1.3));", "vec3 p0 = p;",
   "for (int i = 0; i < 3; ++i) { p = fTetra(p); p = fRot(p, vec3(1.0, 1.0, 0.0), gRot); p = fScale(p, 2.0, vec3(1.0)); }",
   "gP = p0 * 1.2;", "return sdBox3(p, vec3(1.1 + 0.3 * gSpread)) / gDR;"]),
 ("Chain3DMandelbox", "a Mandelbox: box folds and sphere folds repeated six times, its scale breathing slowly",
  ["p = fRepeat(p, vec3(3.0));", "vec3 p0 = p;", "float sc = -1.8 + 0.25 * sin(gRot);",
   "for (int i = 0; i < 6; ++i) { p = fBox(p, 1.0); p = fSphere(p, 0.5, 1.0); p = fScale(p, sc, -p0); gDR += 1.0; }   // 8 rounds: 38 fps",
   "gP = p0 * 0.6;", "return length(p) / gDR - 0.002;"]),
 ("Chain3DOctaGyroid", "a gyroid membrane folded into octahedral mirror symmetry, the mirrors turning, perforated by the pockets of a gyroid three times finer (17.10.2026: one smooth sheet filled the picture)",
  ["p = fRot(p, vec3(0.0, 0.0, 1.0), gRot);", "p = fOcta(p);", "p = fRot(p, vec3(1.0, 0.0, 0.0), 0.4 * sin(gT * 0.05));",
   "gP = p;", "float g = sdGyroid3(p * 2.5, 0.25 + 0.15 * gSpread) / 2.5;",
   "vec3 w = p * 7.5 + vec3(1.3, 0.7, 2.1);", "return max(g, (dot(sin(w), cos(w.yzx)) - 0.55) / (1.8 * 7.5));"]),
 ("Chain3DPolarTunnelBoxes", "a tunnel whose wall is a mirrored ring of blocks, repeated along the flight, in a shell with rows of round windows onto a far wall (17.10.2026: the smooth shell filled the picture)",
  ["vec3 q = fPolarZ(p, 12.0);", "q.x -= 2.2;", "q.z = 0.8 * (abs(mod(q.z / 0.8 - 1.0, 4.0) - 2.0) - 1.0);",
   "q = fRot(q, vec3(0.0, 0.0, 1.0), 0.3 * sin(gRot));", "gP = q * 2.0;",
   "float blocks = sdBox3(q, vec3(0.35, 0.25 + 0.2 * gSpread, 0.5));",
   "vec3 w = fPolarZ(p, 16.0);", "w.z = 0.4 * (abs(mod(w.z / 0.4 - 1.0, 4.0) - 2.0) - 1.0);",
   "float wall = max(abs(length(p.xy) - 3.15) - 0.15, 0.28 - length(w.yz));",
   "return min(min(blocks, wall), 5.5 - length(p.xy));"]),
 ("Chain3DTwistTorus", "a lattice of tori, twisted slowly along the flight",
  ["vec3 q = fRepeat(p, vec3(1.5));", "q = fTwistZ(q, 0.5 * sin(gT * 0.05));", "q = fRot(q, vec3(1.0, 0.0, 0.0), gRot);",
   "gP = q * 1.5;", "return sdTorus3(q, 0.8, 0.12 + 0.08 * gSpread) * 0.7;"]),
]
TEMPLATE = """//@doc
 * @brief {NAME}: a raymarched world built from a chain of continuous 3D space
 * transforms -- {DESC}.  We fly slowly through it; the surfaces are textured
 * with the photograph read through a 2D transform chain of its own
 * (triplanar), lit and fogged.
 * Every stage is continuous, so the structure morphs without jumps.
 * Endless, mirrorable.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance    -> the flight (integrated, jump-free)
 *   audioPhase      -> the folds turn (integrated)
 *   audioSpread     -> the bodies thicken
 *   audioKick       -> the rims flare (light)
 *   audioMode       -> the light: cool in minor, warm in major
 *   audioSwell      -> the fog glow, the colour saturation and the width of the flight tube (slow)
 *   audioPhase      -> the surface colours wander (integrated, jump-free)
 *   voiceP          -> the voices' roles (voiceRoles(), plan 26.11.2026): kick, snare, hi-hat, melody, stereo,
 *                      build-up and bar phase each light a part of the picture of their own; 0 = as before
 *
 * Knobs: styleP (photo surface / glowing rims), speedP (flight speed), detailP (texture sharpness), paletteP (photo colours / a colour field
 * following the 2D chain), camP (the first gaze: ahead, ahead-right or -left, slanted down or up,
 * floating, ahead-right and up -- the scene pans on every few minutes), hueP.
 * chainPhotoOnly (chain_classes.PHOTO_ONLY, set since 17.10.2026): only the photo -- styleP and paletteP have no effect.
//@params styleP speedP detailP paletteP camP
//@audio audioSpread audioKick audioMode audioSwell
//@body
float gT, gSpread, gRot;
float field3(vec3 p)
{{
{CHAIN}
}}
// The surface colouring: a 2D chain of its own, applied triplanarly.
vec2 chain(vec2 uv)
{{
{COL}
    return uv;
}}
// The palette's base hue: the knob, wandering with the music (integrated, jump-free), shifted by the mode.
float chainHue0()
{{
    return hueP * 0.159 + 0.06 * audioPhase + 0.004 * sceneTime + 0.3 * clamp(audioMode, 0.0, 1.0);
}}
// A glow colour for the rims and the fog: the surface's own colour (the photo's, at its own saturation) brought up
// to full brightness, tinted by the base hue where the surface is grey.  glowColour() ran an fbm hue field over the
// screen and cubed the photo's colour into neon; the first calm version (17.10.2026) gave every rim one hue.
vec3 calmGlow(vec3 own, float dh)
{{
    // The chroma over a brightness floor: brought up to full brightness, a dark patch's noise would be a strong hue.
    float mx = max(own.r, max(own.g, own.b));
    float s = (mx - min(own.r, min(own.g, own.b))) / max(mx, 0.25);
    vec3 o = mix(vec3(1.0), own / max(mx, 1e-3), clamp(s * 2.0, 0.0, 1.0));
    if (chainPhotoOnly) return o;                          // the surface's own colour only, grey where it is grey
    vec3 g = hsv2rgb(vec3(fract(chainHue0() + dh), 0.5 + 0.2 * clamp(audioSwell, 0.0, 1.0), 1.0));
    return mix(g, o, 0.5 + 0.4 * smoothstep(0.06, 0.3, s));
}}
// How much of the colour field the surfaces take (none with chainPhotoOnly: the photos' own textures, 17.10.2026).
float chainPal()
{{
    return chainPhotoOnly ? 0.0 : 0.2 + 0.7 * clamp(paletteP, 0.0, 1.0);
}}
// A dark photo lifted (17.10.2026): with only the photo's own colours a dark photo left the whole world dark.  Its
// mean brightness (the last mip) is brought toward 0.32, at most 2.6 times (1.8 until 26.12.2026).
float photoGain()
{{
    return chainPhotoOnly ? clamp(0.32 / max(luma(imgLod(vec2(0.5), 9.0)), 0.04), 1.0, 2.6) : 1.0;
}}
// One plane: the photo through the chain, plus a colour field that follows
// the chain's own coordinates (mirrorUV keeps it seamless at the atan cuts).
vec3 chainPlane(vec2 uv, float lod, float pal)
{{
    vec2 c = chain(uv);
    vec3 ph = imgLod(c, lod);
    vec2 m = mirrorUV(c);
    // The colours wander on their own (integrated music phase, jump-free), the
    // mode shifts the palette, the swell saturates it, the kick lights it.
    // Calm colours, as in the 2D lab (17.10.2026): one base hue and a soft swing of +-0.13 turns over the chain --
    // the hue ran through 0.9 + 0.6 turns per unit of the chain's coordinates plus a quarter turn with the photo's
    // luma, and every cell of a kaleidoscope on every face carried the whole rainbow.
    float h = chainHue0() + 0.13 * (0.6 * sin(6.2831853 * m.x) + 0.4 * sin(6.2831853 * m.y + 1.3)) + 0.03 * luma(ph);
    float sat = 0.38 + 0.22 * clamp(audioSwell, 0.0, 1.0);
    vec3 fc = hsv2rgb(vec3(fract(h), sat, 1.0)) * (0.35 + 1.3 * luma(ph)) * (1.0 + 0.4 * clamp(audioKick, 0.0, 1.0));
    return mix(ph, fc, pal);
}}
vec3 photoChain3(vec3 q, vec3 n, float lod, float pal)
{{
    vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z);
    return chainPlane(q.yz * 0.35 + 0.5, lod, pal) * w.x + chainPlane(q.zx * 0.35 + 0.5, lod, pal) * w.y + chainPlane(q.xy * 0.35 + 0.5, lod, pal) * w.z;
}}

void main()
{{
    vec2 p = screenP();
    float kick = clamp(audioKick, 0.0, 1.0);
    float swell = clamp(audioSwell, 0.0, 1.0);
    float mode = clamp(audioMode, 0.0, 1.0);
    gT = (0.15 + 0.25 * clamp(speedP, 0.0, 1.0)) * sceneTime + 1.5 * audioAdvance;
    gRot = 0.02 * sceneTime + 0.2 * audioPhase;
    gSpread = clamp(audioSwell, 0.0, 1.0);
    // The world at 1/{WORLDK} of its size around the camera (17.10.2026): at full size the camera flew a hand's breadth
    // from walls and bodies as large as the view -- a few huge alike faces filled the picture.
    gWorldK = {WORLDK};
    gPathAmp = 1.0 / gWorldK;                               // the path winds round the world's axis as before
    gThin = {THIN};                                         // the matter thins toward the flight path
    vec3 ro;
    mat3 cf = camFrame(camFlight(gT), ro);
    gCam = ro;
    gTube = 0.4 + 0.15 * swell;                             // the carved tube breathes with the slow swell
    vec3 rd = gazeDir(p, camP, sceneTime, cf);
    float t = 0.05; float d = 1.0; bool hit = false; vec3 fp = vec3(0.0); float fdr = 1.0;
    for (int i = 0; i < 100; ++i) {{
        d = fieldD(ro + rd * t);
        if (abs(d) < 0.0015 * t) {{ hit = true; fp = gP; fdr = gDR; break; }}   // gP of the hit point: no extra evaluation
        t += d * 0.8;
        if (t > 30.0) break;
    }}
    vec3 lc = chainPhotoOnly ? vec3(1.0) : mix(vec3(0.7, 0.85, 1.1), vec3(1.15, 0.9, 0.7), mode);   // white: the photo's own colours
    // The fog takes the palette's hue (wandering with the music) rather than the photo's cast: a neighbour of the
    // surfaces' hue, not its complement (17.10.2026).
    vec3 fogPal = hsv2rgb(vec3(fract(chainHue0() + 0.08), 0.4, 1.0));
    // A little brighter and denser since the world is smaller (17.10.2026): the depth reads in layers fading into
    // the haze, and a sparse world's void is no longer black.
    vec3 fogC = mix(calmGlow(imgK(vec2(0.5) + 0.2 * p, 5.0), 0.04), fogPal, chainPhotoOnly ? 0.0 : 0.8 * clamp(paletteP, 0.0, 1.0)) * (0.12 + 0.1 * swell);
    vec3 col = fogC;
    if (hit) {{
        vec3 q = ro + rd * t;
        vec3 n = normal3(q);
        float lod = clamp(log2(t * gWorldK * 2.0) + 1.5 * (1.0 - clamp(detailP, 0.0, 1.0)), 0.0, 7.0);
        vec3 tex = photoChain3(fp, n, lod, chainPal());
        float tm = luma(tex);
        // Brighter; with chainPhotoOnly the photo's own colours, and a little more light since the glowing rims and the
        // colour field (which lifted dark photos) are gone: the 3D lab measured a third darker (17.10.2026).
        tex = max((tex - tm) * (chainPhotoOnly ? 1.0 : 1.1) + tm, 0.0) * (chainPhotoOnly ? 1.9 : 1.5) * photoGain();
        vec3 L = normalize(vec3(0.5, 0.7, -0.4));
        float diff = max(dot(n, L), 0.0);
        float ao = 0.0;
        for (int k = 1; k <= 2; ++k) {{ float h = 0.06 * float(k); ao += (h - fieldD(q + n * h)) / h; }}
        ao = clamp(1.0 - 0.4 * ao, 0.2, 1.0);
        float fres = pow(1.0 - abs(dot(n, -rd)), 3.0);
        // A lamp at the camera beside the key light, and broad light and shade drifting through the world (a slow
        // wave over its coordinates): near structures stand out against farther ones, and a wall of fine structure
        // is no longer one even tone (17.10.2026).
        float lamp = max(dot(n, -rd), 0.0) / (1.0 + 0.15 * t * t);
        float drift = 0.8 + 0.4 * smoothstep(-0.6, 0.6, sin(0.45 * q.x + 0.8 * sin(0.21 * q.z)) * sin(0.38 * q.y + 0.17 * q.z + 1.3));
        vec3 surf = tex * lc * (0.3 + 0.75 * diff + 0.45 * lamp) * ao * drift;
        vec3 rimC = calmGlow(tex, 0.05 * sin(fp.x + fp.y));
        vec3 rim = rimC * fres * (0.7 + 1.5 * kick) + surf * 0.4;       // lab audit: the glow style was half as bright
        float st = chainPhotoOnly ? 0.0 : clamp(styleP, 0.0, 1.0);   // chainPhotoOnly: no glowing rims
        vec3 sc = mix(surf + rimC * fres * (chainPhotoOnly ? 0.0 : 0.15 + 0.6 * kick), rim * 1.3 + rimC * 0.12 * ao, smoothstep(0.5, 1.0, st));
        col = mix(fogC, sc, exp(-t * (0.09 + 0.04 * swell)));
    }}
    finish(voiceRoles(col, p));
}}
"""
COLS = {'Chain3DSphereFoldLattice': ['uv = tWave(uv, 6.0, 0.05, gT * 0.5);', 'uv = tP4m(uv, 3.0);', 'uv = tSpiral(uv, vec2(0.5), 4.0, 1.0, gT * 0.3);'], 'Chain3DKifsTetra': ['uv = tSpiral(uv, vec2(0.5), 4.0, 1.0, gT * 0.3);', 'uv = mirrorUV(uv);', 'uv = tKaleido(uv, vec2(0.5), 6.0, gRot);'], 'Chain3DMandelbox': ['uv = tKaleido(uv, vec2(0.5), 6.0, gRot);', 'uv = mirrorUV(uv);', 'uv = tSpiral(uv, vec2(0.5), 3.0, 1.0, gT * 0.2);'], 'Chain3DOctaGyroid': ['uv = tMobius(uv, vec2(0.3, 0.5), vec2(0.7, 0.5), 0.35);', 'uv = mirrorUV(uv);', 'uv = tFold(uv, 0.4 + 0.3 * sin(gT * 0.1), 1.25, 3.0);'], 'Chain3DPolarTunnelBoxes': ['uv = tKaleido(uv, vec2(0.5), 8.0, gRot);', 'uv = mirrorUV(uv);', 'uv = tDroste(uv, vec2(0.5), 3.0, gT * 0.2);'], 'Chain3DTwistTorus': ['uv = tExp(uv, vec2(0.5), 4.0);', 'uv = mirrorUV(uv);', 'uv = tKaleido(uv, vec2(0.5), 6.0, gRot);'], 'Chain3DOctaKifs': ['uv = tWave(uv, 6.0, 0.05, gT * 0.5);', 'uv = tP4m(uv, 3.0);', 'uv = tSpiral(uv, vec2(0.5), 4.0, 1.0, gT * 0.3);']}
# The world's scale per scene (gWorldK, 17.10.2026): the structures 1/k as large around the camera.
WORLDKS = {}
THINS = {}
for name, desc, lines in SPECS:
    body = "\n".join("    " + l for l in lines)
    cbody = "\n".join("    " + l for l in COLS[name])
    io.open(os.path.join(SP, "src", name + ".glsl"), "w", encoding="utf-8").write(
        TEMPLATE.format(NAME=name.upper(), DESC=desc, CHAIN=body, COL=cbody, WORLDK=WORLDKS.get(name, "2.0"), THIN=THINS.get(name, "0.25")))
    print(name)
