//@doc
 *
 * @brief Enamelled globes that blossom, great ones and middling ones by turns: six shells of the globe are hinged at its
 * foot and lean outward all together, six smaller ones inside follow a moment later and give a ball of lacquer free; where
 * a great one opens, its four smaller neighbours shut.  Between them spin tops of lacquer, ten twisted gores
 * each, in turned dishes.
 *
 * Why it works: a petal is a sixth of a hollow ball, from pole to foot, so that shut petals make an unbroken globe; it
 * opens by a turn about the tangent at its foot and keeps its shape.  A look is turned back into the petal's own stand
 * and cut with one ball.  Great and middling ones stand in a chequer that breathes in turn, so the room one of them
 * gives up is the room the other needs, and the plane is always full.
 *
 * The music: the beats' energy opens and shuts them (integrated); the swell opens them wider; the slow bass swells the
 * petals' backs.
 *
 * Knobs: sizeP how large; waveP how the opening runs over the plane; veinP how broad the tongue of second enamel on
 * every petal is; schemeP the
 * palette.
//@params sizeP waveP veinP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const vec3  LAMP = vec3(-0.4243, 0.5657, 0.7071);              ///< The way to the lamp.
const vec2  FOOT = vec2(0.82904, -0.55919);                    ///< The hinge on a globe of radius 1: outward and up.
const float CELL = 2.62;                                       ///< From bud to bud.
const float SIXTH = 0.52359878;                                ///< Half a petal's breadth, 30 degrees.
float gClock;                                                  ///< The opening's clock.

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
    return max(mix(vec3(l), c, 1.0 + 0.9 * k), 0.0) * mix(1.0, 0.80, k);
}

/**  Clear enamel under the one lamp: no picture of a room in it, one small round light.
 *
 * @param base  Its colour. (in)
 * @param n     The normal, z toward the eye. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 enamel(vec3 base, vec3 n)
{
    float dif = max(dot(n, LAMP), 0.0), h = max(dot(n, normalize(LAMP + vec3(0.0, 0.0, 1.0))), 0.0);
    return base * (0.30 + 1.02 * dif + 0.16 * h * h * h * h * h * h) + vec3(1.0, 0.97, 0.92) * (0.42 * smoothstep(0.975, 0.997, h) + 0.10 * pow(1.0 - clamp(n.z, 0.0, 1.0), 3.0));
}

/**  A place or a way seen from a petal's own stand, as if it were shut.
 *
 * @param p     The place from the bud's middle, or a way. (in)
 * @param R     The petal's globe. (in)
 * @param cs    Where the petal stands round the axis, and how far it leans out: both angles' cosine and sine. (in)
 * @param at    1 for a place, 0 for a way. (in)
 *
 * @return
 *   The place or way, x out through the petal's middle, z up.
 **/
vec3 shut(vec3 p, float R, vec4 cs, float at)
{
    float c = cs.x, s = cs.y, ca = cs.z, sa = cs.w;
    vec3  q = vec3(c * p.x + s * p.y, -s * p.x + c * p.y, p.z) - at * R * vec3(FOOT.x, 0.0, FOOT.y);
    return vec3(ca * q.x - sa * q.z, q.y, sa * q.x + ca * q.z) + at * R * vec3(FOOT.x, 0.0, FOOT.y);
}

/**  A way turned back from the petal's stand.
 *
 * @param q     The way. (in)
 * @param cs    Where the petal stands and how far it leans out, cosines and sines. (in)
 *
 * @return
 *   The way in the bud's directions.
 **/
vec3 opened(vec3 q, vec4 cs)
{
    float c = cs.x, s = cs.y, ca = cs.z, sa = cs.w;
    vec3  p = vec3(ca * q.x + sa * q.z, q.y, -sa * q.x + ca * q.z);
    return vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z);
}

/**  How far a place on the globe lies inside the petal.
 *
 * @param q  The place, in the petal's own stand. (in)
 * @param R  The globe. (in)
 *
 * @return
 *   The distance to its rim, positive inside.
 **/
float inside1(vec3 q, float R)
{
    float lon = abs(atan(q.y, q.x)), rho = length(q.xy);
    float side = lon < 1.5 ? rho * sin(SIXTH - lon) : -rho;
    return min(side, q.z - FOOT.y * R) - 0.006;
}

/**  A bud: how it stands.
 *
 * @param g     Its lattice place. (in)
 * @param lean  How far the outer and the inner petals lean out. (out)
 * @param spin  How it is turned. (out)
 * @param size  How large it is. (out)
 *
 * @return
 *   Its number.
 **/
