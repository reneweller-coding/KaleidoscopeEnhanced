//@doc
 *
 * @brief Two blossoms of jewels share one plane: out of the heart of the one, wreath after wreath of petals is born, each
 * petal a cut stone in pearls and gold; they grow until they fill the space between, and there they bow round the other
 * heart, grow small again and are drunk by it.
 *
 * Why it works: the two hearts are the two ends of one map that keeps every angle, so a petal stays a petal of the
 * right form wherever it is, large in the middle and small at both ends, and nothing is ever cut.  A wreath keeps its
 * number, its stones and its way of leaning from its birth to its end; the inner one always lies on the outer one.  The
 * stones are really cut: two tiers of facets round a table, and through it the star of the lower facets, which is seen
 * shifted by the slope of the facet one looks through; so while the petals lean and turn, light jumps from facet to facet.
 *
 * The music: the beat's energy drives the petals from heart to heart (integrated); the slow bass makes them broader; the
 * swell lets the stones glow.
 *
 * Knobs: leavesP how many petals to a wreath, leanP how far they lean over, seatP where the hearts lie, schemeP the
 * palette.
//@params leavesP leanP seatP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.

/**  The scene's own clock: every appearance begins somewhere else on its endless way.
 *
 * @return
 *   The seconds.
 **/
float clockNow() { return sceneTime + 300.0 * startSeed.x; }

const float TAU = 6.2831853;                                  ///< A turn.
const float STEP = 0.62;                                      ///< From wreath to wreath, in logarithms of the radius.
const float ROOT = 0.30;                                      ///< Where a petal begins, in its wreath's radius.
const vec3  GOLD = vec3(1.0, 0.76, 0.36);                     ///< The metal.

float gHigh1;                                                 ///< The lowest cut's height so far.
float gHigh2;                                                 ///< The second lowest one's.
vec2  gFall1;                                                 ///< How the lowest cut falls.
vec2  gFall2;                                                 ///< How the second lowest falls.

/**  A quotient of complex numbers.
 *
 * @param a  Above. (in)
 * @param b  Below. (in)
 *
 * @return
 *   The quotient.
 **/
vec2 cdiv(vec2 a, vec2 b) { return vec2(dot(a, b), a.y * b.x - a.x * b.y) / max(dot(b, b), 1e-9); }

/**  A pointed lens that lies along x with one point at 0, the figure two equal circles cut out of each other.
 *
 * @param q     The place. (in)
 * @param len   Its length. (in)
 * @param wid   Half its width. (in)
 * @param away  The way out of it across the nearest edge. (out)
 * @param ring  The upper circle's radius, how deep its middle lies, and the place's angle on it. (out)
 *
 * @return
 *   How far inside its edge the place lies, negative outside.
 **/
float lensOf(vec2 q, float len, float wid, out vec2 away, out vec3 ring)
{
    float h = 0.5 * len, big = (h * h + wid * wid) / (2.0 * wid), c = big - wid, up = q.y < 0.0 ? -1.0 : 1.0;
    vec2  u = vec2(q.x - h, abs(q.y)), e = u + vec2(0.0, c);
    ring = vec3(big, c, atan(e.x, e.y));
    if (e.y * h < c * abs(u.x))
    {
        vec2 k = vec2(abs(u.x) - h, u.y);
        away = k / max(length(k), 1e-4) * vec2(u.x < 0.0 ? -1.0 : 1.0, up);
        return -length(k);
    }
    away = e / max(length(e), 1e-4) * vec2(1.0, up);
    return big - length(e);
}

/**  One more cut through the stone: the lowest of all cuts is its surface.
 *
 * @param dir   Which way the cut falls. (in)
 * @param tall  How steeply. (in)
 * @param high  Its height at the place. (in)
 **/
void cutBy(vec2 dir, float tall, float high)
{
    if (high < gHigh1) { gHigh2 = gHigh1; gFall2 = gFall1; gHigh1 = high; gFall1 = dir * tall; }
    else if (high < gHigh2) { gHigh2 = high; gFall2 = dir * tall; }
}

/**  The light of one lower facet: they flash in turn while the stone turns to the lamp.
 *
 * @param one   The facet's number round the stone. (in)
 * @param many  Facets to a turn. (in)
 * @param beta  How far the petal is turned on the screen. (in)
 *
 * @return
 *   0 dark .. 1 light.
 **/
float flashOf(float one, float many, float beta)
{
    float k = mod(one + 8.0 * many, many);
    return 0.5 + 0.5 * sin(3.0 * (TAU * (k + 0.5) / many + beta - 2.2) + 2.4 * k);
}

/**  A stone cut like a marquise, lit.
 *
 * @param u      The place from its middle, x along it. (in)
 * @param ring   Its lens (lensOf()). (in)
 * @param base   Its colour. (in)
 * @param light  The colour of its lights. (in)
 * @param beta   How far it is turned on the screen. (in)
 * @param px1    A pixel. (in)
 *
 * @return
 *   The colour.
 **/
