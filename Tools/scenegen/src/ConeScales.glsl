//@doc
 *
 * @brief Big cones seen from above, their scales in crossing spirals; a wave runs along the spirals, the scales it reaches
 * part and lift, and in the gaps lie pairs of bright seeds.
 *
 * Why it works: scales grow as on a real cone, each at the golden angle to the one before.  On a globe in Mercator's map
 * their places form a square lattice, so that a place finds its scale by two multiplications; the younger scale always
 * lies on the older one.  They are born at the crown and wander down to the rim, for ever.
 *
 * The music: the beat's energy lets them grow and drives the wave (integrated); the swell opens them wider, the slow bass raises
 * the knobs on them.
 *
 * Knobs: sizeP how large the cones, fineP few broad scales or many small ones, waveP how many waves run at once, schemeP the palette.
//@params sizeP fineP waveP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.

/**  The scene's own clock: every appearance begins somewhere else on its endless way.
 *
 * @return
 *   The seconds.
 **/
float clockNow() { return sceneTime + 300.0 * startSeed.x; }

/**  Takes the glare out of a pale colour: it grows a little deeper and more coloured, so that it stays a colour in the light.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The colour, deeper where it was pale.
 **/
vec3 deeper(vec3 c)
{
    float l = luma(c), k = smoothstep(0.45, 0.90, l);
    return max(mix(vec3(l), c, 1.0 + 0.8 * k), 0.0) * mix(1.0, 0.76, k);
}

/**  One cone of one depth.
 *
 * @param l    The depth, 0 the front. (in)
 * @param id   Its cell. (in)
 * @param R    Its radius in cells; 0: this cell is empty. (out)
 * @param who  Its number. (out)
 *
 * @return
 *   Its middle in cells.
 **/
vec2 coneAt(int l, vec2 id, out float R, out float who)
{
    vec2 h = hash22(id + 19.0 * float(l) + 11.0);
    who = hash21(id + 43.0 * float(l) + 6.0);
    float s = fract(who * 57.0);
    R = l == 0 ? (h.x + h.y < 1.18 ? mix(0.42, 0.56, s) : 0.0) : l == 1 ? mix(0.52, 0.66, s) : mix(0.64, 0.76, s);
    return id + 0.5 + 0.26 * (h - 0.5);
}

/**  A place in a cone's own round: the cones are longer one way than the other.
 *
 * @param q    The place from its middle. (in)
 * @param who  Its number. (in)
 *
 * @return
 *   The place on the globe the cone would be.
 **/
vec2 egg(vec2 q, float who) { return rot2(6.2831853 * fract(who * 77.0)) * q * vec2(0.92, 1.12); }

/**  One of the three depths: its cells and how far it has gone.
 *
 * @param l     The depth. (in)
 * @param cell  The cell's side. (out)
 *
 * @return
 *   Its way.
 **/
vec2 driftOf(int l, out float cell)
{
    cell = l == 0 ? 1.95 : l == 1 ? 1.22 : 0.80;
    return (0.80 * clockNow() + 0.50 * audioAdvance) * (l == 0 ? vec2(0.040, 0.030) : l == 1 ? vec2(-0.036, 0.022) : vec2(0.012, -0.040));
}

