//@doc
 *
 * @brief Plaits of very different size run side by side: a mighty one of three strands as thick as an arm, a flat one of five, a
 * middling one of three, strings of large pearls and golden cords between them.  One strand is a rope, one a garland of leaves, one a lacquered
 * band with beads.  Waves of slack run along the plaits: they open into wide loops, stones come to light in the eyes, and they
 * are pulled tight again.
 *
 * Why it works: all strands of a plait swing along the same sine line, each a part of a period later, and rise and fall twice as
 * fast as they swing.  Where two of them meet, the one is then always exactly as high as the other is low, so over and under
 * come right by themselves, for three strands as for five.  The places of the crossings follow from the count alone, and so
 * do the eyes between them, where the stones lie.  Every strand has a length of its own that is known, therefore beads,
 * leaves and plies run along it evenly.  The whole is bent by a map that keeps angles.
 *
 * The music: the beat's energy pulls the plaits along (integrated); the swell deepens the slack and spreads the leaves; the
 * slow bass rounds the strands.
 *
 * Knobs: sizeP how large, tightP how thick the strands are, looseP how much slack runs through, schemeP the palette.
//@params sizeP tightP looseP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const float PI = 3.14159265;                                  ///< Pi.
const vec3  GOLD = vec3(1.0, 0.76, 0.36);                     ///< The gold.
vec3  gTone;                                                  ///< The colour here.
float gMetal;                                                 ///< 1 where it is gold, 0 lacquer.
float gShade;                                                 ///< Its own shadows.
vec2  gSlope;                                                 ///< How it rises, in the picture's directions.
vec2  gAx;                                                    ///< The direction across a strand, in the picture.
vec2  gAy;                                                    ///< The direction along it.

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

/**  Dresses a strand: a rope, a garland of leaves, a lacquered band with beads or a bundle of cords.
 *
 * @param what  Which of them. (in)
 * @param v     Across the strand, -1 .. 1. (in)
 * @param s     The way along it, in halves of its breadth. (in)
 * @param px    A pixel in the same measure. (in)
 * @param one   Its first colour. (in)
 * @param two   Its second colour. (in)
 * @param fat   How round it is. (in)
 **/
