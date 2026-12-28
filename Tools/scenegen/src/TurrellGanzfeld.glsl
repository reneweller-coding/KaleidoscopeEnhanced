//@doc
 * @brief TURRELL GANZFELD: a room of coloured light: soft rings of light one inside the other, like looking up a tall
 * shaft whose storeys glow, each storey in the colour of its place in the picture, breathing and wandering inwards; every
 * edge is so soft that it cannot be found.  Until 28.12.2026 it was a single field of two tones -- one colour edge to
 * edge.  The storeys run inwards for ever (each fades in outside and out in the middle), the opening leans slowly from
 * side to side, and a fine dither keeps the gradients free of banding.  Saturation and swell are smoothed in a small
 * field of the scene's own.
 *
 * Audio Reactivity (structure, not only light):
 *   audioSwell -> the storeys open: the rings grow wider apart as the music swells (smoothed)
 *   audioBass  -> how deep the colours are (smoothed)
 *
 * Knobs: spanP (how far apart the two tones are), glowP (the resting glow), hueP.
//@params spanP glowP
//@audio audioSwell audioBass
//@state 1 1 60
//@body
/**  The state pass: the swell and the bass smoothed slowly.
 *
 * @return
 *   x the swell, y the bass, 0, 1.
 **/
vec4 stateStep()
{
    vec2 v = clamp(vec2(audioSwell, audioBass), 0.0, 1.0);
    vec2 old = stateFrame < 0.5 ? v : texelFetch(texState, ivec2(0, 0), 0).xy;
    return vec4(mix(old, v, 0.012), 0.0, 1.0);
}

void main()
{
    if (statePass == 1) { fragColor = stateStep(); return; }
    vec2 p = screenP();
    float fh = famHue();
    vec2 sb = texelFetch(texState, ivec2(0, 0), 0).xy;
    float t = 0.02 * sceneTime;
    // The shaft: ellipses about an opening that leans slowly.
    vec2 q = p - vec2(0.16 * sin(0.9 * t), 0.09 * sin(0.7 * t + 1.0));
    float r = length(q * vec2(0.72, 1.0)) + 0.03 * (fbm(p * 0.8 + t) - 0.5);
    float open = 1.35 - 0.35 * sb.x;
    float s = -log2(max(r, 1e-3)) * open + 1.6 * t;
    float k = floor(s), f = s - k;
    vec3 col = vec3(0.0);
    for (int i = 0; i < 2; ++i) {
        float n = k + float(i);
        // the storey's colour: the picture's broad fields along a slow path, some of the family's own light
        float a = 2.399963 * n;
        vec3 c = richOf(vec2(0.5) + 0.42 * vec2(cos(a), sin(1.3 * a)), 5.0);
        c = mix(vec3(luma(c)), c, 1.3 + 0.9 * sb.y);
        c = mix(c, famLight(fh + 0.2 * sin(1.7 * a), 0.5 + 0.5 * sin(a), 0.12), 0.4 + 0.2 * clamp(spanP, 0.0, 1.0));
        c = c / max(max(c.r, max(c.g, c.b)), 0.05);
        c *= 0.3 + 0.7 * (0.5 + 0.5 * sin(2.0 * a + 0.7));              // bright and dim storeys
        col += max(c, 0.0) * (i == 0 ? 1.0 - smoothstep(0.1, 1.0, f) : smoothstep(0.1, 1.0, f));
    }
    col *= 0.7 + (0.2 + 0.3 * clamp(glowP, 0.0, 1.0)) * exp(-dot(q, q) * 2.5);
    col += (hash21(gl_FragCoord.xy + fract(sceneTime) * 97.0) - 0.5) / 255.0;   // the dither against banding
    finish(col);
}
