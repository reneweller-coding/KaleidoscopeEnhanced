//@doc
 *
 * @brief A great wheel, plaited of five kinds of heavy trimming -- a garland of leaves, a row of cabochons, a plait round stones, a
 * thick cord, pearls in rows.  They are really woven over and under each other: out of a deep eye they come as fine as thread, grow
 * outward to the breadth of a third of the picture and sweep round.  Every one runs along itself, each its own way, and between them lie
 * five-sided wells whose blossoms open and close in waves that travel round the wheel.
 *
 * Why it works: in the hyperbolic plane there are pentagons with five right angles.  Four of them meet at a corner, so
 * their sides join to endless straight lines that cross at right angles; a band on each line gives a plait.  Folding a
 * point back into one pentagon by mirrors tells which band it lies on and keeps the band's number, so every band has
 * its kind for ever and no two of one kind cross.  Side k passes over side k + 1 at their corner: the mirrors keep
 * that too, and over and under take turns along every line.  One of the plane's own shifts, by 5.2 units, leaves the plait as it is; the
 * logarithm of the picture lays exactly this shift round the eye, so the wheel closes without a seam, and the plane's two horizons
 * become the eye's rim and a circle far outside the picture.  Going along the shift turns the wheel.  The normal of the
 * shift's axis is folded along with the point, and the side of it a band's normal shows says which way that band runs, the
 * same along its whole length.
 *
 * The music: the beats' energy turns the wheel and carries the bands on (integrated); the slow bass rounds them; the swell opens the
 * blossoms and spreads the leaves.
 *
 * Knobs: wideP how broad the bands are, cordP which colours the kinds have, bowlP how large the blossoms, schemeP the palette.
//@params wideP cordP bowlP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const float PI = 3.14159265;                                  ///< Pi.
const vec3  GOLD = vec3(1.0, 0.76, 0.36);                     ///< The gold.
const float HALFSIDE = 0.53063753;                            ///< Half a side of the pentagon.
const vec3  AHEAD = vec3(0.953256942, 0.302160887, 1.0);      ///< Where the way leads to, at infinity ...
const vec3  BEHIND = vec3(-0.998355291, -0.057329867, 1.0);   ///< ... and where it comes from.
const float LAP = 5.22525987;                                 ///< After so much way the plait is the same again.
/// The normals of the pentagon's sides; inside, every product with them is positive.
const vec3  SIDE[5] = vec3[5](vec3(-1.20300191, 0.0, -0.66874030), vec3(-0.37174804, -1.14412282, -0.66874030), vec3(0.97324900, -0.70710678, -0.66874030),
                              vec3(0.97324900, 0.70710678, -0.66874030), vec3(-0.37174804, 1.14412282, -0.66874030));
vec3  gTone;                                                  ///< The colour here.
float gMetal;                                                 ///< 1 where it is gold, 0 enamel.
float gShade;                                                 ///< Its own shadows.
vec2  gSlope;                                                 ///< How it rises, in the picture's directions.
vec2  gAx;                                                    ///< The direction across a band, in the picture.
vec2  gAy;                                                    ///< The direction along it.

/**  The hyperbolic plane's own product of two vectors.
 *
 * @param a  One. (in)
 * @param b  The other. (in)
 *
 * @return
 *   The product; for a point and a line's normal the sine of their distance.
 **/
float lor(vec3 a, vec3 b) { return a.x * b.x + a.y * b.y - a.z * b.z; }

/**  Lays a rounded piece over what is there: colour, relief and the shadow round it.
 *
 * @param d      The distance to its outline, positive inside. (in)
 * @param px     A pixel in the same measure. (in)
 * @param tone   Its colour. (in)
 * @param metal  1 gold, 0 enamel. (in)
 * @param sl     Its slope, across and along the band. (in)
 * @param reach  How far its shadow reaches. (in)
 **/
void lay(float d, float px, vec3 tone, float metal, vec2 sl, float reach)
{
    float on = smoothstep(-px, px, d);
    gShade *= mix(0.30, 1.0, smoothstep(0.0, reach, -d + 0.15 * reach));
    gTone = mix(gTone, tone, on); gMetal = mix(gMetal, metal, on); gSlope = mix(gSlope, gAx * sl.x + gAy * sl.y, on);
    gShade = mix(gShade, mix(0.42, 1.0, smoothstep(0.0, 0.22 * reach + 2.0 * px, d)), on);
}

