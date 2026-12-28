//@doc
 * @brief PIVOT FIELDS: round fields that are watered by turning arms, seen from so high above that only their geometry is
 * left.  Circles of many sizes lie packed as closely as circles can (four large ones, then again and again the largest
 * that still fits, on a plane that closes on itself), each with one to three arms that sweep round at their own pace, some
 * this way, some that.  An arm cuts what is ripe: behind it lies bare ground, out of which the next crop grows in rings
 * that broaden until they touch.  Every arm sows its own colour, so whole sectors of colour go round, each a slope from
 * dark to full.  The gaps between the circles are cut into fields of stripes that slide.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance, audioPhase -> the arms' turning (integrated)
 *   audioSpectrumSlow        -> how fast the crop of each circle broadens behind the arm: large circles go by the bass
 *   audioSwell               -> how strongly the rings stand out
 *
 * Knobs: sizeP (how large the circles are), armsP (more or fewer arms), ringP (how broad the rings are), hueP.
//@params sizeP armsP ringP
//@audio audioSwell audioSpectrumSlow[32]
//@body
const vec2  LAMP = vec2(-0.55, 0.835);                        ///< Where the light comes from.
const float PI = 3.1415927;                                   ///< Half a turn.
const int   MANY = 26;                                        ///< So many circles lie in one piece of the plane.
/// The circles in a piece of the plane one by one that repeats itself: middle and radius.
const vec3  ROUND_FIELD[26] = vec3[26](
    vec3(0.7261, 0.0169, 0.2350), vec3(0.2977, 0.9295, 0.2000), vec3(0.9750, 0.6932, 0.1700), vec3(0.8114, 0.4114, 0.1500),
    vec3(0.3615, 0.4256, 0.3001), vec3(0.0577, 0.1382, 0.1181), vec3(0.6933, 0.6709, 0.1126), vec3(0.5268, 0.7681, 0.0802),
    vec3(0.0236, 0.9325, 0.0742), vec3(0.0089, 0.3182, 0.0684), vec3(0.0085, 0.4700, 0.0557), vec3(0.9155, 0.2356, 0.0543),
    vec3(0.1845, 0.7170, 0.0408), vec3(0.4647, 0.1017, 0.0398), vec3(0.6704, 0.2853, 0.0391), vec3(0.6751, 0.5293, 0.0302),
    vec3(0.8071, 0.5889, 0.0276), vec3(0.2039, 0.1376, 0.0282), vec3(0.7936, 0.7655, 0.0253), vec3(0.4246, 0.7441, 0.0247),
    vec3(0.0853, 0.8544, 0.0253), vec3(0.5131, 0.8708, 0.0233), vec3(0.0887, 0.0023, 0.0213), vec3(0.9831, 0.0197, 0.0220),
    vec3(0.9433, 0.8815, 0.0209), vec3(0.5614, 0.6747, 0.0194));

/**  A piece of the photo's world as a material: its lights held below white, mixed with a colour of the scene.
 *
 * @param uv    Where in the world. (in)
 * @param lod   The mip level. (in)
 * @param tint  The colour of the scene. (in)
 * @param k     How much of that colour, 0..1. (in)
 *
 * @return
 *   The material's colour.
 **/
vec3 skin(vec2 uv, float lod, vec3 tint, float k)
{
    vec3  c = richOf(uv, lod);
    float l = luma(c), m = 1.4 * l / (0.45 + l);
    c = max(mix(vec3(m), c * (m / max(l, 0.004)), 1.3), 0.0);
    return mix(c, tint * (0.06 + 1.25 * m), k);
}

