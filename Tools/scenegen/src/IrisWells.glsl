//@doc
 *
 * @brief A heap of lacquered irises in golden rings: the curved blades of one stand shut round a stone, then they fly open to the
 * rim, and in the deep well a second iris lies, wound the other way, which opens after it; both shut again, and the stone turns
 * out to be the next iris, comes up out of the well, spreads over the blades that let it through, and opens in its turn.
 *
 * Why it works: a blade's edge is a piece of a circle that turns about a pin on the rim, as in a camera.  Where such an
 * edge lies at a distance from the middle has one solution, so the blade that is uppermost at a place is found without a
 * search, and every edge has its true distance, its rounding and the shadow it throws on the blade below.  An iris has
 * three ages: a stone in the middle of an older one, a growing iris, an open ring that the next one covers; the old one
 * is taken away when the young one has just its size, so the coming up never ends and nothing jumps.  Every place has its own
 * clock, so somewhere an iris is always opening; between the studded ones lie quiet ones of plain lacquer, where the eye rests.
 *
 * The music: the beats' energy lets them grow and open (integrated); the swell opens the wells a little wider; the slow
 * bass arches the blades.
 *
 * Knobs: sizeP how large; bladeP how many blades; mixP how unequal in size; schemeP the palette.
//@params sizeP bladeP mixP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const vec3  GOLD = vec3(1.0, 0.67, 0.34);                      ///< The gold.
const float ARC = 0.95;                                        ///< The radius of a blade's edge; the ring of blades has 1.
const float INNER = 0.845;                                     ///< Where the ring of blades ends and the setting begins.
vec2 gLamp;                                                    ///< Toward the lamp, in the plane's directions.
mat2 gBack;                                                    ///< From the plane's directions to the picture's.

/**  Gold in the light: the room in it and a little of the lamp's own shine, so that it is never brown.
 *
 * @param n      The normal. (in)
 * @param rough  How rough. (in)
 *
 * @return
 *   The colour.
 **/
vec3 ore(vec3 n, float rough)
{
    return matMetal(GOLD, n, rough) * 0.95 + GOLD * (0.07 + 0.26 * max(dot(n, vec3(-0.4243, 0.5657, 0.7071)), 0.0));
}

/**  A bead under one clear lamp; no room mirrored in it, or it looks blotched.
 *
 * @param c  Its colour. (in)
 * @param n  The normal. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 beadOf(vec3 c, vec3 n)
{
    const vec3 L = vec3(-0.424, 0.565, 0.707);
    float spot = dot(vec3(2.0 * n.z * n.xy, 2.0 * n.z * n.z - 1.0), L);
    return c * (0.34 + 0.88 * max(dot(n, L), 0.0)) + vec3(1.0, 0.97, 0.92) * (0.60 * smoothstep(0.940, 0.988, spot) + 0.14 * smoothstep(0.3, 1.0, spot));
}

/**  A light colour that stays a colour in the light: a little deeper than the palette's.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The colour, deeper where it was pale.
 **/
vec3 deeper(vec3 c)
{
    float l = luma(c), k = smoothstep(0.45, 0.90, l);
    return max(mix(vec3(l), c, 1.0 + 0.9 * k), 0.0) * mix(1.0, 0.76, k);
}

/**  A strong colour of middle lightness: pale ones are deepened, dark ones left.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The colour.
 **/
vec3 rich(vec3 c)
{
    c.g *= 1.0 - 0.21 * smoothstep(0.25, 0.60, min(c.r, c.g) - c.b);   // yellow made darker is olive: it goes toward amber instead
    float l = luma(c);
    return max(mix(vec3(l), c, 1.0 + 0.7 * smoothstep(0.35, 0.75, l)), 0.0) * min(1.0, 0.52 / max(l, 0.01));
}

/**  The normal of a round stone.
 *
 * @param at    The place across it, -1..1 in both ways, in the plane's directions. (in)
 *
 * @return
 *   The normal, in the picture's directions.
 **/
vec3 domeOf(vec2 at) { return normalize(vec3(1.02 * (gBack * at), sqrt(max(1.05 - dot(at, at), 0.05)))); }