/**  A round stone's slope.
 *
 * @param a  The place from its middle. (in)
 * @param R  Its radius. (in)
 *
 * @return
 *   The slope.
 **/
vec2 dome(vec2 a, float R) { return a * -1.15 / sqrt(max(R * R - dot(a, a), 0.12 * R * R)); }

/**  A garland of leaves: shingled, their tips along the way, each with a rib and veins.
 *
 * @param x     Across the garland, -1 .. 1. (in)
 * @param r     The way along it, in rows of leaves; after six rows the colours come again. (in)
 * @param P     From row to row, in halves of the garland's breadth. (in)
 * @param px    A pixel in the same measure. (in)
 * @param one   The leaves' colour. (in)
 * @param two   Every third row's. (in)
 * @param open  How far they spread. (in)
 **/
void leaves(float x, float r, float P, float px, vec3 one, vec3 two, float open)
{
    float k0 = floor(r);
    for (int k = 1; k >= -2; --k)
    {
        float n = k0 + float(k), odd = mod(n + 900.0, 2.0);
        for (int c = 0; c < 2; ++c)
        {
            // one leaf in the middle, then a pair beside it
            float side = c == 0 ? -1.0 : 1.0, cx = odd > 0.5 ? 0.46 * side : 0.0;
            if (odd < 0.5 && c == 1) continue;
            float lean = 0.42 * cx * open, L = 2.0 * P;
            vec2  a = vec2(x - cx * 0.92, (r - n) * P);
            a = vec2(a.x * cos(lean) - a.y * sin(lean), a.x * sin(lean) + a.y * cos(lean));
            float v = a.y / L;                                  // 0 at the foot, 1 at the tip
            if (v < 0.0 || v > 1.0) continue;
            float wide = (odd > 0.5 ? 0.44 : 0.54) * open * pow(max(4.0 * v * (1.0 - v), 0.0), 0.60) * (1.2 - 0.45 * v), d = (wide - abs(a.x)) * 0.8;
            float y = a.x / max(wide, 1e-3), rib = exp(-abs(a.x) * 20.0);
            vec2  sl = vec2(-0.75 * y + 0.8 * sign(a.x) * rib, -0.60 * (v - 0.25));
            float vein = abs(fract((a.y - 0.8 * abs(a.x)) / (0.115 * L)) - 0.5) * 2.0, seen = smoothstep(2.5, 6.0, 0.115 * L / px);
            vec3  tone = (mod(n + 900.0, 3.0) < 0.5 ? two : one) * (0.66 + 0.48 * v) * (1.0 - 0.20 * seen * smoothstep(0.5, 1.0, vein));
            lay(d, px, mix(tone, GOLD, 0.55 * rib * seen), 0.0, sl, 0.20);
        }
    }
}

/**  One band, laid over what is there.
 *
 * @param k     Its number 0..4: what it is made of. (in)
 * @param c     Across it from its middle line. (in)
 * @param u     The way along it from the middle of a side, less than half a side. (in)
 * @param w     Half its breadth. (in)
 * @param run   How far its pattern has run, in sides. (in)
 * @param px    A pixel. (in)
 * @param tilt  Its slope along the way, over one neighbour and under the other. (in)
 **/