float budAt(vec2 g, out vec2 lean, out float spin, out float size)
{
    float who = hash21(g + 5.0), w = 6.2831853 * waveP, odd = g.x + g.y;
    odd -= 2.0 * floor(0.5 * odd);
    size = odd < 0.5 ? 1.0 : 0.76;
    float u = gClock + 3.14159265 * odd + 1.25 * sin(0.45 * dot(g, vec2(cos(w), sin(w))) + 0.3 * gClock) + 0.5 * (who - 0.5);   // wide enough that never all rest at once
    vec2  s = 0.5 - 0.5 * cos(vec2(u, u - 0.75));
    s = mix(s, s * s * (3.0 - 2.0 * s), 0.10);              // hardly any rest at the ends, or the beats would throw them
    lean = vec2(0.92 + 0.14 * clamp(audioSwell, 0.0, 1.0), 0.80) * s;
    spin = 0.10 * gClock * (odd < 0.5 ? 1.0 : -1.0) + 6.28 * who;
    return who;
}

void main()
{
    gClock = 0.42 * sceneTime + 0.085 * audioAdvance + 6.28 * startSeed.x;
    float scale = mix(3.3, 4.5, sizeP), px = scale / resolution.y, pw = 1.4 * px, tilt = 0.36 + 0.009 * sceneTime + 6.28 * startSeed.y;
    mat2  turn = rot2(tilt), back = rot2(-tilt);
    vec2  go = vec2(0.060, 0.045) * sceneTime + 20.0 * startSeed.yz;
    vec3  L = vec3(turn * LAMP.xy, LAMP.z);
    vec3  sum = vec3(0.0);
    for (int i = 0; i < 4; ++i)
    {
        vec2  jit = vec2(i == 0 || i == 3 ? 0.25 : -0.25, i < 2 ? 0.125 : -0.375) + vec2(0.0, i == 1 || i == 3 ? 0.25 : 0.0);
        vec2  p = turn * (screenP() * scale + jit * px) + go, base = floor(p / CELL);
        float best = -0.80, edge = 1.0, who = 0.0, R = 1.0;
        vec4  stand = vec4(1.0, 0.0, 1.0, 0.0);
        int   part = 0;                                        // 0 the ground, 1 outside of a petal, 2 inside, 3 the ball, 4 a drop
        int   ring = 0;
        vec3  local = vec3(0.0);
        vec2  num = base;
        for (int b = 0; b < 4; ++b)
        {
            vec2  g = base + vec2(float(b & 1), float(b >> 1)), q = p - g * CELL, lean;
            if (dot(q, q) > 3.25) continue;
            float spin, big, id = budAt(g, lean, spin, big), CORE = 0.42 * big;
            if (dot(q, q) < CORE * CORE)
            {
                float z = sqrt(CORE * CORE - dot(q, q));
                if (z > best) { best = z; part = 3; who = id; local = vec3(q, z) / CORE; num = g; }
            }
            vec4  lcs = vec4(cos(lean), sin(lean)), cs = vec4(cos(spin), sin(spin), lcs.xz);   // the petals follow each other by a sixth of a turn
            for (int k = 0; k < 12; ++k)
            {
                int   w = k / 6;
                float r1 = big * (w == 0 ? 1.0 : 0.70);
                if (k == 6) cs = vec4(0.8660254 * cs.x - 0.5 * cs.y, 0.8660254 * cs.y + 0.5 * cs.x, lcs.yw);
                if (k > 0) cs.xy = vec2(0.5 * cs.x - 0.8660254 * cs.y, 0.5 * cs.y + 0.8660254 * cs.x);
                vec3  o = shut(vec3(q, 3.0), r1, cs, 1.0), d = shut(vec3(0.0, 0.0, -1.0), r1, cs, 0.0);
                float h = dot(o, d), e = h * h - dot(o, o) + r1 * r1;
                if (e <= 0.0) continue;
                e = sqrt(e);
                for (int j = 0; j < 2; ++j)
                {
                    float t = -h + (j == 0 ? -e : e), z = 3.0 - t;
                    if (z <= best) break;
                    vec3  x = o + d * t;
                    float f = inside1(x, r1);
                    if (f > 0.0) { best = z; part = j + 1; ring = w; who = id; edge = f; R = r1; local = x / r1; stand = cs; num = g; break; }
                }
            }
        }
        // a drop of lacquer in the middle of four buds
        vec2  drop = (base + 0.5) * CELL, dq = p - drop;
        const float DROP = 0.50;
        float dz = DROP * DROP - dot(dq, dq);
        if (dz > 0.0 && -0.88 + sqrt(dz) > best) { best = -0.88 + sqrt(dz); part = 4; local = vec3(dq, sqrt(dz)) / DROP; }
        // the petals between the place and the lamp
        vec3  P = vec3(p, best);
        float shade = 0.0;
        vec2  toward = floor((p + 0.55 * L.xy) / CELL);
        for (int b = 0; b < 4; ++b)
        {
            vec2  g = toward + vec2(float(b & 1), float(b >> 1)), lean;
            vec3  c = P - vec3(g * CELL, 0.0);
            float away = length(cross(c, L));
            if (away > 1.90) continue;
            float spin, big, dark = 0.0;
            budAt(g, lean, spin, big);
            vec4  lcs = vec4(cos(lean), sin(lean)), cs = vec4(cos(spin), sin(spin), lcs.xz);   // the petals follow each other by a sixth of a turn
            for (int k = 0; k < 12; ++k)
            {
                int   w = k / 6;
                float r1 = big * (w == 0 ? 1.0 : 0.70);
                if (k == 6) cs = vec4(0.8660254 * cs.x - 0.5 * cs.y, 0.8660254 * cs.y + 0.5 * cs.x, lcs.yw);
                if (k > 0) cs.xy = vec2(0.5 * cs.x - 0.8660254 * cs.y, 0.5 * cs.y + 0.8660254 * cs.x);
                vec3  o = shut(c, r1, cs, 1.0), d = shut(L, r1, cs, 0.0);
                float h = dot(o, d), e = h * h - dot(o, o) + r1 * r1;
                if (e <= 0.0) continue;
                // a look that only grazes the globe is but half dark, the more the longer its way
                float graze = e / (0.5 * r1);
                e = sqrt(e);
                float t1 = -h - e, t2 = -h + e;
                if (t1 > 0.06) dark = max(dark, smoothstep(-0.02 - 0.30 * t1, 0.02 + 0.22 * t1, inside1(o + d * t1, r1)) * smoothstep(0.06, 0.16, t1) * smoothstep(0.0, max(t1, 0.15), graze));
                if (t2 > 0.06) dark = max(dark, smoothstep(-0.02 - 0.30 * t2, 0.02 + 0.22 * t2, inside1(o + d * t2, r1)) * smoothstep(0.06, 0.16, t2) * smoothstep(0.0, max(t2, 0.15), graze));
            }
            shade = max(shade, dark);                       // one shadow, however many petals lie in the lamp's way
        }
        float light1 = 1.0 - 0.85 * shade;
        float odd = num.x + num.y; odd -= 2.0 * floor(0.5 * odd);
        vec3  col, gold = vec3(1.0, 0.76, 0.36), c1 = palOf(1.0), c2 = deeper(palOf(2.0)), c3 = deeper(palOf(3.0)), c4 = deeper(palOf(4.0)), night = mix(palOf(0.0), c1, 0.60);
        if (part == 0)
        {
            // the ground: a turned dish under every bud, one under every drop, all of them polished
            vec2  g = floor(p / CELL + 0.5), q = p - g * CELL;
            float r = length(q), o2 = g.x + g.y, r3 = length(dq);
            o2 -= 2.0 * floor(0.5 * o2);
            float rim = o2 < 0.5 ? 1.30 : 1.06, wave = fract(9.0 * r) - 0.5, wave3 = fract(9.0 * r3) - 0.5;
            vec3  dish = matGrain(o2 < 0.5 ? c2 : c1, 0.5 + 0.12 * p, 3.0, 0.2), bed = matGrain(night, 0.5 + 0.12 * p, 3.0, 0.2) + 0.05 * c1;
            dish = matGloss(dish, matNormal(back * q / max(r, 1e-3) * (0.9 * wave - 0.30)), 0.25) * (0.60 + 0.40 * smoothstep(0.5, 0.36, abs(wave)));
            bed = matGloss(bed, matNormal(back * dq / max(r3, 1e-3) * (0.9 * wave3 - 0.30)), 0.25) * (0.60 + 0.40 * smoothstep(0.5, 0.36, abs(wave3)));
            bed *= 0.45 + 0.55 * smoothstep(-0.02, 0.16, r - rim);
            bed *= 0.45 + 0.55 * smoothstep(-0.03, 0.14, length(dq + 0.10 * L.xy) - DROP * 0.9);
            col = mix(bed, dish, smoothstep(pw, -pw, r - rim));
            vec3  gn = matNormal(back * q / max(r, 1e-3) * 1.4 * clamp((r - rim) / 0.030, -1.0, 1.0));
            col = mix(col, matMetal(gold, gn, 0.25) + 0.08 * gold, smoothstep(pw, -pw, abs(r - rim) - 0.030));
        }
        else if (part == 4)
        {
            // a spinning top: ten twisted gores in two depths of its colour, and a pale crown
            float r = length(local.xy), gore = atan(local.y, local.x) * 1.59154943 + 1.5 * r * r - 1.1 * gClock, gk = floor(gore), gx = 2.0 * (gore - gk) - 1.0, on = smoothstep(0.16, 0.34, r);
            vec2  side = vec2(-local.y, local.x) / max(r, 1e-3);
            vec3  n = normalize(vec3(local.xy + side * 0.50 * gx * abs(gx) * on, local.z)), base = mix(c2, gk - 2.0 * floor(0.5 * gk) < 0.5 ? c2 : c2 * c2 * 0.85, on);
            float crown = smoothstep(-pw, pw, (0.24 - r) * DROP);
            if (crown > 0.0) n = normalize(vec3(local.xy * 2.6, local.z));
            n.xy = back * n.xy;
            col = enamel(mix(base, c4, crown), n) * mix(1.0, 0.45 + 0.55 * smoothstep(1.0, 0.72, abs(gx)), on * (1.0 - crown)) * (0.45 + 0.55 * smoothstep(0.0, 0.35, local.z)) * mix(0.55, 1.0, smoothstep(0.0, 0.05, abs(r - 0.24)));
        }
        else if (part == 3)
        {
            vec3  n = vec3(back * local.xy, local.z);
            // one plain ball of lacquer, a paler cap on it
            float cap = 0.52 - length(local.xy);
            col = enamel(mix(odd < 0.5 ? c2 : c1, c4, smoothstep(-pw, pw, cap)), n) * mix(0.60, 1.0, smoothstep(0.0, 0.05, abs(cap)));
        }
        else
        {
            float lon = atan(local.y, local.x) / SIXTH, rho = length(local.xy), lat = acos(clamp(local.z, -1.0, 1.0));
            vec3  n = part == 1 ? local : -local, across = vec3(-local.y, local.x, 0.0) / max(rho, 1e-3);
            // every petal is a little fuller than its globe
            n += (part == 1 ? 1.0 : -1.0) * across * lon * (0.35 + 0.25 * clamp(audioBassSlow, 0.0, 1.0)) * smoothstep(0.0, 0.3, rho);
            n += across * sign(lon) * 0.8 * matRound(edge, 0.035);
            // the hollows are ribbed like a shell, from the foot to the rim
            float rib = fract(3.5 * lon) - 0.5, ribbed = part == 2 ? smoothstep(0.25, 0.55, rho) * smoothstep(0.02, 0.10, edge) : 0.0;
            n += across * rib * abs(rib) * 2.6 * ribbed;
            n = normalize(opened(normalize(n), stand));
            n.xy = back * n.xy;
            bool  outer = ring == 0;
            vec3  skin = part == 1 ? (outer ? (odd < 0.5 ? c1 : c2) : c4) : (outer ? mix(c3, c4, 0.18) : (odd < 0.5 ? c2 : c1));
            vec2  uv = 0.5 + vec2(who, 0.3 * float(ring)) + vec2(0.05 * abs(lon), 0.22 * lat);
            // a tongue of a second enamel lies along the petal's middle, let in a little
            float x = clamp((lat - 0.34) / 1.45, 0.0, 1.0), wide = mix(0.30, 0.62, veinP) * sqrt(max(4.0 * x * (1.0 - x), 0.0)) * (0.65 + 0.35 * x);
            float tongue = (wide - abs(lon)) * SIXTH * rho * R, on = smoothstep(-pw, pw, tongue) * (outer && part == 1 ? 1.0 : 0.0);
            skin = mix(skin, c4, on);
            // toward the tip the enamel grows darker outside, lighter inside
            skin = matGrain(skin, uv, 3.2, 0.05) * (part == 1 ? mix(0.80, 1.10, smoothstep(0.0, 1.3, lat)) : mix(1.15, 0.85, smoothstep(0.3, 1.9, lat)));
            col = enamel(skin, n) * (1.0 - 0.42 * ribbed * smoothstep(0.30, 0.50, abs(rib))) + (part == 2 ? 0.20 : 0.0) * skin;      // the hollows are lit by their own walls
            if (outer && part == 1) col *= 1.0 - 0.45 * smoothstep(0.014 + pw, 0.004, abs(tongue)) * smoothstep(0.06, 0.20, wide);
            // a brass edge
            col = mix(col, matMetal(gold, n, 0.2) + 0.10 * gold, smoothstep(pw, -pw, edge * R - 0.022));
            col *= mix(0.45, 1.0, smoothstep(0.0, 0.03 + px, edge));
        }
        float deep = part == 0 ? 1.0 : mix(0.85, 1.12, smoothstep(-0.6, 0.6, best));
        col *= (0.58 + 0.50 * light1) * deep;
        // a yellow goes to amber in the shade, not to olive
        float yellow = smoothstep(0.58, 0.85, col.g / max(col.r, 1e-3)) * smoothstep(1.15, 0.98, col.g / max(col.r, 1e-3)) * smoothstep(0.80, 0.50, col.b / max(col.g, 1e-3)) * smoothstep(0.62, 0.18, luma(col));
        col *= mix(vec3(1.0), vec3(1.22, 0.84, 0.62), yellow);
        sum += min(col, 1.15);
    }
    matFinish(0.215 * sum);
}
