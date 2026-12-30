//@doc
 *
 * @brief A basket woven three ways: broad splints of coloured wood come winding out of one whirl, right-handed, left-handed and
 * across, pass over and under each other in six-cornered stars and wind down into the other whirl; through the holes one looks
 * at a second, finer basket that glides the other way.
 *
 * Why it works: the logarithm of (z - a) / (z - b) makes a straight strip of the plane between the whirls, and a turn round
 * either is a step across the strip.  Three sets of parallel bands, a third of a turn apart, whose numbers add up to nought
 * never meet three at one place; each set closes after a turn round a whirl if its share of the turn is a whole number.  The plait
 * needs one rule only: the first set lies over the second everywhere, the second over the third, the third over the first; along
 * every splint over and under then alternate by themselves.  Since the three numbers add up to nought, the splints can be
 * pulled at three speeds that do so too, and the stars keep their shape while they travel.
 *
 * The music: the beats' energy pulls the splints through (integrated); the slow bass arches them, the swell loosens the plait.
 *
 * Knobs: bandsP how many splints, plaitP how close they lie, caneP grooves or an inlaid line on them, schemeP the palette.
//@params bandsP plaitP caneP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const float TURN = 6.2831853;                                 ///< A full turn.
const vec2  LAMP = vec2(-0.6, 0.8);                           ///< Where the light comes from.
vec2  gA;                                                     ///< How the first set's number grows over the screen.
vec2  gB;                                                     ///< The second's.
vec2  gC;                                                     ///< The third's.

/**  A product of complex numbers.
 *
 * @param a  One. (in)
 * @param b  The other. (in)
 *
 * @return
 *   The product.
 **/
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }

/**  A quotient of complex numbers.
 *
 * @param a  Above. (in)
 * @param b  Below. (in)
 *
 * @return
 *   The quotient.
 **/
vec2 cdiv(vec2 a, vec2 b) { return vec2(dot(a, b), a.y * b.x - a.x * b.y) / max(dot(b, b), 1e-14); }

/**  One splint of wood, lit.
 *
 * @param x     Across it, -1 at one edge .. 1 at the other. (in)
 * @param s     The way along it, a crossing every half. (in)
 * @param base  Its colour. (in)
 * @param mark  The colour of its inlaid line. (in)
 * @param g     How x's number grows over the screen. (in)
 * @param rise  Which way along it s grows. (in)
 * @param w     Half its breadth on the screen. (in)
 * @param px    A pixel. (in)
 *
 * @return
 *   The colour.
 **/
vec3 splint(float x, float s, vec3 base, vec3 mark, vec2 g, vec2 rise, float w, float px)
{
    float high = cos(TURN * s), fine = smoothstep(4.0 * px, 12.0 * px, w), arch = 0.75 + 0.4 * clamp(audioBassSlow, 0.0, 1.0);
    vec2  o = normalize(g);
    // two grooves, or one inlaid line
    float at = caneP < 0.5 ? abs(abs(x) - 0.62) : abs(x), gw = max(caneP < 0.5 ? 0.045 : 0.11, 1.3 * px / w), cut = smoothstep(gw + px / w, gw - px / w, at) * fine;
    float dent = caneP < 0.5 ? (abs(x) - 0.62) / gw * sign(x) * cut : 0.0;
    vec2  sl = -o * (0.30 * x + 0.55 * x * x * x + 0.9 * matRound(1.0 - abs(x), 0.16) * sign(x) - 0.9 * dent) + rise * (-sin(TURN * s)) * 0.50 * arch;
    vec3  n = matNormal(sl);
    vec3  c = matGrain(base, vec2(0.5 + 0.09 * x, 0.5 + 0.16 * abs(fract(0.25 * s) * 2.0 - 1.0)), 3.5, 0.13 * fine);
    c = mix(c, caneP < 0.5 ? c * 0.45 : mark, cut);
    vec3  col = 0.62 * matSatin(c, rise, n, 2.2) * 1.5 + 0.55 * matGloss(c, n, 0.20);
    col *= 0.98 + 0.26 * high;                                // it dives under the others into the shade
    return col * (0.45 + 0.55 * smoothstep(1.0, 1.0 - max(0.10, 2.0 * px / w), abs(x)));
}

