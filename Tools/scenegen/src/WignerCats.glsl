//@doc
 * @brief WIGNER CATS: the phase space of a quantum particle that is in many places at once.  Every place is a round hill; and
 * between any two hills, exactly in the middle, there lies a field of ripples that no hill has made alone, heights and hollows
 * below zero, their crests along the line between the two, the finer the further the hills are apart (Schroedinger's cat, drawn by
 * Wigner's function).  The hills circle, each at its own pace, so every ripple field turns with its pair, runs across itself and
 * swells or thins.  The landscape is cut into terraces like layers of paper: above zero one world, below zero the other.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance     -> the hills' circling (integrated)
 *   audioHarmAdvance -> the ripples run across themselves (integrated)
 *   audioMidSlow     -> how high the ripples go against the hills
 *   audioSwell       -> the depth of the terraces' shadows
 *
 * Knobs: grainP (the quantum: how broad the hills and the ripples are), roamP (how far the hills circle), stepP (how many terraces), hueP.
//@params grainP roamP stepP
//@audio audioSwell audioMidSlow audioHarmAdvance
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
/**  A hill's middle: one in every cell of a wide grid, on a circle of its own.
 *
 * @param c  The cell. (in)
 *
 * @return
 *   The place, in cells.
 **/
vec2 hillAt(vec2 c)
{
    vec2  h = hash22(c + 7.5);
    float an = (0.5 + 0.5 * h.x) * (0.15 * sceneTime + 0.3 * audioAdvance) * (h.y < 0.5 ? 1.0 : -1.0) + 6.2831853 * fract(h.x * 13.7 + h.y);
    return c + 0.5 + (0.2 + 0.22 * clamp(roamP, 0.0, 1.0)) * (0.7 + 0.3 * h.y) * vec2(cos(an), sin(an));
}

void main()
{
    const float CELLS = 1.75;                                 // cells over the picture's height
    vec2  p = rot2(0.015 * sceneTime + 6.2831853 * startSeed.x) * screenP() * CELLS + 0.03 * vec2(sceneTime, -0.7 * sceneTime) + 40.0 * startSeed.yz;
    vec2  g = floor(p + 0.5), at[16];
    float quant = 0.044 + 0.024 * clamp(grainP, 0.0, 1.0);    // Planck's constant in this landscape
    float ripples = 0.95 + 0.4 * clamp(audioMidSlow, 0.0, 1.0);
    float high = 0.0, own1[16];
    vec2  rise = vec2(0.0);
    for (int i = 0; i < 16; ++i) {
        at[i] = hillAt(g + vec2(float(i % 4) - 2.0, float(i / 4) - 2.0));
        own1[i] = hash21(g + vec2(float(i % 4), float(i / 4)) + 3.3);
        vec2  d = p - at[i];
        float e = exp(-dot(d, d) / quant);
        high += e;
        rise -= 2.0 * d / quant * e;
    }
    for (int i = 0; i < 15; ++i) {
        for (int j = i + 1; j < 16; ++j) {
            vec2  d = p - 0.5 * (at[i] + at[j]);
            float e = dot(d, d) / quant;
            if (e > 5.0) continue;
            vec2  apart = at[i] - at[j];
            float far1 = length(apart), wave = 1.0 / quant;
            if (far1 > 1.62) continue;
            // pairs too far apart would ripple finer than the eye likes: they fade out
            float amp = ripples * smoothstep(1.62, 1.15, far1) * (exp(-e) - 0.0067);
            float turn = wave * (d.x * apart.y - d.y * apart.x) + 1.7 * audioHarmAdvance + 0.5 * sceneTime + 6.2831853 * (own1[i] + own1[j]);
            float c = cos(turn), s = sin(turn);
            high += amp * c;
            rise += amp * (-2.0 * d / quant * c - s * wave * vec2(apart.y, -apart.x));
        }
    }
    // terraces
    float steps = 2.6 + 1.6 * clamp(stepP, 0.0, 1.0);
    float h = steps * high / (1.0 + 0.35 * abs(high)) + 0.5, k = floor(h), f = h - k;
    float slope = steps * length(rise) / pow(1.0 + 0.35 * abs(high), 2.0);
    float px = max(slope * CELLS / resolution.y, 1e-4);       // a pixel's share of a terrace
    float fh = famHue();
    vec3  col = vec3(0.0);
    for (int i = 0; i < 2; ++i) {
        float n = i == 0 ? k : k - 1.0;                       // the terrace, and the one below it for the edge's pixel
        float edge = i == 0 ? 1.0 : 1.0 - smoothstep(0.0, 1.5 * px, f);
        if (edge <= 0.0) break;
        float who = hash11(n * 1.3 + 11.7);
        vec3  photo = richOf(0.5 + rot2(2.4 * n) * (0.34 * p + 0.03 * n * vec2(cos(0.05 * sceneTime + n), sin(0.05 * sceneTime + n))) + who, 1.9);
        vec3  tint = n > 0.5 ? mix(famCol(fract(fh + 0.03), 0.4), famLight(fh, 0.6, 0.85), clamp((n - 1.0) / 2.5, 0.0, 1.0))
                   : n > -0.5 ? famCol(fract(fh + 0.5), 0.5) * 0.45 : famCol(fract(fh + 0.42), 0.5 - 0.3 * n);
        vec3  c = mix(photo, tint * (0.22 + 1.15 * luma(photo)), 0.58);
        c *= n > 0.5 ? 0.85 + 0.1 * n : n > -0.5 ? 0.7 : 0.8 - 0.1 * (n + 1.0);
        // the terrace above throws a shadow, the terrace's own edge catches the light
        float wide = 1.0 / max(slope, 0.5);                   // the plane's way over one terrace here
        vec2  up = rise / max(length(rise), 1e-4);
        float sun = dot(up, rot2(0.015 * sceneTime + 6.2831853 * startSeed.x) * vec2(0.6, -0.8));
        float over = i == 0 ? (1.0 - f) * wide : 0.0, own = i == 0 ? f * wide : wide;
        c *= 1.0 - (0.3 + 0.35 * clamp(audioSwell, 0.0, 1.0)) * exp(-over / 0.05) * (0.75 - 0.25 * sun);
        c *= 1.0 + 0.3 * exp(-own / 0.02) * (0.7 + 0.5 * sun);
        col = i == 0 ? c : mix(col, c, edge);
    }
    finish(col);
}