void band(int k, float c, float u, float w, float run, float px, float tilt)
{
    float e = w - abs(c), sg = c < 0.0 ? -1.0 : 1.0, hem = 0.055 * w + 0.004, ch = 0.78 * w, x = c / ch, way = u / (2.0 * HALFSIDE) + run, h = px / ch;   // 1 more from side to side
    vec3  one = palOf(1.0), two = palOf(2.0), three = palOf(3.0), four = palOf(4.0) * 0.93, dark = palOf(0.0);
    if (cordP > 0.5) { one = palOf(2.0); two = palOf(1.0); }
    if (k == 0)
    {
        lay(e, px, mix(one, dark, 0.55), 0.0, vec2(-0.3 * x, 0.0), 0.012);
        leaves(x, way * 6.0, 2.0 * HALFSIDE / 6.0 / ch, h, two, four, 0.96 + 0.12 * clamp(audioSwell, 0.0, 1.0));
    }
    else if (k == 1)
    {
        // cabochons in golden collars, two small beads between
        const float MANY = 3.0;
        float P = 2.0 * HALFSIDE / MANY, s = way * MANY, n = floor(s), b = (s - n - 0.5) * P, R = 0.70 * ch;
        lay(e, px, two * 0.95, 0.0, vec2(-0.55 * x, 0.0), 0.012);
        vec2  a = vec2(c, b * 0.88), g = vec2(abs(c) - 0.56 * ch, (abs(b) - 0.5 * P));
        float l = length(a), B = 0.20 * ch, l2 = length(g);
        lay(R + 0.14 * ch - l, px, GOLD, 1.0, a / max(l, 1e-4) * -1.2 * clamp((l - R - 0.07 * ch) / (0.07 * ch), -1.0, 1.0), 0.10 * ch);
        lay(R - l, px, mod(n + 30.0, 3.0) < 0.5 ? three : one, 0.0, dome(a, R), 0.10 * ch);
        lay(B - l2, px, four, 0.0, dome(vec2(g.x * sg, g.y * (b < 0.0 ? -1.0 : 1.0)), B), 0.10 * ch);
    }
    else if (k == 2)
    {
        // two strands plaited round a row of stones
        float P = HALFSIDE, s = way * 2.0, n = floor(s), f = s - n, A = 0.60 * ch, T = 0.30 * ch;
        lay(e, px, mix(two, dark, 0.60), 0.0, vec2(0.4 * x, 0.0), 0.012);
        vec2  a = vec2(c, (f - 0.5) * P);
        float R = 0.34 * ch, l = length(a);
        lay(R + 0.09 * ch - l, px, GOLD, 1.0, a / max(l, 1e-4) * -1.1 * clamp((l - R - 0.045 * ch) / (0.045 * ch), -1.0, 1.0), 0.08 * ch);
        lay(R - l, px, three, 0.0, dome(a, R), 0.06 * ch);
        float firstUp = mod(floor(s + 0.5) + 900.0, 2.0) < 0.5 ? 1.0 : 0.0;
        for (int i = 0; i < 2; ++i)
        {
            float who = (i == 0) == (firstUp > 0.5) ? 1.0 : 0.0, s1 = who > 0.5 ? 1.0 : -1.0;   // the lower strand first
            float m = s1 * A * sin(PI * s), dm = s1 * A * PI / P * cos(PI * s), d = (c - m) / sqrt(1.0 + dm * dm), z = d / T;
            vec2  na = normalize(vec2(1.0, -dm));
            lay(T - abs(d), px, abs(z) < 0.40 ? four : (who > 0.5 ? one : two), 0.0, na * -1.15 * z / sqrt(max(1.0 - 0.85 * z * z, 0.12)), i == 1 ? 0.18 * ch : 0.10 * ch);
            if (abs(d) < T) gShade *= mix(0.50, 1.0, smoothstep(0.0, 0.05 * ch + px, abs(abs(d) - 0.40 * T)));
        }
    }
    else if (k == 3)
    {
        // a thick cord of three strands
        float s = way * 6.0 + 0.62 * x, n = floor(s), f = 2.0 * (s - n) - 1.0, who = mod(n + 30.0, 3.0), z = clamp(c / ch, -0.97, 0.97);
        lay(e, px, dark, 0.0, vec2(0.0), 0.012);
        lay(ch - abs(c), px, who < 0.5 ? four : who < 1.5 ? one : four * 0.98, 0.0, vec2(-0.95 * z / sqrt(1.0 - z * z), 0.0) + vec2(-0.45, -0.85) * f * smoothstep(3.0, 8.0, 0.18 / px), 0.10 * ch);
        gShade *= mix(1.0, 0.32 + 0.68 * smoothstep(1.0, 0.68, abs(f)), smoothstep(3.0, 8.0, 0.18 / px));
        if (who < 0.5) gTone = mix(gTone, three, smoothstep(0.36 + 6.0 * px, 0.36 - 6.0 * px, abs(f)));
    }
    else
    {
        // pearls in three rows, the middle one of larger ones
        lay(e, px, mix(one, dark, 0.25), 0.0, vec2(-0.5 * x, 0.0), 0.012);
        float P = 2.0 * HALFSIDE / 6.0, s = way * 6.0, n = floor(s), B = 0.46 * ch, B2 = 0.23 * ch;
        vec2  a = vec2(c, (s - n - 0.5) * P), g = vec2(abs(c) - 0.74 * ch, (fract(2.0 * s) - 0.5) * 0.5 * P);
        B = min(B, 0.49 * P); B2 = min(B2, 0.245 * P);
        lay(B - length(a), px, mod(n + 30.0, 3.0) < 0.5 ? three : four, 0.0, dome(a, B), 0.10 * ch);
        lay(B2 - length(g), px, GOLD, 1.0, dome(vec2(g.x * sg, g.y), B2), 0.08 * ch);
    }
    // two golden hems, a lacquered fillet between them and the pattern
    float in1 = abs(c) - ch, r1 = 2.0 * (e - 2.0 * hem) / max(w - ch - 2.0 * hem, 1e-4) - 1.0;
    gShade *= mix(0.45, 1.0, smoothstep(0.0, 0.10 * ch, -in1));
    lay(min(in1, e), px, k == 0 || k == 2 ? one * 1.1 : k == 3 ? two : four, 0.0, vec2(sg * r1, 0.0), 0.010);
    lay(hem - abs(e - hem), px, GOLD, 1.0, vec2(sg * -1.2 * clamp((hem - e) / hem, -1.0, 1.0), 0.0), 0.012);
    float inside = smoothstep(-px, px, e), arch = 0.18 + 0.22 * clamp(audioBassSlow, 0.0, 1.0);
    gSlope += (gAx * -arch * c / w + gAy * tilt) * inside;
}