/**  One basket: three sets of splints, and what they leave open.
 *
 * @param T     The three numbers of the place; they add up to nought. (in)
 * @param h     Half a splint's breadth, as a part of the distance of two. (in)
 * @param one   The distance of two splints on the screen. (in)
 * @param cA    The first set's colour. (in)
 * @param cB    The second's. (in)
 * @param cC    The third's. (in)
 * @param mark  The inlaid line's. (in)
 * @param px    A pixel. (in)
 * @param open  1 where nothing covers the place, 0 on a splint. (out)
 *
 * @return
 *   The colour.
 **/
vec3 basket(vec3 T, float h, float one, vec3 cA, vec3 cB, vec3 cC, vec3 mark, float px, out float open)
{
    vec3  f = T - floor(T) - 0.5, d = (h - abs(f)) * one;     // the distance to each splint's edge, positive on it
    float w = h * one;
    vec2  ra = normalize(gB + 0.5 * gA), rb = normalize(gC + 0.5 * gB), rc = normalize(gA + 0.5 * gC);
    vec3  a = splint(f.x / h, f.y + 0.5 * f.x, cA, mark, gA, ra, w, px), b = splint(f.y / h, f.z + 0.5 * f.y, cB, mark, gB, rb, w, px), c = splint(f.z / h, f.x + 0.5 * f.z, cC, mark, gC, rc, w, px);
    // the shadow of the one above on the one below, longer away from the lamp
    float soft = min(0.030, 0.55 * w), len = min(0.020, 0.40 * w);
    vec3  s = (abs(f + len * vec3(dot(gA, LAMP), dot(gB, LAMP), dot(gC, LAMP))) - h) * one;
    b *= mix(0.28, 1.0, smoothstep(-0.4 * soft, soft, s.x));
    c *= mix(0.28, 1.0, smoothstep(-0.4 * soft, soft, s.y));
    a *= mix(0.28, 1.0, smoothstep(-0.4 * soft, soft, s.z));
    // the first lies over the second, the second over the third, the third over the first; three never meet
    vec3  on = smoothstep(vec3(-px), vec3(px), d);
    open = (1.0 - on.x) * (1.0 - on.y) * (1.0 - on.z);
    float ka = on.x * (1.0 - on.z), kb = on.y * (1.0 - on.x), kc = on.z * (1.0 - on.y), sum = max(ka + kb + kc, 1e-4);
    return (a * ka + b * kb + c * kc) / sum;
}

/**  How deep a place lies in the shadow of a basket above it.
 *
 * @param T     The basket's three numbers at the place. (in)
 * @param h     Half a splint's breadth. (in)
 * @param one   The distance of two splints on the screen. (in)
 * @param far   How far above it lies, on the screen. (in)
 * @param soft  How soft the shadow is. (in)
 *
 * @return
 *   1 in full light .. 0.
 **/
float under(vec3 T, float h, float one, float far, float soft)
{
    vec3 U = T + far * vec3(dot(gA, LAMP), dot(gB, LAMP), dot(gC, LAMP)), f = (abs(U - floor(U) - 0.5) - h) * one;
    return smoothstep(-0.5 * soft, soft, min(f.x, min(f.y, f.z)));
}

