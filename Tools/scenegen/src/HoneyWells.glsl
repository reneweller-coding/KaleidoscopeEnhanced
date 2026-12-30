//@doc
 *
 * @brief A comb of wax whose six-sided wells wind out of one depth, as small as grains there and as large as a window at
 * the picture's edge: coloured honey rises and sinks in them, lids of six wax blades turn open like a shutter and close again.
 *
 * Why it works: the logarithm of the plane turns a plain honeycomb into a spiral of cells that all have the same form in
 * every size.  In this map the look into a depth is a plain shift outward, the same for every cell; so one short line
 * from the mouth to the wall or to the honey is the true perspective of the well, for the largest and for the smallest.
 * The floor of a large well is a small comb once more.  The three kinds of cells (two honeys and the lidded ones) take turns so that no two alike ever touch.
 *
 * The music: the beat's energy draws the comb outward (integrated); the swell lets the honey rise, the slow bass
 * makes the drops in the small comb tremble.
 *
 * Knobs: manyP how many cells to a turn, deepP how deep the wells, schemeP the palette.
//@params manyP deepP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.

const float TAU = 6.2831853;                                  ///< A turn.
const float MOUTH = 0.447;                                    ///< Half a cell's clear width; the pitch of the comb is 1.

/**  A product of complex numbers.
 *
 * @param a  The one. (in)
 * @param b  The other. (in)
 *
 * @return
 *   The product.
 **/
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }

/**  How far a place lies from a cell's middle, counted toward the walls: 0.5 on the comb's lines, with rounded corners.
 *
 * @param e    The place from the middle. (in)
 * @param out1 The way outward, across the nearest wall. (out)
 *
 * @return
 *   The measure, 0..0.55.
 **/
float cellOf(vec2 e, out vec2 out1)
{
    vec3  a = vec3(e.x, 0.5 * e.x + 0.8660254 * e.y, -0.5 * e.x + 0.8660254 * e.y), b = max(abs(a), 1e-5), s = sign(a);
    vec3  b2 = b * b, b4 = b2 * b2;
    float m = pow(dot(b4, b4), 0.125);
    vec3  w = b / m;
    w = w * w * w * w * w * w * w * s;
    out1 = normalize(w.x * vec2(1.0, 0.0) + w.y * vec2(0.5, 0.8660254) + w.z * vec2(-0.5, 0.8660254) + 1e-6);
    return m;
}

/**  The way from a place in a cell to the wall.
 *
 * @param e  The place from the middle. (in)
 * @param d  The direction, of length 1. (in)
 * @param n  The wall's normal there, toward the middle; it turns softly round the corners. (out)
 *
 * @return
 *   The length of the way.
 **/
float wallAt(vec2 e, vec2 d, out vec2 n)
{
    vec3  s = vec3(d.x, 0.5 * d.x + 0.8660254 * d.y, -0.5 * d.x + 0.8660254 * d.y), a = vec3(e.x, 0.5 * e.x + 0.8660254 * e.y, -0.5 * e.x + 0.8660254 * e.y);
    vec3  g = vec3(s.x < 0.0 ? -1.0 : 1.0, s.y < 0.0 ? -1.0 : 1.0, s.z < 0.0 ? -1.0 : 1.0);
    vec3  l = max(MOUTH - a * g, 0.0) / max(abs(s), 1e-3);
    float m = min(l.x, min(l.y, l.z));
    vec3  w = exp(-16.0 * (l - m)) * g;
    n = -normalize(w.x * vec2(1.0, 0.0) + w.y * vec2(0.5, 0.8660254) + w.z * vec2(-0.5, 0.8660254));
    return m;
}

/**  What a clean shining surface reflects: an even sky and two long windows with clear edges, nothing of the photo.
 *
 * @param n      The normal. (in)
 * @param rough  0 a mirror, 1 a dull sheen. (in)
 *
 * @return
 *   The light.
 **/
