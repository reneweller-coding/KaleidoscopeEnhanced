//@doc
 *
 * @brief A real kaleidoscope whose loose pieces are jewellery in relief: a broad band of stones, twisted cords, strings of
 * pearls, a leafed rosette, a golden ring and a great stone wander over one another behind the mirrors, and the mirrors make
 * stars, wreaths and interlaced courts of them that open, touch and turn into one another, over one great enamelled rosette.
 *
 * Why it works: three mirrors at 30, 60 and 90 degrees fill the plane without a seam, so a straight cord that only turns
 * becomes a star, a hexagon, a net.  The place is folded, but the lamp is not: every reflected piece is lit in the picture, from
 * the upper left, and throws its shadow there; so the mirrored picture looks like one carved thing.
 *
 * The music: the beat's energy moves the pieces and runs stones and pearls along their bands (integrated); the
 * slow bass rounds the stones; the swell opens the rosette.
 *
 * Knobs: sizeP how large the mirrors' triangle, pathP which ways the pieces go, stonesP how many stones a band has, schemeP
 * the palette.
//@params sizeP pathP stonesP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;            ///< Three random numbers of this appearance.
const float TAU = 6.2831853;       ///< A full turn.
const vec3  GOLD = vec3(1.0, 0.75, 0.35);   ///< The settings' metal.
mat2  gBack;                       ///< From behind the mirrors to the picture.
float gPx;                         ///< A pixel.

/**  Folds a place into the mirrors' triangle.
 *
 * @param w     The place. (in)
 * @param a     The triangle's long side. (in)
 * @param back  The turn, mirrored or not, that leads a direction back. (out)
 *
 * @return
 *   The place in the triangle: its sharp corner lies at the origin, the right angle at (a, 0).
 **/
vec2 mirrors(vec2 w, float a, out mat2 back)
{
    vec2  S = 2.0 * a * vec2(1.0, 1.7320508), c1 = floor(w / S + 0.5) * S, c2 = (floor(w / S) + 0.5) * S;
    vec2  q = dot(w - c1, w - c1) < dot(w - c2, w - c2) ? w - c1 : w - c2;
    float k = floor(atan(q.y, q.x) / (TAU / 6.0) + 0.5) * TAU / 6.0;
    vec2  e = vec2(cos(k), sin(k)), f = vec2(-e.y, e.x);
    float y = dot(q, f), s = y < 0.0 ? -1.0 : 1.0;
    back = mat2(e, s * f);
    return vec2(dot(q, e), abs(y));
}

/**  Where a piece is at the moment.
 *
 * @param i  Its number. (in)
 * @param a  The triangle's long side. (in)
 * @param t  The clock. (in)
 *
 * @return
 *   Its place.
 **/
vec2 wayOf(float i, float a, float t)
{
    vec2 h = hash22(vec2(i + 3.0, floor(5.0 * pathP) + 1.0)), v = 0.16 + 0.12 * h;
    return a * (vec2(0.52, 0.20) + vec2(0.50, 0.36) * sin(v * t + TAU * h.yx + TAU * startSeed.xy));
}

/**  Lays a lit piece over the picture.
 *
 * @param col  The picture. (inout)
 * @param lit  The piece's colour. (in)
 * @param d    The distance to its outline, positive inside. (in)
 **/
void put(inout vec3 col, vec3 lit, float d) { col = mix(col * mix(0.40, 1.0, smoothstep(0.0, 0.016, -d)), lit, smoothstep(-0.7 * gPx, 0.7 * gPx, d)); }

/**  A normal from a slope behind the mirrors.
 *
 * @param s  The slope. (in)
 *
 * @return
 *   The normal in the picture.
 **/
vec3 norm1(vec2 s) { return matNormal(gBack * s); }