/**  How large an iris is.
 *
 * @param a  Its age, 0..3: a stone until 1, growing until 2, then its full size. (in)
 *
 * @return
 *   The radius.
 **/
float sizeAt(float a) { return 0.150 * smoothstep(0.0, 0.75, a) + 0.800 * smoothstep(0.95, 1.50, a); }

/**  How wide an iris stands open of itself: shut while it grows, then once wide open and shut again before the next one comes.
 *
 * @param a     Its age, 0..3. (in)
 * @param late  How much later: the inner iris follows the outer one. (in)
 *
 * @return
 *   0 shut, 1 wide open.
 **/
float wideAt(float a, float late) { return smoothstep(1.40 + late, 1.64 + late, a) * (1.0 - smoothstep(1.84 - 0.5 * late, 2.05 - 0.5 * late, a)); }

/**  An iris's site in the heap.
 *
 * @param g     Its place in the lattice. (in)
 * @param t     The clock. (in)
 * @param ph    Its own clock: the whole number counts the irises that came up here. (out)
 * @param off   Where its clock began. (out)
 * @param rate  How fast its clock goes. (out)
 * @param many  Its size. (out)
 *
 * @return
 *   Its middle.
 **/
vec2 siteAt(vec2 g, float t, out float ph, out float off, out float rate, out float many)
{
    vec2 h = hash22(g + 151.0);
    rate = 0.90 + 0.20 * h.x;
    off = 7.0 * h.y;
    ph = t * rate + off;
    many = mix(1.02, 0.94, mixP) + mix(0.08, 0.30, mixP) * fract(h.x * 17.0);
    return g + 0.5 + 0.26 * (hash22(g + 7.7) - 0.5);
}

/**  The ring of blades, its outer radius 1.
 *
 * @param q     The place from its middle. (in)
 * @param w     The radius of its opening. (in)
 * @param n     Its blades, an even number. (in)
 * @param wind  Which way it is wound, 1 or -1. (in)
 * @param one   The colour of every other blade. (in)
 * @param two   The colour of the ones between. (in)
 * @param inlay The colour of the studs or of the lines on the blades. (in)
 * @param work  0 studs, 1 plain lacquer, 2 reeds along the edge. (in)
 * @param pw    A pixel. (in)
 * @param hole  How far inside the opening the place lies; negative on the blades. (out)
 *
 * @return
 *   The lit colour; only right outside the opening.
 **/