vec3 clearOn(vec3 n, float rough)
{
    vec3  r = reflect(vec3(0.0, 0.0, -1.0), n);
    vec2  q = rot2(0.42) * r.xy;
    float w = 0.05 + 0.3 * rough, up = 0.5 + 0.5 * dot(r.xy, vec2(-0.5, 0.86));
    float win = smoothstep(0.15 + w, 0.15 - w * 0.5, abs(q.x + 0.42)) * smoothstep(0.62 + w, 0.62 - w, abs(q.y - 0.22)), low = smoothstep(0.07 + w, 0.07 - w * 0.5, abs(q.x - 0.66)) * smoothstep(0.5 + w, 0.5 - w, abs(q.y + 0.1));
    return vec3(0.10, 0.11, 0.13) + 0.30 * up + vec3(1.0, 0.97, 0.92) * (1.5 * win + 0.45 * low) / (1.0 + 1.6 * rough);
}

/**  A clean glaze: the colour in one lamp's light under that reflection.
 *
 * @param base   The colour. (in)
 * @param n      The normal. (in)
 * @param rough  0 lacquer, 0.4 china. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 cleanGloss(vec3 base, vec3 n, float rough)
{
    float dif = max(dot(n, normalize(vec3(-0.45, 0.6, 0.75))), 0.0), f = 0.16 + 0.84 * pow(1.0 - clamp(n.z, 0.0, 1.0), 3.0);
    return base * (0.30 + 1.05 * dif) + clearOn(n, rough) * f * (1.0 - 0.75 * rough) * 1.5;
}

/**  The middle of the honeycomb cell in which a place lies; the pitch is 1.
 *
 * @param X  The place. (in)
 *
 * @return
 *   The cell's middle.
 **/
vec2 hexMid(vec2 X)
{
    vec3  c = vec3(X.x - 0.57735027 * X.y, 1.15470054 * X.y, 0.0); c.z = -c.x - c.y;
    vec3  o = floor(c + 0.5), e = abs(o - c);
    if (e.x > e.y && e.x > e.z) o.x = -o.y - o.z; else if (e.y > e.z) o.y = -o.x - o.z;
    return vec2(o.x + 0.5 * o.y, 0.8660254 * o.y);
}

/**  A palette's colour made fit for a large area: a pale one grows deeper and fuller, the others stay as they are.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The colour for an area.
 **/
vec3 fullOf(vec3 c)
{
    return c * mix(vec3(1.0), 0.86 * c / max(max(c.r, max(c.g, c.b)), 0.01), smoothstep(0.50, 0.85, luma(c)));
}

