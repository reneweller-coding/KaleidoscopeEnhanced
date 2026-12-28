//@doc
 * @brief THREE PRONG STRIPES: broad stripes over the whole plane whose direction field has places where three stripes meet instead
 * of two, and others where a stripe turns round on itself: the zeros and the poles of a quadratic differential, whose leaves (the
 * curves along which it is real) are the stripes' directions.  Six such places travel slowly; the stripes have to follow, they
 * bend, are cut off, grow on into gaps, join at the prongs and part there again, like the ridges of a fingertip that is
 * never finished.  The stripes are a field of the scene's own: every cell asks its neighbours along the direction to be like it
 * and those half a stripe across to be its opposite.  The light stripes are windows onto one world, the dark ones onto
 * another, and the two slide against each other.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance     -> the way of the six places and the worlds' sliding (integrated)
 *   audioHarmAdvance -> all directions turn together (integrated)
 *   audioBassSlow    -> the light stripes grow broader than the dark ones
 *   audioSwell       -> how round the stripes stand
 *
 * Knobs: wideP (the stripes' width), roamP (how far the places travel), hueP.
//@params wideP roamP
//@audio audioSwell audioBassSlow audioHarmAdvance
//@state 400 225 90
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
/**  The product of two complex numbers.
 *
 * @param a  The first. (in)
 * @param b  The second. (in)
 *
 * @return
 *   a times b.
 **/
vec2 cxMul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }

/**  The stripes' direction at a place: half the angle of a product of the places' directions.
 *
 * @param z  The place, in field heights from the middle. (in)
 *
 * @return
 *   A unit vector along the stripe (its sign means nothing).
 **/
vec2 leafAt(vec2 z)
{
    float t = 0.07 * sceneTime + 0.2 * audioAdvance, far1 = 0.75 + 0.5 * clamp(roamP, 0.0, 1.0);
    vec2  f = vec2(1.0, 0.0);
    for (int k = 0; k < 6; ++k) {
        float n = float(k), side = mod(n, 2.0) < 0.5 ? 1.0 : -1.0;
        vec2  a = far1 * vec2(0.72 * cos(t * (0.6 + 0.09 * n) * side + 1.05 * n + 6.2831853 * startSeed.x), 0.42 * sin(t * (0.75 - 0.07 * n) + 2.3 * n + 6.2831853 * startSeed.y));
        vec2  d = z - a;
        d /= max(length(d), 1e-4);
        f = cxMul(f, vec2(d.x, side * d.y));
    }
    float an = -0.5 * atan(f.y, f.x) + 0.35 * audioHarmAdvance + 0.03 * sceneTime + 6.2831853 * startSeed.z;
    return vec2(cos(an), sin(an));
}

/**  One step of the field.
 *
 * @return
 *   The stripes, -1 to 1 (r).
 **/
vec4 stateStep()
{
    vec2  c = vec2(stCell()) + 0.5;
    float wide = 30.0 + 12.0 * clamp(wideP, 0.0, 1.0);        // cells from stripe to stripe
    vec2  t = leafAt((c - 0.5 * stateRes) / stateRes.y), n = vec2(-t.y, t.x);
    if (stateFrame < 0.5) return vec4(cos(6.2831853 * dot(c, vec2(0.6, 0.8)) / wide), 0.0, 0.0, 1.0);
    float own = stAt(stCell()).r, sum = 0.0;
    for (int i = -1; i <= 1; ++i) {
        float s = float(i) * 0.3 * wide;
        sum -= stLin(c + s * t + 0.5 * wide * n).r + stLin(c + s * t - 0.5 * wide * n).r;
        sum += 0.6 * (stLin(c + s * t + wide * n).r + stLin(c + s * t - wide * n).r);
    }
    for (int i = 1; i <= 3; ++i) {
        float s = float(i) * 0.19 * wide;
        sum += stLin(c + s * t).r + stLin(c - s * t).r;
    }
    sum += 0.6 * (stLin(c + 0.14 * wide * n).r + stLin(c - 0.14 * wide * n).r);
    float want = tanh(0.3 * sum + 0.55 * (clamp(audioBassSlow, 0.0, 1.0) - 0.25));
    return vec4(mix(own, want, 0.055), 0.0, 0.0, 1.0);
}

/**  The stripes' height at a place, by a cubic spline, so that their edges run round.
 *
 * @param c  The place in cells. (in)
 *
 * @return
 *   The height, -1 to 1.
 **/
float ridgeAt(vec2 c)
{
    vec2 q = c - 0.5, k = floor(q), f = q - k, g = 1.0 - f;
    vec2 w0 = g * g * g / 6.0, w1 = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f), w2 = 2.0 / 3.0 - 0.5 * g * g * (2.0 - g), w3 = f * f * f / 6.0;
    vec2 a = w0 + w1, b = w2 + w3, at0 = k - 0.5 + w1 / a, at1 = k + 1.5 + w3 / b;
    return a.y * (a.x * stLin(at0).r + b.x * stLin(vec2(at1.x, at0.y)).r) + b.y * (a.x * stLin(vec2(at0.x, at1.y)).r + b.x * stLin(at1).r);
}

void main()
{
    if (statePass == 1) { fragColor = stateStep(); return; }
    vec2  p = screenP();
    vec2  c = (0.84 * p) * stateRes.y + 0.5 * stateRes;
    float h = ridgeAt(c), e = 2.5;
    vec2  rise = vec2(ridgeAt(c + vec2(e, 0.0)) - ridgeAt(c - vec2(e, 0.0)), ridgeAt(c + vec2(0.0, e)) - ridgeAt(c - vec2(0.0, e))) / (2.0 * e);
    float steep = max(length(rise), 1e-3), px = 0.84 * stateRes.y / resolution.y;
    float way = h / steep;                                    // cells to the stripe's edge
    float run = 0.03 * sceneTime + 0.08 * audioAdvance, fh = famHue();
    vec2  slide = run * vec2(cos(6.28 * startSeed.x), sin(6.28 * startSeed.x));
    float high = 0.6 + 0.7 * clamp(audioSwell, 0.0, 1.0);
    float light = dot(rise, vec2(0.6, -0.8)) * 7.0;
    vec3  one = richOf(0.5 + 0.62 * p + slide - 0.12 * rise, 1.8), two = richOf(0.2 + 0.62 * rot2(1.1) * p - slide + 0.12 * rise, 1.8);
    one *= 1.4 / (0.45 + luma(one));                          // the photo's lights stay below white
    float where = 0.5 + 0.5 * sin(2.1 * p.x + 1.7 * p.y + 5.0 * run);
    vec3  up = mix(one, mix(famCol(fh, 0.2), famLight(fract(fh + 0.08), 0.6, 0.65), smoothstep(0.3, 0.8, where)) * (0.25 + 1.1 * luma(one)), 0.58);
    vec3  low = mix(two, mix(famCol(fract(fh + 0.48), 0.4), famCol(fract(fh + 0.6), 0.6), smoothstep(0.3, 0.8, where)) * (0.12 + 0.9 * luma(two)), 0.6) * 0.55;
    up *= clamp(0.85 - high * light + 0.25 * h, 0.3, 1.9);
    low *= clamp(0.95 + 0.7 * high * light, 0.3, 1.8) * (0.45 + 0.55 * smoothstep(0.0, 5.5, -way));
    vec3  col = mix(low, up, smoothstep(-0.8 * px, 0.8 * px, way));
    finish(col);
}