void dress(int what, float v, float s, float px, vec3 one, vec3 two, float fat)
{
    float e = 1.0 - abs(v), sg = v < 0.0 ? -1.0 : 1.0, z = clamp(v, -0.97, 0.97), roll = -0.85 * fat * z / sqrt(1.0 - 0.92 * z * z);
    vec3  four = palOf(4.0) * 0.93, dark = palOf(0.0);
    if (what == 0)
    {
        // a rope: every third ply is light, a golden wire in each groove
        float r = s * 0.62 + 0.62 * v, k = floor(r), f = 2.0 * (r - k) - 1.0, ply = mod(k + 9000.0, 3.0), fine = 2.0 * abs(fract(4.0 * r) - 0.5), seen = smoothstep(0.10, 0.05, px);
        lay(e, px, (ply < 0.5 ? four : ply < 1.5 ? one : one * 0.84) * (1.0 - 0.25 * seen * smoothstep(0.45, 1.0, fine)), 0.0, vec2(roll, 0.0) + vec2(-0.42, -0.75) * f * (0.5 + 0.5 * f * f), 0.10);
        gShade *= 0.30 + 0.70 * smoothstep(1.0, 0.70, abs(f));
        lay(0.085 - 0.75 * (1.0 - abs(f)), px, GOLD, 1.0, vec2(0.75 * roll, 0.0), 0.06);
        gShade *= smoothstep(-px, 0.14, e) * 0.5 + 0.5;
    }
    else if (what == 1)
    {
        // a garland between two rolls
        float ch = 0.74;
        lay(e, px, mix(one, dark, 0.60), 0.0, vec2(-0.4 * v, 0.0), 0.10);
        leaves(v / ch, s / (0.80 * ch), 0.80, px / ch, four, two, 0.95 + 0.14 * clamp(audioSwell, 0.0, 1.0));
        float in1 = abs(v) - ch, r1 = 2.0 * in1 / (1.0 - ch) - 1.0;
        gShade *= mix(0.40, 1.0, smoothstep(0.0, 0.16, -in1));
        lay(min(in1, e), px, one * 1.1, 0.0, vec2(-sg * 1.0 * r1 / sqrt(max(1.0 - 0.8 * r1 * r1, 0.2)), 0.0), 0.06);
        lay(0.040 - abs(in1), px, GOLD, 1.0, vec2(sg * 1.2 * clamp(in1 / 0.040, -1.0, 1.0), 0.0), 0.05);
        gSlope += gAx * -0.35 * fat * v * smoothstep(-px, px, e);
    }
    else if (what == 2)
    {
        // a lacquered band, hemmed with gold, a string of beads let in
        float P = 0.86, c = s / P, k = floor(c), b = (c - k - 0.5) * P, B = 0.37;
        lay(e, px, one, 0.0, vec2(0.9 * roll, 0.0), 0.10);
        lay(0.46 - abs(v), px, mix(one, dark, 0.72), 0.0, vec2(1.0 * v, 0.0), 0.08);
        lay(B - length(vec2(v, b)), px, mod(k + 9000.0, 3.0) < 0.5 ? two : four, 0.0, dome(vec2(v, b), B), 0.14);
        lay(0.050 - abs(abs(v) - 0.50), px, GOLD, 1.0, vec2(-sg * 1.2 * clamp((abs(v) - 0.50) / 0.050, -1.0, 1.0), 0.0), 0.05);
        lay(0.050 - abs(e - 0.050), px, GOLD, 1.0, vec2(-sg * 1.2 * clamp((0.050 - e) / 0.050, -1.0, 1.0), 0.0), 0.05);
    }
    else
    {
        // three cords side by side, each twisted, the middle one the other way
        float u = 1.5 * v + 1.5, k = clamp(floor(u), 0.0, 2.0), c = 2.0 * (u - k) - 1.0, w = k == 1.0 ? 1.0 : -1.0, r = 1.75 * s + 0.55 * w * c, f = 2.0 * (r - floor(r)) - 1.0, cz = clamp(c, -0.96, 0.96), seen = smoothstep(0.16, 0.08, px);
        lay(e, px, (k == 1.0 ? two : one) * (0.92 + 0.10 * f), 0.0, vec2(-0.75 * fat * cz / sqrt(1.0 - 0.9 * cz * cz) - 0.45 * v, 0.0) + vec2(0.25 * w, -0.62) * f * seen, 0.10);
        gShade *= (0.35 + 0.65 * smoothstep(1.0, 0.70, abs(c))) * mix(1.0, 0.50 + 0.50 * smoothstep(1.0, 0.68, abs(f)), seen);
    }
}

