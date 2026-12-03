//@doc
 * @brief MELODY GEODESICS: the photo flowing along geodesics on a bumpy surface, steered by the melody -- the
 * surface's hills and hollows bend every straight line the way lenses bend light, so a field of parallel paths
 * converges, crosses and spreads again; the melody turns the direction they set out in, higher notes one way, lower
 * notes the other (its pitch smoothed over the last notes).  The photo streams along the bent paths and the hills
 * wander slowly, so the flow keeps finding new courses.
 *
 * Audio Reactivity (structure, not only light):
 *   audioMelody     -> the paths' heading follows the smoothed melody
 *   audioAdvance    -> the photo streams (integrated)
 *   audioKick       -> the hilltops flash (light)
 *
 * Knobs: hillsP (the hills' strength), streakP (the streaks' length), photoP (photo share), hueP.
//@params hillsP streakP photoP
//@audio audioMelody[96] audioMelodyHead audioMelodyPhase audioKick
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
        float wj = smoothstep(0.0, 12.0, a) * (n - a) * step(0.001, m);
        s += wj * m;
        w += wj;
    }
    float w0 = 0.025 * n * n; // the prior: 5 % of the full window's weight
    return (s + 0.5 * w0) / (w + w0);
}

/**  The melody, smoothed: a triangle-weighted mean of the newest samples of the ring that hold a pitch.
 *
 * @return
 *   The smoothed pitch (0..1), or 0.5 when none sounds.
 **/
float smoothNote()
{
    // (a sample comes in over twelve steps -- a second -- and the window is 48: the heading turns the whole
    // picture's flow, and with a sample at full weight after two steps a note after a rest swung it by half a
    // radian in five frames; 12 jumps in 78 s on the calm bench, 03.12.2026)
    return melodyWindow(48.0);
}

/**  The direction of the paths at a point: a heading bent by the hills' slopes (a geodesic's turn follows the
 * curvature it crosses).
 *
 * @param x       The point. (in)
 * @param head    The heading angle. (in)
 * @param hills   The hills' strength. (in)
 *
 * @return
 *   The unit direction.
 **/
vec2 pathDir(vec2 x, float head, float hills)
{
    vec2 d = vec2(cos(head), sin(head));
    vec2 g = vec2(0.0);
    for (int i = 0; i < 5; ++i) {
        float fi = float(i);
        vec2 c = vec2(0.6 * sin(0.031 * sceneTime + 2.1 * fi), 0.35 * cos(0.027 * sceneTime + 1.7 * fi));
        vec2 q = x - c;
        float r2 = dot(q, q);
        g += (mod(fi, 2.0) < 0.5 ? 1.0 : -1.0) * q * exp(-r2 / 0.03);   // hills and hollows
    }
    return normalize(d + hills * vec2(-g.y, g.x) * 8.0 + hills * g * 3.0);
}

void main()
{
    vec2 p = screenP();
    float head = 3.14159265 * (smoothNote() - 0.5) * 1.6;
    float hills = 0.3 + 0.7 * clamp(hillsP, 0.0, 1.0);
    float streak = 0.002 + 0.005 * clamp(streakP, 0.0, 1.0);
    float T = 0.15 * sceneTime + 0.4 * audioAdvance;
    vec3 col = vec3(0.0);
    for (int ph = 0; ph < 2; ++ph) {
        float f = fract(T + 0.5 * float(ph));
        float w = 1.0 - abs(2.0 * f - 1.0);
        vec2 x = p;
        vec3 acc = vec3(0.0);
        float ws = 0.0;
        for (int s = 0; s < 10; ++s) x -= pathDir(x, head, hills) * 0.014 * f;   // back along the bent path
        for (int s = 0; s < 3; ++s) {                           // and a short streak behind it
            acc += imgLod(x * 0.55 + 0.5, 0.4) * (1.0 - 0.25 * float(s));
            ws += 1.0 - 0.25 * float(s);
            x -= pathDir(x, head, hills) * streak;
        }
        col += w * acc / ws;
    }
    // the hilltops, faintly
    vec3 tone = imgPalette(0.4 + 0.03 * audioPhase);
    float tops = 0.0;
    for (int i = 0; i < 5; ++i) {
        float fi = float(i);
        vec2 c = vec2(0.6 * sin(0.031 * sceneTime + 2.1 * fi), 0.35 * cos(0.027 * sceneTime + 1.7 * fi));
        tops += exp(-dot(p - c, p - c) / 0.004) * (mod(fi, 2.0) < 0.5 ? 1.0 : 0.0);
    }
    col = mix(col * tone * 1.6, col, 0.6 + 0.4 * clamp(photoP, 0.0, 1.0));
    col += tone * tops * 0.2 * (0.4 + clamp(audioKick, 0.0, 1.0));
    finish(col * 1.08);
}
