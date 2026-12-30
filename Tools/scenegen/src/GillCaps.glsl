//@doc
 *
 * @brief Wide caps seen from below nod in a slow wave like umbrellas in a current: a pleated skin of silk draws back from
 * the rim into the hollow and lays hundreds of standing gills open, and between the great ones crowds of small caps nod,
 * some of them fluted parasols seen from above.
 *
 * Why it works: gills keep their distance, so where the cap grows wider new short ones begin between the long ones, and
 * again between those: three generations, each with its own beginning.  A cap is a true hollow: when it nods, its rim
 * becomes an ellipse and its deep middle moves the other way, and every place asks which spot of the hollow it sees.
 * The knobs and the parasols' crowns stay plain, there the eye can rest.
 *
 * The music: the beat's energy opens and closes the skins and sends the wave of nodding (integrated); the swell opens them
 * wider, the slow bass cuts the gills deeper.
 *
 * Knobs: sizeP how large, manyP how many gills, waveP how the wave runs, schemeP the palette.
//@params sizeP manyP waveP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.

const float TAU = 6.2831853;                                  ///< A turn.
const float BOWL = 0.46;                                      ///< How deep a cap's hollow is, its radius being 1.

/**  One cap of one depth.
 *
 * @param l     The depth, 0 the front. (in)
 * @param id    Its cell. (in)
 * @param R     Its radius in cells; 0: this cell is empty. (out)
 * @param who   Its number. (out)
 * @param open  How far its skin is drawn back, 0..1; -1 for a dome seen from above. (out)
 * @param nod   Where its axis leans on the screen, its length the sine of the angle. (out)
 *
 * @return
 *   Its middle in cells.
 **/
vec2 capAt(int l, vec2 id, out float R, out float who, out float open, out vec2 nod)
{
    vec2  h = hash22(id + 47.0 * float(l) + 9.0);
    who = hash21(id + 21.0 * float(l) + 27.0);
    float s = fract(who * 57.0), w = 0.39269908 * floor(16.0 * waveP), place = dot(id, vec2(cos(w), sin(w))) * (l == 0 ? 1.7 : l == 1 ? 0.85 : 0.44);
    float t = 0.30 * sceneTime + 0.26 * audioAdvance, a = 0.38 * sceneTime + 0.22 * audioAdvance - 1.1 * place + 1.2 * who;
    open = smoothstep(-1.12, 0.30, sin(t - 0.6 * place + 6.0 * who));                       // never all shut at once
    bool top = l == 2 && fract(who * 11.0) < 0.26;
    R = l == 0 ? (h.x + h.y < 1.04 ? mix(0.42, 0.62, s) : 0.0) : l == 1 ? mix(0.44, 0.60, s) : mix(0.60, 0.74, s);
    nod = (0.34 + 0.20 * fract(who * 31.0)) * vec2(cos(a), sin(a));
    if (top) open = -1.0;
    return id + 0.5 + 0.24 * (h - 0.5);
}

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
    cell = l == 0 ? 2.10 : l == 1 ? 1.10 : 0.50;
    return (0.5 * sceneTime + 0.35 * audioAdvance) * (l == 0 ? vec2(-0.056, 0.032) : l == 1 ? vec2(-0.028, 0.026) : vec2(-0.012, 0.014));
}

/**  A place on the screen, taken back into the plane of a cap's rim.
 *
 * @param q     The place from the rim's middle. (in)
 * @param nod   How the cap leans. (in)
 *
 * @return
 *   The place in the rim's plane.
 **/
vec2 flatOf(vec2 q, vec2 nod)
{
    float s = dot(nod, nod), c = sqrt(1.0 - s);
    return q + nod * dot(nod, q) * (1.0 / c - 1.0) / max(s, 1e-5);
}

/**  A cap's outline, a little out of round.
 *
 * @param q    The place from its middle. (in)
 * @param who  Its number. (in)
 *
 * @return
 *   The reach in this direction, the mean being 1.
 **/