vec3 stoneOf(vec2 u, vec3 ring, vec3 base, vec3 light, float beta, float px1)
{
    float big = ring.x, c = ring.y, w = big - c, h = sqrt(max(big * big - c * c, 1e-6)), wide = asin(clamp(h / big, 0.0, 1.0));
    vec2  flip = vec2(u.x < 0.0 ? -1.0 : 1.0, u.y < 0.0 ? -1.0 : 1.0), U = abs(u);
    gHigh1 = 0.40 * w; gFall1 = vec2(0.0); gHigh2 = 1e3; gFall2 = vec2(0.0);
    for (int i = 0; i < 3; ++i)
    {
        float a = wide * (0.17 + 0.33 * float(i)), b = wide * 0.34 * float(i);
        vec2  d1 = vec2(sin(a), cos(a)), d2 = vec2(sin(b), cos(b));
        cutBy(d1, 1.30, 1.30 * (big - c * d1.y - dot(U, d1)));
        cutBy(d2, 0.60, 0.60 * (big - c * d2.y - dot(U, d2)) + 0.17 * w);
    }
    cutBy(vec2(1.0, 0.0), 0.30, 0.30 * (h - U.x) + 0.10 * w);
    float gap = (gHigh2 - gHigh1) / max(length(gFall2 - gFall1), 0.05), half1 = 0.5 - 0.5 * smoothstep(0.0, 1.3 * px1, gap);
    vec2  fall = mix(gFall1, gFall2, half1) * flip;
    // the lower facets, seen through this one
    vec2  v = (u + fall * 0.22 * w) / vec2(h, w);
    float rv = length(v), av = atan(v.y, v.x) / TAU, fl = 0.0;
    for (int k = 0; k < 2; ++k)
    {
        float many = k == 0 ? 14.0 : 9.0, x = av * many, one = floor(x), f = x - one, next = f < 0.5 ? one - 1.0 : one + 1.0;
        float soft = 0.5 * smoothstep(1.4 * px1 / w * many / TAU / max(rv, 0.05), 0.0, min(f, 1.0 - f)), lit = mix(flashOf(one, many, beta), flashOf(next, many, beta), soft);
        fl = k == 0 ? lit : mix(fl, 1.0 - lit, smoothstep(0.50 + 1.3 * px1 / w, 0.50 - 1.3 * px1 / w, rv * cos((f - 0.5) * TAU / many)));
    }
    vec2  sl = -vec2(cos(beta) * fall.x - sin(beta) * fall.y, sin(beta) * fall.x + cos(beta) * fall.y);
    vec3  n3 = matNormal(sl), deep = base * base * 0.55 + 0.10 * base;
    vec3  glow = mix(mix(deep, base, smoothstep(0.05, 0.55, fl)), mix(base * 1.30, light, 0.38), smoothstep(0.60, 1.0, fl));
    float dif = max(dot(n3, normalize(vec3(-0.45, 0.6, 0.75))), 0.0);
    vec3  col = glow * (0.42 + 0.95 * dif) + matRoom(n3, 0.02) * (0.16 + 0.75 * pow(1.0 - n3.z, 1.5));
    return col + light * 0.16 * smoothstep(2.2 * px1, 0.4 * px1, gap);
}

