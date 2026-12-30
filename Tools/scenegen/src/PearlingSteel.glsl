//@doc
 *
 * @brief A whirl of steel discs without end: brushed in circles and tempered in colours, they rise out of a deep eye,
 * grow from grains of dust to shields as large as half the picture, and lie over one another like coins poured into a
 * funnel.  Every disc carries an hourglass of light, and all the hourglasses turn.
 *
 * Why it works: the discs' middles form a hexagonal lattice in the logarithm of the plane.  There a zoom and a turn are
 * one and the same thing, a shift, so the whirl feeds itself for ever.  The lattice closes round the eye because a whole
 * number of its steps makes exactly one turn.  The larger disc always lies over the smaller one, and as all of them grow
 * alike, nobody ever changes places.  Every third arm is fluted, and its discs turn.  Threads that were brushed in circles shine only across their run, so the light on
 * a disc is a double wedge that points at the lamp; every disc rocks a little like a coin that comes to rest, each at its
 * own moment, and its wedge swings along.
 *
 * The music: the beats' energy drives the whirl and carries the lamp round (integrated); the slow bass dishes the discs;
 * the swell tempers the steel further.
 *
 * Knobs: armsP how many arms cross, tintP how much tempered colour, bellP the shape of the discs' middles, schemeP the palette.
//@params armsP tintP bellP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const float TAU = 6.2831853;                                  ///< A full turn.

/**  More room between light and dark: what is bright stays, what lies in the middle grows deeper and purer.  The show's own
 * exposure lifts the whole picture afterwards, so its lights shine instead of standing there grey.
 *
 * @param c  The lit colour. (in)
 *
 * @return
 *   The same with more contrast.
 **/
vec3 richer(vec3 c)
{
    float l = luma(c), m = 0.5 * (l + max(c.r, max(c.g, c.b)));
    return max(mix(vec3(l), c, 1.12), 0.0) * (0.46 + 0.62 * smoothstep(0.05, 0.95, m));
}

/**  Turns a colour round the grey axis, as palOf() does with the harmony.
 *
 * @param c  The colour. (in)
 * @param a  The angle. (in)
 *
 * @return
 *   The turned colour.
 **/
vec3 hueTurn(vec3 c, float a)
{
    float ca = cos(a), sa = sin(a);
    vec3  g = vec3(0.57735027);
    return max(c * ca + cross(g, c) * sa + g * dot(g, c) * (1.0 - ca), 0.0);
}

/**  Takes the glare out of a pale colour: it grows a little deeper and more coloured, so that it stays a colour in the light.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The colour, deeper where it was pale.
 **/
vec3 deeper(vec3 c)
{
    // palOf() turns its colours a little with the harmony, sometimes quickly; the power would make a leap of it, so the
    // turn is taken out first and put back afterwards
    float turn0 = 0.10 * sin(hueP);
    c = hueTurn(c, -turn0);
    float k = smoothstep(0.35, 0.80, luma(c));
    return hueTurn(pow(clamp(c, 0.0, 1.0), vec3(1.0 + 2.1 * k)) * mix(1.0, 0.76, k), turn0);
}

/**  A disc of the whirl.
 *
 * @param g     Its place in the lattice, two whole numbers. (in)
 * @param a     The lattice's first step, in logarithm and angle. (in)
 * @param b     Its second step. (in)
 * @param from  Where the lattice stands now. (in)
 * @param over  How far a disc reaches, as a share of its way from the eye. (in)
 * @param R     Its radius. (out)
 *
 * @return
 *   Its middle, from the eye.
 **/
vec2 discAt(vec2 g, vec2 a, vec2 b, vec2 from, float over, out float R)
{
    vec2  c = g.x * a + g.y * b + from;
    float e = exp(c.x);
    R = over * e;
    return e * vec2(cos(c.y), sin(c.y));
}

