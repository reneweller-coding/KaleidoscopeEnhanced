//@doc
 * @brief CHAININVERTFOLD: a chain of continuous transforms -- a circle inversion of the photo, folded by an iterated fractal kaleidoscope.  Every stage is
 * continuous and the stages are joined by the photo's mirror repeat, so the
 * whole map is seamless; the photograph flows through it endlessly and never
 * repeats.  Rendered as the photo, as a lit relief of it, or as glowing edges
 * or as glowing contour lines (styleP blends through them).  Endless, mirrorable.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance    -> the flow through the chain (integrated, jump-free)
 *   audioPhase      -> the kaleidoscope turns (integrated)
 *   audioSwell      -> the strength of the distorting stages (slow; the spread until 04.12.2026)
 *   audioKick       -> the edges flare (light)
 *   audioMode       -> the tint: cool in minor, warm in major
 *   audioSwell      -> the relief light (slow)
 *   voiceP          -> the voices' roles (voiceRoles(), plan 26.11.2026): kick, snare, hi-hat, melody, stereo,
 *                      build-up and bar phase each light a part of the picture of their own; 0 = as before
 *
 * Knobs: styleP (photo / relief / glowing edges / contour lines), speedP (flow speed), detailP (texture sharpness), hueP.
 * chainPhotoOnly (chain_classes.PHOTO_ONLY, set since 17.10.2026): only the photo in its own colours -- styleP has no
 * effect, no edge glints on the kick, no tint with the mode.
//@params styleP speedP detailP
//@audio audioSpread audioKick audioMode audioSwell
//@depth
//@body
float gT, gSpread;
vec2 chain(vec2 p)
{
    vec2 uv = p * 0.5 + 0.5;
    vec2 cw = vec2(0.5) + 0.15 * vec2(sin(0.017 * sceneTime), cos(0.013 * sceneTime));
    // (the radius at 0.03 of the swell since 04.12.2026, it was 0.1: near its centre the inversion magnifies the
    // radius's change without bound, and the swell's fall at a stop of the music -- 0.07 to 0 in ten frames --
    // turned the picture there over, a jump of 5.6 on the bench with the event piece)
    uv = tInvert(uv, cw, 0.25 + 0.03 * gSpread);
    uv = mirrorUV(uv);
    uv = tFold(uv, 0.4 + 0.3 * sin(gT), 1.25, 3.0);
    return uv;
}

void main()
{
    vec2 p = screenP();
    float kick = clamp(audioKick, 0.0, 1.0);
    float swell = clamp(audioSwell, 0.0, 1.0);
    float mode = clamp(audioMode, 0.0, 1.0);
    gT = (0.03 + 0.06 * clamp(speedP, 0.0, 1.0)) * sceneTime + 0.25 * audioAdvance;
    gSpread = clamp(audioSwell, 0.0, 1.0);   // the swell (the spectral spread until 04.12.2026: a shape of the whole frame on a fast value)
    vec2 grad;
    vec3 ph = imgChain(p, 1.0 - 1.2 * clamp(detailP, 0.0, 1.0), grad);
    // The photo's depth where the chain ends, at the colour's mip level (26.11.2026): for the depth effects, the
    // parallax and the stereo; the colour does not change.
    float dLod = clamp(log2(max(max(length(gChainDx), length(gChainDy)) * 1024.0, 1.0)) + 1.0 - 1.2 * clamp(detailP, 0.0, 1.0), 0.0, 9.0);
    photoDepthOut(photoDepthLod(gChainM, dLod));
    float m = luma(ph);
    vec3 photo = max((ph - m) * (chainPhotoOnly ? 1.0 : 1.4) + m, 0.0);
    // Relief: the chain's photo lit from a slowly circling light.
    float la = 0.1 * sceneTime;
    float relief = clamp(0.5 + dot(grad, vec2(cos(la), sin(la))) * 5.0, 0.0, 1.0);
    vec3 reliefC = photo * (0.3 + 1.2 * relief) + vec3(1.0) * pow(relief, 6.0) * (0.1 + 0.3 * swell);
    // Glowing edges: gradient magnitude as neon in the photo's colour, over the photo held down to a sixth (at 6 %
    // the frame was near black wherever the chain is smooth: ChainHexTunnel's catalogue frames, mean 3 of 255).
    float edge = smoothstep(0.02, 0.25, length(grad));
    vec3 neon = glowColour(ph, p, hueP * 0.159) * edge * (1.2 + 0.48 * kick) + photo * 0.16; // (the kick at 40 % since 04.12.2026: 1.2 + 1.2, V7d)
    // Isolines of the chain's luma: glowing contour lines.
    float xi = m * 12.0 - gT * 6.0;                          // the contour lines flow uphill (integrated, jump-free)
    float pxi = fwidth(xi) + 1e-4;
    float iso = smoothstep(pxi * 1.5, 0.0, abs(fract(xi) - 0.5) - 0.5 + pxi * 1.5);
    vec3 isoC = glowColour(ph, p, hueP * 0.159) * iso * (1.0 + kick) + photo * 0.16;
    float st = chainPhotoOnly ? 0.0 : clamp(styleP, 0.0, 1.0) * 3.0;   // 0 photo, 1 relief, 2 edges, 3 isolines
    vec3 col = mix(photo, reliefC, smoothstep(0.0, 1.0, st));
    col = mix(col, neon, smoothstep(1.0, 2.0, st));
    col = mix(col, isoC, smoothstep(2.0, 3.0, st));
    if (!chainPhotoOnly) {
        col *= mix(vec3(0.9, 0.97, 1.08), vec3(1.08, 0.98, 0.9), mode);
        col += glowColour(ph, p, hueP * 0.159) * edge * kick * 0.3 * (1.0 - smoothstep(1.0, 2.0, st));
    }
    finish(voiceRoles(col, p));
}