/**  One of the crops' colours.
 *
 * @param fh  The family's hue. (in)
 * @param t   Which one, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 crop(float fh, float t)
{
    return t < 0.22 ? famCol(fract(fh + 0.02), 0.5) : t < 0.45 ? famCol(fract(fh + 0.46), 0.4) : t < 0.68 ? famLight(fh, 0.5, 0.75) : t < 0.85 ? famCol(fract(fh + 0.56), 0.6) * 0.8 : famLight(fract(fh + 0.46), 0.5, 0.5);
}

void main()
{
    float piece = 1.12 + 0.35 * clamp(sizeP, 0.0, 1.0);       // the piece's size on the screen
    float lean = 0.3 + 0.01 * sceneTime;
    vec2  p = (rot2(lean) * screenP() + vec2(0.017, 0.011) * sceneTime) / piece, lamp = rot2(lean) * LAMP;
    float run = 0.42 * sceneTime + 0.55 * audioAdvance + 0.25 * audioPhase;
    float px = 1.0 / (piece * resolution.y);
    float fh = famHue();

    float deep = -1.0, size = 0.1, who = 0.0;
    vec2  v = vec2(0.0);
    for (int i = 0; i < MANY; ++i) {
        vec2  d = p - ROUND_FIELD[i].xy, n = floor(d + 0.5);
        d -= n;
        float e = ROUND_FIELD[i].z - length(d);
        if (e > deep) { deep = e; size = ROUND_FIELD[i].z; v = d; who = hash21(n * 3.0 + vec2(float(i) * 1.37, 0.5)); }
    }
    vec3  col;
    float verge = 0.0045;                                     // the path round every field
    if (deep > verge) {
        float r = length(v), sgn = who < 0.5 ? 1.0 : -1.0;
        float many = size < 0.05 ? 1.0 : 1.0 + floor(2.99 * clamp(0.6 * fract(who * 7.7) + 0.4 * clamp(armsP, 0.0, 1.0), 0.0, 1.0));
        float pace = (0.34 + 0.5 * fract(who * 13.3)) * mix(1.5, 0.85, smoothstep(0.03, 0.25, size));
        float th = atan(v.y, v.x), turn = sgn * (6.2831853 * fract(who * 3.9) - th) / (2.0 * PI) + pace * run / (2.0 * PI);
        float s = turn * many, age = fract(s), arm = mod(floor(s), many);         // 0 where the arm has just been, 1 where it comes next
        float broad = (0.026 + 0.022 * clamp(ringP, 0.0, 1.0)) * mix(0.6, 1.1, smoothstep(0.03, 0.2, size));
        float rings = max(floor((size - verge) / broad), 1.0);
        broad = (size - verge) / rings;
        float ring = min(floor(r / broad), rings - 1.0), t = r / broad - ring;
        // the crop broadens from the middle of every ring
        float loud = clamp(1.5 * audioSpectrumSlow[int(1.0 + 20.0 * (1.0 - smoothstep(0.02, 0.26, size)))], 0.0, 1.0);
        float grown = 1.0 - exp(-age * (2.2 + 4.5 * loud) * (0.75 + 0.5 * hash11(ring + 9.0 * who)));
        float half1 = 0.5 * grown, off = abs(t - 0.5), soft = max(1.2 * px / broad, 0.02);
        float in1 = smoothstep(half1 + soft, half1 - soft, off);
        float pick = fract(who * 5.1 + 0.37 * arm), pick2 = fract(pick + 0.31 + 0.3 * step(0.5, fract(who * 23.0)));
        vec3  ripe = crop(fh, mod(ring, 2.0) < 0.5 ? pick : pick2);
        vec2  own = vec2(fract(who * 17.3 + 0.21 * arm), fract(who * 91.7));
        col = skin(own + 0.9 * v, 1.9, ripe, 0.58) * (0.45 + 0.65 * grown);
        float high = 0.35 + 0.5 * clamp(audioSwell, 0.0, 1.0);
        col *= 1.0 + high * dot(v / max(r, 1e-4), lamp) * (t < 0.5 ? -1.0 : 1.0) * smoothstep(0.0, max(half1, 0.02), off);
        vec3  soil = skin(own.yx + 0.7 * v, 2.6, famCol(fract(fh + 0.02), 0.3) * 0.5, 0.75) * 0.32;
        soil += famLight(fh, 0.5, 0.4) * 0.18 * exp(-age * many * 9.0);            // still wet from the arm
        col = mix(soil, col, in1);
        // the arm: the line the sector ends in
        float an = min(age, 1.0 - age) / many * 2.0 * PI, d = an < 1.57 ? r * sin(an) : r;
        float wide = 0.0035 + 0.012 * size, rod = smoothstep(wide + px, wide - px, d);
        col *= 0.35 + 0.65 * smoothstep(0.0, 0.028, d);
        float hub = 0.09 * size + 0.004;
        col = mix(col, famLight(fh, 0.5, 0.85) * (0.85 - 0.4 * smoothstep(0.0, wide, d)), rod);
        col = mix(col, famLight(fract(fh + 0.46), 0.5, 0.3) * (0.7 + 0.5 * dot(v / hub, lamp)), smoothstep(hub + px, hub - px, r));
        col *= 0.3 + 0.7 * smoothstep(verge, verge + 0.012, deep);
    } else if (deep > 0.0 - px) {
        col = famLight(fh, 0.5, 0.6) * 0.42;
    } else {
        // the fields between: stripes that slide, their directions changing from plot to plot
        vec2  q = rot2(0.6) * p * 6.0, c = floor(q), f = q - c;
        c = mod(c, 97.0);
        float h = hash21(c + 0.5), dirY = h < 0.5 ? f.x : f.y;
        float s = dirY * 3.0 + (fract(h * 7.0) < 0.5 ? 1.0 : -1.0) * 0.5 * run, stripe = floor(s), t = abs(s - stripe - 0.5);
        col = skin(0.4 * p + vec2(h, fract(h * 9.0)), 2.2, crop(fh, fract(h * 5.0 + 0.29 * mod(stripe, 2.0))), 0.65) * 0.85;
        col *= 0.55 + 0.45 * smoothstep(0.5, 0.42, t);
        vec2  e = min(f, 1.0 - f);
        col *= 0.4 + 0.6 * smoothstep(0.02, 0.05, min(e.x, e.y));
        col *= 0.4 + 0.6 * smoothstep(0.0, 0.012, -deep);
    }
    finish(col);
}