void main()
{
    float t = 0.060 * sceneTime + 0.110 * audioAdvance, lamp = 2.2 + 0.20 * sceneTime + 0.34 * audioAdvance, side = startSeed.x < 0.5 ? -1.0 : 1.0, px = 1.0 / resolution.y;
    vec2  eye = vec2(0.34 * cos(0.041 * sceneTime + TAU * startSeed.y), 0.17 * sin(0.053 * sceneTime + TAU * startSeed.z)), p = screenP() - eye;
    p.x *= side;
    float r = max(length(p), 1e-5);
    vec2  zeta = vec2(log(r), atan(p.y, p.x));
    // a hexagonal lattice of which M steps one way and N the other way make one turn and lead back to the same distance
    float M = armsP < 0.36 ? 7.0 : armsP < 0.70 ? 8.0 : 9.0, N = armsP < 0.36 ? 4.0 : 5.0, s = TAU / sqrt(M * M + M * N + N * N);
    float phi = 1.5707963 - atan(0.8660254 * N, M + 0.5 * N);
    vec2  a = s * vec2(cos(phi), sin(phi)), b = s * vec2(cos(phi + 1.0471976), sin(phi + 1.0471976)), from = vec2(t, 0.42 * t);
    float over = 0.735 * s, det = a.x * b.y - a.y * b.x;
    vec2  z0 = zeta - from, g0 = floor(vec2(z0.x * b.y - z0.y * b.x, a.x * z0.y - a.y * z0.x) / det + 0.5), g = g0, bO = p;
    // the largest disc over a place lies on top
    float bR = 0.0, R;
    for (int j = -2; j <= 2; ++j)
        for (int i = -2; i <= 2; ++i)
        {
            vec2 h = g0 + vec2(i, j), o = p - discAt(h, a, b, from, over, R);
            if (R > bR && dot(o, o) < R * R) { bR = R; bO = o; g = h; }
        }
    // the discs above throw their shadow
    float dark = 1.0;
    vec2  toLamp = vec2(-0.6 * side, 0.8);
    for (int j = -2; j <= 2; ++j)
        for (int i = -2; i <= 2; ++i)
        {
            vec2 h = g0 + vec2(i, j), o = p - discAt(h, a, b, from, over, R);
            if (R <= bR * 1.0001) continue;
            float d = length(o) - R, far = length(o + toLamp * 0.16 * R) - R;
            dark = min(dark, 1.0 - 0.72 * smoothstep(0.24 * R, -0.10 * R, far));
            dark *= 0.62 + 0.38 * smoothstep(0.0, 0.07 * R, d);
        }
    if (bR <= 0.0) { matFinish(0.3 * palOf(1.0)); return; }
    vec2  q = bO / bR;                                        // the place on the disc, its radius 1
    float l = length(q), pw = px / bR, show = smoothstep(4.0, 14.0, 1.0 / pw);
    vec2  o = q / max(l, 1e-4);
    // which arm: the number is the same whichever way round the eye it is counted
    float num = g.x * N - g.y * M, arm = mod(num + 3000.0, 3.0);
    float who = hash11(mod(num * 7.0 + 5.0 * arm, 61.0) + 0.5);
    vec3  c1 = deeper(palOf(1.0)), c2 = deeper(palOf(2.0)), hot = palOf(3.0), pale = mix(deeper(palOf(4.0)), palOf(4.0), 0.45);
    vec3  tone = arm < 0.5 ? c1 : arm < 1.5 ? c2 : mix(pale, c1, 0.55) * 0.75;
    // tempered: straw, purple and blue follow one another toward the rim
    vec3  film = matFilm(0.95 + 0.75 * l + 0.30 * who + 0.20 * clamp(audioSwell, 0.0, 1.0));
    tone = mix(tone, film * (0.30 + 0.90 * luma(tone)), (0.10 + 0.32 * tintP) * smoothstep(0.35, 1.0, l));
    // the disc rocks: its normal goes round
    float roll = (who < 0.5 ? 0.42 : -0.42) * sceneTime + TAU * who + 0.9 * num;
    vec2  rock = 0.20 * vec2(cos(roll), sin(roll));
    float bell = mix(0.17, 0.27, bellP), step0 = 0.70, dish = 0.22 + 0.22 * clamp(audioBassSlow, 0.0, 1.0);
    // the profile: a bell in the middle, a wide bow, a groove, a flat rim with a rounded edge
    vec2  slope = -o * dish * (l - 0.45) - rock;
    float fromBell = l - bell, groove = l - step0;
    slope += o * 0.75 * exp(-pow(fromBell / 0.035, 2.0));
    // two of three arms are brushed in circles, the third is fluted and turns
    bool  fluted = arm > 1.5;
    float rings = 52.0, wave = cos(TAU * l * rings), fine = smoothstep(2.6, 6.0, 1.0 / (rings * pw));
    float spin = (who < 0.5 ? 0.22 : -0.22) * sceneTime + 0.30 * num, ray = 30.0 * (atan(o.y, o.x) + spin), flute = cos(ray), wideRay = smoothstep(4.0, 12.0, TAU * l / (30.0 * pw));
    if (fluted) slope += vec2(-o.y, o.x) * 0.55 * sin(ray) * wideRay * smoothstep(bell + 0.02, bell + 0.12, l) * smoothstep(step0 - 0.02, step0 - 0.10, l);
    else slope -= o * 0.10 * wave * fine;
    if (l < bell) slope = -o * 1.45 * pow(l / bell, 2.0) - 0.5 * rock;
    slope += o * 0.9 * (smoothstep(0.022, 0.0, abs(groove + 0.012)) - smoothstep(0.022, 0.0, abs(groove - 0.012)));
    slope -= o * 1.15 * matRound(1.0 - l, 0.035);
    slope.x *= side;                                          // back into the picture
    vec2  run = vec2(-o.y, o.x * side);
    vec3  n = matNormal(slope), lit;
    if (l < bell)
    {
        vec3 knob = arm > 1.5 ? hot : mix(tone, pale, 0.25);
        lit = arm > 1.5 ? matGloss(knob, n, 0.06) : matMetal(knob, n, 0.16) * 1.25 + 0.12 * knob;
        lit *= 0.55 + 0.45 * smoothstep(1.0, 0.80, l / bell);
    }
    else
    {
        vec3 satin = matSatin(tone, fluted ? vec2(o.x * side, o.y) : run, n, lamp + 0.5 * sin(0.7 * num)), polish = matMetal(tone, n, 0.30);
        lit = 1.35 * satin + 0.42 * polish;
        lit *= fluted ? 1.0 : mix(1.0, 0.90 + 0.10 * wave, fine);
        if (fluted) lit *= mix(1.0, 0.80 + 0.20 * flute, wideRay * step(l, step0 - 0.03));
        lit *= 0.62 + 0.38 * smoothstep(0.0, 0.05, abs(groove));
        lit *= 0.50 + 0.50 * smoothstep(0.0, 0.07, fromBell);
        // the edge is polished
        lit = mix(lit, matMetal(mix(tone, pale, 0.45), n, 0.14) * 1.2, smoothstep(0.030 + pw, 0.030 - pw, 1.0 - l));
    }
    lit = mix(0.50 * tone, lit, show);
    lit *= dark * mix(1.0, smoothstep(0.0, 2.0 * pw, 1.0 - l), show);
    // the eye glows
    lit = mix(lit, hot * 0.9, 0.85 * smoothstep(0.055, 0.004, r));
    matFinish(richer(1.42 * lit));
}