void main()
{
    float scale = mix(6.4, 8.2, sizeP), t = 0.55 * sceneTime + 1.0 * audioAdvance, turn = -0.62 + 0.010 * sceneTime, swell = clamp(audioSwell, 0.0, 1.0), fat = 0.80 + 0.40 * clamp(audioBassSlow, 0.0, 1.0);
    const float K = 0.23, BEND = 0.20;
    vec2  p = rot2(turn) * screenP() * scale, s0 = vec2(K * p.x + 0.030 * t + 6.28 * startSeed.x, K * p.y);
    float e1 = exp(s0.y), ch = 0.5 * (e1 + 1.0 / e1), sh = 0.5 * (e1 - 1.0 / e1);
    vec2  z = p + BEND / K * vec2(sin(s0.x) * ch, cos(s0.x) * sh), f = vec2(1.0 + BEND * cos(s0.x) * ch, -BEND * sin(s0.x) * sh);
    float m = max(length(f), 0.05), px = scale * m / resolution.y;
    f /= m;
    mat2  back = rot2(-turn) * mat2(f.x, -f.y, f.y, f.x);      // from the plaits' directions to the picture's
    z += vec2(0.16 * t + 14.0 * startSeed.y, 0.0);
    // the lanes: a mighty plait, a flat one of five, a middling one, a string of pearls after each
    const float GAP = 1.06, W0 = 5.10, W1 = 3.50, W2 = 3.10, E1 = W0 + GAP, E2 = E1 + W1 + GAP, ALL = E2 + W2 + GAP;
    float cellNo = floor(z.x / ALL), x = z.x - cellNo * ALL;
    int   kind = x < E1 ? 0 : x < E2 ? 1 : 2, n = kind == 1 ? 5 : 3;
    float size = kind == 0 ? 1.0 : kind == 1 ? 0.88 : 0.60, broad = kind == 0 ? W0 : kind == 1 ? W1 : W2, left = kind == 0 ? 0.0 : kind == 1 ? E1 : E2;
    float lead = cellNo * 3.0 + float(kind), h = hash11(lead + 0.3), lane = min(x - left, left + broad - x);
    gMetal = 0.0; gShade = 1.0;
    gAx = back * vec2(1.0, 0.0); gAy = back * vec2(0.0, 1.0);
    vec3  one = palOf(1.0), two = palOf(2.0), three = palOf(3.0), four = palOf(4.0) * 0.93;
    if (lane < 0.0)
    {
        // a string of large pearls between two golden cords
        float side = x < left + 0.5 * broad ? -1.0 : 1.0, c = side * (-lane - 0.5 * GAP), P = 0.76, cell = z.y / P - 0.42 * t, k = floor(cell), b = (cell - k - 0.5) * P, R = 0.36;
        gTone = mix(one, palOf(0.0), 0.50); gSlope = gAx * 0.7 * c;
        lay(R - length(vec2(c, b)), px, mod(k + 9000.0, 3.0) < 0.5 ? three : four, 0.0, dome(vec2(c, b), R), 0.12);
        float cw = 0.090, cx = abs(c) - (0.5 * GAP - cw), sg = c < 0.0 ? -1.0 : 1.0, tw = fract(z.y * 2.7 + 0.45 * cx / cw * sg) - 0.5;
        lay(cw - abs(cx), px, GOLD, 1.0, vec2(-1.1 * sg * cx / sqrt(max(cw * cw - cx * cx, 0.12 * cw * cw)) + 0.5 * tw, -1.5 * tw), 0.05);
        if (abs(cx) < cw) gShade *= 0.35 + 0.65 * smoothstep(0.5, 0.34, abs(tw));
    }
    else
    {
        // the plait's own measure
        float xx = x - left - 0.5 * broad, way = kind == 1 ? -1.0 : 1.0, y = z.y + way * (0.62 + 0.10 * h) * t + 40.0 * h, dn = float(n);
        float w = (kind == 1 ? 0.40 : 0.70 * size) * mix(0.90, 1.06, tightP), A0 = kind == 1 ? 1.12 : 1.55 * size, k = (kind == 1 ? 1.05 : 0.98) / A0;
        float slack = mix(0.07, 0.13, looseP) * (0.8 + 0.4 * swell), A = A0 * (1.0 + slack * sin(0.42 * y - 0.95 * t + 3.0 * h)), th = k * y;
        // the ground: a ribbed silk; pearls in the notches at the edges
        float rib = 2.0 * (fract(3.0 * xx / size) - 0.5);
        gTone = mix(kind == 1 ? two : one, palOf(0.0), 0.42); gSlope = gAx * -0.6 * rib;
        gShade = 0.45 + 0.55 * smoothstep(1.0, 0.7, abs(rib));
        float sg = xx < 0.0 ? -1.0 : 1.0, half1 = PI / dn, at = th - 0.5 * PI - (sg < 0.0 ? PI : 0.0) - half1, yn = (at - floor(at / (2.0 * half1) + 0.5) * 2.0 * half1) / k, R = 0.42 * w;
        vec2  a = vec2(xx - sg * (A + 0.55 * w), yn);
        lay(R * 1.30 - length(a), px, GOLD, 1.0, a / max(length(a), 1e-4) * -1.2 * clamp((length(a) - 1.15 * R) / (0.15 * R), -1.0, 1.0), 0.3 * R);
        lay(R - length(a), px, four, 0.0, dome(a, R), 0.2 * R);
        // a stone in every eye
        for (int d = 1; d < 5; ++d)
        {
            if (d >= n) break;
            float c = PI * float(d) / dn, u = th - 0.5 * PI + c - half1, ye = (u - floor(u / (2.0 * half1) + 0.5) * 2.0 * half1) / k, Re = 0.62 * w;
            vec2  q = vec2(xx - A * cos(c) * cos(half1), ye);
            float l = length(q);
            if (l > 2.0 * Re) continue;
            lay(1.25 * Re - l, px, GOLD, 1.0, q / max(l, 1e-4) * -1.2 * clamp((l - 1.125 * Re) / (0.125 * Re), -1.0, 1.0), 0.3 * Re);
            lay(Re - l, px, three, 0.0, dome(q, Re), 0.15 * Re);
        }
        // the strands: the nearest place on each, the highest of those that cover the place
        vec4  best = vec4(0.0);
        float high = -9.0, whoN = -1.0;
        for (int i = 0; i < 5; ++i)
        {
            if (i >= n) break;
            float ph = 2.0 * PI * float(i) / dn, u = th + ph, dx = xx - A * sin(u), sl = A * k * cos(u), yy = y + dx * sl / (1.0 + sl * sl);
            for (int j = 0; j < 2; ++j)
            {
                // Newton: the way to the line, square to it
                u = k * yy + ph; dx = xx - A * sin(u); sl = A * k * cos(u);
                yy -= ((yy - y) - dx * sl) / (1.0 + sl * sl + dx * A * k * k * sin(u));
            }
            u = k * yy + ph; sl = A * k * cos(u);
            vec2  o = vec2(xx - A * sin(u), y - yy), nrm = vec2(1.0, -sl) / sqrt(1.0 + sl * sl);
            float far = length(o), c = dot(o, nrm) < 0.0 ? -far : far, e = w - far, up = sin(2.0 * u);
            if (e > -2.0 * px && up > high) { high = up; whoN = float(i); best = vec4(c, yy, sl, u); }
            gShade *= mix(0.28, 1.0, smoothstep(0.0, 0.55 * w, -e));
        }
        if (whoN > -0.5)
        {
            float s2 = 1.0 + best.z * best.z, A2 = A0 * k, root = sqrt(1.0 + A2 * A2), c0 = 0.25 * (1.0 + 2.0 * sqrt(1.0 + 0.5 * A2 * A2) + root), along = c0 * best.y + (root - 1.0) / (4.0 * k) * sin(2.0 * best.w);
            float edge = w - abs(best.x);
            vec2  ay = vec2(best.z, 1.0) / sqrt(s2);
            gAy = back * ay; gAx = back * vec2(ay.y, -ay.x);
            int   i = int(whoN + 0.5), what = kind == 1 ? (i == 0 ? 2 : i == 1 ? 3 : i == 2 ? 0 : i == 3 ? 3 : 2) : i == 0 ? 0 : i == 1 ? 1 : 2;
            vec3  c1 = kind == 0 ? (i == 0 ? two : one) : kind == 1 ? (what == 2 ? one : what == 3 ? (i == 1 ? two : four) : three) : (i == 0 ? one : two);
            vec3  c2 = what == 1 ? (kind == 0 ? three : one) : what == 2 ? three : what == 3 ? (i == 1 ? four : one) : four;
            dress(what, best.x / w, along / w + 3.0 * h, px / w, c1, c2, fat);
            // it rises over one neighbour and dips below the next; the strand above casts its shadow
            float in1 = smoothstep(-px, px, edge);
            gSlope += gAy * 0.42 * cos(2.0 * best.w) * in1;
            for (int j = 0; j < 5; ++j)
            {
                if (j >= n) break;
                if (j == i) continue;
                float ph = 2.0 * PI * float(j) / dn, u = th + ph, dx = xx - A * sin(u), sl = A * k * cos(u), yy = y + 0.8 * dx * sl / (1.0 + sl * sl);
                u = k * yy + ph; sl = A * k * cos(u); dx = (xx - A * sin(u) - (y - yy) * sl) / sqrt(1.0 + sl * sl);
                float up = sin(2.0 * u), above = smoothstep(0.0, 0.6, up - high);
                gShade *= mix(1.0, mix(0.22, 1.0, smoothstep(-0.1 * w, 0.75 * w, abs(dx) - w)), above * in1);
            }
            gShade *= mix(1.0, 0.80 + 0.20 * smoothstep(-0.8, 0.6, high), in1);
        }
        // toward the lane's border it is a little darker
        gShade *= 0.6 + 0.4 * smoothstep(0.0, 0.22, lane);
    }
    vec3  nn = matNormal(gSlope), tone = matGrain(gTone, 0.5 + 0.10 * z, 3.5, 0.18);
    vec3  col = mix(matGloss(tone, nn, 0.12) * 1.14, matMetal(GOLD, nn, 0.35), gMetal) * gShade;
    matFinish(col);
}
