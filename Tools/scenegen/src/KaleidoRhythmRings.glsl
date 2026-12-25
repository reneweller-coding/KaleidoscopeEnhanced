//@doc
 * @brief KALEIDO RHYTHM RINGS: the bar as a mandala.  From the middle to the rim run the sixteen steps of a
 * bar, ring after ring, and in every petal stand four rows of glass: the kick on one mirror, the snare on
 * the other, the hi-hat and everything else between them.  Each gem grows with what its drum plays on its
 * step, bar for bar, so after a few bars the groove itself stands in the picture as a star, and when the
 * drummer changes the figure the star changes with it.  A ring of light runs outwards once in a bar and lights
 * the gems as their step comes.
 *
 * Audio Reactivity (structure, not only light):
 *   audioKick, audioSnare, audioHat, audioOnset -> the size of the gems, remembered over the bars
 *   audioBarPhase -> the ring of light, which runs from the middle to the rim
 *   audioPhase    -> the photo behind the gems turns (integrated)
 *   voiceP        -> the voices' roles behind the mirrors (mirrorVoices()): kick, snare, hi-hat, melody,
 *                    stereo, build-up and bar phase each light a part of the chamber; 0 = none
 *
 * Knobs: petalsP (three to six petals), pieceP (how much of the photo a gem holds), sizeP (the gems' size),
 * groundP (the light behind them), wireP (the wires between them), hueP.  Distinct from EuclideanRhythmMandala
 * (computed rhythms) and AccentProfileRing (one bar round a circle).
//@params petalsP pieceP sizeP groundP wireP
//@audio audioKick audioSnare audioHat audioOnset audioBarPhase
//@state 17 4 30 32
//@body
/** How far apart two steps stand, in the logarithm of the radius. */
const float StepWay = 0.178;
/** Where the first step stands. */
const float First = 0.062;

/**  The state pass: how strongly each drum plays on each step of the bar, a running average over the bars.
 *
 * @return
 *   x the strength; in the seventeenth column the largest of the row, 0, 0, 1.
 **/
vec4 stateStep()
{
    ivec2 c = stCell();
    float old = stateFrame < 0.5 ? 0.0 : texelFetch(texState, c, 0).x;
    if (c.x == 16) {
        float top = 0.0;
        for (int i = 0; i < 16; ++i) top = max(top, texelFetch(texState, ivec2(i, c.y), 0).x);
        return vec4(stateFrame < 0.5 ? 0.0 : mix(old, top, 0.05), 0.0, 0.0, 1.0);
    }
    float drums = max(audioKick, max(audioSnare, audioHat));
    float now = c.y == 0 ? pow(clamp(audioKick, 0.0, 1.0), 3.0) : c.y == 1 ? pow(clamp(audioHat, 0.0, 1.0), 3.0)
              : c.y == 2 ? clamp(audioOnset * (1.2 - drums), 0.0, 1.0) : pow(clamp(audioSnare, 0.0, 1.0), 3.0);
    float w = float(c.x) == floor(audioBarPhase * 16.0) ? 0.11 : 0.0;
    return vec4(old + (now - old) * w, 0.0, 0.0, 1.0);
}

/**  The outline of a gem.
 *
 * @param q     The place from its middle, in its radius. (in)
 * @param kind  0 a flower, 1 a lozenge, 2 a leaf, 3 a star of four rays. (in)
 *
 * @return
 *   The distance to its border in its radius, below 0 inside.
 **/
float gemShape(vec2 q, int kind)
{
    vec2 a = abs(q);
    if (kind == 0) return length(q) - 0.90 - 0.10 * cos(8.0 * atan(q.y, q.x));
    if (kind == 1) return (a.x + 1.25 * a.y - 1.0) * 0.62;
    if (kind == 2) return length(vec2(a.x * 0.85, a.y + 0.75)) - 1.18;
    return length(a) - mix(1.12, 0.60, pow(abs(sin(2.0 * atan(q.y, q.x))), 0.7));
}

void main()
{
    if (statePass == 1) { fragColor = stateStep(); return; }
    vec2 p = rot2(0.008 * sceneTime) * screenP();
    float n = 3.0 + floor(min(petalsP, 0.999) * 4.0), wedge = 3.14159265 / n, corner = 0.5 * length(vec2(resolution.x / resolution.y, 1.0));
    vec4 r = mirrorWedge(mirrorRay(p), n);
    vec3 axis = corner * vec3(0.5, 0.2, 0.56), mean = mirrorMean();
    float far = max(length(r.xy), 1e-4), z = log(far / First), ang = atan(r.y, r.x), at = z / StepWay, px = 1.0 / (resolution.y * far);
    vec2 wander = vec2(0.0181, 0.0149) * sceneTime + 6.28 * vec2(pieceP, sizeP);
    float turn = 0.02 * sceneTime + 0.15 * audioPhase, head = 16.0 * audioBarPhase;
    float ends = smoothstep(0.0, 1.0, head) * smoothstep(16.0, 14.8, head), ring = ends * exp(-0.55 * (at - head) * (at - head));
    vec4 u = mirrorChamber(r, axis, mirrorPiece(axis.z, 0.55), turn, wander);
    vec3 col = mirrorShine(mirrorPhoto(vec4(u.xy, max(u.z, 0.045), u.w), mean), mean) * mix(0.14, 0.34, groundP) * (0.75 + 1.1 * ring);
    // the wires: a thin circle for every beat, and one along each row
    float line = 1e3, row = clamp(floor(3.0 * ang / wedge + 0.5), 0.0, 3.0), beat = 4.0 * floor(at / 4.0 + 0.5);
    line = min(abs(at - beat) * StepWay, abs(ang - row * wedge / 3.0));
    float wire = smoothstep(0.004 + px, 0.004, line) * step(-0.5, at) * mix(0.15, 0.9, wireP);
    vec3 warm = mirrorShine(mirrorTap(vec2(0.5), 7.0), mean), metal = mix(vec3(1.0), warm / max(max(warm.r, max(warm.g, warm.b)), 0.05), 0.6);
    col = mix(col, metal * (0.30 + 0.9 * ring), wire);
    // the gems of the four rows, one step to each side
    float best = 1e3, lit = 0.0, size = 0.0;
    vec2 q = vec2(0.0), seed = vec2(0.0);
    for (int k = 0; k < 4; ++k) {
        float top = max(texelFetch(texState, ivec2(16, k), 0).x, 0.03);
        for (int i = -1; i <= 1; ++i) {
            float j = floor(at + 0.5) + float(i);
            if (j < 0.0 || j > 15.0) continue;
            float s = clamp(texelFetch(texState, ivec2(int(j), k), 0).x / top, 0.0, 1.0);
            float g = mix(0.022, min(0.40 * wedge, 1.0) * (k == 0 ? 0.62 : k == 3 ? 0.68 : 0.46), s * mix(0.75, 1.0, sizeP));
            vec2 d = vec2(z - j * StepWay, ang - float(k) * wedge / 3.0) / g;
            float e = gemShape(d, k) * g;
            if (e < best) { best = e; lit = s * (0.45 + 1.0 * ends * exp(-0.9 * (j - head) * (j - head))); size = g; q = d; seed = vec2(j, float(k)); }
        }
    }
    col *= 1.0 - 0.60 * exp(-max(best, 0.0) / 0.020);
    float on = smoothstep(px, -px, best);
    if (on > 0.0) {
        vec2 h = vec2(hash21(seed + 3.1), hash21(seed + 7.7));
        float k = mirrorPiece(0.12, mix(0.2, 0.8, pieceP));
        vec4 v = mirrorChamber(vec4(q * size * far, r.z, r.w), vec3(0.0, 0.0, 0.17 * far), k, 6.2831853 * h.x + turn, wander + 40.0 * h);
        vec3 c = mirrorShine(mirrorPhoto(v, mean), mean), own = c / max(max(c.r, max(c.g, c.b)), 0.06);
        c = c * (0.55 + 0.95 * lit) + metal * (0.05 + 0.16 * lit);
        c *= 0.80 + 0.55 * smoothstep(-0.010, 0.0, best + 0.007) - 0.7 * smoothstep(-0.0035, 0.0, best);     // the ground edge and its setting
        float gleam = exp(-dot(q + vec2(0.35, 0.30), q + vec2(0.35, 0.30)) / 0.05);
        c += (0.10 + 0.35 * lit) * gleam * mix(own, vec3(1.0), 0.6);
        col = mix(col, c, on);
        col += own * lit * 0.10;
    }
    // the boss in the middle, a dome of the same metal: the bar begins there
    float dome = far / (0.80 * First), start = exp(-1.2 * head) + exp(-1.2 * (16.0 - head));
    vec3 boss = metal * (0.16 + 0.55 * max(1.0 - dome * dome, 0.0) + 0.5 * start) * (0.8 + 0.2 * cos(2.0 * n * ang + 9.0 * dome));
    col = mix(boss, col, smoothstep(1.0 - px, 1.0 + px, dome));
    finish(mirrorVoices(col, r, axis, axis.z));
}