/**  Lays a ring of petals in a well.
 *
 * @param v     The place from the well's middle, in the conformal disc. (in)
 * @param many  How many petals. (in)
 * @param R0    Where they begin. (in)
 * @param R1    Where they end. (in)
 * @param spin  How far the ring is turned. (in)
 * @param foot  Their colour at the foot. (in)
 * @param tip   Their colour at the tip. (in)
 * @param px    A pixel in that disc. (in)
 **/
void petals(vec2 v, float many, float R0, float R1, float spin, vec3 foot, vec3 tip, float px)
{
    float s = 2.0 * PI / many, a = atan(v.y, v.x) - spin, d = a - floor(a / s + 0.5) * s, r = max(length(v), 1e-4), L = R1 - R0;
    float t = clamp((r - R0) / L, 0.0, 1.0), wide = 0.49 * s * r * sqrt(max(1.0 - t * t * t * t, 0.0)) * (0.80 + 0.20 * t), x = d * r, in1 = min(min((wide - abs(x)) * 0.9, r - R0), R1 - r);
    float y = x / max(wide, 1e-4), groove = exp(-abs(x) / R1 * 42.0);
    vec2  o = v / r, side = vec2(-o.y, o.x);
    lay(in1, px, mix(foot, tip, smoothstep(0.05, 0.65, t)), 0.0, side * (-0.95 * y * (0.4 + 0.6 * y * y) + 0.9 * x / (abs(x) + 1.5 * px) * groove) - o * (0.85 * t * t - 0.35), 0.10 * R1);
}