vec3 blades(vec2 q, float w, float n, float wind, vec3 one, vec3 two, vec3 inlay, float work, float pw, out float hole)
{
    float r = max(length(q), 1e-3), a = wind * atan(q.y, q.x), c = ARC - w, part = 6.2831853 / n;
    float atRim = acos(clamp((1.0 + c * c - ARC * ARC) / (2.0 * c), -1.0, 1.0));
    float kn = floor((a + 3.14159265 + atRim) / part + 0.5) * part - atRim;
    hole = ARC - length(q - c * vec2(cos(kn), wind * sin(kn)));
    float phi = (a - acos(clamp((r * r + c * c - ARC * ARC) / (2.0 * r * c), -1.0, 1.0)) + atRim) / part, k = floor(phi);
    // this blade's edge circle and the next one's
    float a0 = k * part - atRim, a1 = a0 + part;
    vec2  c0 = c * vec2(cos(a0), wind * sin(a0)), c1 = c * vec2(cos(a1), wind * sin(a1)), out0 = q - c0;
    float e0 = length(out0) - ARC, e1 = ARC - length(q - c1), odd = k - 2.0 * floor(0.5 * k);
    out0 /= max(length(out0), 1e-3);
    // the blade is vaulted: it rises from its own edge and falls again until it dives under the next
    float arch = 1.0 + 0.35 * clamp(audioBassSlow, 0.0, 1.0);
    vec2  slope = 0.60 * arch * out0 * (1.0 - 2.4 * clamp(e0 / max(e0 + e1, 1e-3), 0.0, 1.0));
    vec2  to = -c0 / max(length(c0), 1e-3);
    float run = ARC * atan(wind * (to.x * out0.y - to.y * out0.x), dot(to, out0));
    vec3  own = odd < 0.5 ? one : two, skin = matGrain(own, 0.5 + vec2(0.10 * run, 0.55 * e0), 4.0, 0.10), col;
    if (work < 0.5)
    {
        // a row of studs along the edge, large outside, small toward the middle
        skin = mix(skin, mix(own, palOf(0.0), 0.55), smoothstep(-pw, pw, e0 - 0.235));
        float step1 = 0.118, at = (fract(run / step1) - 0.5) * step1, big = 0.041 * smoothstep(0.10, 0.55, r) * smoothstep(1.02, 0.90, r);
        vec2  g = vec2(at, e0 - 0.142);
        float rs = length(g), there = smoothstep(2.0 * pw, 5.0 * pw, big), stud = smoothstep(pw, -pw, rs - big) * there;
        vec2  round1 = vec2(-out0.y, out0.x) * wind * g.x + out0 * g.y;
        float ring = smoothstep(pw, -pw, abs(rs - big - 0.007) - 0.007) * there;
        vec3  nrm = matNormal(gBack * mix(slope, -1.5 * round1 / max(big, 1e-3) * min(rs / max(big, 1e-3), 1.0), stud));
        col = mix(matGloss(skin, nrm, 0.10), beadOf(inlay, nrm), stud);
        col = mix(col, ore(nrm, 0.35) * 0.8, ring * (1.0 - stud));
    }
    else if (work < 1.5)
    {
        // plain lacquer with one fine line let in
        float line1 = smoothstep(0.012 + pw, 0.012 - pw, abs(e0 - 0.165)) * smoothstep(0.012, 0.004, pw);
        col = matGloss(mix(skin, inlay, line1), matNormal(gBack * slope * 1.25), 0.22);
    }
    else
    {
        // reeds that run along the edge, light and dark by turns
        float reed = (e0 - 0.042) / 0.075, f = fract(reed) - 0.5, on = smoothstep(0.022, 0.008, pw);
        skin = mix(skin, mix(own, inlay, 0.55), on * (mod(floor(reed), 2.0) < 0.5 ? 0.0 : 1.0));
        col = matGloss(skin, matNormal(gBack * (slope - out0 * 1.9 * f * on)), 0.10) * mix(1.0, 0.45 + 0.55 * smoothstep(0.5, 0.34, abs(f)), on);
    }
    // the blade's lip is a golden roll, a dark crease behind it
    float lip = clamp(e0 / 0.042, 0.0, 1.0);
    col *= 0.45 + 0.55 * smoothstep(0.038, 0.078, e0);
    col = mix(col, ore(matNormal(gBack * out0 * 1.5 * (1.0 - 2.0 * lip)), 0.42) * mix(0.50, 1.0, smoothstep(0.05, 0.25, e0 + e1)), smoothstep(pw, -pw, e0 - 0.042));
    col *= mix(0.30, 1.0, smoothstep(0.0, 1.6 * pw, e0));
    // the shadow of the next blade, long on the side away from the lamp
    float over1 = ARC - length(q + gLamp * 0.085 - c1);
    col *= 0.22 + 0.78 * min(smoothstep(-0.03, 0.12, over1), smoothstep(0.0, 0.040, e1));
    return col;
}

/**  An iris in the light.
 *
 * @param q     The place from its middle. (in)
 * @param R     Its radius. (in)
 * @param a     Its age, 0..3. (in)
 * @param many  Its site's size. (in)
 * @param who   Its number. (in)
 * @param px    A pixel. (in)
 *
 * @return
 *   The colour.
 **/
