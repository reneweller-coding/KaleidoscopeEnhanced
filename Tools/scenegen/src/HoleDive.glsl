//@doc
 *
 * @brief A dive through sponge after sponge of bent laminated wood: every lattice is glued from many veneers that run
 * round its holes and carved along every hole with a border of eggs, cut lozenges or slanting flutes; through its holes
 * lie the next ones, ever smaller, down to a warm light.  A lattice comes up, its holes widen, its webs grow slender,
 * the eye slips through one of its holes, and at the bottom a new one opens.
 *
 * Why it works: the holes are the cells of a lattice's own scattered points with their corners filled in, so the webs run
 * on without an end and no hole ever tears into another; and the lines at even distance from the webs' middle are the
 * veneers.  How wide a hole is follows from how near the lattice has come: shut at the bottom, wide open at the eye.
 * Every one is laid so that the middle of a hole comes to the picture's middle in the moment it reaches the eye; then
 * nearly all of it has already left the picture, and the last of its webs run out thin.  The carved borders are counted by the
 * angle round the hole, a whole number of pieces each, so they close and may run slowly round it.
 *
 * The music: the beats' energy carries the dive (integrated); the slow bass swells the webs; the swell opens the holes;
 * the lattices turn slowly against each other.
 *
 * Knobs: sizeP the holes' size, webP how stout the webs are, plyP how the veneers follow each other, schemeP the palette.
//@params sizeP webP plyP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const float PLATES = 7.0;                                     ///< So many plates lie between the ground and the eye.

/**  The middle of a hole: every one wanders a little round a place of its own.
 *
 * @param c     The hole's cell, whole numbers. (in)
 * @param seed  The plate's own number. (in)
 *
 * @return
 *   The place.
 **/
vec2 spotOf(vec2 c, float seed)
{
    vec2 h = hash22(c + seed), w = fract(vec2(0.0334, 0.0302) * sceneTime + 6.366 * h + vec2(0.0, 0.25)) * 2.0 - 1.0;
    return c + 0.5 + 0.30 * (2.0 * h - 1.0) - 0.24 * w * (1.0 - abs(w));   // two parabolas, as good as a sine
}

/**  One hole of a plate: the way to its wall, with rounded corners.
 *
 * @param p     The place on the plate. (in)
 * @param k     The plate's number. (in)
 * @param soft  How round the corners are. (in)
 * @param out2  The way toward the nearest webs. (out)
 * @param wide  The same, but it dies away toward the middle of the hole, so nothing jumps there. (out)
 * @param who   The hole's number, 0..1. (out)
 * @param v     The place from the hole's middle. (out)
 *
 * @return
 *   The distance to the middle line of the webs, rounded.
 **/
float holeOf(vec2 p, float k, float soft, out vec2 out2, out vec2 wide, out float who, out vec2 v)
{
    ivec2 g = ivec2(floor(p));
    float seed = 7.0 * mod(k, 32.0) + 3.0, best = 1e3;
    vec2  mid = p;
    ivec2 bc = g;
    for (int i = 0; i < 9; ++i)
    {
        ivec2 c = g + ivec2(i - i / 3 * 3, i / 3) - 1;
        vec2  spot = spotOf(vec2(c), seed), d = p - spot;
        if (dot(d, d) < best) { best = dot(d, d); bc = c; mid = spot; }
    }
    who = hash21(vec2(bc) + seed + 50.0);
    v = p - mid;
    float sum = 0.0;
    float sum2 = 0.0;
    vec2  lean = vec2(0.0), lean2 = vec2(0.0);
    for (int i = 0; i < 25; ++i)
    {
        ivec2 o = ivec2(i - i / 5 * 5, i / 5) - 2;
        if (i == 12 || abs(o.x * o.y) == 4) continue;           // itself, and the far corners, which never touch it
        vec2  s = spotOf(vec2(bc + o), seed);
        vec2  to = s - mid;
        float l = length(to), d = 0.5 * l - dot(v, to) / l, w = exp(-d / soft), w2 = exp(-d / 0.20);
        sum += w;
        lean += w * to / l;
        sum2 += w2;
        lean2 += w2 * to / l;
    }
    out2 = lean / max(sum, 1e-9);
    wide = lean2 / max(sum2, 1e-9);
    return -soft * log(max(sum, 1e-9));
}