void main()
{
    float t = 0.5 * clockNow() + 0.9 * audioAdvance, px = 1.0 / resolution.y;
    vec2  P = screenP();
    // the two hearts go round each other
    float go = TAU * seatP + 0.021 * clockNow();
    vec2  mid = 0.05 * vec2(sin(0.033 * clockNow()), cos(0.027 * clockNow())), arm = vec2(0.49, 0.27) * vec2(cos(go), sin(go));
    vec2  z1 = P - mid - arm, z2 = P - mid + arm, g = cdiv(vec2(1.0, 0.0), z1) - cdiv(vec2(1.0, 0.0), z2);
    float r1 = max(length(z1), 1e-4), r2 = max(length(z2), 1e-4), rate = max(length(g), 1e-4), dirG = atan(g.y, g.x);
    float s = log(r1 / r2) / STEP - 0.115 * t + 40.0, an = atan(z1.y, z1.x) - atan(z2.y, z2.x), k0 = floor(s);
    float many = leavesP < 0.34 ? 7.0 : leavesP < 0.67 ? 8.0 : 10.0, broad = 1.16 + 0.18 * clamp(audioBassSlow, 0.0, 1.0);
    float glow = 0.95 + 0.25 * clamp(audioSwell, 0.0, 1.0), dark = 1.0, pass = 1.0;
    vec3  col = vec3(0.0), T1 = palOf(1.0), T2 = palOf(2.0), T3 = palOf(3.0), T4 = palOf(4.0) * 0.95;
    // from the inner wreath, which lies on top, outward and down; in a wreath each petal lies over the next
    for (int j = -1; j <= 2; ++j)
    {
        float id = k0 + float(j), kind = mod(id, 4.0), way = mod(id, 2.0) < 0.5 ? 1.0 : -1.0, rr = exp(STEP * (s - id));
        if (pass < 0.02) break;
        if (rr > 2.45) continue;
        bool  slim = kind == 1.0 || kind == 3.0;
        float n = slim ? floor(1.6 * many + 0.5) : many, pitch = 0.5 * TAU / n, a0 = an - way * 0.040 * t - 2.4 * id;
        float leaf = floor(a0 / (2.0 * pitch) + 0.5);
        a0 -= leaf * 2.0 * pitch;
        float len = kind == 0.0 ? 1.92 : kind == 1.0 ? 1.62 : kind == 2.0 ? 1.80 : 1.50, wid = broad * pitch * (ROOT + 0.5 * len);
        float lean = way * mix(0.16, 0.50, leanP) * sin(0.17 * t + 1.1 * id), px1 = px * rr * rate;
        for (int m = 1; m >= -1; --m)
        {
            if (pass < 0.02) break;
            float a = a0 - float(m) * 2.0 * pitch, cl = cos(lean), sl = sin(lean);
            vec2  q = rr * vec2(cos(a), sin(a)) - vec2(ROOT, 0.0), away, off;
            vec3  ring, own;
            q = vec2(cl * q.x + sl * q.y, cl * q.y - sl * q.x);
            float d = lensOf(q, len, wid, away, ring);
            if (d < -1.5 * px1) { dark *= mix(0.40, 1.0, smoothstep(0.0, 0.20, -d)); continue; }
            float beta = lean - a - dirG, cb = cos(beta), sb = sin(beta);
            mat2  out1 = mat2(cb, sb, -sb, cb);                // from the petal's own frame to the screen's
            vec3  c;
            const float HEM = 0.040;                          // the golden edge's width
            float x = q.x / len, y = q.y / wid;
            if (kind == 0.0 || kind == 2.0)
            {
                // glazed ground, a cut stone near the point, a string of pearls round it
                float gl = 0.66 * len, gw = 0.52 * wid, e = lensOf(q - vec2(0.27 * len, 0.0), gl, gw, off, own);
                vec3  body = kind == 0.0 ? T1 : T2, gem = kind == 0.0 ? T2 : T1;
                vec3  ground = matGrain(body, 0.5 + 0.2 * q + 0.13 * leaf, 3.8, 0.15);
                c = matGloss(ground, matNormal(out1 * (-away * matRound(d - HEM, 0.10) * 0.8 + vec2(-0.55 * (x - 0.5), -0.5 * y))), 0.08);
                const float FAR = 0.062, RB = 0.050;          // how far the pearls lie from the stone, how thick they are
                float reach = own.x + FAR, most = acos(clamp(own.y / reach, 0.0, 1.0)), beads = floor(gl / 0.098);
                float at = clamp(floor((own.z / most * 0.5 + 0.5) * beads), 0.0, beads - 1.0), pa = ((at + 0.5) / beads * 2.0 - 1.0) * most;
                vec2  bc = reach * vec2(sin(pa), cos(pa)) - vec2(0.0, own.y), bv = vec2(q.x - 0.27 * len - 0.5 * gl, abs(q.y)) - bc;
                float rb = min(RB, 0.92 * reach * most / beads), dist = length(bv), showB = smoothstep(1.5 * px1, 3.5 * px1, rb);
                c *= mix(0.40, 1.0, smoothstep(-0.02, 0.09, -e - 0.10));
                vec2  bs = vec2(bv.x, bv.y * (q.y < 0.0 ? -1.0 : 1.0));
                vec3  bead = matGloss(kind == 0.0 ? T4 : T3, matNormal(out1 * bs * -1.0 / sqrt(max(rb * rb - dist * dist, 0.12 * rb * rb))), 0.06);
                c = mix(c, bead * (0.45 + 0.55 * smoothstep(1.0, 0.6, dist / rb)), smoothstep(px1, -px1, dist - rb) * showB);
                // the stone in its thin golden setting
                float set1 = abs(e + 0.004) - 0.014;
                if (e > -2.0 * px1) c = mix(c, stoneOf(vec2(q.x - 0.27 * len - 0.5 * gl, q.y), own, gem, T4, beta, px1) * glow, smoothstep(-px1, px1, e));
                c = mix(c, matMetal(GOLD, matNormal(out1 * off * (0.004 + e) * 80.0), 0.3), smoothstep(px1, -px1, set1));
            }
            else if (kind == 1.0)
            {
                // light enamel over rays that run to the point, and a drop of the accent
                float edge = max(sqrt(max(ring.x * ring.x - (q.x - 0.5 * len) * (q.x - 0.5 * len), 0.0)) - ring.y, 0.02), yy = q.y / edge;
                float rays = 9.0, fine = smoothstep(0.35, 0.15, px1 * rays / (2.0 * edge)), f = fract(yy * rays * 0.5) - 0.5;
                vec2  slope = -away * matRound(d - HEM, 0.10) * 0.8 + vec2(-0.5 * (x - 0.5), -0.4 * y - 2.0 * f * fine * 0.55);
                vec3  n3 = matNormal(out1 * slope), clay = mix(T4 * 0.92, mix(T4, T2, 0.80) * 0.85, smoothstep(0.80, 0.30, x));
                c = 0.65 * matGloss(clay, n3, 0.12) + 0.55 * matSatin(clay, out1 * vec2(1.0, 0.0), n3, 2.2);
                vec2  dv = q - vec2(0.66 * len, 0.0);
                float rd = 0.30 * wid, dd = length(dv * vec2(0.66, 1.0)) - rd, set1 = abs(dd) - 0.020;
                c *= mix(0.40, 1.0, smoothstep(0.0, 0.08, dd));
                vec3  drop = matGloss(T3, matNormal(out1 * dv * vec2(0.6, 1.0) * -1.3 * dot(dv, dv) / (rd * rd * rd)), 0.05) * (0.45 + 0.55 * smoothstep(0.0, -0.4 * rd, dd));
                c = mix(c, drop, smoothstep(px1, -px1, dd));
                c = mix(c, matMetal(GOLD, matNormal(out1 * normalize(dv * vec2(0.5, 1.0) + 1e-4) * dd * -60.0), 0.3), smoothstep(px1, -px1, set1));
            }
            else
            {
                // a golden leaf, chased: a rib along the middle, slanting ones to the edge
                float ribs = 9.0, b = x * ribs - 1.7 * abs(y), f = fract(b) - 0.5, fine = smoothstep(0.30, 0.12, px1 * ribs / len);
                vec2  grow = normalize(vec2(1.0, -1.1 * sign(q.y)));
                vec2  slope = -grow * f * 2.2 * fine + vec2(-0.4 * (x - 0.6), -sign(q.y) * (0.35 + 1.3 * exp(-abs(y) * 14.0))) - away * matRound(d, 0.07) * 0.8;
                vec3  n3 = matNormal(out1 * slope);
                c = matMetal(mix(GOLD, T2, 0.18), n3, 0.30) * (0.45 + 0.55 * smoothstep(0.5, 0.30, abs(f)) * fine + 0.45 * (1.0 - fine));
                c += GOLD * 0.20 * max(dot(n3, vec3(-0.45, 0.6, 0.66)), 0.0);
                c *= mix(1.0, 0.30 + 0.70 * smoothstep(0.0, 2.2 * px1 * ribs / len, 0.5 - abs(f)), fine);   // the groove hides the kink between two ribs
            }
            if (kind != 3.0)
            {
                vec3 hem = matMetal(GOLD, matNormal(out1 * away * (0.5 * HEM - d) / HEM * mix(0.8, 2.4, smoothstep(3.0 * px1, 9.0 * px1, HEM))), 0.25);
                c = mix(hem, c * (0.45 + 0.55 * smoothstep(HEM, HEM + 0.045, d)), smoothstep(HEM - px1, HEM + px1, d));
            }
            float cover = smoothstep(-px1, px1, d);
            col += pass * c * cover * dark;
            pass *= 1.0 - cover;
            dark *= 0.40;                                     // what lies under the petal has its shadow to the very edge
        }
    }
    col += pass * palOf(0.4) * 0.5 * dark;
    // the hearts: a round stone in a golden ring
    for (int i = 0; i < 2; ++i)
    {
        vec2  z = i == 0 ? z1 : z2;
        float r = i == 0 ? r1 : r2, hub = 0.030;
        if (r > hub + 0.05) continue;
        vec2  o = z / r;
        vec3  ball = matGloss(i == 0 ? T3 : T4, matNormal(-o * 1.5 * pow(r / (0.8 * hub), 2.0)), 0.05) * (0.45 + 0.55 * smoothstep(0.8 * hub, 0.5 * hub, r));
        vec3  loop = matMetal(GOLD, matNormal(o * (0.9 * hub - r) / (0.1 * hub) * 1.2), 0.25);
        col = mix(col * (0.35 + 0.65 * smoothstep(hub, hub + 0.035, r)), loop, smoothstep(hub + px, hub - px, r));
        col = mix(col, ball, smoothstep(0.8 * hub + px, 0.8 * hub - px, r));
    }
    matFinish(1.20 * col);
}