vec3 irisOf(vec2 q, float R, float a, float many, float who, float px)
{
    float r = length(q), x = r / R, pw = px / R;
    vec2  er = q / max(r, 1e-4), side = vec2(-er.y, er.x);
    float class0 = floor(4.0 * fract(who * 7.13)), kind = floor(4.0 * fract(who * 31.7)), work = floor(3.0 * fract(who * 17.3 + 0.2));
    // strong colours in pairs, the light one only for pearls: it is precious when there is little of it
    vec3  light = deeper(palOf(4.0)), A = palOf(1.0), B = rich(palOf(2.0)), hot = rich(palOf(3.0)), low1 = mix(A, palOf(0.0), 0.55);
    A *= clamp(0.17 / max(luma(A), 0.01), 1.0, 1.8);
    vec3  one = class0 < 0.5 ? A : class0 < 1.5 ? B : class0 < 2.5 ? A : mix(hot, B, 0.25) * 0.85, two = class0 < 0.5 ? B : class0 < 1.5 ? low1 : class0 < 2.5 ? low1 : A;
    vec3  third = class0 < 0.5 ? hot : class0 < 1.5 ? hot : class0 < 2.5 ? B : light, gemCol = class0 < 0.5 ? hot : class0 < 1.5 ? A : class0 < 2.5 ? hot : B, col = vec3(0.0), gem;
    // a stone in a golden setting
    {
        // clear and polished: dark at the edge, alight within on the side away from the lamp, one round light on it
        float in1 = 0.84 * max(1.0 - smoothstep(0.155, 0.40, R / many), 0.02), rs = x / in1, g = (x - in1) / (0.19 * in1), pin = pw / in1;
        vec2  in2 = q / (R * in1);
        vec3  heart = mix(gemCol * 0.55, gemCol * 1.25, smoothstep(0.9, -0.7, dot(in2, gLamp)) * smoothstep(1.05, 0.55, rs));
        vec3  ng = domeOf(in2);
        gem = beadOf(heart, ng) + 0.15 * heart;
        gem = mix(gem, ore(matNormal(gBack * er * 1.6 * (1.0 - 2.0 * g)), 0.2), smoothstep(-pw, pw, x - in1)) * (0.45 + 0.55 * smoothstep(0.0, 0.08 * in1, abs(x - in1)));
    }
    float asIris = smoothstep(0.155, 0.40, R / many), left = 1.0 - asIris;
    if (asIris < 0.001) return gem;
    float n = (work == 1.0 ? 6.0 : 8.0) + 2.0 * floor(2.99 * bladeP) + 2.0 * floor(2.0 * fract(who * 3.7)), wind = fract(who * 5.1) < 0.5 ? 1.0 : -1.0;
    // the opening goes before the next one that comes up; while that one still waits, the iris opens wide once and shuts
    float next = many * sizeAt(a - 1.0), least = next / R + 0.030, w = mix(max(least, 0.0), 0.70 + 0.04 * clamp(audioSwell, 0.0, 1.0), wideAt(a, 0.0));
    w = min(max(max(w, least), left) / INNER, 0.84);
    if (x < INNER)
    {
        float hole;
        vec2  qi = q / (R * INNER);
        col = blades(qi, w, n, wind, one, two, work > 1.5 && class0 > 2.5 ? palOf(0.0) : third, work, pw / INNER, hole);
        col *= 0.44 + 0.56 * smoothstep(-0.03, 0.10, 1.0 - length(qi + gLamp * 0.07)) * smoothstep(0.0, 0.05, INNER - x);
        if (hole > -pw)
        {
            // the well: a step of turned gold, and deeper the second iris, wound the other way, opens after the first onto a floor of
            // turned rings that are lit from below
            const float WELL = 0.80;                          // the inner iris's size in the ring of blades
            vec2  q2 = (qi - gLamp * 0.020) / WELL;            // it lies deeper, so it is seen a little aside
            float x2 = length(q2), hole2 = 1.0, pw2 = pw / (INNER * WELL), w2 = mix(least, 0.50, wideAt(a, 0.10)) / (INNER * WELL);
            w2 = min(max(w2, least / (INNER * WELL)), 0.86);
            float wave = x * 20.0, wf = fract(wave) - 0.5, on = smoothstep(0.30, 0.12, 20.0 * pw), lit = smoothstep(0.42, 0.12, x);
            vec3  nw = matNormal(gBack * er * (0.30 + 1.6 * wf * on)), floor1 = fract(floor(wave) * 0.381966 + who) < 0.75 ? matGloss(mix(low1, palOf(0.0), 0.20), nw, 0.35) : ore(nw, 0.4) * 0.85;
            floor1 = (floor1 * mix(0.90, 0.40, smoothstep(0.16, 0.48, x)) + mix(hot, B, 0.2) * 0.80 * lit * lit) * mix(0.75, 0.40 + 0.60 * smoothstep(0.5, 0.35, abs(wf)), on);
            if (x2 < 1.0)
            {
                vec3 deep = blades(q2, w2, n - 2.0, -wind, class0 < 2.5 ? mix(hot, B, 0.3) * 0.8 : B, low1, light, 1.0, pw2, hole2) * 0.80;
                floor1 *= smoothstep(-0.01, 0.12, hole2);
                floor1 = mix(deep, floor1, smoothstep(-pw2, pw2, hole2));
            }
            else floor1 = ore(matNormal(gBack * er * 1.1), 0.3) * 0.55;
            floor1 *= smoothstep(0.0, 0.035, abs(x2 - 1.0));
            floor1 *= (0.40 + 0.66 * smoothstep(-0.02, 0.20, w - length(qi + gLamp * 0.15))) * smoothstep(-0.01, 0.10, hole);
            col = mix(col, floor1, smoothstep(-pw, pw, hole));
        }
    }
    else
    {
        // the setting: a roll, a channel with pearls, rope or gadroons, a roll
        float u = (x - INNER) / (1.0 - INNER), fine = smoothstep(45.0, 100.0, R / px);
        float mid = 0.5 * (1.0 + INNER) - 0.004, wide = 0.050, ang = atan(q.y, q.x) + 0.10 * wind * a;
        vec3  back = matGloss(mix(one, palOf(0.0), 0.45), matNormal(gBack * er * (u - 0.5) * 1.6), 0.3) * 0.7;
        if (kind < 0.5)
        {
            float N = 48.0, c = ang * N / 6.2831853, f = (fract(c) - 0.5) * 6.2831853 * mid / N;
            vec2  g = vec2(f, x - mid) / 0.053;
            float rp = length(g);
            vec3  pearl = beadOf(mod(floor(c), 4.0) < 0.5 ? light : gemCol, domeOf((side * g.x + er * g.y) * min(1.0, 0.98 / max(rp, 1e-3))));
            col = mix(back * (0.35 + 0.65 * smoothstep(0.9, 1.35, length(side * g.x + er * g.y + 0.5 * gLamp))), pearl, smoothstep(pw / 0.053, -pw / 0.053, rp - 1.0));
        }
        else if (kind < 1.5)
        {
            float N = 60.0, v = (x - mid) / wide, c = ang * N / 6.2831853 + 0.9 * v, f = fract(c) - 0.5;
            vec2  sl = -(side - 0.35 * er) * f * 2.4 - er * 1.1 * clamp(v, -1.0, 1.0);
            col = matGloss(mod(floor(c), 2.0) < 0.5 ? two : third * 0.9, matNormal(gBack * sl), 0.12) * (0.30 + 0.70 * smoothstep(0.5, 0.33, abs(f))) * smoothstep(1.35, 0.9, abs(v));
        }
        else if (kind > 2.5)
        {
            // a plain broad roll of lacquer: nothing on it, the eye rests here
            float v = (x - mid) / wide;
            col = matGloss(two, matNormal(gBack * er * 1.5 * clamp(v, -1.0, 1.0)), 0.04) * smoothstep(1.35, 0.9, abs(v));
        }
        else
        {
            float N = 36.0, v = (x - mid) / wide, c = ang * N / 6.2831853, f = fract(c) - 0.5;
            vec2  sl = -side * f * 3.0 - er * 1.6 * clamp(v + 0.2, -1.0, 1.0);
            float lobe = 1.0 - smoothstep(0.85, 1.05, length(vec2(f * 1.9, max(v, 0.0))));
            col = mix(back * 0.5, beadOf(mod(floor(c), 2.0) < 0.5 ? one : third, matNormal(gBack * sl)), lobe) * (0.35 + 0.65 * smoothstep(0.5, 0.36, abs(f)));
        }
        col = mix(back, col, fine * smoothstep(0.02, 0.25, asIris));
        vec3  g1 = ore(matNormal(-gBack * er * 1.3 * clamp((x - INNER - 0.012) / 0.013, -1.0, 1.0)), 0.42);
        vec3  g2 = ore(matNormal(-gBack * er * 1.3 * clamp((x - 0.985) / 0.015, -1.0, 1.0)), 0.42);
        col = mix(col, g1, smoothstep(pw, -pw, abs(x - INNER - 0.012) - 0.013));
        col = mix(col, g2, smoothstep(-pw, pw, x - 0.970));
    }
    // the stone shrinks in its setting while the blades draw round it; the next one is already there when it is gone
    float seat = 0.84 * left * 1.19;
    col *= 0.45 + 0.55 * smoothstep(0.0, 0.10, x - seat);
    return mix(col, gem, smoothstep(pw, -pw, x - seat));
}