void main()
{
    float way = 0.16 * sceneTime + 0.36 * audioAdvance + 20.0 * startSeed.x;
    float lap = floor(way), part = way - lap;
    vec2  sp = screenP();
    vec2  eye = 0.16 * vec2(sin(0.071 * sceneTime + 6.28 * startSeed.y), cos(0.057 * sceneTime));
    const vec2 LAMP = vec2(-0.6, 0.8);
    float light = 1.0, done = 0.0;
    vec3  col = vec3(0.0);
    vec3  warm = palOf(4.0) * vec3(1.35, 1.0, 0.62);
    for (int i = 0; i < 8; ++i)
    {
        // from the eye downward: plate i has the age 1 .. 0
        float a = (PLATES - float(i) + part) / PLATES;
        if (a > 1.0) continue;
        float k = lap + float(i), kind = mod(k, 4.0);         // its number for ever
        float zoom = mix(9.5, 7.2, sizeP) * exp(-3.5 * a);    // so much of the plate the picture's height shows
        float ta = 6.2831853 * hash11(mod(k, 64.0) + 9.0) + (mod(k, 2.0) < 0.5 ? 0.03 : -0.03) * sceneTime;
        vec2  p = rot2(ta) * (sp - eye * (1.0 - a)) * zoom;
        // the eye goes through the middle of one of its holes, and steers there from beside it
        vec2  door = hash22(vec2(mod(k, 64.0), 4.0));
        p += spotOf(floor(37.0 * door), 7.0 * mod(k, 32.0) + 3.0) + 1.35 * (1.0 - a) * (1.0 - a) * (fract(91.0 * door) - 0.5);   // well before the eye it is on the way, so no beam stands in the middle
        float px = zoom / resolution.y, who;
        vec2  out2, wide, v;
        float soft = 0.075, d = holeOf(p, k, soft, out2, wide, who, v);
        // the webs: shut at the bottom, gone at the eye
        float stay = 1.0 - smoothstep(0.92, 1.0, a);            // right before the eye it goes out of the picture
        float web = mix(0.56, 0.060, pow(a, 0.40)) + (mix(-0.03, 0.05, webP) + 0.05 * clamp(audioBassSlow, 0.0, 1.0) - 0.05 * clamp(audioSwell, 0.0, 1.0)) * (1.0 - a);
        web -= 0.12 * smoothstep(0.86, 1.0, a);                 // the last thin webs run out before they reach the eye
        float e = web - d;                                    // positive on the plate
        float seen = smoothstep(-px, px, e);
        vec2  toWeb = rot2(-ta) * out2;
        toWeb /= max(length(toWeb), 1e-3);
        if (seen > 0.001)
        {
            // the web's cross-section is round, and every veneer stands a little proud of the next
            float x = clamp(e / max(web, 0.02), 0.0, 1.0), u = 1.0 - x, pu = px / max(web, 0.02);
            vec3  c1 = palOf(1.0), c2 = palOf(2.0), c3 = palOf(3.0), c4 = palOf(4.0), high1 = c1 * 0.80 / max(c1.r, max(c1.g, c1.b));
            // four plans that follow each other, each led by another colour
            vec3  broad = kind < 0.5 ? c1 : kind < 1.5 ? c2 : kind < 2.5 ? high1 : mix(c4 * vec3(1.05, 0.97, 0.86), high1, 0.16), other = kind < 0.5 ? c3 : kind < 1.5 ? c1 : kind < 2.5 ? c2 : c1, thin = kind < 2.5 ? c4 : c1;
            // the ivory is only the carved border: the web's broad back takes the second colour there, or the accent where that is a yellow, which goes to mustard in the shade
            vec3  back1 = kind < 2.5 ? broad * 0.86 : mix(c2, c3, smoothstep(0.56, 0.66, c2.g) * smoothstep(0.70, 0.80, c2.r));
            // from the hole inward: another colour, a thin pale line, the broad veneer, a second thin line, the back
            float b1 = mix(0.16, 0.30, plyP), b2 = b1 + 0.07, b3 = mix(0.74, 0.62, plyP), b4 = b3 + 0.05;
            // the carved border on the broad veneer runs round every hole: eggs, slanting flutes, cut lozenges, flutes
            bool  fluted = kind == 1.0 || kind == 3.0;
            float bm = 0.5 * (b2 + b3), bh = 0.5 * (b3 - b2), y = (x - bm) / bh, count = fluted ? 40.0 : 28.0, tall = bh * web / zoom;
            float grown = smoothstep(0.010, 0.026, tall) * smoothstep(0.02, 0.08, d), g = count * (atan(v.y, v.x) * 0.15915494 + (mod(k, 2.0) < 0.5 ? 0.008 : -0.008) * sceneTime) + (fluted ? 0.75 * y : 0.0);
            float f = 2.0 * fract(g) - 1.0, q = fluted ? max(abs(y) / 0.93, 0.0) : kind < 0.5 ? length(vec2(f / 0.84, y / 0.80)) : abs(f) / 0.96 + abs(y) / 0.92, py = max(pu / bh, px * count / 3.0);
            float body = smoothstep(1.0 + py, 1.0 - py, q) * grown;
            vec2  runs = vec2(-toWeb.y, toWeb.x), carved = fluted ? runs * -f * (0.35 + 0.75 * f * f) * 1.15 - toWeb * 0.9 * y * y * y * y * y : kind < 0.5 ? -(runs * f + toWeb * y) * 1.25 : -(runs * sign(f) * smoothstep(0.0, 0.12, abs(f)) + toWeb * sign(y) * smoothstep(0.0, 0.12, abs(y))) * 0.46;
            vec3  wood = mix(other, thin, smoothstep(-pu, pu, x - b1));
            wood = mix(wood, broad, smoothstep(-pu, pu, x - b2));
            wood = mix(wood, mix(thin, back1, smoothstep(0.86, 0.95, a)), smoothstep(-pu, pu, x - b3));
            wood = mix(wood, back1, smoothstep(-pu, pu, x - b4));
            float lod = clamp(log2(400.0 * px) + 1.5, 2.0, 6.0);
            wood = matGrain(wood, 0.5 + 0.23 * p, lod, 0.06);
            wood = mix(wood, kind < 0.5 ? c3 : kind < 1.5 ? c2 : kind < 2.5 ? c4 : broad, body);
            // the glue lines of the thinner sheets
            float ply = 60.0 * e, plyOn = smoothstep(0.30, 0.12, 60.0 * px) * (1.0 - grown * smoothstep(1.25, 1.05, abs(y)));
            wood *= 1.0 - 0.16 * plyOn * smoothstep(0.30, 0.50, abs(fract(ply) - 0.5));
            float step1 = x < b1 ? x / b1 : x < b2 ? (x - b1) / (b2 - b1) : x < b3 ? (x - b2) / (b3 - b2) : x < b4 ? (x - b3) / (b4 - b3) : (x - b4) / (1.0 - b4);
            vec2  slope = toWeb * (0.95 * u / sqrt(max(1.0 - 0.86 * u * u, 0.02)) + 0.35 * smoothstep(0.30, 0.0, step1) * smoothstep(0.040, 0.012, pu)) * smoothstep(0.0, 0.16, max(d, 0.0) + 0.02);
            slope = mix(slope, 0.45 * slope + carved, body);
            vec3  n = matNormal(slope);
            vec3  face = matGloss(wood, n, 0.24) + 0.10 * wood;
            // the ground of the border lies deeper, and every flute ends in a groove
            face *= mix(1.0, fluted ? 0.42 + 0.58 * smoothstep(1.0, 0.72, abs(f)) : mix(0.55, 1.0, max(smoothstep(1.0, 0.80, q), smoothstep(1.0, 1.9, q))), grown * smoothstep(1.0 + py, 1.0 - py, abs(y)));
            // what is light takes the colour of the wood round it in its shadows
            if (kind == 2.0) face += body * 0.26 * broad;
            if (kind == 3.0) face = max(face, 0.0) * (1.0 + 0.30 * smoothstep(0.75, 0.25, a)) + 0.05 * high1;
            // where one veneer ends the next lies in its shadow
            face *= mix(1.0, 0.62, smoothstep(0.14, 0.0, step1) * step(0.5 * b1, x) * smoothstep(0.040, 0.012, pu));
            // the light from below reaches the lips, and all of the lowest plates
            face += warm * (0.25 + wood) * 0.8 * smoothstep(0.10, 0.0, e) * (1.0 - smoothstep(0.1, 0.6, a));
            float shine = 1.0 - smoothstep(0.02, 0.40, a);
            face = mix(face, warm * (0.55 + 0.45 * smoothstep(0.3, 0.0, a)), 0.85 * shine);
            col += (1.0 - done) * seen * light * face;
            done += (1.0 - done) * seen;
        }
        if (done > 0.998) break;
        // the shadow it throws on the plate below, longer on the lamp's side
        float reach = (0.10 + 0.34 * smoothstep(-0.25, 1.0, dot(rot2(-ta) * wide, LAMP))) ;
        light *= mix(1.0, mix(mix(0.90, 0.60, smoothstep(0.15, 0.6, a)), 1.0, smoothstep(0.0, reach, -e)), stay);
    }
    col += (1.0 - done) * light * warm;
    matFinish(0.80 * col);
}
