//@doc
 * @brief AUTOSTEREOGRAM DEPTH DRIFT: the wallpaper autostereogram: a strip of the picture repeats side by side, and the repeats lie closer together where the hidden depth -- the picture's own broad light and dark -- comes forward; with relaxed eyes the
 * columns merge and the relief stands out.  Until 28.12.2026 the strip was random dots: to eyes that do not merge it, nothing but noise.
 *
 * Audio Reactivity (structure, not only light):
 *   audioSwell       -> the depth spread (how far the relief stands out)
 *   audioAdvance     -> the strip drifts (integrated)
 *
 * Knobs: sizeP (the period of the pattern).
//@params sizeP
//@audio audioSwell audioAdvance
//@body
void main()
{
    vec2 p = screenP();
    float T = 0.30 + 0.22 * clamp(sizeP, 0.0, 1.0);
    vec2 uv = p * 0.5 + 0.5 + vec2(0.004, 0.003) * sceneTime;
    float depth = 0.7 * luma(richOf(uv, 5.0)) + 0.3 * luma(richOf(uv, 3.5));
    depth = depth / (0.35 + depth);
    // The column's place: a period further every T, pulled together by the depth; mirrored, so the strip has no cut.
    float drift = 0.012 * sceneTime + 0.02 * audioAdvance;
    float x = p.x / T + drift + (0.5 + 0.5 * clamp(audioSwell, 0.0, 1.0)) * (depth - 0.5);
    float fold = abs(fract(x * 0.5) * 2.0 - 1.0);
    vec2 strip = vec2(0.2 + fold * T * 0.9, p.y * 0.8 + 0.5 + 0.35 * drift);
    vec3 col = richOf(strip, 0.4);
    // Nearer is lighter: the relief shows without crossing the eyes, too.
    col *= 0.45 + 1.0 * depth;
    finish(col);
}