void main()
{
    float scale = mix(1.32, 1.85, sizeP), px = scale / resolution.y, grow = 0.90 * clockNow() + 0.60 * audioAdvance;
    vec2  p = screenP() * scale + 9.0, bQ = vec2(9.0), go;
    float cell, bR = 0.0, bWho = 0.0, bCell = 1.0, R, who;
    int   depth = 3;
    for (int l = 0; l < 3; ++l)
    {
        go = driftOf(l, cell);
        vec2 P = (p - go) / cell, base = floor(P);
        for (int j = -1; j <= 1; ++j)
            for (int i = -1; i <= 1; ++i)
            {
                vec2 q = P - coneAt(l, base + vec2(i, j), R, who);
                q = egg(q, who);
                if (dot(q, q) < R * R && who > bWho) { bWho = who; bR = R; bQ = q; depth = l; bCell = cell; }
            }
        if (depth < 3) break;
    }
    float soft = 1.0, foot = 1.0, line = 1.0;
    for (int l = 0; l < 3; ++l)
    {
        if (l > depth) break;
        go = driftOf(l, cell);
        vec2 P = (p - go) / cell, base = floor(P);
        for (int j = -1; j <= 1; ++j)
            for (int i = -1; i <= 1; ++i)
            {
                vec2 q = P - coneAt(l, base + vec2(i, j), R, who);
                if (R <= 0.0 || (l == depth && who <= bWho)) continue;
                float at = 0.9 * (length(egg(q, who)) - R) * cell, over = 0.9 * (length(egg(q + vec2(-0.10, 0.13) * (l < depth ? 1.5 : 1.0), who)) - R) * cell;
                soft = min(soft, mix(0.46, 1.0, smoothstep(-0.10, 0.14, over)));
                foot = min(foot, 0.42 + 0.58 * smoothstep(0.0, 0.07, at));
                line *= smoothstep(-0.5 * px, 1.5 * px, at);
            }
    }
    float dark = soft * foot * line;
    vec3 c0 = palOf(0.0), c1 = deeper(palOf(1.0)), c2 = deeper(palOf(2.0)), c3 = deeper(palOf(3.0)), c4 = deeper(palOf(4.0));
    if (depth == 3) { matFinish(mix(c0, c1, 0.25) * dark); return; }
    float Rw = bR * bCell, r = length(bQ) / bR, z = sqrt(max(1.0 - r * r, 0.0));
    vec3  N = vec3(bQ / bR, z);
    // the crown leans over a little and goes slowly round
    float la = 6.2831853 * fract(bWho * 91.0) + 0.07 * clockNow() * (fract(bWho * 5.0) < 0.5 ? -1.0 : 1.0), lean = 0.18 + 0.38 * fract(bWho * 23.0);
    vec3  o3 = vec3(sin(lean) * cos(la), sin(lean) * sin(la), cos(lean)), o1 = normalize(cross(vec3(0.0, 1.0, 0.0), o3)), o2 = cross(o3, o1);
    vec3  o = vec3(dot(N, o1), dot(N, o2), dot(N, o3));
    float si = sqrt(max(1.0 - o.z * o.z, 1e-5)), X = -0.5 * log((1.0 + o.z + 1e-5) / (1.0 - o.z + 1e-5)), lon = atan(o.y, o.x);
    // the lattice: steps of 5 and 8 scales, or of 8 and 13
    bool  few = fineP < 0.7;
    float m1 = few ? 5.0 : 8.0, m2 = few ? 8.0 : 13.0, a1 = few ? -0.56655 : 0.35014, a2 = few ? 0.35014 : -0.21641, dn = few ? 0.0704 : 0.02698, S = few ? 0.665 : 0.411;
    float det = m1 * dn * a2 - m2 * dn * a1, T = grow * (few ? 1.0 : 2.0) + 50.0 * bWho, Xt = X - dn * T;
    vec2  L = vec2(Xt * a2 - lon * m2 * dn, lon * m1 * dn - Xt * a1) / det, L0 = floor(L);
    vec2  A = vec2(m1 * dn, a1) / S, B = vec2(m2 * dn, a2) / S, bE = vec2(0.0);
    float wide = 0.62 + 0.36 * clamp(audioSwell, 0.0, 1.0), waves = 1.0 + floor(2.99 * waveP), wT = 0.80 * clockNow() + 0.55 * audioAdvance;
    float bNum = 1e9, bOpen = 0.0, bD = 0.0, cover = 1.0, aa = 1.3 * px / (Rw * si * S * max(N.z, 0.3));
    for (int j = -2; j <= 2; ++j)
        for (int i = -2; i <= 2; ++i)
        {
            vec2  g = L0 + vec2(i, j), f = L - g, e = f.x * A + f.y * B;
            float num = m1 * g.x + m2 * g.y, Xn = dn * (num + T), ln = 6.2831853 * fract(num * 0.38196601);
            float w = 0.5 + 0.5 * sin(1.7 * Xn - wT + waves * ln + 9.0 * bWho), open = wide * w * w * (3.0 - 2.0 * w) * smoothstep(-3.6, -2.4, Xn);
            vec2  ax = vec2(1.02, 0.80 * (1.0 - 0.55 * open));
            e.x -= 0.10 * open;
            vec2  y = abs(e) / ax;
            float d = 1.0 - pow(pow(y.x, 1.7) + pow(y.y, 1.7), 0.588235);
            if (num < bNum && d > 0.0) { bNum = num; bE = e; bOpen = open; bD = d; }
        }
    // the shade of the younger scales round it
    for (int j = -2; j <= 2; ++j)
        for (int i = -2; i <= 2; ++i)
        {
            vec2  g = L0 + vec2(i, j), f = L - g, e = f.x * A + f.y * B;
            float num = m1 * g.x + m2 * g.y;
            if (num >= bNum) continue;
            float Xn = dn * (num + T), ln = 6.2831853 * fract(num * 0.38196601);
            float w = 0.5 + 0.5 * sin(1.7 * Xn - wT + waves * ln + 9.0 * bWho), open = wide * w * w * (3.0 - 2.0 * w) * smoothstep(-3.6, -2.4, Xn);
            vec2  ax = vec2(1.02, 0.80 * (1.0 - 0.55 * open));
            e.x -= 0.10 * open;
            vec2  y = abs(e) / ax;
            float d = pow(pow(y.x, 1.7) + pow(y.y, 1.7), 0.588235) - 1.0;
            cover *= mix(0.40, 1.0, smoothstep(0.0, 0.24 + 0.40 * open, d)) * smoothstep(-0.3 * aa, 1.2 * aa, d);
        }
    vec3  tw = vec3(-o.y, o.x, 0.0) / si, td = -vec3(-o.z * o.xy / si, si);                    // along the parallels, away from the crown
    float kind = fract(bWho * 7.0), own = hash11(bNum * 0.317 + 5.0 * bWho), show = Rw * si * S / px;
    vec3  body = kind < 0.45 ? c1 : kind < 0.80 ? c2 : mix(c0, c1, 0.55), edge = kind < 0.45 ? mix(c2, c4, 0.30) : kind < 0.80 ? c4 : c2, knobC = kind < 0.80 ? c3 : c4;
    // the scale: dark at its foot, ribbed toward the tip, with a pale border; a cross keel and a knob
    float x = bE.x, y = bE.y, tip = smoothstep(-0.25, 0.75, x), rib = sin(26.0 * y / (0.55 + 0.6 * x + 0.35)), fine = smoothstep(30.0, 70.0, show);
    vec3  col = mix(mix(c0, body, 0.60), body, smoothstep(-0.05, 0.42, x));
    float band = smoothstep(0.165 + aa, 0.165 - aa, bD);
    col = mix(col, edge, band);
    vec2  slope = vec2(0.42 - 0.5 * smoothstep(0.35, 0.75, x), -0.65 * clamp(y / 0.35, -1.0, 1.0) * tip);
    vec2  ax = vec2(1.02, 0.80 * (1.0 - 0.55 * bOpen)), dOut = normalize(sign(bE) * pow(abs(bE) / ax, vec2(0.7)) / ax + 1e-4);
    slope += -dOut * matRound(bD, 0.15) * 0.85;
    slope.y += 0.16 * rib * fine * (1.0 - band) * smoothstep(-0.1, 0.3, x);
    float shade = mix(0.62, 1.0, smoothstep(0.0, 0.05, abs(bD - 0.165)));
    vec2  k = (bE - vec2(0.46, 0.0)) / vec2(0.150, 0.185);
    float kd = length(k), on = smoothstep(1.0 + aa / 0.16, 1.0 - aa / 0.16, kd) * smoothstep(7.0, 14.0, show), gloss = 0.32;
    shade *= mix(1.0, 0.50 + 0.50 * smoothstep(0.95, 1.6, kd), 1.0 - on); shade = mix(shade, 1.0, on);
    col = mix(col, knobC, on); slope = mix(slope, -(0.95 + 0.45 * clamp(audioBassSlow, 0.0, 1.0)) * k / sqrt(max(1.0 - 0.9 * min(kd * kd, 1.0), 0.1)), on); gloss = mix(gloss, 0.20, on);
    // the seeds: two on every scale's foot, seen when the younger ones have parted
    vec2  s = (vec2(x, abs(y)) - vec2(0.02, 0.235)) / vec2(0.27, 0.150);
    float sd = length(s), seed = smoothstep(1.0 + aa / 0.2, 1.0 - aa / 0.2, sd) * smoothstep(9.0, 16.0, show);
    // (coloured ones, and satin instead of mirrors: white, sharply glinting seeds covered every cone with the same blots)
    vec3  seedC = kind < 0.45 ? c2 : kind < 0.80 ? c1 : c3;
    col = mix(col, seedC, seed); slope = mix(slope, vec2(1.0, sign(y)) * -s / sqrt(max(1.0 - 0.9 * min(sd * sd, 1.0), 0.1)), seed); gloss = mix(gloss, 0.30, seed);
    col *= 0.90 + 0.20 * own;
    vec3  no = normalize(o - td * slope.x - tw * slope.y), n = normalize(no.x * o1 + no.y * o2 + no.z * o3);
    n = normalize(vec3(rot2(-6.2831853 * fract(bWho * 77.0)) * (n.xy * vec2(0.92, 1.12)), n.z));
    n = normalize(vec3(n.xy, max(n.z, 0.03)));
    col = matGrain(col, 0.5 + 0.30 * o.xy + own, 3.5, 0.25);
    vec3  lit = matGloss(col, n, gloss);
    float ball = max(dot(vec3(rot2(-6.2831853 * fract(bWho * 77.0)) * N.xy, N.z), vec3(-0.4243, 0.5657, 0.7071)), 0.0);
    lit *= (0.72 + 0.44 * ball) * mix(0.62, 1.0, smoothstep(0.0, 0.45, z)) * shade * cover * smoothstep(0.0, 1.7 * aa, bD) * (1.0 + 0.25 * bOpen * tip);
    // the crown: a polished bud in a ring of pearls
    float way = acos(clamp(o.z, -1.0, 1.0)), rc = 0.20;
    if (way < 1.6 * rc)
    {
        float ac = 1.3 * px / (Rw * max(N.z, 0.25)), sec = 0.69813170, fa = (fract(lon / sec) - 0.5) * sec;
        vec2  g = vec2(way * cos(fa) - 0.80 * rc, way * sin(fa)) / (0.25 * rc);
        float dg = length(g), db = way / (0.56 * rc), onG = smoothstep(1.0 + ac / (0.25 * rc), 1.0 - ac / (0.25 * rc), dg), onB = smoothstep(1.0 + ac / (0.56 * rc), 1.0 - ac / (0.56 * rc), db), in0 = smoothstep(rc + ac, rc - ac, way);
        vec2  sl = mix(-g / sqrt(max(1.0 - 0.9 * min(dg * dg, 1.0), 0.1)) * onG, vec2(-1.1 * db / sqrt(max(1.0 - 0.9 * min(db * db, 1.0), 0.1)), 0.0), onB);
        vec3  bud = mix(mix(0.5 * c0, edge, onG), knobC, onB);
        no = normalize(o - td * sl.x - tw * sl.y); n = normalize(no.x * o1 + no.y * o2 + no.z * o3);
        n = normalize(vec3(rot2(-6.2831853 * fract(bWho * 77.0)) * (n.xy * vec2(0.92, 1.12)), max(n.z, 0.03)));
        lit = mix(lit * (0.45 + 0.55 * smoothstep(rc, 1.6 * rc, way)), matGloss(bud, n, 0.08) * mix(0.55 + 0.45 * smoothstep(1.0, 1.5, db), 1.0, max(onB, onG)), in0);
    }
    lit *= dark * (depth == 0 ? 1.0 : depth == 1 ? 1.0 : 0.95) * smoothstep(0.0, 2.0 * px, Rw * (1.0 - r));
    lit = max(mix(vec3(luma(lit)), lit, 1.32), 0.0);          // so many small highlights wash a palette out
    matFinish(1.50 * lit);
}
