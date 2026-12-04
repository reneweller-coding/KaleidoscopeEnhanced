//@doc
 * @brief ISOLUMINANT SHIMMER: patterns whose two colours are exactly as bright as each other and differ only in hue:
 * the eye loses its grip on the edges, so the rings and stripes seem to float, shimmer and swim as they drift.  The two
 * tones are taken from the photo's colour family a quarter turn or more apart and scaled to the same luminance; the
 * pattern is the sign of a sum of drifting ring and stripe waves, its edges kept a little soft.  How saturated the two
 * tones are follows the swell.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance -> the patterns drift and turn (integrated)
 *   audioSwell   -> how saturated the two tones are (the luminance stays equal)
 *
 * Knobs: scaleP (the pattern's size), contrastP (how far apart the two hues are), hueP.
//@params scaleP contrastP
//@audio audioSwell
//@body
/**  The hue one photo gives the two tones: that of its broad colour at a slowly wandering place, or the hue knob
 * where that colour is grey.
 *
 * @param b  The photo's broad colour. (in)
 *
 * @return
 *   The hue in turns, 0..1.
 **/
float isoHue(vec3 b)
{
    float k = smoothstep(0.06, 0.22, satOf(b));
    vec2 v = mix(vec2(cos(hueP), sin(hueP)), vec2(cos(6.2831853 * hue_of(b)), sin(6.2831853 * hue_of(b))), k);
    return fract(atan(v.y, v.x) / 6.2831853 + 1.0);
}

/**  The picture for one photo's hue.
 *
 * @param fh  The hue, in turns. (in)
 * @param m   The pattern: 0 the first tone, 1 the second. (in)
 *
 * @return
 *   The colour.
 **/
vec3 isoColour(float fh, float m)
{
    float hB = fract(fh + 0.25 + 0.15 * clamp(contrastP, 0.0, 1.0));
    float sat = 0.45 + 0.35 * clamp(audioSwell, 0.0, 1.0);
    vec3 cA = hsv2rgb(vec3(fh, sat, 1.0)), cB = hsv2rgb(vec3(hB, sat, 1.0));
    const float L = 0.42;
    cA *= L / max(luma(cA), 1e-3);                                    // the same luminance for both
    cB *= L / max(luma(cB), 1e-3);
    return mix(cA, cB, m);
}

void main()
{
    vec2 p = screenP();
    // Each photo's hue gives its own pair of tones, and the pictures cross-fade with the photos.  (One hue blended
    // between the two photos -- famHue() -- turns by half the circle where their hues are opposite and the fade
    // reaches its middle: the two tones swapped within a few frames, 13 times the neighbourhood on the
    // catalogue bench with the event piece, 04.12.2026.)
    vec2 at = mirrorUV(vec2(0.5) + 0.28 * vec2(cos(0.009 * sceneTime + 0.013 * audioAdvance), sin(0.007 * sceneTime)));
    float h0 = isoHue(textureLod(tex0, at, 7.0).rgb), h1 = isoHue(textureLod(tex1, at, 7.0).rgb);
    float k = 10.0 + 10.0 * clamp(scaleP, 0.0, 1.0);
    float run = 0.1 * sceneTime + 0.4 * audioAdvance;
    vec2 c1 = 0.3 * vec2(sin(0.3 * run), cos(0.23 * run));
    vec2 q = rot2(0.05 * run) * p;
    float v = sin(k * length(p - c1) - run) + sin(k * 1.1 * q.x + 0.7 * run) * 0.8 + sin(k * 0.9 * (q.y + 0.4 * q.x) - 0.5 * run) * 0.6;
    float m = smoothstep(-0.08, 0.08, v);
    vec3 col = mix(isoColour(h1, m), isoColour(h0, m), interpolation);
    finish(col);
}