/**  A twisted golden or enamelled cord.
 *
 * @param x     Across, -1..1. (in)
 * @param s     Along, in half breadths. (in)
 * @param side  The way across. (in)
 * @param c1    One strand's colour. (in)
 * @param c2    The other's; the third is gold. (in)
 * @param see   How well its strands are seen, 0..1. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 cordOf(float x, float s, vec2 side, vec3 c1, vec3 c2, float see)
{
    vec2  run = vec2(-side.y, side.x);
    float w = s / 1.55 + 0.62 * asin(clamp(x, -0.99, 0.99)), k = floor(w), f = 2.0 * (w - k) - 1.0, id = mod(k + 900.0, 3.0);
    vec3  n = norm1(side * -1.15 * x / sqrt(max(1.0 - 0.9 * x * x, 0.12)) - (run + 0.7 * side) * 0.75 * f * see);
    vec3  c = id < 0.5 ? matMetal(GOLD, n, 0.28) + 0.10 * GOLD : matGloss(id < 1.5 ? c1 : c2, n, 0.12);
    return c * mix(1.0, 0.30 + 0.70 * smoothstep(1.0, 0.62, abs(f)), see) * (0.45 + 0.55 * smoothstep(1.0, 0.7, abs(x)));
}

/**  The shadow of a thing that lies above.
 *
 * @param d  How far the place lies inside the thing's shadow. (in)
 * @param w  How soft the shadow's edge is. (in)
 *
 * @return
 *   What is left of the light, 0.44 to 1.
 **/
float shadeOf(float d, float w) { return mix(0.44, 1.0, smoothstep(0.010, -w, d)); }

