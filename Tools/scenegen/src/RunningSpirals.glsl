//@doc
 *
 * @brief Rows of running spirals in heavy trimmings: satin rolls, strings of pearls, twisted cords, garlands of leaves and thick ropes
 * lie side by side, coil up round a jewelled knob, coil out again and run on to the next one.  Every row turns the other way
 * and runs the other way past its neighbours; the bands between two rows bend, part round a blossom and join again.
 *
 * Why it works: the bands are the lines of equal phase of one analytic function, a row of tangents: each has a zero and a pole in
 * turn, and there its logarithm winds up into spirals of one hand, which must be linked by S-shaped bands.  Seen from the next
 * row a row is nothing but a constant, so the rows can slip past each other for ever.  The function's second part grows along
 * the bands as fast as the phase across them: pearls stay round and leaves keep their shape in every coil.  Where the function
 * stands still four fields meet in a gusset; its place is known, and there the blossom sits, its petals in the four corners.
 *
 * The music: the beat's energy winds the bands on and drives the rows (integrated); the swell opens the leaves and blossoms; the slow
 * bass rounds the rolls.
 *
 * Knobs: sizeP how large, windP how tightly they coil, strapP how the bands are divided, schemeP the palette.
//@params sizeP windP strapP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const float PI = 3.14159265;                                  ///< Pi.
const vec3  GOLD = vec3(1.0, 0.76, 0.36);                     ///< The gold.
const float ROW = 0.90;                                       ///< From row to row; from knob to knob it is a half.
const float ARMS = 2.0;                                       ///< So many sets of bands coil up round a knob.
vec3  gTone;                                                  ///< The colour here.
float gMetal;                                                 ///< 1 where it is gold, 0 lacquer.
float gShade;                                                 ///< Its own shadows.
vec2  gSlope;                                                 ///< How it rises, across and along the line.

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
vec2 cdiv(vec2 a, vec2 b) { return vec2(dot(a, b), a.y * b.x - a.x * b.y) / max(dot(b, b), 1e-12); }

/**  Lays a rounded piece over what is there: colour, relief and the shadow round it.
 *
 * @param d      The distance to its outline, positive inside. (in)
 * @param px     A pixel in the same measure. (in)
 * @param tone   Its colour. (in)
 * @param metal  1 gold, 0 lacquer. (in)
 * @param sl     Its slope, across and along. (in)
 * @param reach  How far its shadow reaches. (in)
 **/
void lay(float d, float px, vec3 tone, float metal, vec2 sl, float reach)
{
    float on = smoothstep(-px, px, d);
    gShade *= mix(0.30, 1.0, smoothstep(0.0, reach, -d + 0.15 * reach));
    gTone = mix(gTone, tone, on); gMetal = mix(gMetal, metal, on); gSlope = mix(gSlope, sl, on);
    gShade = mix(gShade, mix(0.42, 1.0, smoothstep(0.0, 0.22 * reach + 2.0 * px, d)), on);
}

/**  A garland of leaves in a limb: shingled, their tips along the way, each with a rib and veins.
 *
 * @param x     Across the limb, -1 .. 1. (in)
 * @param r     The way along it, in rows of leaves. (in)
 * @param px    A pixel in halves of the limb's breadth. (in)
 * @param one   The leaves' colour. (in)
 * @param two   Every third row's. (in)
 * @param open  How far they spread. (in)
 **/
