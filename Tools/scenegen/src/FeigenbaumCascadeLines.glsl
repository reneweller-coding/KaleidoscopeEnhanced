//@doc
 * @brief FEIGENBAUM CASCADE LINES: the Feigenbaum diagram: the logistic map shows doublings as the parameter grows, all the way to chaos; the surface is filled with vertical strips of photo and the attractor of each strip as a density of points, and the parameter range wanders through the cascade.  The strips
 * take the photo's colours; the dots are the attractor's values for that strip's parameter, and where the orbit is
 * chaotic a haze over its band, veined by the images of the critical point.
 *
 * Audio Reactivity (structure, not only light):
 *   audioSwell   -> the parameter range moves over seconds (the picture sweeps through the cascade)
 *   audioAdvance -> the range wanders slowly (integrated)
 *
 * Knobs: sizeP (the width of the range), hueP.
//@params sizeP
//@audio audioSwell audioAdvance
//@body
void main()
{
    vec2 q = gl_FragCoord.xy / resolution;
    float w = 0.5 + 0.9 * clamp(sizeP, 0.0, 1.0);
    float cen = 3.2 + 0.4 * (0.5 + 0.5 * sin(0.02 * audioAdvance + 0.015 * sceneTime)) + 0.25 * clamp(audioSwell, 0.0, 1.0);
    float r = clamp(cen - 0.5 * w + w * q.x, 2.9, 3.999);
    float acc = 0.0;
    float sig = 0.006 + 0.01 * (1.0 - clamp(sizeP, 0.0, 1.0));
    // Every point is carried with its sensitivity to the parameter, dx/dr.  Where the orbit is chaotic that grows
    // without bound: the point lands elsewhere for every small change of r -- in every frame as the range wanders, and
    // from one pixel column to the next.  Such points are left out and shown as what they average to: a haze over the
    // chaotic band, veined by the images of the critical point, which stay smooth in r (since 04.12.2026: drawn as
    // points, the band was a new scatter every frame -- shimmer 1.04 with 14 points an orbit, 1.08 with 48, on the
    // catalogue bench with the event piece).
    float kept = 0.0;
    for (int o = 0; o < 3; ++o) {
        float x = 0.21 + 0.3 * float(o);
        float dx = 0.0;
        for (int i = 0; i < 60; ++i) {
            dx = clamp(x * (1.0 - x) + r * (1.0 - 2.0 * x) * dx, -1e8, 1e8);
            x = r * x * (1.0 - x);
        }
        for (int i = 0; i < 48; ++i) {
            dx = clamp(x * (1.0 - x) + r * (1.0 - 2.0 * x) * dx, -1e8, 1e8);
            x = r * x * (1.0 - x);
            float k = 1.0 - smoothstep(20.0, 100.0, abs(dx));
            float d = (q.y - (0.08 + 0.84 * x)) / sig;
            acc += exp(-d * d) * (14.0 / 48.0) * k;
            kept += k;
        }
    }
    float chaos = 1.0 - kept / 144.0;
    // the band the chaotic orbit fills: between the first two images of the critical point, r/4 and f(r/4); lit as
    // the 144 points spread evenly over it would light it on average
    float x1 = 0.25 * r;
    float x2 = r * x1 * (1.0 - x1);
    float y_lo = 0.08 + 0.84 * x2;
    float y_hi = 0.08 + 0.84 * x1;
    float band = smoothstep(y_lo - 1.5 * sig, y_lo + 1.5 * sig, q.y) * (1.0 - smoothstep(y_hi - 1.5 * sig, y_hi + 1.5 * sig, q.y));
    acc += chaos * band * 74.4 * sig / max(y_hi - y_lo, 0.05);
    // its veins: the further images of the critical point, each as long as it is smooth in r
    float xc = 0.5;
    float dc = 0.0;
    for (int i = 0; i < 12; ++i) {
        dc = clamp(xc * (1.0 - xc) + r * (1.0 - 2.0 * xc) * dc, -1e8, 1e8);
        xc = r * xc * (1.0 - xc);
        float d = (q.y - (0.08 + 0.84 * xc)) / sig;
        acc += exp(-d * d) * 0.6 * chaos * (1.0 - smoothstep(20.0, 100.0, abs(dc)));
    }
    vec2 p = vec2((q.x - 0.5) * resolution.x / resolution.y, q.y - 0.5);
    vec3 c = imgLod(vec2(q.x, q.y) * 0.85 + 0.075, 0.8);
    float strip = 0.5 + 0.5 * sin(80.0 * q.x);
    vec3 bg = c * 0.22;
    vec3 col = bg + c * (1.0 - exp(-acc * 0.5)) * 1.0 + vec3(1.0, 0.95, 0.8) * (1.0 - exp(-acc * 1.0)) * 0.06;
    finish(col);
}