float roundOf(vec2 q, float who)
{
    float a = atan(q.y, q.x) + TAU * who;
    return 1.0 - 0.045 + 0.030 * sin(3.0 * a) + 0.018 * sin(5.0 * a + 9.0 * who);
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
    float scale = mix(1.90, 2.45, sizeP), px = scale / resolution.y;
    vec2  p = screenP() * scale + 8.0 + 40.0 * startSeed.xy, bQ = vec2(9.0), go, nod, bNod = vec2(0.0);
    float cell, bR = 0.0, bWho = 0.0, bOpen = 0.0, bCell = 1.0, R, who, open;
    int   depth = 3;
    for (int l = 0; l < 3; ++l)
    {
        go = driftOf(l, cell);
        vec2 P = (p - go) / cell, base = floor(P);
        for (int j = -1; j <= 1; ++j)
            for (int i = -1; i <= 1; ++i)
            {
                vec2 q = P - capAt(l, base + vec2(i, j), R, who, open, nod);
                if (dot(q, q) > R * R || who < bWho) continue;
                vec2 f = open < 0.0 ? q : flatOf(q, nod);
                if (length(f) < R * (open < 0.0 ? 1.0 : roundOf(f, who))) { bWho = who; bR = R; bOpen = open; bQ = q; bNod = nod; depth = l; bCell = cell; }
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
                vec2 q = P - capAt(l, base + vec2(i, j), R, who, open, nod);
                if (R <= 0.0 || (l == depth && who <= bWho) || length(q) > 1.5 * R) continue;
                vec2  f = open < 0.0 ? q : flatOf(q, nod), f2 = q + vec2(-0.15, 0.20) * R;
                f2 = open < 0.0 ? f2 : flatOf(f2, nod);
                float at = (length(f) - R * (open < 0.0 ? 1.0 : roundOf(f, who))) * cell, over = length(f2) / R - 0.96;
                soft = min(soft, mix(0.44, 1.0, smoothstep(-0.10, 0.14, over)));
                foot = min(foot, 0.48 + 0.52 * smoothstep(0.0, 0.07 * R * cell + 0.015, at));
                line *= smoothstep(-0.5 * px, 1.5 * px, at);
            }
    }
    float dark = soft * foot * line;
    vec3  T0 = palOf(0.0), T1 = fullOf(palOf(1.0)), T2 = fullOf(palOf(2.0)), T3 = fullOf(palOf(3.0)), T4 = palOf(4.0);
    if (depth == 3) { matFinish(mix(T0, T1, 0.75) * max(dark, 0.6)); return; }
    // from here on in units of the cap's radius
    float q1 = px / (bR * bCell), kind = fract(bWho * 7.0), shade = 1.0, gloss = 0.35, on;
    vec2  Q = bQ / bR, slope;
    vec3  skin = kind < 0.44 ? T1 : kind < 0.80 ? mix(T2, T1, 0.10) : T3, other = kind < 0.44 ? T2 : kind < 0.80 ? T1 : T4, col, lit;
    if (bOpen < 0.0)
    {
        // from above: a parasol that nods too, its crown smooth and of the other hue, its slopes in round flutes to the hem
        float r = length(Q), z = sqrt(max(1.0 - r * r, 0.0)), lean = sqrt(1.0 - 0.49 * dot(bNod, bNod)), aw = acos(clamp(dot(vec3(Q, z), vec3(0.7 * bNod, lean)), -1.0, 1.0)) / 1.5707963;
        vec2  axis = Q - 0.7 * bNod * z, ea = normalize(axis + 1e-5), ta = vec2(-ea.y, ea.x);
        float many = depth == 2 ? 16.0 : 24.0, x = fract(atan(axis.y, axis.x) * many / TAU + bWho) * 2.0 - 1.0, aa = q1 / max(z, 0.2);
        float crown = 0.40 + 0.035 * (1.0 - x * x), out1 = smoothstep(crown - aa, crown + aa, aw), wide = smoothstep(4.0, 10.0, TAU / many * max(r, 0.3) / q1);
        col = mix(mix(kind < 0.80 ? other : T1, T4, 0.12), mix(skin, mix(skin, T0, 0.45), wide * smoothstep(0.45, 1.0, abs(x))), out1);
        slope = -Q / sqrt(max(1.0 - 0.95 * r * r, 0.045)) * 0.92 - ta * x / sqrt(max(1.0 - 0.88 * x * x, 0.12)) * 0.75 * out1 * wide;
        lit = matGloss(matGrain(col, 0.5 + 0.35 * axis + bWho, 3.5, 0.18), matNormal(slope), 0.34);
        lit *= (1.0 - 0.60 * wide * out1 * smoothstep(0.70, 0.97, abs(x))) * mix(1.0, 0.55, smoothstep(0.05, 0.0, abs(aw - crown - 0.02)) * out1) * mix(0.62, 1.0, smoothstep(0.0, 0.40, z)) * smoothstep(0.0, 2.0 * q1, 1.0 - r) * dark;
        matFinish(1.45 * lit);
        return;
    }
    // from below: which spot of the hollow is seen here
    vec2  flat0 = flatOf(Q, bNod), W = flat0;
    float rim0 = roundOf(flat0, bWho), x0 = length(flat0) / rim0;
    for (int i = 0; i < 4; ++i) W = flatOf(Q + bNod * BOWL * max(1.0 - dot(W, W), 0.0), bNod);
    float r = max(length(W), 1e-4), th = atan(W.y, W.x), twist = th + TAU * bWho;
    vec2  er = W / r, et = vec2(-er.y, er.x), lampW = flatOf(vec2(-0.6, 0.8), bNod);
    slope = er * 1.05 * r - bNod;                                                  // the hollow rises to its rim, and the whole cap leans
    vec2  base = slope;
    // the gills in three generations
    float n0 = depth == 2 ? 8.0 : 11.0 + floor(6.0 * manyP + 4.0 * fract(bWho * 17.0)), many = 4.0 * n0, sway = 0.45 * sin(3.0 * th - 0.7 * sceneTime - 0.3 * audioAdvance + 9.0 * bWho) * r;
    float F = th * many / TAU + many * 0.020 * sin(4.5 * r + 9.0 * bWho) + sway, pitch = TAU * r / many;
    float p2 = smoothstep(0.34, 0.48, r), p3 = depth == 2 ? 0.0 : smoothstep(0.56, 0.70, r);
    float d1 = 4.0 * (fract(0.25 * F + 0.5) - 0.5), d2 = 4.0 * (fract(0.25 * F) - 0.5), d3 = 2.0 * (fract(0.5 * F) - 0.5);
    float cut = 0.80 + 0.35 * clamp(audioBassSlow, 0.0, 1.0), big = smoothstep(2.0, 6.0, pitch / q1), a = 9.0, sg = 1.0, crest = 0.0, deep = 0.0, bank = 0.0;
    // each generation is the whole relief once more, with the new gills in it; the old relief passes over into the new one, so
    // a new gill rises out of the valley's floor and has no cut beginning
    for (int k = 0; k < 3; ++k)
    {
        float dk = k == 0 ? d1 : k == 1 ? d2 : d3, born = k == 0 ? 1.0 : k == 1 ? p2 : p3, room = k == 0 ? 2.0 : k == 1 ? 1.0 : 0.5, hi = 1.0;
        if (abs(dk) < a) { a = abs(dk); sg = dk < 0.0 ? -1.0 : 1.0; hi = born; }
        float thick = min(0.0135, 0.24 * pitch) * mix(0.35, 1.0, hi), way = a * pitch, t1 = smoothstep(thick + q1, thick - q1, way), d0 = clamp((way - thick) / max(room * pitch - thick, 1e-4), 0.0, 1.0);
        crest = mix(crest, t1, born); deep = mix(deep, d0, born); bank = mix(bank, sg * (1.0 - t1) * (1.0 - 0.75 * d0), born);
    }
    vec3  flesh = kind < 0.44 ? mix(T2, T4, 0.40) : kind < 0.80 ? mix(T4, T2, 0.30) : mix(T4, T3, 0.25), low = kind < 0.44 ? mix(T0, T1, 0.80) : kind < 0.80 ? mix(T0, T1, 0.75) : mix(T0, T1, 0.8);
    col = mix(mix(flesh, low, 0.30 + 0.70 * smoothstep(0.0, 0.50, deep)), mix(flesh, T4, 0.28), crest);
    slope += et * bank * cut * 1.25 * big;
    shade *= mix(1.0, 0.46 + 0.54 * pow(1.0 - deep, 1.2), (1.0 - crest) * min(cut, 1.0) * mix(0.5, 1.0, big));
    shade *= mix(0.62, 1.0, smoothstep(0.10, 0.45, r));
    // the wall that turns away from the lamp lies in the hollow's own shade
    shade *= mix(0.70, 1.0, smoothstep(-0.9, 0.3, dot(W, -lampW)));
    // the skin of silk: pleats that twist while it draws back into the hollow, a waved hem
    float folds = 15.0, tw = folds * (twist + 0.9 * bOpen * (1.0 - r)), sc = cos(tw), rv = mix(0.955, 0.36 - 0.07 * clamp(audioSwell, 0.0, 1.0), bOpen) * (1.0 + mix(0.010, 0.080, bOpen) * sc) + 0.02 * sin(5.0 * th + 20.0 * bWho) * bOpen;
    float under = smoothstep(0.02, 0.10, bOpen), rs = length(W + lampW * mix(0.05, 0.11, bOpen));
    shade *= mix(1.0, 0.42 + 0.58 * smoothstep(-0.03, 0.10, rs - rv), 1.0);
    on = smoothstep(q1, -q1, r - rv);
    float hem = smoothstep(0.052 + q1, 0.052 - q1, rv - r), f = r / max(rv, 1e-3);
    vec3  veil = mix(mix(skin, T4, 0.12 * smoothstep(-0.2, 1.0, sc)), mix(T4, other, 0.12), hem * under);
    veil = mix(veil, mix(skin, T0, 0.40), smoothstep(0.25, -0.95, sc) * 0.75 * (1.0 - hem * under));
    vec2  pleat = -er * (0.25 + 0.8 * smoothstep(0.86, 1.0, f)) + et * 0.95 * sin(tw) * smoothstep(0.08, 0.5, f);
    col = mix(col, veil, on); gloss = mix(gloss, 0.36, on);
    slope = mix(slope, 0.5 * base + pleat, on);
    shade = mix(shade * (0.6 + 0.4 * smoothstep(0.0, 3.0 * q1, r - rv)), mix(0.70, 1.0, smoothstep(0.05, 0.45, f)) * mix(1.0, 0.7 + 0.3 * smoothstep(0.0, 0.02, abs(rv - r - 0.052)), under), on);
    // the knot into which the pleats run: smooth, round, a little out of the hollow
    float kn = 0.155;
    vec2  K = (Q - bNod * (-0.40 * BOWL)) / kn, Ks = K + vec2(-0.45, 0.60);
    float kd = length(K);
    shade *= 0.45 + 0.55 * smoothstep(0.55, 1.45, length(Ks));
    on = smoothstep(1.0 + q1 / kn, 1.0 - q1 / kn, kd);
    col = mix(col, mix(other, T4, 0.12), on); gloss = mix(gloss, 0.08, on); shade = mix(shade, 1.0, on);
    slope = mix(slope, -K * 0.95 / sqrt(max(1.0 - 0.90 * min(kd * kd, 1.0), 0.09)), on);
    // the rolled margin
    float in1 = smoothstep(0.915 - q1, 0.915 + q1, x0), y = clamp((x0 - 0.915) / 0.085, 0.0, 1.0) * 2.0 - 1.0;
    vec2  e0 = normalize(flat0 + 1e-6);
    shade = mix(shade * (0.50 + 0.50 * smoothstep(0.0, 0.06, 0.915 - x0)), 1.0, in1);
    col = mix(col, mix(skin, T4, 0.06), in1); slope = mix(slope, -e0 * 1.2 * y / sqrt(max(1.0 - 0.85 * y * y, 0.1)) - 0.6 * bNod, in1); gloss = mix(gloss, 0.12, in1);
    col = matGrain(col, 0.5 + 0.3 * W + bWho, 3.5, 0.20);
    lit = matGloss(col, matNormal(slope), gloss) * shade;
    lit *= dark * smoothstep(0.0, 2.0 * q1, rim0 - length(flat0)) * (0.40 + 0.60 * smoothstep(0.0, 3.0 * q1, abs(x0 - 0.915)));
    matFinish(1.50 * lit);
}