void main()
{
    float t = 0.060 * sceneTime + 0.080 * audioAdvance, px = 1.0 / resolution.y, swell = clamp(audioSwell, 0.0, 1.0), bass = clamp(audioBassSlow, 0.0, 1.0);
    vec2  eye = vec2(0.36 * cos(0.043 * sceneTime + TAU * startSeed.x), 0.17 * sin(0.057 * sceneTime + TAU * startSeed.y)), z = screenP() - eye;
    float r = max(length(z), 1e-4), th = atan(z.y, z.x);
    // the comb closes round the pole after m steps one way and n the other
    vec2  mn = manyP < 0.36 ? vec2(5.0, 2.0) : manyP < 0.80 ? vec2(7.0, 1.0) : vec2(7.0, 4.0);
    vec2  inv = vec2(0.8660254 * mn.y, -(mn.x + 0.5 * mn.y)) / TAU;
    vec2  X = cmul(vec2(log(r) - t, th + 0.35 * t + TAU * startSeed.z), inv);
    vec3  cu = vec3(X.x - 0.57735027 * X.y, 1.15470054 * X.y, 0.0); cu.z = -cu.x - cu.y;
    vec3  ro = floor(cu + 0.5), er = abs(ro - cu);
    if (er.x > er.y && er.x > er.z) ro.x = -ro.y - ro.z; else if (er.y > er.z) ro.y = -ro.x - ro.z;
    vec2  mid = vec2(ro.x + 0.5 * ro.y, 0.8660254 * ro.y), e = X - mid;
    float num = ro.x * mn.y - ro.y * mn.x, kind = mod(ro.x - ro.y + 3000.0, 3.0), who = hash11(num + 0.37);      // the same after a turn round the pole
    vec2  fall = normalize(inv), turn = normalize(cmul(z, vec2(inv.x, -inv.y)));                                 // outward in the comb; the comb's x on the screen
    float S = r / length(inv), q1 = px / S;
    vec2  lamp = cmul(vec2(-0.6, 0.8), vec2(turn.x, -turn.y));
    // the colours
    vec3  T0 = palOf(0.0), T1 = fullOf(palOf(1.0)), T2 = fullOf(palOf(2.0)), T3 = fullOf(palOf(3.0)), T4 = palOf(4.0);
    vec3  own = kind < 0.5 ? T2 : kind < 1.5 ? (fract(who * 9.7) < 0.20 ? T3 : mix(T1, T4, 0.12)) : T2, wax = mix(T1, T0, 0.22);
    // where the cell lies on its way outward: honey and lids move in a wave that runs through the comb
    float far = (mid.x * inv.x + mid.y * inv.y) / dot(inv, inv), beat = 0.42 * sceneTime + 0.20 * audioAdvance;
    float tide = 0.5 + 0.5 * sin(beat - 2.1 * far + 5.0 * who), deep = mix(0.62, 0.95, deepP);
    float D = kind < 1.5 ? deep * mix(0.82 - 0.10 * swell, 0.22, tide) : 0.42 * deep;
    // from the mouth down to the wall or to the honey
    vec2  g, wn, gq, sn;
    float m = cellOf(e, g), lw = wallAt(e, fall, wn), depth = min(lw, D);
    vec2  q = e + fall * depth;
    float mq = cellOf(q, gq), edge = MOUTH - mq;
    float toLamp = wallAt(q * 0.995, lamp, sn);
    // the honey
    // its skin: one clear hollow; in a large well a small comb, whose cells hold a drop each and tremble with the bass
    const vec2 TILT = vec2(0.8660254, 0.5);
    float sub = smoothstep(0.13, 0.27, S) * smoothstep(0.012, 0.055, edge), fineC = 1.0 / 0.180;
    vec2  X2 = cmul(q, TILT) * fineC, e2 = X2 - hexMid(X2), g2;
    float m2 = cellOf(e2, g2), h2 = clamp(m2 / 0.41, 0.0, 1.0), x2 = clamp((0.5 - m2) / 0.09, 0.0, 1.0), aa2 = q1 * fineC, ridge = smoothstep(0.41 - aa2, 0.41 + aa2, m2);
    vec2  drop = -(e2 * (1.5 + 0.5 * bass * sin(1.7 * sceneTime + 9.0 * hash21(floor(hexMid(X2) * 4.0 + 0.5) + 40.0 * who))) + g2 * 0.9 * h2 * h2 * h2 * h2 * h2);
    vec2  small2 = mix(drop, g2 * 0.62 * x2 / sqrt(max(1.25 - x2 * x2, 0.25)), ridge);
    vec2  curl = gq * 0.9 * exp(-max(edge, 0.0) / 0.040) - q * 0.75 + cmul(small2, vec2(TILT.x, -TILT.y)) * sub;
    vec3  nq = matNormal(cmul(curl, turn));
    float side = dot(q, -lamp) / MOUTH, lit = smoothstep(-0.16, 0.16, toLamp - 0.62 * D);
    float gather = pow(smoothstep(-0.95, 1.0, side), 1.3);
    vec3  honey = pow(own, vec3(mix(1.9, 0.95, gather))) * (0.55 + 1.25 * gather);                              // the thicker the honey, the deeper its colour
    honey = mix(honey, mix(own, T4, 0.16) * 1.35, 0.70 * smoothstep(0.35, 1.05, side) * smoothstep(0.0, 0.09, edge));
    honey = mix(honey, mix(wax, own, 0.45) * (0.75 + 0.45 * gather), 0.85 * ridge * sub);
    honey *= mix(1.0, 0.52 + 0.48 * smoothstep(0.0, 0.10, abs(m2 - 0.41)), sub);
    honey = cleanGloss(honey * mix(0.62, 1.0, lit), nq, mix(0.03, 0.45, ridge * sub));
    // the wall, and the wall once more in the honey's mirror
    float rows = 0.5 + 0.5 * cos(TAU * 11.0 * lw), fine = smoothstep(5.0, 12.0, 0.09 / q1);
    float wLit = max(dot(cmul(wn, turn), vec2(-0.6, 0.8)), 0.0) * smoothstep(-0.10, 0.12, toLamp - 0.62 * lw);
    vec3  wall = mix(wax, pow(own, vec3(1.25)), 0.25 + 0.75 * smoothstep(0.0, 0.16, lw / D)) * (0.44 + 0.85 * wLit + 0.16 * (rows - 0.5) * fine);
    wall += own * 0.60 * exp(-max(D - lw, 0.0) / 0.14) + 0.25 * wax * exp(-lw / 0.05);
    float back = 2.0 * D - lw;
    vec3  mirror = mix(wax, own, 0.6) * (0.25 + 0.6 * max(dot(cmul(wn, turn), vec2(-0.6, 0.8)), 0.0));
    honey = mix(honey, mirror, 0.12 * smoothstep(0.0, 0.04, back) * smoothstep(D, 0.3 * D, back));
    vec3  col = mix(wall, honey, smoothstep(-q1, q1, lw - D));
    col *= mix(0.55, 1.0, smoothstep(0.0, 0.045, abs(lw - D)));
    // the lid: six blades of wax, each lying over the one before; their opening turns as it widens and fits the well at last
    if (kind > 1.5)
    {
        float open = smoothstep(0.08, 0.92, 0.5 + 0.5 * sin(0.85 * beat - 1.6 * far + 9.0 * who)), rho = 1.05 * MOUTH * open, ph = 1.04719755 * (1.0 - open);
        float hole = -9.0, past = -9.0, over = 0.0, under = 0.2, odd = 0.0;
        vec2  qs = q + lamp * 0.50 * D, blade = vec2(1.0, 0.0);
        for (int k = 0; k < 6; ++k)
        {
            float a = ph + 1.04719755 * float(k);
            vec2  uk = vec2(cos(a), sin(a)), un = vec2(cos(a + 1.04719755), sin(a + 1.04719755));
            float dk = dot(e, uk) - rho, dn = dot(e, un) - rho;
            hole = max(hole, dk); past = max(past, dot(qs, uk) - rho);
            if (dk > 0.0 && dn <= 0.0) { over = dk; under = -dn; blade = uk; odd = float(k & 1); }
        }
        col *= mix(1.0, 0.42, smoothstep(-0.10, 0.08, past));
        // every blade is a smooth leaf of the one pillow: rolled at its free edge, in the next one's shadow at the other
        float hemK = clamp(m / MOUTH, 0.0, 1.0), hem2 = hemK * hemK;
        vec2  slope = -(e * 0.95 + g * 1.25 * hem2 * hem2 * hemK) + blade * 1.15 * matRound(over, 0.055) + vec2(-blade.y, blade.x) * 0.26;
        vec3  nl = matNormal(cmul(slope, turn)), cap = mix(mix(T3, T4, 0.02 + 0.13 * odd), T3 * 0.90, smoothstep(0.45, 1.0, hemK));
        cap = cleanGloss(cap, nl, 0.10) * (0.45 + 0.55 * smoothstep(0.0, 0.06, MOUTH - m));
        cap *= (0.42 + 0.58 * smoothstep(0.0, 0.085, under)) * mix(0.55, 1.0, smoothstep(0.0, 1.8 * q1 + 0.004, over));
        col = mix(col * mix(0.5, 1.0, smoothstep(0.0, 0.05, -hole)), cap, smoothstep(-q1, q1, hole));
    }
    // the comb's rounded edge between the wells
    float x = clamp((0.5 - m) / (0.5 - MOUTH), 0.0, 1.0);
    vec2  up = g * 1.05 * x / sqrt(max(1.12 - x * x, 0.10));
    vec3  rim = matGloss(matGrain(wax, 0.5 + 0.2 * X, 4.0, 0.15), matNormal(cmul(up, turn)), 0.10);
    rim = mix(rim, rim * (0.6 + 0.8 * own), 0.25 * x);
    col = mix(col * (0.40 + 0.60 * smoothstep(0.0, 0.05, MOUTH - m)), rim, smoothstep(-q1, q1, m - MOUTH));
    // too small to be drawn: the mean; the pole itself is a light far down
    col = mix(mix(own, wax, 0.35) * 0.62, col, smoothstep(7.0, 16.0, S / px));
    col = mix(col, mix(T4, T2, 0.25), 0.55 * exp(-r * r / 0.0007));
    col *= mix(0.75, 1.0, smoothstep(0.0, 0.25, r)) + 0.15 * exp(-r / 0.05);
    matFinish(1.15 * col);
}
