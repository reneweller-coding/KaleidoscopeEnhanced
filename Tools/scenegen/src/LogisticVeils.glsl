//@doc
 * @brief LOGISTIC VEILS: the bifurcation diagram of the logistic map x -> r x (1 - x) hung as veils -- each column a
 * value of r, its brightness the density of the orbit there: one bright thread splitting in two, four, eight,
 * dissolving into the chaotic veils with their dark windows of order.  Mirrored about the middle and rolling
 * endlessly sideways through the parameter range, as if the curtains were drawn past.  The veils glow in the
 * photo's colours.
 *
 * Audio Reactivity (structure, not only light):
 *   audioSwell      -> the range of r shown: quiet music lingers in the period doublings, loud music in the chaos
 *   audioDropSlow   -> a drop lights the veils up (light, eased)
 *   audioAdvance    -> the curtains roll (integrated)
 *   audioKick       -> the threads flash (light)
 *
 * Knobs: spanP (how wide a range of r), glowP (how soft the threads are), photoP (photo share), hueP.
//@params spanP glowP photoP
//@audio audioSwell audioKick audioDropSlow
//@body
void main()
{
    vec2 p = screenP();
    vec2 q = vec2(p.x, abs(p.y));
    // the window of r: a slow back and forth between 2.9 and 4, pushed toward the chaos by the music
    float roll = 0.5 + 0.5 * sin(0.02 * sceneTime + 0.004 * audioAdvance);
    float lo = 3.35 + 0.35 * roll * (0.6 + 0.4 * clamp(audioSwell, 0.0, 1.0));   // always reaching into the chaos
    float span = 0.2 + 0.4 * clamp(spanP, 0.0, 1.0);
    float r = clamp(lo + (q.x / 1.7777778 + 0.5) * span, 2.5, 4.0);
    float y = 1.0 - q.y * 2.0;                                  // x of the map, 0 at the edges .. 1 in the middle
    float pix = 2.0 / resolution.y;
    // (at least 2.5 pixels since 04.12.2026, 1.5 until then: in the chaos the orbit's points are a new scatter every
    // frame, and a pixel and a half apart they sparkled -- the shimmer measure 1.06 on the catalogue bench)
    float sig = pix * (2.5 + 4.0 * clamp(glowP, 0.0, 1.0));
    // the orbit's density at this height: count the orbit points falling near it (after a run-in).  Every point
    // carries its sensitivity to the parameter, dx/dr; where the orbit is chaotic that grows without bound and the
    // point lands elsewhere for every small change of r -- every frame as the window rolls.  Such points are left out
    // and the veil shows what they average to: an even haze over the band the chaos fills, veined by the images of
    // the critical point, which stay smooth in r (since 04.12.2026: drawn as points the veils were a new scatter every
    // frame -- shimmer 1.05-1.06 on the catalogue bench, with 1.5 and with 2.5 pixels of blur).
    float x = 0.3;
    float dx = 0.0;
    for (int i = 0; i < 60; ++i) {
        dx = clamp(x * (1.0 - x) + r * (1.0 - 2.0 * x) * dx, -1e8, 1e8);
        x = r * x * (1.0 - x);
    }
    float dens = 0.0;
    float kept = 0.0;
    for (int i = 0; i < 160; ++i) {
        dx = clamp(x * (1.0 - x) + r * (1.0 - 2.0 * x) * dx, -1e8, 1e8);
        x = r * x * (1.0 - x);
        float k = 1.0 - smoothstep(20.0, 100.0, abs(dx));
        float d = (x - y) / sig;
        dens += exp(-d * d) * k;
        kept += k;
    }
    float chaos = 1.0 - kept / 160.0;
    // the band: between the first two images of the critical point, r/4 and f(r/4); as bright as the 160 points
    // spread evenly over it are on average
    float x1 = 0.25 * r;
    float x2 = r * x1 * (1.0 - x1);
    float band = smoothstep(x2 - 1.5 * sig, x2 + 1.5 * sig, y) * (1.0 - smoothstep(x1 - 1.5 * sig, x1 + 1.5 * sig, y));
    dens += chaos * band * 283.6 * sig / max(x1 - x2, 0.02);
    // its veins: the further images of the critical point, each as long as it is smooth in r
    float xc = 0.5;
    float dc = 0.0;
    for (int i = 0; i < 12; ++i) {
        dc = clamp(xc * (1.0 - xc) + r * (1.0 - 2.0 * xc) * dc, -1e8, 1e8);
        xc = r * xc * (1.0 - xc);
        float d = (xc - y) / sig;
        dens += exp(-d * d) * 2.0 * chaos * (1.0 - smoothstep(20.0, 100.0, abs(dc)));
    }
    dens = 1.0 - exp(-dens * 0.12);
    vec2 uv = p * 0.7 + 0.5 + vec2(0.0, 0.2 * (r - 3.4));
    vec3 photo = imgLod(uv, 1.0);
    vec3 tone = imgPalette(0.25 + 0.5 * (r - 2.9) + 0.03 * audioPhase);
    vec3 veil = mix(tone * 1.3, photo * 1.4, 0.3 + 0.5 * clamp(photoP, 0.0, 1.0));
    vec3 col = imgLod(uv, 3.0) * 0.08
               // (the kick and the eased drop at 40 % since 04.12.2026: 0.6 kick and 0.5 of the raw drop, V7d)
               + veil * dens * (0.8 + 0.32 * clamp(audioKick, 0.0, 1.0) * dens + 0.32 * clamp(audioDropSlow, 0.0, 1.0));
    finish(col);
}