void main()
{
    float a = mix(0.50, 0.72, sizeP), t = 0.85 * sceneTime + 1.4 * audioAdvance, ang = TAU * startSeed.z + 0.014 * sceneTime;
    float bass = clamp(audioBassSlow, 0.0, 1.0), swell = clamp(audioSwell, 0.0, 1.0);
    gPx = 1.0 / resolution.y;
    float px = gPx;
    vec2  w = rot2(ang) * screenP() + vec2(0.35, 0.22) * a + vec2(0.010, 0.006) * sceneTime;
    mat2  back, toS = rot2(-ang), b2;
    vec2  lampW = rot2(ang) * vec2(-0.55, 0.75), q = mirrors(w, a, back), qs = mirrors(w + lampW * 0.030, a, b2), qh = mirrors(w + lampW * 0.050, a, b2);
    gBack = toS * back;
    vec3  c0 = palOf(0.0), c1 = palOf(1.0), c2 = palOf(2.0), c3 = palOf(3.0), c4 = palOf(4.0);
    // the pieces' places
    vec2  mBand = wayOf(1.0, a, t), mRose = wayOf(2.0, a, t), mRing = wayOf(3.0, a, 1.2 * t), mGem = wayOf(4.0, a, 1.25 * t), mSun = wayOf(5.0, a, 0.8 * t);
    float rBand = a * (0.56 + 0.10 * sin(0.17 * t + 1.0)), hBand = 0.050, rRing = a * (0.36 + 0.07 * sin(0.21 * t + 4.0)), hRing = 0.019;
    float a1 = 0.105 * t + TAU * startSeed.y, a2 = -0.085 * t + TAU * startSeed.x + 1.0;
    vec2  n1 = vec2(cos(a1), sin(a1)), n2 = vec2(cos(a2), sin(a2)), mid = a * vec2(0.62, 0.20);
    float o1 = 0.22 * a * sin(0.19 * t), o2 = 0.26 * a * sin(0.16 * t + 2.0), hCord = 0.026, hPearl = 0.021, rGem = 0.088, rRose = 0.185 * (0.9 + 0.2 * swell);
    // the ground: one great enamelled rosette round a wandering middle; a wreath of tongues, a row of round stones, a wreath of tongues
    // that look inward and a plain moulding follow one another, so it is never a wall of bricks
    vec2  v = q - mSun;
    float r = max(length(v), 1e-4), th = atan(v.y, v.x);
    const float H = 0.080;
    vec2  o = v / r, si = vec2(-o.y, o.x);
    float ib = floor(r / H + 0.5), sort1 = mod(ib, 4.0), N = max(6.0 * ib, 1.0), way1 = mod(ib, 2.0) < 0.5 ? 1.0 : -1.0, A = N * (th / TAU + way1 * 0.030 * t / max(ib, 1.0)), ia = floor(A), dc, inner = 1.0;
    vec2  cu = vec2((A - ia - 0.5) * TAU * ib * H / N, r - ib * H), hs = vec2(TAU * ib * H / N, H) * 0.5 - 0.0035, up;
    vec3  base1;
    if (ib < 0.5 || sort1 == 1.0)
    {
        // a round stone, high and smooth
        vec2  e = ib < 0.5 ? vec2(0.0, r) / 0.040 : cu / vec2(0.92 * hs.x, 0.86 * hs.y);
        float l = length(e);
        dc = (1.0 - l) * 0.86 * hs.y;
        up = e * 1.35 * l * l;
        base1 = ib > 0.5 && mod(ia, 6.0) < 0.5 ? c3 : c2;
    }
    else if (sort1 == 3.0)
    {
        // a plain moulding, half round
        float y = cu.y / hs.y;
        dc = hs.y - abs(cu.y);
        up = vec2(0.0, 1.25 * y / sqrt(max(1.0 - 0.88 * y * y, 0.12)));
        base1 = mix(c1, c0, 0.45);
    }
    else
    {
        // a tongue with a round end and a drop set into it
        float s1 = sort1 < 0.5 ? 1.0 : -1.0, y = s1 * cu.y, y0 = hs.y - hs.x, side1 = cu.x < 0.0 ? -1.0 : 1.0;
        bool  end1 = y > y0;
        float wide = hs.x - abs(cu.x), foot = y + hs.y;
        dc = end1 ? hs.x - length(vec2(cu.x, y - y0)) : min(wide, foot);
        up = end1 ? vec2(cu.x, y - y0) / max(length(vec2(cu.x, y - y0)), 1e-5) : wide < foot ? vec2(side1, 0.0) : vec2(0.0, -1.0);
        up *= 1.15 * smoothstep(0.016, 0.0, dc);
        vec2  e = vec2(cu.x / 0.46, (y - 0.10 * hs.y) / (0.62 + 0.20 * clamp(-y / hs.y, -1.0, 1.0))) / hs.y;
        float l = length(e), in1 = smoothstep(1.0 + px / (0.5 * hs.y), 1.0 - px / (0.5 * hs.y), l);
        up = mix(up, vec2(e.x, e.y) * 1.25 * l, in1);
        inner = 0.45 + 0.55 * smoothstep(0.0, 0.16, abs(l - 1.0));
        base1 = c1 * mix(sort1 < 0.5 ? 1.0 : 0.72, sort1 < 0.5 ? 1.30 : 1.05, in1);
        up.y *= s1;
    }
    vec3  col = matGloss(base1, norm1((si * up.x + o * up.y) * -1.0), 0.20) * inner;
    // each piece in a thin golden wire, deep enamel between the wires
    vec3  bed = mix(mix(c0, c1, 0.45) * 0.50, matMetal(GOLD, norm1(o * 0.3), 0.4) * 0.75, smoothstep(-0.0032 - px, -0.0032 + px, dc));
    col = mix(bed, col, smoothstep(-px, px, dc)) * (0.45 + 0.55 * smoothstep(-0.001, 0.010, abs(dc)));
    // what lies above throws its shadow, one after the other
    // the band of stones
    v = q - mBand; r = max(length(v), 1e-4); o = v / r; si = vec2(-o.y, o.x); th = atan(v.y, v.x);
    float d = hBand - abs(r - rBand);
    col *= shadeOf(hBand - abs(length(qs - mBand) - rBand), 0.040);
    if (d > -px)
    {
        float M = stonesP < 0.5 ? 21.0 : 27.0, st = M / TAU * th + 0.32 * t, k = floor(st), y = (r - rBand) / hBand, len = TAU * rBand / M;
        vec2  e = vec2((st - k - 0.5) * len, r - rBand), rad = vec2(0.43 * len, 0.70 * hBand);
        float l = length(e / rad), id = mod(k + 900.0, 3.0), ds = (1.0 - l) * min(rad.x, rad.y);
        vec2  way = e / (rad * rad);
        way = (si * way.x + o * way.y) / max(length(way), 1e-4);
        vec3  lit = matGloss(mix(c0, c1, 0.30), norm1(o * 0.7 * y), 0.3);
        put(lit, matMetal(GOLD, norm1(way * 1.0), 0.3), ds + 0.006);
        put(lit, matGloss(id < 0.5 ? c3 : id < 1.5 ? c4 * 0.92 : c2, norm1(-way * (1.3 + 0.4 * bass) * l * l * l), 0.06) * (0.5 + 0.5 * smoothstep(1.0, 0.75, l)), ds);
        float rim = 0.0075, g = abs(abs(y) * hBand - hBand + rim) - rim;
        lit = mix(lit * mix(0.45, 1.0, smoothstep(0.0, 0.012, g)), matMetal(GOLD, norm1(o * sign(y) * (hBand - abs(y) * hBand - rim) / rim * -1.2 * smoothstep(0.8, 2.5, rim / px) * -1.0), 0.3), smoothstep(px, -px, g));
        put(col, lit, d);
    }
    // the first cord
    float x = dot(q - mid, n1) - o1;
    col *= shadeOf(hCord - abs(dot(qs - mid, n1) - o1), 0.038);
    if (abs(x) < hCord + px) put(col, cordOf(x / hCord, (dot(q - mid, vec2(-n1.y, n1.x)) + 0.05 * t) / hCord, n1, c2, c4 * 0.9, smoothstep(3.0, 7.0, hCord / px)), hCord - abs(x));
    // the leafed rosette: eight leaves over eight
    v = q - mRose; r = max(length(v), 1e-4);
    vec2  vs = qs - mRose;
    float spin = 0.16 * t;
    for (int k = 0; k < 2; ++k)
    {
        float turn = (k == 0 ? 1.0 : -1.0) * spin + (k == 0 ? 0.0 : 0.3926991), L = rRose * (k == 0 ? 1.0 : 0.70), sec = TAU / 8.0;
        th = atan(v.y, v.x) - turn;
        float kk = floor(th / sec + 0.5), f = th - kk * sec, u = r * cos(f), z = r * sin(f), m = clamp(u / L, 0.0, 1.0);
        float wide = 0.40 * L * pow(max(4.0 * m * (1.0 - m), 0.0), 0.65) * (1.15 - 0.4 * m) * (0.85 + 0.2 * swell);
        d = min((wide - abs(z)) * 0.85, L - u);
        float ts = atan(vs.y, vs.x) - turn, fs = ts - floor(ts / sec + 0.5) * sec, us = length(vs) * cos(fs), ms = clamp(us / L, 0.0, 1.0);
        col *= shadeOf(min((0.40 * L * pow(max(4.0 * ms * (1.0 - ms), 0.0), 0.65) * (1.15 - 0.4 * ms) - abs(length(vs) * sin(fs))) * 0.85, L - us), 0.030);
        if (d > -px)
        {
            float an = kk * sec + turn, sg = z < 0.0 ? -1.0 : 1.0, vw = 0.026, ve = (u - 0.8 * abs(z)) / vw, vf = 2.0 * (ve - floor(ve)) - 1.0, sv = smoothstep(3.0, 7.0, vw / px);
            vec2  ax = vec2(cos(an), sin(an)), ay = vec2(-ax.y, ax.x);
            vec3  tone = (k == 0 ? c2 : c1) * (0.78 + 0.35 * m), lit = matGloss(tone, norm1(ax * (0.4 * vf * sv - 0.35) + ay * sg * (0.95 * exp(-abs(z) / 0.010) - 0.95 * abs(z) / max(wide, 1e-3))), 0.14);
            lit *= mix(1.0, 0.55 + 0.45 * smoothstep(1.0, 0.65, vf), sv);
            float rim = 0.006;
            lit = mix(lit, matMetal(GOLD, norm1(ay * sg * -1.0 * (d - rim) / rim * smoothstep(0.8, 2.5, rim / px)), 0.3), smoothstep(px, -px, abs(d - rim) - rim));
            put(col, lit, d);
        }
    }
    d = 0.036 - r;
    put(col, matMetal(GOLD, norm1(v / r * 1.2), 0.3), d + 0.010);
    put(col, matGloss(c3, norm1(-v / 0.036 * 1.4), 0.06), d);
    // the golden ring, a cord
    v = q - mRing; r = max(length(v), 1e-4);
    col *= shadeOf(hRing - abs(length(qs - mRing) - rRing), 0.034);
    d = hRing - abs(r - rRing);
    if (d > -px)
    {
        const float turns = 48.0;                              // threefold, or the strands' colours would not close
        put(col, cordOf((r - rRing) / hRing, (atan(v.y, v.x) / TAU * turns - 0.5 * t) * 1.55, v / r, GOLD * 0.8, c1, smoothstep(3.0, 7.0, hRing / px)), d);
    }
    // the string of pearls
    x = dot(q - mid, n2) - o2;
    col *= shadeOf(hPearl - abs(dot(qs - mid, n2) - o2), 0.034);
    if (abs(x) < hPearl + px)
    {
        float P = 2.12 * hPearl, s = (dot(q - mid, vec2(-n2.y, n2.x)) - 0.06 * t) / P, k = floor(s), l;
        vec2  e = vec2(x, (s - k - 0.5) * P);
        l = length(e) / hPearl;
        vec2  way = n2 * e.x + vec2(-n2.y, n2.x) * e.y;
        vec3  n = norm1(-way / hPearl * 1.4 * l), pearl = mod(k + 900.0, 5.0) < 0.5 ? c3 : c4 * 0.95 * mix(vec3(1.0), 0.6 + 0.8 * matFilm(1.1 + 0.9 * (1.0 - n.z)), 0.3);
        put(col, matMetal(GOLD, norm1(n2 * -1.0 * x / 0.007), 0.3), 0.007 - abs(x));
        put(col, matGloss(pearl, n, 0.08) * (0.5 + 0.5 * smoothstep(1.0, 0.7, l)), hPearl * (1.0 - l));
    }
    // the great stone
    v = q - mGem; r = max(length(v), 1e-4); o = v / r;
    col *= mix(0.45, 1.0, smoothstep(-0.01, 0.060, length(qh - mGem) - rGem - 0.020));
    d = rGem - r;
    if (d > -0.03)
    {
        float M = 20.0, st = M / TAU * atan(v.y, v.x) - 0.2 * t, k = floor(st), br = 0.0125, rb = rGem + 0.010;
        vec2  e = vec2((st - k - 0.5) * TAU / M * rb, r - rb);
        float l = length(e);
        put(col, matMetal(GOLD, norm1(o * 0.6), 0.3), 0.024 + d);
        put(col, matMetal(GOLD, norm1((vec2(-o.y, o.x) * e.x + o * e.y) / br * -1.2), 0.25), br - l);
        float e1 = r / rGem, sec = TAU / 16.0, an = atan(v.y, v.x) + 0.1 * t, f = abs(mod(an, 2.0 * sec) - sec), star = cos(f) * e1, fw = (floor(an / (2.0 * sec)) + 0.5) * 2.0 * sec - 0.1 * t;
        // cut in facets round a table
        vec2  fd = vec2(cos(fw), sin(fw)), lampF = transpose(gBack) * vec2(-0.55, 0.75);
        bool  table = star < 0.50;
        vec3  n = norm1(table ? -o * 0.12 : -fd * (star < 0.78 ? 0.55 : 1.15));
        vec3  stone = matGloss(c3 * (table ? 0.80 : 0.58 + 0.80 * abs(fract(2.0 * f / sec) - 0.5)), n, 0.03) + c3 * 0.30 * pow(max(dot(-o * e1, normalize(lampF)), 0.0), 2.0);
        stone *= 0.55 + 0.45 * smoothstep(0.0, 0.010, min(abs(star - 0.50), abs(star - 0.78)));
        put(col, stone, d);
    }
    matFinish(col);
}