void leaves(float x, float r, float px, vec3 one, vec3 two, float open)
{
    const float P = 0.80;                                      // from row to row
    float k0 = floor(r);
    for (int k = 1; k >= -2; --k)
    {
        float n = k0 + float(k), odd = mod(n + 900.0, 2.0);
        for (int c = 0; c < 2; ++c)
        {
            // one leaf in the middle, then a pair beside it
            float side = c == 0 ? -1.0 : 1.0, cx = odd > 0.5 ? 0.46 * side : 0.0;
            if (odd < 0.5 && c == 1) continue;
            float lean = 0.42 * cx * open;
            vec2  a = vec2(x - cx * 0.92, (r - n) * P);
            a = vec2(a.x * cos(lean) - a.y * sin(lean), a.x * sin(lean) + a.y * cos(lean));
            const float L = 2.0 * P;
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

/**  A blossom of four broad petals and four small ones over their gaps, with a knob, and its shadow.
 *
 * @param col   What lies below. (in)
 * @param q     The place from its middle. (in)
 * @param R     Its radius. (in)
 * @param ori   Where the first petal points. (in)
 * @param one   The broad petals' colour. (in)
 * @param two   The small ones'. (in)
 * @param mid   The knob's. (in)
 * @param open  How far it has opened, 0..1. (in)
 * @param turn  How far the drawing is turned in the picture. (in)
 * @param px    A pixel. (in)
 *
 * @return
 *   The picture with the blossom.
 **/
vec3 flower(vec3 col, vec2 q, float R, float ori, vec3 one, vec3 two, vec3 mid, float open, float turn, float px)
{
    vec2  fall = q - rot2(turn) * vec2(0.09, -0.12) * R;
    for (int i = 0; i < 2; ++i)
    {
        float L = i == 0 ? R : 0.66 * R, a0 = ori + (i == 0 ? 0.0 : 0.25 * PI), wide = (i == 0 ? 0.40 : 0.27) * R * (0.94 + 0.12 * open);
        // the shadow first, then the petal
        float af = atan(fall.y, fall.x) - a0, a = atan(q.y, q.x) - a0;
        af = a0 + floor(af / (0.5 * PI) + 0.5) * 0.5 * PI; a = a0 + floor(a / (0.5 * PI) + 0.5) * 0.5 * PI;
        vec2  uf = vec2(cos(af), sin(af)), u = vec2(cos(a), sin(a)), S = vec2(0.46 * L, wide);
        vec2  gf = vec2(dot(fall, uf) - 0.54 * L, dot(fall, vec2(-uf.y, uf.x))) / S, g = vec2(dot(q, u) - 0.54 * L, dot(q, vec2(-u.y, u.x))) / S;
        col *= mix(0.30, 1.0, smoothstep(0.80, 1.45, length(gf)));
        float l = length(g), d = (1.0 - l) * l / max(length(g / S), 1e-3), rib = exp(-abs(g.y) * 9.0) * smoothstep(0.95, 0.4, g.x), v = 0.5 + 0.5 * g.x;
        vec2  sl = u * (-0.55 * g.x) + vec2(-u.y, u.x) * (-0.95 * g.y * (0.4 + 0.6 * g.y * g.y) + 0.85 * sign(g.y) * rib);
        float vein = 2.0 * abs(fract(5.0 * (g.x - 0.45 * abs(g.y))) - 0.5), hem = 0.055 * R;
        vec3  tone = (i == 0 ? one : two) * mix(0.50, 1.08, smoothstep(0.0, 0.75, v)) * (1.0 - 0.16 * smoothstep(0.5, 1.0, vein) * smoothstep(3.0 * px, 7.0 * px, 0.09 * L));
        vec3  leaf = matGloss(tone, matNormal(rot2(-turn) * sl), 0.13) * 1.10 * (0.50 + 0.50 * smoothstep(0.0, 0.10 * R, d - hem));
        vec2  o = normalize(g / S + 1e-6);
        o = u * o.x + vec2(-u.y, u.x) * o.y;
        vec3  rim = matMetal(GOLD, matNormal(rot2(-turn) * o * -1.2 * clamp(1.0 - 2.0 * d / hem, -1.0, 1.0)), 0.3);
        col = mix(col, mix(rim, leaf, smoothstep(-px, px, d - hem)), smoothstep(-px, px, d));
    }
    float r = length(q), B = 0.17 * R, W = 0.05 * R;
    vec2  o = rot2(-turn) * q / max(r, 1e-5);
    col *= mix(0.35, 1.0, smoothstep(0.9 * (B + W), 1.7 * (B + W), length(fall)));
    col = mix(col, matMetal(GOLD, matNormal(o * -1.2 * clamp((r - B - 0.5 * W) / (0.5 * W), -1.0, 1.0)), 0.3), smoothstep(px, -px, r - B - W));
    return mix(col, matGloss(mid, matNormal(o * -1.2 * r / sqrt(max(B * B - r * r, 0.12 * B * B))), 0.12) * (0.55 + 0.45 * smoothstep(B, 0.8 * B, r)), smoothstep(px, -px, r - B));
}

/**  A round stone in a golden setting with a wreath of beads, and its shadow.
 *
 * @param col    What lies below. (in)
 * @param q      The place from the stone's middle. (in)
 * @param R      Its radius. (in)
 * @param tone   Its colour. (in)
 * @param pearl  The beads' colour. (in)
 * @param many   How many beads. (in)
 * @param spin   How far the wreath is turned. (in)
 * @param turn   How far the drawing is turned in the picture. (in)
 * @param px     A pixel. (in)
 *
 * @return
 *   The picture with the stone.
 **/
vec3 jewel(vec3 col, vec2 q, float R, vec3 tone, vec3 pearl, float many, float spin, float turn, float px)
{
    float r = length(q), W = 0.10 * R, s = sin(PI / many) * 0.94, RB = (R + 2.0 * W) / (1.0 - s), b = RB * s;
    vec2  o = rot2(-turn) * q / max(r, 1e-4), fall = rot2(-turn) * q - vec2(0.30, -0.40) * R;
    col *= mix(0.22, 1.0, smoothstep(0.85 * (RB + b), 1.40 * (RB + b), length(fall)));
    float a = atan(q.y, q.x) - spin, c = floor(a * many / (2.0 * PI) + 0.5) * 2.0 * PI / many + spin;
    vec2  g = q - RB * vec2(cos(c), sin(c));
    float e = length(g);
    vec3  low = matMetal(GOLD, matNormal(o * 0.8), 0.4) * 0.35;
    vec3  bead = matGloss(pearl, matNormal(rot2(-turn) * g * -1.1 / sqrt(max(b * b - e * e, 0.12 * b * b))), 0.12);
    col = mix(col, low, smoothstep(px, -px, abs(r - RB) - 0.55 * b));
    col = mix(col, bead * (0.5 + 0.5 * smoothstep(b, 0.7 * b, e)), smoothstep(px, -px, e - b));
    // the stone is ribbed like a melon, its ribs are twisted
    float k = atan(q.y, q.x) * 8.0 / PI - 2.2 * spin + 1.6 * r / R, f = 2.0 * (fract(k) - 0.5), in1 = smoothstep(0.15, 0.5, r / R);
    vec2  side = vec2(-o.y, o.x);
    vec3  stone = matGloss(tone, matNormal(o * -1.2 * r / sqrt(max(R * R - r * r, 0.15 * R * R)) - side * 0.6 * f * in1), 0.10);
    stone *= mix(1.0, 0.45 + 0.55 * smoothstep(1.0, 0.7, abs(f)), in1) * (0.55 + 0.45 * smoothstep(R, 0.85 * R, r));
    vec3  ring = matMetal(GOLD, matNormal(o * (R + W - r) / W * 1.3), 0.2);
    return mix(col, mix(stone, ring, smoothstep(-px, px, r - R)), smoothstep(px, -px, r - R - 2.0 * W));
}

/**  Where a row's first knob stands.
 *
 * @param j  The row. (in)
 * @param t  The clock. (in)
 *
 * @return
 *   Its middle.
 **/
vec2 seatOf(float j, float t)
{
    float odd = mod(j + 900.0, 2.0);
    return vec2((odd < 0.5 ? 0.030 : -0.024) * t + hash11(j * 1.7 + 3.0), j * ROW);
}

/**  How the bands' function grows at a place, and how that changes.
 *
 * @param z     The place. (in)
 * @param j0    The nearest row. (in)
 * @param curl  How tightly the bands coil. (in)
 * @param flow  How many sets of bands run between the rows. (in)
 * @param t     The clock. (in)
 * @param bend  The second derivative. (out)
 *
 * @return
 *   The first derivative.
 **/
vec2 growth(vec2 z, float j0, float curl, float flow, float t, out vec2 bend)
{
    vec2 sum = vec2(0.0, -flow);
    bend = vec2(0.0);
    for (int i = -1; i <= 1; ++i)
    {
        float j = j0 + float(i), hand = mod(j + 900.0, 2.0) < 0.5 ? 1.0 : -1.0;
        vec2  w = 2.0 * PI * (z - seatOf(j, t)), c = vec2(hand * curl, -ARMS);
        float e = exp(w.y), ch = 0.5 * (e + 1.0 / e), sh = 0.5 * (e - 1.0 / e);
        vec2  sn = vec2(sin(w.x) * ch, cos(w.x) * sh), cs = vec2(cos(w.x) * ch, -sin(w.x) * sh), one = cdiv(c, sn);
        sum += one;
        bend -= 2.0 * PI * cmul(one, cdiv(cs, sn));
    }
    return sum;
}

void main()
{
    float t = 0.55 * sceneTime + 1.0 * audioAdvance, turn = 0.5 + 6.28 * startSeed.x + 0.010 * sceneTime, scale = mix(0.86, 1.12, sizeP), swell = clamp(audioSwell, 0.0, 1.0);
    float curl = mix(8.0, 10.5, windP), flow = 3.1, fat = 0.75 + 0.45 * clamp(audioBassSlow, 0.0, 1.0);
    // a bend that keeps angles: large spirals here, small ones there
    const float K = 1.3, A = 0.28;
    vec2  p = rot2(turn) * screenP() * scale, s = vec2(K * p.x + 0.025 * t + 6.28 * startSeed.y, K * p.y);
    float e1 = exp(s.y), ch = 0.5 * (e1 + 1.0 / e1), sh = 0.5 * (e1 - 1.0 / e1);
    vec2  z = p + A / K * vec2(sin(s.x) * ch, cos(s.x) * sh) + vec2(0.0, 0.010 * t + 5.0 * startSeed.z), f = vec2(1.0 + A * cos(s.x) * ch, -A * sin(s.x) * sh);
    float m = max(length(f), 0.05), lean = turn - atan(f.y, f.x), px = scale * m / resolution.y;
    mat2  back = rot2(-lean);
    // the phase across the bands and the way along them
    float j0 = floor(z.y / ROW + 0.5);
    vec2  F = vec2(flow * z.y + 0.5 * ARMS * j0, -flow * z.x), bend, seat = vec2(9.0);
    float pole = 0.0;
    for (int i = -1; i <= 1; ++i)
    {
        float j = j0 + float(i), hand = mod(j + 900.0, 2.0) < 0.5 ? 1.0 : -1.0;
        vec2  o = z - seatOf(j, t), w = 2.0 * PI * o;
        float e = exp(w.y), c = 0.5 * (e + 1.0 / e), h = 0.5 * (e - 1.0 / e);
        vec2  lg = vec2(0.5 * log(max(c - cos(w.x), 1e-7) / max(c + cos(w.x), 1e-7)), atan(h, sin(w.x)));
        F += cmul(vec2(hand * curl, -ARMS), lg) / (2.0 * PI);
        float near = floor(2.0 * o.x + 0.5);
        o.x -= 0.5 * near;
        if (dot(o, o) < dot(seat, seat)) { seat = o; pole = mod(near + 900.0, 2.0); }
    }
    vec2  gr = growth(z, j0, curl, flow, t, bend);
    gr.y = -gr.y;
    float phi = F.x - 0.075 * t, n = floor(phi), x = phi - n, steep = max(length(gr), 1e-3), unit = 1.0 / steep, who = mod(n + 3000.0, 2.0);
    vec2  way = gr * unit, run = vec2(-way.y, way.x);
    // a satin roll, a cord, pearls or long stones, a cord, a garland or a thick rope, a cord of lacquer
    float a = mix(0.30, 0.37, strapP), slide = (who < 0.5 ? 0.16 : -0.20) * t;
    int   kind = x < a ? 0 : x < a + 0.055 ? 1 : x < a + 0.185 ? 2 : x < a + 0.24 ? 1 : x < 0.93 ? 3 : 4;
    float lo = kind == 0 ? 0.0 : x < a + 0.055 ? a : kind == 2 ? a + 0.055 : kind == 1 ? a + 0.185 : kind == 3 ? a + 0.24 : 0.93;
    float hi = kind == 0 ? a : x < a + 0.055 ? a + 0.055 : kind == 2 ? a + 0.185 : kind == 1 ? a + 0.24 : kind == 3 ? 0.93 : 1.0;
    float y = 2.0 * (x - lo) / (hi - lo) - 1.0, half1 = 0.5 * (hi - lo), w = half1 * unit, sg = y < 0.0 ? -1.0 : 1.0, rim = (1.0 - abs(y)) * w, h1 = px / w, seen = smoothstep(2.0 * px, 6.0 * px, w), satin = 0.0;
    gMetal = 0.0; gShade = 1.0; gTone = palOf(1.0); gSlope = vec2(-0.95 * y / sqrt(max(1.0 - 0.85 * y * y, 0.15)), 0.0);
    if (kind == 0)
    {
        // as the field grows broad, finer flutes come up between the large ones
        float u = 1.5 * (y + 1.0), f1 = 2.0 * (fract(u) - 0.5), wide = w / 1.5, more = smoothstep(0.030, 0.070, wide / m), f2 = 2.0 * (fract(3.0 * u) - 0.5), k1 = smoothstep(3.0 * px, 8.0 * px, wide), k2 = more * smoothstep(3.0 * px, 8.0 * px, wide / 3.0);
        gTone = who < 0.5 ? palOf(1.0) : palOf(2.0) * 0.92;
        gShade = mix(1.0, 0.38 + 0.62 * smoothstep(1.0, 0.72, abs(f1)), k1) * mix(1.0, 0.62 + 0.38 * smoothstep(1.0, 0.65, abs(f2)), k2);
        f1 *= smoothstep(1.0, 0.86, abs(f1)); f2 *= smoothstep(1.0, 0.80, abs(f2));
        gSlope = vec2(-fat * (0.50 * y + (0.75 * f1 + 0.35 * f1 * f1 * f1) * k1 * (1.0 - 0.45 * more) + 0.7 * f2 * k2), 0.0);
        satin = 1.0;
    }
    else if (kind == 1)
    {
        float many = floor(curl / 0.080 + 0.5) / curl, sp = F.y * many + 2.0 * slide + 0.30 * y, f1 = 2.0 * (fract(sp) - 0.5), k1 = smoothstep(2.0 * px, 5.0 * px, w);
        gTone = GOLD; gMetal = 1.0;
        gSlope += vec2(0.30, -0.75) * f1 * k1;
        gShade = mix(1.0, 0.35 + 0.65 * smoothstep(1.0, 0.7, abs(f1)), k1);
    }
    else if (kind == 2)
    {
        // pearls, or long stones with two grains between
        float room = who < 0.5 ? 0.128 : 0.250, many = floor(curl / room + 0.5) / curl, c = F.y * many + slide / room, b = 2.0 * (fract(c) - 0.5) / many / (2.0 * half1), id = floor(c);
        gTone = mix(palOf(1.0), palOf(0.0), 0.55); gSlope = vec2(0.9 * y, 0.0);
        if (who < 0.5) { float e = length(vec2(y, b)); lay(0.90 - e, h1, mod(id + 3000.0, 3.0) < 0.5 ? palOf(3.0) : palOf(4.0) * 0.93, 0.0, -vec2(y, b) / sqrt(max(0.90 - e * e, 0.10)), 0.4); }
        else
        {
            vec2  R = vec2(0.86, 1.22), g = vec2(y, b) / R, q2 = vec2(abs(y) - 0.45, 1.0 / many / (2.0 * half1) - abs(b));
            float e = length(g), e2 = length(q2);
            lay(0.36 - e2, h1, GOLD, 1.0, vec2(q2.x * sg, b < 0.0 ? q2.y : -q2.y) * -2.6 / sqrt(max(1.0 - 7.7 * e2 * e2, 0.12)), 0.3);
            lay((1.0 - e) * 0.9, h1, palOf(3.0), 0.0, -1.1 * g / R / sqrt(max(1.0 - e * e, 0.12)), 0.4);
        }
    }
    else if (kind == 3 && who < 0.5)
    {
        const float SIX = 6.0;                                 // after so many rows the colours come again
        float rows = SIX * floor(curl / (half1 * 0.80 * SIX) + 0.5) / curl;
        gTone = mix(palOf(1.0), palOf(0.0), 0.62); gSlope = vec2(0.3 * y, 0.0);
        leaves(y, F.y * rows + slide * 6.0, h1, palOf(4.0) * 0.93, palOf(2.0), 0.95 + 0.14 * swell);
    }
    else if (kind == 3)
    {
        // a thick rope of plies
        float many = 3.0 * floor(curl / (0.62 * half1 * 3.0) + 0.5) / curl, r = F.y * many + 5.0 * slide + 0.80 * y, k = floor(r), f1 = 2.0 * (r - k) - 1.0, ply = mod(k + 3000.0, 3.0), fine = 2.0 * abs(fract(4.0 * r) - 0.5), k2 = smoothstep(12.0 * px, 24.0 * px, w);
        gTone = (ply < 0.5 ? palOf(4.0) * 0.93 : palOf(1.0) * 1.08) * (1.0 - 0.25 * k2 * smoothstep(0.5, 1.0, fine));
        gSlope = vec2(-0.85 * fat * y / sqrt(max(1.0 - 0.9 * y * y, 0.12)), 0.0) + vec2(-0.45, -0.80) * f1 * (0.6 + 0.4 * f1 * f1) * seen;
        gShade = mix(1.0, 0.30 + 0.70 * smoothstep(1.0, 0.66, abs(f1)), seen);
    }
    else gTone = who < 0.5 ? palOf(3.0) : palOf(1.0) * 1.1;
    gTone = matGrain(gTone, 0.5 + 0.6 * z, 3.0, 0.22);
    vec3  nn = matNormal(back * (way * gSlope.x + run * gSlope.y) * mix(0.5, 1.0, seen)), lac = matGloss(gTone, nn, 0.12) * 1.10;
    vec3  col = gMetal > 0.5 ? matMetal(gTone, nn, 0.3) : satin > 0.5 ? 0.55 * lac + 0.95 * matSatin(gTone, back * run, nn, 2.2) : lac;
    col *= gShade;
    // dark joints; the low bands lie in the shade of the two tall ones
    col *= mix(1.0, mix(0.28, 1.0, smoothstep(0.0, min(0.010, 0.35 * w) + px, rim)), seen);
    float deep = kind == 0 || kind == 3 ? 1e3 : min(min(abs(x - a), abs(x - a - 0.24)), min(abs(x - 0.93), abs(x - 1.0))) * unit;
    col *= mix(1.0, mix(0.55, 1.0, smoothstep(0.0, 0.035, deep)), seen);
    col = mix(0.40 * palOf(1.0) + 0.24 * palOf(2.0) + 0.08 * palOf(4.0), col, smoothstep(6.0, 18.0, unit / px));
    // the blossom in the gusset: two to a knob, one below the row and one above
    float hand = mod(j0 + 900.0, 2.0) < 0.5 ? 1.0 : -1.0, up = curl / flow, high = -hand * log(up + sqrt(up * up + 1.0)), side = -asin(ARMS / flow / sqrt(1.0 + up * up));
    vec2  home = seatOf(j0, t), c1 = vec2(side, high) / (2.0 * PI), c2 = vec2(PI - side, -high) / (2.0 * PI);
    c1 += home; c2 += home;
    c1.x += floor(z.x - c1.x + 0.5); c2.x += floor(z.x - c2.x + 0.5);
    vec2  c = dot(z - c1, z - c1) < dot(z - c2, z - c2) ? c1 : c2, step1 = vec2(0.0);
    if (dot(z - c, z - c) < 0.05)
    {
        for (int i = 0; i < 4; ++i) { vec2 g = growth(c, j0, curl, flow, t, bend); step1 = cdiv(g, bend); step1 *= min(1.0, 0.08 / max(length(step1), 1e-6)); c -= step1; }
        col = flower(col, z - c, 0.088, -0.5 * atan(bend.y, bend.x), palOf(3.0), palOf(4.0) * 0.93, palOf(2.0), swell, lean, px);
    }
    // the knobs
    bool  big = pole < 0.5;
    col = jewel(col, seat, big ? 0.043 : 0.036, big ? palOf(3.0) : palOf(2.0), big ? 0.94 * palOf(4.0) : palOf(1.0) * 1.15, big ? 13.0 : 11.0, (big ? 0.22 : -0.30) * t, lean, px);
    matFinish(col);
}
