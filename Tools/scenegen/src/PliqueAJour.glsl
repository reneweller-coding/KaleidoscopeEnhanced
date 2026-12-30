//@doc
 *
 * @brief Window enamel: panes of clear coloured glass hang in a net of gold wire with nothing behind them but light.  In
 * the pointed cells three figures take turns, the peacock's eye, the leaf and the shell fan, and in each of them new
 * panes are born at the root and wander out to the wire.  The lanes slip past each other, so that knots meet, part and meet again;
 * the eyes widen and narrow, the leaves swell out of their buds; two breaths go through the net, where the cells grow to
 * more than twice their size and close again.
 *
 * Why it works: neighbouring wires swing against each other, so that they come together at the knots and leave a cell
 * open between two knots; where one column has its widest cell the next has its knot.  Every wire has a clock of its own that
 * runs a little ahead or behind: the sum of two such swings is again one swing, so a cell always knows its middle and its tips.  All wires within a cell are level
 * lines of one measure (the way to the great wire, the way along the leaf, the way from the fan's root) less a clock,
 * so a pane keeps its colour while it wanders.  Enamel stands thinner in a pane's middle than at its wires, so every
 * pane is light within and deep at its edge.
 *
 * The music: the beat's energy lets the cells rise and the panes be born (integrated); the slow bass broadens the
 * jewels; the swell lets the wires swing wider.
 *
 * Knobs: tallP how slender the cells are, veinsP how many panes, swayP how far the net bends, schemeP the palette.
//@params tallP veinsP swayP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.

/**  The scene's own clock: every appearance begins somewhere else on its endless way.
 *
 * @return
 *   The seconds.
 **/
float clockNow() { return sceneTime + 300.0 * startSeed.x; }

const float PI = 3.14159265;                                  ///< Pi.
float gNear;                                                  ///< The way to the nearest wire so far, beyond its thickness.
float gWire;                                                  ///< The way to that wire's middle in its half thickness.
vec2  gWay;                                                   ///< The way away from that wire, on the net.
float gThin;                                                  ///< How far a wire is drawn in where the cell is too narrow for it.

/**  Gold wire under one lamp, with a breath of the room in it.
 *
 * @param n  The normal, in the picture. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 goldOf(vec3 n)
{
    const vec3 L = vec3(-0.424, 0.565, 0.707), TINT = vec3(1.0, 0.66, 0.27);
    float spot = dot(vec3(2.0 * n.z * n.xy, 2.0 * n.z * n.z - 1.0), L);
    return TINT * (0.13 + 0.66 * max(dot(n, L), 0.0)) + vec3(1.0, 0.90, 0.66) * (0.50 * smoothstep(0.86, 0.99, spot) + 0.10 * smoothstep(0.2, 1.0, spot)) + 0.18 * matMetal(TINT, n, 0.8);
}

/**  One more wire: the nearest one is kept.
 *
 * @param d     The way to its middle. (in)
 * @param half1 Half its thickness. (in)
 * @param way   The way away from it. (in)
 **/
void wireAt(float d, float half1, vec2 way)
{
    d += gThin;
    if (d - half1 < gNear) { gNear = d - half1; gWire = d / half1; gWay = way; }
}

/**  The net's breath: two lenses wander over it, and under them it is magnified.
 *
 * @param p  The place. (in)
 *
 * @return
 *   The place on the net.
 **/
vec2 breathed(vec2 p)
{
    float t = 0.5 * clockNow() + 1.0 * audioAdvance;
    vec2  a = p - vec2(2.5 * cos(0.145 * t + 0.4), 1.3 * sin(0.183 * t)), b = p - vec2(-2.6 * cos(0.125 * t), 1.4 * sin(0.156 * t + 2.2));
    vec2  s = p - 0.56 * a * exp(-dot(a, a) / 4.2) - 0.50 * b * exp(-dot(b, b) / 3.4);
    float A = mix(0.25, 0.60, swayP);
    return vec2(s.x - A * sin(0.62 * s.y - 0.36 * t) - 0.32 * A * sin(1.05 * s.y - 0.55 * t + 1.7) + 0.03 * t, s.y);
}

/**  The swing of the wires along their run.
 *
 * @param y  The place along the net. (in)
 *
 * @return
 *   The swing's phase.
 **/
float swing(float y)
{
    float t = 0.5 * clockNow() + 1.0 * audioAdvance;
    return y * mix(2.0, 1.45, tallP) - 0.62 * t + 0.55 * sin(0.37 * y + 0.05 * t);
}

/**  How far a wire's swing runs ahead of the others.
 *
 * @param i  Its number. (in)
 *
 * @return
 *   The angle, -0.95..0.95.
 **/
float slipOf(float i) { return 0.95 * sin(1.9 * i + 0.34 * (0.5 * clockNow() + 1.0 * audioAdvance)); }

/**  A strong colour of middle lightness: pale ones are deepened, dark ones left.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The colour.
 **/
vec3 strong(vec3 c)
{
    c.g *= 1.0 - 0.21 * smoothstep(0.25, 0.60, min(c.r, c.g) - c.b);   // yellow made darker is olive: it goes toward amber instead
    float l = luma(c);
    return max(mix(vec3(l), c, 1.0 + 0.8 * smoothstep(0.35, 0.75, l)), 0.0) * min(1.0, 0.48 / max(l, 0.01));
}

void main()
{
    float scale = 4.8, px = scale / resolution.y, t = 0.5 * clockNow() + 1.0 * audioAdvance, lean = 0.35 + 0.010 * clockNow();
    vec2  p = rot2(lean) * screenP() * scale, X = breathed(p);
    const float H = 0.01;                                     // the step of the measured map
    vec2  jx = (breathed(p + vec2(H, 0.0)) - breathed(p - vec2(H, 0.0))) / (2.0 * H), jy = (breathed(p + vec2(0.0, H)) - breathed(p - vec2(0.0, H))) / (2.0 * H);
    // a slope on the net is this slope in the picture: v -> (dot(jx, v), dot(jy, v))
    float x = X.x, y = X.y, ph = swing(y), rate = (swing(y + H) - swing(y - H)) / (2.0 * H);
    float open1 = 0.84 + 0.12 * clamp(audioSwell, 0.0, 1.0);
    // the column: between wire i and wire i + 1
    float i = floor(x), sg = mod(i, 2.0) < 0.5 ? 1.0 : -1.0, d0 = slipOf(i), d1 = slipOf(float(int(i) + 1)), a = i + 0.5 * sg * open1 * sin(ph + d0), b = i + 1.0 - 0.5 * sg * open1 * sin(ph + d1);
    if (x < a) { i -= 1.0; sg = -sg; b = a; d1 = d0; d0 = slipOf(i); a = i + 0.5 * sg * open1 * sin(ph + d0); }
    else if (x > b) { i += 1.0; sg = -sg; a = b; d0 = d1; d1 = slipOf(float(int(i) + 1)); b = i + 1.0 - 0.5 * sg * open1 * sin(ph + d1); }
    float da = 0.5 * sg * open1 * rate * cos(ph + d0), db = -0.5 * sg * open1 * rate * cos(ph + d1), dmid = 0.5 * (da + db);   // how the two wires and the middle between them run
    // half the cell's width here, the place across, how the width changes, the widest
    float hw = max(0.5 * (b - a), 1e-3), lx = x - 0.5 * (a + b), dhw = 0.5 * (db - da), half0 = 0.5 * (1.0 + open1 * cos(0.5 * (d0 - d1)));
    float beat1 = (ph + 0.5 * (d0 + d1) + (sg > 0.0 ? 0.5 * PI : -0.5 * PI)) / (2.0 * PI), cell = floor(beat1 + 0.5), v = 2.0 * (beat1 - cell), along = PI / max(rate, 0.3), ly = v * along;
    vec2  id = vec2(i, cell);
    float h = hash21(id + 3.0), sx = lx < 0.0 ? -1.0 : 1.0, big = sqrt(abs(jx.x * jy.y - jx.y * jy.x));   // how much net one unit of the picture holds
    gNear = 1e3; gWire = 1.0; gWay = vec2(1.0, 0.0); gThin = 0.0;
    float room = hw / big, fineW = 0.026 * smoothstep(0.13, 0.30, room) + 1e-4;   // where the cell narrows to a knot its thin wires run out
    // the great wires
    const float W1 = 0.062;                                   // half the thickness of the great wires
    vec2  gE = vec2(-sx, dhw + sx * dmid), sE = vec2(dot(jx, gE), dot(jy, gE));
    float lE = length(sE), dE = (hw - abs(lx)) / lE;
    wireAt(dE, W1, sE / lE);
    // where two cells of a column meet a golden clasp holds the wires together
    vec2  gC = vec2(0.0, v > 0.0 ? -1.0 : 1.0), sC = vec2(dot(jx, gC), dot(jy, gC));
    wireAt((1.0 - abs(v)) * along / length(sC), W1, sC / length(sC));
    gThin = 0.026 - fineW;
    // the measure from the cell's middle to its great wire, 0..1
    float lam = 1.0 - (hw - abs(lx)) / half0, dl = lE / half0, sort = mod(i + 2.0 * cell + 300.0, 3.0), pane = 0.0;
    vec2  gl = -sE / lE;                                       // the way in which the measure grows, in the picture
    float level1 = 0.62, clock = 0.15 * t + 5.0 * h, wake = 0.5 + 0.5 * sin(1.05 * t + 6.2831853 * h), veined = 1.0, bass = clamp(audioBassSlow, 0.0, 1.0);
    wake = wake * wake * (3.0 - 2.0 * wake);                  // the cell's own waking: shut for a while, open for a while
    if (sort < 0.5)
    {
        // the peacock's eye: ring in ring, every second one cut by bars; it widens, so that the rings crowd toward the wire
        float rings = veinsP < 0.5 ? 2.0 : 3.0, bend = 0.72 * wake, u = rings * lam * (1.0 - bend + bend * lam * lam) - 2.0 * clock, n = floor(u), f = u - n, du = rings * (1.0 - bend + 3.0 * bend * lam * lam) * dl;
        wireAt(f / du, fineW, gl); wireAt((1.0 - f) / du, fineW, -gl);
        pane = mod(n + 300.0, 3.0);
        if (pane == 1.0)
        {
            float bars = 8.0, an = atan(ly * 0.62, lx) / (2.0 * PI) * bars, k = fract(an) - 0.5, arm = length(vec2(lx, ly * 0.62)) / big;
            vec2  sd = normalize(vec2(-ly * 0.62, lx) + 1e-4);
            wireAt((0.5 - abs(k)) * 2.0 * PI / bars * arm, fineW, normalize(vec2(dot(jx, sd), dot(jy, sd)) + 1e-5) * -sign(k));
            pane += 0.15 * mod(floor(an) + 24.0, 2.0);
        }
    }
    else if (sort < 1.5)
    {
        // the leaf: a rib, slanting veins that climb, a second, lighter leaf within
        float veins = veinsP < 0.6 ? 2.0 : 3.0, level = mix(0.26, 0.80, wake), u = abs(lx) / hw, vp = v * veins + 1.05 * u - 2.4 * clock, n = floor(vp), f = vp - n;
        vec2  gv = vec2(1.05 * sx / hw, veins / along - 1.05 * sx * dmid / hw), sv = vec2(dot(jx, gv), dot(jy, gv));
        float lv = length(sv);
        // toward the inner leaf's tips the veins run out, else rib, rim and veins would knot there
        level1 = level;
        veined = smoothstep(0.07, 0.27, (hw - (1.0 - level) * half0) / big);
        float veinW = fineW * veined * smoothstep(0.02, -0.02, lam - level) + 1e-4;   // the veins belong to the inner leaf only
        gThin = 0.026 - veinW;
        wireAt(f / lv, veinW, sv / lv); wireAt((1.0 - f) / lv, veinW, -sv / lv);
        gThin = 0.026 - fineW;
        vec2  sr = vec2(jx.x - dmid * jx.y, jy.x - dmid * jy.y);
        wireAt(abs(lx) / length(sr), fineW * 1.25, normalize(sr) * sx);
        wireAt(abs(lam - level) / dl, fineW, gl * sign(lam - level));
        pane = lam < level ? 3.0 + 0.5 * mod(n + 300.0, 2.0) + 0.15 * (sx > 0.0 ? 1.0 : 0.0) : 5.0;
    }
    else
    {
        // the shell fan: scales that rise out of the lower knot, each row between those of the row before
        vec2  e = vec2(lx, ly + 0.66 * along);
        float rho = max(length(e), 1e-3), an = atan(e.x, e.y), many = 9.0, row = rho / 0.44 - 2.4 * clock;
        for (int k = -1; k < 3; ++k)                          // the inner row's round tops lie over the next row, far out even over two
        {
            float n = floor(row) + float(k), sh = 0.5 * mod(n + 400.0, 2.0), q = an / (2.0 * PI) * many + sh, c = floor(q + 0.5), dq = (q - c) * 2.0 * PI / many * rho;
            float topAt = max((n - 0.42 + 2.4 * clock) * 0.44, 0.0), wide = PI / many * min(rho, topAt), over = max(rho - topAt, 0.0);
            float d = wide - length(vec2(dq, over));
            vec2  z = -normalize(vec2(dq, over) + 1e-4), oe = e / rho, g = vec2(oe.y, -oe.x) * z.x + oe * z.y;
            vec2  s2 = normalize(vec2(dot(jx, g), dot(jy, g)) + 1e-5);
            wireAt(abs(d) / big, fineW, d > 0.0 ? s2 : -s2);
            pane = 6.0 + 0.5 * mod(n + 400.0, 2.0) + 0.15 * mod(c + 44.0, 2.0);
            if (d > 0.0) break;
        }
    }
    // the jewel: a drop in the middle of eye and leaf, at the root of the fan
    vec2  jq = vec2(lx, ly + (sort > 1.5 ? 0.66 * along : 0.0)) / big;
    float size = (sort < 0.5 ? 0.170 : sort < 1.5 ? 0.115 : 0.150) * smoothstep(0.25, 0.60, hw + (sort > 1.5 ? 0.3 : 0.0)) * (0.70 + 0.16 * bass + 0.50 * wake) / sqrt(max(big, 0.3)), jd = length(jq * vec2(1.0, 0.78)) - size;
    // the panes' colours: every cell two colours of glass, one light and the accent
    vec3  T1 = strong(palOf(1.0)), T2 = strong(palOf(2.0)), T3 = strong(palOf(3.0)), T4 = palOf(4.0) * 0.92;
    T1 *= clamp(0.16 / max(luma(T1), 0.01), 1.0, 1.8);
    bool  swap = mod(cell + floor(0.5 * i) + 300.0, 2.0) < 0.5;
    vec3  A = swap ? T1 : T2, B = swap ? T2 : T1, glass;
    if (pane < 0.5) glass = A;
    else if (pane < 1.5) glass = mix(B, T4, pane > 1.05 ? 0.22 : 0.0);
    else if (pane < 2.5) glass = T3 * 0.90;
    else if (pane < 5.0) glass = pane < 3.4 ? mix(B, T4, 0.24) : B;
    else if (pane < 6.0) glass = pane < 5.4 ? A : A * 0.62;
    else glass = pane < 6.4 ? A * (pane > 6.1 ? 0.62 : 1.0) : pane > 6.6 ? T3 * 0.95 : B;
    if (sort >= 0.5 && sort < 1.5) glass = mix(lam < level1 ? mix(B, T4, 0.12) : 0.80 * A, glass, veined);
    glass = matGrain(glass, 0.5 + 0.13 * vec2(lx, ly) + h * vec2(3.0, 1.7), 3.6, 0.16);
    glass *= 0.44 / max(luma(glass), 0.44);                   // clear glass, but never white: it has to keep its colour under the lamps
    float gap = max(gNear, 0.0), thick = exp(-gap / 0.075);
    vec2  P = screenP(), l1 = P - vec2(0.55 * cos(0.13 * t), 0.30 * sin(0.17 * t)), l2 = P - vec2(0.65 * cos(0.09 * t + 2.6), 0.34 * sin(0.12 * t + 1.1));
    float lamp = 0.52 + 0.90 * exp(-3.4 * dot(l1, l1)) + 0.85 * exp(-3.4 * dot(l2, l2));
    vec2  way = rot2(-lean) * gWay;
    // the glass stands hollow between its wires and thick beside them; the room shines in its skin
    vec3  n1 = matNormal(way * -1.15 * exp(-gap / 0.060) + vec2(0.05, -0.05));
    vec3  col = pow(max(glass, 0.0), vec3(1.0 + 0.8 * thick)) * lamp * (1.20 - 0.35 * thick);
    col += matRoom(n1, 0.05) * (0.10 + 0.55 * pow(1.0 - n1.z, 1.3)) + glass * 0.30 * max(dot(n1.xy, vec2(-0.55, 0.80)), 0.0);
    col *= 0.45 + 0.55 * smoothstep(0.0, 0.040, gNear);
    // the wires, round and golden
    float s1 = clamp(gWire, 0.0, 0.97);
    vec3  gold = goldOf(normalize(vec3(way * s1, sqrt(1.0 - s1 * s1))));
    col = mix(col, gold, smoothstep(0.8 * px, -0.8 * px, gNear));
    vec2  jw = rot2(-lean) * normalize(vec2(dot(jx, jq), dot(jy, jq)) + 1e-5);
    if (size > 0.01)
    {
        float set1 = abs(jd) - 0.024;
        vec3  gem = matGloss(swap ? T3 : mix(T3, T4, 0.12), matNormal(jw * -1.4 * pow(max(jd + size, 0.0) / size, 2.0)), 0.05) * (0.5 + 0.5 * smoothstep(0.0, -0.4 * size, jd));
        col *= mix(0.40, 1.0, smoothstep(0.0, 0.09, jd));
        col = mix(col, gem, smoothstep(px, -px, jd));
        col = mix(col, goldOf(matNormal(jw * jd * -55.0)), smoothstep(px, -px, set1));
    }
    matFinish(1.10 * col);
}