void main()
{
    float t = 0.115 * sceneTime + 0.18 * audioAdvance, px = 1.0 / resolution.y;
    vec2  p = screenP();
    float seat = TURN * startSeed.x + 0.045 * sceneTime, apart = 0.50 * (1.0 + 0.22 * sin(0.057 * sceneTime + TURN * startSeed.y));
    vec2  arm = vec2(1.35, 0.8) * apart * vec2(cos(seat), sin(seat)), mid = 0.12 * vec2(sin(0.041 * sceneTime + 1.0), 0.6 * cos(0.033 * sceneTime));
    vec2  a = mid + arm, b = mid - arm, da = p - a, db = p - b, w = cdiv(da, db), dl = cdiv(a - b, cmul(da, db));
    float lr = 0.5 * log(max(dot(w, w), 1e-14)), th = atan(w.y, w.x);
    // whole numbers of splints round a whirl, and the slants that set them a third of a turn apart
    vec3  n = bandsP < 0.34 ? vec3(5.0, -1.0, -4.0) : bandsP < 0.67 ? vec3(4.0, 1.0, -5.0) : vec3(6.0, -2.0, -4.0);
    float sl = -(2.0 * n.y + n.x) / 1.7320508, len = sqrt(n.x * n.x + sl * sl);
    vec3  m = vec3(sl, -0.5 * sl + 0.8660254 * n.x, -0.5 * sl - 0.8660254 * n.x);
    vec2  gr = vec2(dl.x, -dl.y), gt = vec2(dl.y, dl.x);
    vec3  T = (n * th + m * lr) / TURN;
    gA = (n.x * gt + m.x * gr) / TURN; gB = (n.y * gt + m.y * gr) / TURN; gC = (n.z * gt + m.z * gr) / TURN;
    float one = 1.0 / max(length(gA), 1e-4), loose = 0.010 * clamp(audioSwell, 0.0, 1.0) + 0.006 * sin(0.4 * t), h = mix(0.135, 0.158, plaitP) - loose;
    vec3  c0 = palOf(0.0), c1 = palOf(1.0), c2 = palOf(2.0), c3 = palOf(3.0), c4 = palOf(4.0);
    vec3  pull = vec3(0.62, 0.25, -0.87) * t, T1 = T + pull;
    pull = vec3(-0.70, -0.55, 1.25) * t;
    vec3  T2 = 2.0 * T + pull + vec3(0.31, 0.17, -0.48);
    float hole, hole2;
    vec3  col = basket(T1, h, one, c1 * 1.05, c2, mix(c4, c3, 0.17) * 0.92, c3, px, hole);
    if (hole > 0.001)
    {
        // the second basket, twice as fine, in the shade of the first; behind it a lit cloth
        gA *= 2.0; gB *= 2.0; gC *= 2.0;
        vec3  low = basket(T2, 0.150, 0.5 * one, mix(c1, c0, 0.45), mix(c1, c2, 0.35) * 0.75, mix(c3, c0, 0.12) * 0.85, c4, px, hole2);
        // the floor: a pleated cloth that runs round the whirls with the finer basket
        float pl = 2.0 * (T2.x - T2.y) + 0.5 * t, pf = 2.0 * (pl - floor(pl)) - 1.0;
        vec2  pg = normalize(gA - gB);
        vec3  pn = matNormal(-pg * (0.75 * pf + 0.3 * pf * pf * pf)), tone = mix(c1, c3, 0.30) * 0.85;
        vec3  cloth = 0.80 * matSatin(tone, vec2(-pg.y, pg.x), pn, 2.2) * 1.3 + 0.45 * matGloss(tone, pn, 0.5);
        cloth *= 0.55 + 0.45 * smoothstep(1.0, 0.7, abs(pf));
        cloth *= 0.35 + 0.65 * under(T2, 0.150, 0.5 * one, min(0.012, 0.08 * one), min(0.020, 0.10 * one));
        low = mix(low, cloth, hole2);
        gA *= 0.5; gB *= 0.5; gC *= 0.5;
        low *= mix(0.30, 1.0, under(T1, h, one, min(0.040, 0.16 * one), min(0.050, 0.16 * one)));
        col = mix(col, low, hole);
    }
    col = mix(col, 0.34 * c1 + 0.20 * c2 + 0.12 * c4, smoothstep(18.0 * px, 7.0 * px, one));
    // a turned knob closes the basket's bottom
    float R = 0.024, r = min(length(da), length(db));
    vec2  q = length(da) < length(db) ? da : db;
    if (r < 2.5 * R)
    {
        float e = r / R;
        vec3  knob = matGloss(c3, matNormal(-q / R * 1.1 * e / sqrt(max(1.0 - 0.85 * min(e * e, 1.0), 0.12))), 0.08);
        col *= mix(0.35, 1.0, smoothstep(0.9, 2.2, e));
        col = mix(col, knob, smoothstep(px, -px, r - R));
    }
    matFinish(col);
}
