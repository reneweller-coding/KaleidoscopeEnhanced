//@doc
 * @brief GLOW DISCHARGE VEILS: a glow discharge between unseen curved electrodes: soft violet veils of light fill the
 * space, layer over layer, crossed by the discharge's striations -- dark and bright bands that travel along it in time
 * with the music, closer together as the melody rises.  The veils are soft bands round a few gently bending surfaces
 * over a faint haze; the striations are a travelling wave along the discharge's curved axis, its spacing taken from the
 * melody's recent mean.  The violet is pulled a little toward the photo's hue.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance    -> the striations travel (integrated: with the music's drive)
 *   audioMelody[96] -> the striations' spacing: closer as the melody rises (smoothed)
 *   audioSwell      -> the veils' glow
 *
 * Knobs: veilP (how many veils), bandP (how dark the striations are), hueP.
//@params veilP bandP
//@audio audioMelody[96] audioMelodyHead audioMelodyPhase audioSwell
//@body
/**  A mean of the melody ring's newest samples that glides: each sample weighs by its continuous age (whole steps
 * plus the step under way, audioMelodyPhase), rising over the first two steps and falling to nothing at the window's
 * end, the sounding samples only, with a small prior at 0.5 so silence eases in and out.
 *
 * @param n  The window in samples, at most 96. (in)
 *
 * @return
 *   The pitch, 0..1 (0.5 when nothing sounds).
 *
 * Until 02.12.2026 the newest sample came in at full weight, so the mean jumped every 80 ms, and some scenes
 * read the ring from its write head -- the oldest sample, the next to be overwritten (docs/engine-internals.md (78)).
 **/
float melodyWindow(float n)
{
    int hi = int(audioMelodyHead * 96.0 + 0.5) % 96;
    float ph = clamp(audioMelodyPhase, 0.0, 1.0);
    float s = 0.0, w = 0.0;
    for (int j = 0; j < 96; ++j) {
        float a = float(j) + ph;
        if (a >= n)
            break;
        float m = audioMelody[(hi + 95 - j) % 96];
        float wj = smoothstep(0.0, 2.0, a) * (n - a) * step(0.001, m);
        s += wj * m;
        w += wj;
    }
    float w0 = 0.025 * n * n; // the prior: 5 % of the full window's weight
    return (s + 0.5 * w0) / (w + w0);
}

/**  The melody's recent mean: the sounding samples of the ring, triangle-weighted toward the newest.
 *
 * @return
 *   The pitch, 0..1 (0.5 when nothing sounds).
 **/
float melodyMean()
{
    return melodyWindow(48.0);
}

void main()
{
    vec2 p = screenP();
    float fh = famHue();
    float vh = fract(0.78 + 0.3 * (fract(fh - 0.78 + 0.5) - 0.5));
    float NV = floor(3.0 + 2.0 * clamp(veilP, 0.0, 1.0));
    float dark = 0.4 + 0.45 * clamp(bandP, 0.0, 1.0);
    float run = 0.3 * sceneTime + 1.2 * audioAdvance;
    float drift = 0.02 * sceneTime + 0.08 * audioAdvance;
    float spacing = 0.05 + 0.1 * (1.0 - melodyMean());
    float glow = 0.6 + 0.6 * clamp(audioSwell, 0.0, 1.0);
    vec3 col = famCol(vh, 0.45) * 0.06 * (0.6 + 0.8 * fbm(1.5 * p + 0.1 * drift));   // the haze
    for (int k = 0; k < 5; ++k) {
        float fk = float(k);
        if (fk >= NV) break;
        float w = p.y - 0.8 * ((fk + 0.5) / NV - 0.5) + 0.12 * sin(1.3 * p.x + drift + 2.0 * fk) + 0.08 * (fbm(vec2(1.2 * p.x, fk) + 0.3 * drift) - 0.5);
        float veil = exp(-pow(w / (0.05 + 0.03 * sin(fk + drift)), 2.0));
        col += famLight(vh, 0.3 + 0.4 * fk / NV, 0.25) * veil * 0.35;
    }
    // the striations: a travelling wave along the discharge's curved axis
    float u = p.x + 0.08 * sin(2.0 * p.y + 0.5 * drift);
    float band = smoothstep(0.25, 0.75, 0.5 + 0.5 * cos(6.2831853 * (u / spacing - 0.2 * run)));
    col *= (1.0 - dark) + dark * band;
    col *= glow;
    finish(famExpose(col, 1.85, 0.70, 0.00, fh));
}
