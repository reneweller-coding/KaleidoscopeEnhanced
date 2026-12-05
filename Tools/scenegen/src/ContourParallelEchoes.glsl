//@doc
 * @brief CONTOUR PARALLEL ECHOES: parallel contours: from the edge of an area lines run out at equal distances, narrowing and closing at corners; the photo supplies the edges.  The distance to the edge of the photo's light areas (a first-order estimate) is cut into level lines inside and outside;
 * the lines take the photo's colour, and their light follows the swell.
 *
 * Audio Reactivity (structure, not only light):
 *   audioSwell   -> the light of the picture (slow)
 *   audioAdvance -> the lines run (outwards and inwards) (integrated)
 *
 * Knobs: sizeP (the smoothing of the shapes), hueP.
//@params sizeP
//@audio audioSwell audioAdvance
//@body
/**  The echoes of one photo: the lines parallel to its contour at the threshold, the photo's colour on them.
 *
 * @param tx     The photo (a slot of the cross-fade, tex0 or tex1). (in)
 * @param uv     Coordinate in the photo. (in)
 * @param lod    Mip level of the contour's photo. (in)
 * @param sp     Spacing of the echoes. (in)
 * @param shift  How far the echoes have moved out. (in)
 *
 * @return
 *   The colour, before the finish.
 **/
vec3 echoes(sampler2D tx, vec2 uv, float lod, float sp, float shift)
{
    float thr = 0.52;
    float e = 0.006;
    float l = luma(textureLod(tx, mirrorUV(uv), lod).rgb);
    float gx = luma(textureLod(tx, mirrorUV(uv + vec2(e, 0.0)), lod).rgb) - luma(textureLod(tx, mirrorUV(uv - vec2(e, 0.0)), lod).rgb);
    float gy = luma(textureLod(tx, mirrorUV(uv + vec2(0.0, e)), lod).rgb) - luma(textureLod(tx, mirrorUV(uv - vec2(0.0, e)), lod).rgb);
    float g = length(vec2(gx, gy)) / (2.0 * e) + 0.02;
    float d = clamp((l - thr) / g, -0.5, 0.5);
    float s = d / sp - shift;
    float fr = abs(fract(s) - 0.5) * 2.0;
    // fade the lines where they crowd closer than about a pixel: in the photo's flat parts d / sp changes fast, and the
    // moving lines aliased into a flicker from frame to frame (the jump screening of 02.12.2026)
    float line = (1.0 - smoothstep(0.1, 0.25, fr)) * (1.0 - smoothstep(0.25, 0.5, fwidth(s)));
    vec3 c = textureLod(tx, mirrorUV(uv), 0.8).rgb;
    c = mix(vec3(luma(c)), c, 1.4);
    float inside = smoothstep(-0.01, 0.01, d);
    vec3 bg = mix(vec3(0.03, 0.03, 0.05), c * 0.2, 0.6);
    vec3 lc = mix(c * 1.6 + 0.1, vec3(1.0, 0.95, 0.85), 0.2 * inside);
    // (no echoes at all where the distance is clamped, since 05.12.2026, half of them until then: in a photo's flat
    // fields d stands at +-0.5 over the whole field, so the field was one line value and lit or went dark at once as
    // the lines moved)
    vec3 col = mix(bg, lc, line * (1.0 - smoothstep(0.3, 0.48, abs(d))));
    return col + c * 0.12 * inside;
}

void main()
{
    vec2 p = screenP();
    vec2 uv = p * 0.85 + 0.5;
    float lod = 2.0 + 1.8 * clamp(sizeP, 0.0, 1.0);
    // A fixed spacing (since 05.12.2026, on the swell until then: the echoes' phase is d / sp, some forty spacings
    // where the distance is large, and a swell that moved by a hundredth moved them by a whole spacing -- with a
    // cracked-clay photo 46 jumps of up to 20.7 and 18 tile frames on the catalogue bench).
    float sp = 0.024;
    float shift = 0.04 * audioAdvance + 0.06 * sceneTime;
    // Each photo of the cross-fade with its own contours, the two pictures cross-faded (since 04.12.2026: the contours
    // of the cross-faded luma moved with every step of the fade, by the luma's change over the gradient -- in a photo's
    // flat parts dozens of line spacings a frame, 13 jumps of up to 16.4 on the catalogue bench with a cracked-clay
    // photo, and its flat fields changed their inside tint at once).  The fade eased at both ends: the app's runs at its
    // full pace from the first frame, and on this calm picture its start stood as a jump of 9.9 on the bench.
    finish(mix(echoes(tex1, uv, lod, sp, shift), echoes(tex0, uv, lod, sp, shift), smoothstep(0.0, 1.0, interpolation))
           * (0.85 + 0.3 * clamp(audioSwell, 0.0, 1.0)));
}