void main()
{
    float t = 0.05 * sceneTime + 0.11 * audioAdvance, swell = clamp(audioSwell, 0.0, 1.0);
    // the wheel: the logarithm of the place seen from the eye, one turn as long as the plane's own shift
    const float SIZE = 2.9, ONE = LAP / (2.0 * PI);
    float hand = startSeed.z < 0.5 ? 1.0 : -1.0;
    vec2  p = (screenP() - vec2(0.19, -0.05) * (startSeed.x < 0.5 ? 1.0 : -1.0) - 0.06 * vec2(sin(0.041 * sceneTime + 6.0 * startSeed.y), cos(0.053 * sceneTime + 6.0 * startSeed.x))) * SIZE;
    p.x *= hand;
    float rr = max(length(p), 1e-4), y = clamp(ONE * log(rr), -1.50, 1.50), sec = 1.0 / cos(y), tn = tan(y), px = ONE * SIZE * sec / (rr * resolution.y);   // a pixel, in the plane's own measure
    vec2  o0 = p / rr;
    // the way along the shift, and there the point and the two directions of the screen on the hyperboloid
    float lap = fract(0.014 * sceneTime + 0.030 * audioAdvance + startSeed.y + atan(o0.y, o0.x) / (2.0 * PI)) - 0.5, s = lap * LAP, nn = 1.0 / sqrt(-2.0 * lor(AHEAD, BEHIND));
    vec3  at = (AHEAD * exp(s) + BEHIND * exp(-s)) * nn, on = (AHEAD * exp(s) - BEHIND * exp(-s)) * nn, c = cross(at, on), up = vec3(c.x, c.y, -c.z);
    vec3  x = at * sec + up * tn, ty = at * tn + up * sec, ex = (ty * o0.x - on * o0.y) * hand, ey = ty * o0.y + on * o0.x;
    // folded back into one pentagon; the axis's normal goes with it
    float odd = 1.0;
    for (int i = 0; i < 14; ++i)
    {
        float low = -1e-5;
        vec3  n = vec3(0.0);
        for (int k = 0; k < 5; ++k) { float d = lor(x, SIDE[k]); if (d < low) { low = d; n = SIDE[k]; } }
        if (low > -2e-5) break;
        x -= 2.0 * low * n;
        ex -= 2.0 * lor(ex, n) * n;
        ey -= 2.0 * lor(ey, n) * n;
        up -= 2.0 * lor(up, n) * n;
        at -= 2.0 * lor(at, n) * n;
        on -= 2.0 * lor(on, n) * n;
        odd = -odd;
    }
    // the nearest side, and the nearer of its two neighbours
    float q0 = 1e3;
    int   k0 = 0;
    for (int k = 0; k < 5; ++k) { float q = lor(x, SIDE[k]); if (q < q0) { q0 = q; k0 = k; } }
    int   kn = k0 == 4 ? 0 : k0 + 1, kp = k0 == 0 ? 4 : k0 - 1;
    bool  next = lor(x, SIDE[kn]) < lor(x, SIDE[kp]);
    int   top = next ? k0 : kp, low = next ? kn : k0;         // at every corner side k passes over side k + 1
    float base = mix(0.250, 0.300, wideP), ph = 0.21 * sceneTime + 0.3 * audioAdvance;
    float wT = base * (top == 0 ? 1.06 : top == 1 ? 0.98 : top == 2 ? 1.12 : top == 3 ? 0.74 : 0.90) + 0.018 * sin(ph + 2.51 * float(top));
    float wL = base * (low == 0 ? 1.06 : low == 1 ? 0.98 : low == 2 ? 1.12 : low == 3 ? 0.74 : 0.90) + 0.018 * sin(ph + 2.51 * float(low));
    const vec2 LAMP = vec2(-0.6, 0.8);
    // the well: a coloured cushion that sinks to a blossom
    vec2  v = x.xy / (1.0 + x.z), vx = (ex.xy * (1.0 + x.z) - x.xy * ex.z), vy = (ey.xy * (1.0 + x.z) - x.xy * ey.z);
    float rad = length(v), pv = px * 0.5 * (1.0 - rad * rad), vn = 1.0 / max(length(vec2(vx.x, vy.x)), 1e-5);
    gAx = vec2(vx.x, vy.x) * vn; gAy = vec2(vx.y, vy.y) * vn;   // how the disc's two directions lie in the picture
    vec2  o = v / max(rad, 1e-4);
    float room = 0.226 - 0.50 * (base - 0.250);
    gMetal = 0.0; gShade = 1.0; gTone = mix(palOf(1.0), palOf(2.0), 0.10) * 0.8;
    float fl = 2.0 * (fract(atan(v.y, v.x) * 10.0 / PI) - 0.5);
    gSlope = gAx * o.x * 0.5 + gAy * o.y * 0.5 + (gAx * -o.y + gAy * o.x) * -0.6 * fl;
    gShade = 0.55 + 0.45 * smoothstep(1.0, 0.7, abs(fl));
    float ring = 0.0075, size = room * mix(0.86, 1.0, bowlP), spin = odd * hand * (0.16 * sceneTime + 0.35 * audioAdvance);
    // the well's own place on the wheel, the same for all of it: its blossom opens when the wave comes by
    float round0 = lap + 0.5 * log(max(at.z - on.z, 1e-4) / max(at.z + on.z, 1e-4)) / LAP, off = log(-up.z + sqrt(up.z * up.z + 1.0));
    float openB = 0.74 + (0.21 + 0.05 * swell) * sin(4.0 * PI * round0 + 1.7 * off - 0.42 * sceneTime - 0.5 * audioAdvance);
    // the well: a pleated cup; when the blossom closes, the cup is seen
    float cf = 2.0 * fract(atan(v.y, v.x) * 12.0 / PI + 0.5 * spin) - 1.0, cs = rad / size, plait0 = smoothstep(3.0, 8.0, 0.26 * rad / pv) * smoothstep(0.10, 0.30, cs);
    vec3  cup = mix(palOf(1.0), palOf(0.0), 0.38) * (0.50 + 0.50 * cs) * (1.0 - 0.50 * plait0 * smoothstep(0.45, 1.0, abs(cf)));
    lay(size - rad, pv, cup, 0.0, o * 0.30 + vec2(-o.y, o.x) * -0.42 * cf * plait0, 0.02);
    lay(ring - abs(rad - size), pv, GOLD, 1.0, o * -1.2 * clamp((rad - size) / ring, -1.0, 1.0), 0.015);
    petals(v, 10.0, 0.20 * size, 0.94 * size * openB, 0.3 * spin, palOf(2.0) * 0.55, mix(palOf(2.0), palOf(4.0), 0.35), pv);
    petals(v, 10.0, 0.14 * size, 0.66 * size * openB, -0.3 * spin + 0.31, palOf(1.0) * 0.7, palOf(4.0) * 0.93, pv);
    petals(v, 5.0, 0.05 * size, 0.42 * size * openB, 0.6 * spin, palOf(3.0) * 0.5, palOf(3.0), pv);
    lay(0.13 * size - rad, pv, GOLD, 1.0, dome(v, 0.13 * size), 0.03 * size);
    // the bands' shadow on the well, then the lower and the upper band
    float qL = lor(x, SIDE[low]), qT = lor(x, SIDE[top]), cL = sqrt(1.0 + qL * qL), cT = sqrt(1.0 + qT * qT), dL = log(qL + cL), dT = log(qT + cT);
    vec2  aL = vec2(lor(ex, SIDE[low]), lor(ey, SIDE[low])) / cL, aT = vec2(lor(ex, SIDE[top]), lor(ey, SIDE[top])) / cT;
    gShade *= mix(0.22, 1.0, smoothstep(0.0, 0.05 + 0.08 * max(-dot(aL, LAMP), 0.0), dL - wL));
    for (int i = 0; i < 2; ++i)
    {
        int   k = i == 0 ? low : top;
        float q = i == 0 ? qL : qT, ch = i == 0 ? cL : cT, d = i == 0 ? dL : dT, w = i == 0 ? wL : wT, a = 0.4 * PI * float(k);
        vec2  away = i == 0 ? aL : aT;
        if (i == 1) gShade *= mix(0.20, 1.0, smoothstep(0.0, 0.06 + 0.09 * max(-dot(aT, LAMP), 0.0), dT - wT));
        if (d > w + 2.0 * px) continue;
        // along the side, and which way this band runs
        vec3  b = vec3(-sin(a), cos(a), 0.0);
        float sh = lor(x, b) / ch, along = log(sh + sqrt(sh * sh + 1.0)), side = lor(SIDE[k], up) < 0.0 ? -1.0 : 1.0;
        vec2  way = vec2(lor(ex, b), lor(ey, b));
        way /= max(length(way), 1e-5);
        gAx = away * side; gAy = way * side * odd;
        float tilt = 0.30 * cos(0.5 * PI * along / HALFSIDE) * side * odd;   // up over one neighbour, down under the other
        float pace = k == 0 ? 0.55 : k == 1 ? -0.42 : k == 2 ? 0.50 : k == 3 ? -0.70 : 0.60;
        band(k, d * side, along * side * odd, w, pace * (2.4 * t), px, tilt);
    }
    vec3  n = matNormal(gSlope), tone = matGrain(gTone, 0.5 + 0.5 * v, 3.5, 0.18);
    vec3  col = mix(matGloss(tone, n, 0.12) * 1.12, GOLD * 1.30 * luma(matMetal(vec3(1.0), n, 0.30)), gMetal) * gShade;
    // toward the horizon the finest drawing melts into its mean
    vec3 mean = 0.36 * palOf(1.0) + 0.20 * palOf(2.0) + 0.10 * palOf(4.0);
    col = mix(col, mean, smoothstep(0.030, 0.080, px));
    // the eye: a deep bowl of dark lacquer with a golden rim, and the plait sinks toward it
    float q0r = rr / 0.225, ae = SIZE / (0.225 * resolution.y), rim = clamp((q0r - 0.93) / 0.07, -1.0, 1.0);
    vec2  oo = o0 * vec2(hand, 1.0);
    col *= 0.35 + 0.65 * smoothstep(1.0, 2.6, q0r);
    vec3  bowl = matGloss(mix(palOf(0.0), palOf(1.0), 0.35), matNormal(oo * 1.3 * q0r * q0r), 0.35) * (0.25 + 0.75 * smoothstep(0.35, -0.9, dot(oo, LAMP) * q0r));
    bowl = mix(bowl, matMetal(GOLD, matNormal(oo * -1.3 * rim), 0.35), smoothstep(0.86 - ae, 0.86 + ae, q0r));
    col = mix(col, bowl, smoothstep(1.0 + ae, 1.0 - ae, q0r));
    matFinish(col);
}