void main()
{
    float t = 0.074 * sceneTime + 0.088 * audioAdvance + 5.0 * startSeed.x, tilt = 0.30 + 0.010 * sceneTime + 6.28 * startSeed.y;
    float scale = mix(1.75, 2.45, sizeP), px = scale / resolution.y;
    mat2  turn = rot2(tilt);
    gBack = rot2(-tilt);
    gLamp = turn * vec2(-0.6, 0.8);
    vec2  p = turn * screenP() * scale + vec2(0.021, 0.017) * sceneTime + 20.0 * startSeed.yz, base = floor(p), bQ = vec2(0.0);
    float ph, off, rate, many, bBorn = -1e5, bAge = 0.0, bR = 1.0, bMany = 1.0, bWho = 0.0;
    // the youngest lies on top; at one site it is also the smallest
    for (int j = -2; j <= 2; ++j)
        for (int i = -2; i <= 2; ++i)
        {
            vec2  g = base + vec2(i, j), q = p - siteAt(g, t, ph, off, rate, many);
            float r = length(q), num = floor(ph), a = ph - num;
            if (r > 1.30) continue;
            float e = r < many * sizeAt(a) ? 0.0 : r < many * sizeAt(a + 1.0) ? 1.0 : 2.0, R = many * sizeAt(a + e), born = (num - e - off) / rate;
            if (r < R && born > bBorn) { bBorn = born; bAge = a + e; bR = R; bMany = many; bWho = hash21(g + 5.3 * (num - e)); bQ = q; }
        }
    // what lies above throws its shadow
    float dark = 1.0;
    for (int j = -2; j <= 2; ++j)
        for (int i = -2; i <= 2; ++i)
        {
            vec2  q = p - siteAt(base + vec2(i, j), t, ph, off, rate, many);
            float num = floor(ph), a = ph - num, r0 = length(q);
            if (r0 > 1.60) continue;
            for (int e = 0; e < 3; ++e)
            {
                float born = (num - float(e) - off) / rate;
                if (born <= bBorn + 1e-3) continue;
                float R = many * sizeAt(a + float(e)), high = 0.35 + 0.65 * smoothstep(0.1, 0.5, R), there = smoothstep(0.02, 0.09, R);
                dark = min(dark, mix(1.0, 0.36 + 0.64 * smoothstep(-0.05, 0.15 * high, length(q + gLamp * 0.115 * high) - R), there));
                dark *= mix(1.0, smoothstep(-0.5 * px, 2.0 * px, r0 - R) * (0.55 + 0.45 * smoothstep(0.0, 0.05, r0 - R)), there);
            }
        }
    vec3  col = bBorn > -1e4 ? irisOf(bQ, bR, bAge, bMany, bWho, px) : matSatin(mix(palOf(1.0), palOf(0.0), 0.4), vec2(1.0, 0.0), vec3(0.0, 0.0, 1.0), 2.0);
    col *= dark * smoothstep(0.0, 1.8 * px, bR - length(bQ));
    matFinish(1.72 * min(col, 1.1));
}
