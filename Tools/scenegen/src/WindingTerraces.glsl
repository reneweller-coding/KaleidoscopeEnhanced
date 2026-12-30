//@doc
 *
 * @brief Terraces with arcades wind down into bottomless wells, and up out of the next ones as towers without a top: one
 * and the same ramp, lit from inside its arches; its floor is a stair of broad slabs, and the light of the rooms lies on
 * them in clear arches.  What sinks into one eye comes out of the next.
 * In every arch hangs a pair of doors, and a wave of opening runs along the ramp: the leaves swing, the light falls out on the
 * steps, behind them a stair runs upward, and they close again.
 *
 * Why it works: the logarithm of a tangent has wells and summits in turn along a line and, unlike any scattered set of
 * them, no level place in between, so no arch is ever torn.  It keeps angles: its real part, together with a little of
 * its imaginary part, is the height, the other half counts the arches along the ramp.  So arches stay arches from as
 * large as half the picture down to a few pixels.  Once round a well the height is one step lower and the count a whole
 * number of arches farther; that is why the ramp closes, and why arch number times turns minus steps names each arch
 * once and for all.
 *
 * The music: the beats' energy winds the ramps (integrated); the slow bass makes the walls steeper; the swell lights the
 * rooms behind the arches.
 *
 * Knobs: windP how many arches a turn, rowP how far apart the wells lie, twinP how many bays have twin windows, schemeP
 * the palette.
//@params windP rowP twinP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const float TAU = 6.2831853;                                  ///< A full turn.
const float FOOT = 0.40;                                      ///< Where on a step the wall begins; before it lies the floor.
const vec2 LAMP = vec2(-0.6, 0.8);                            ///< Where the light comes from, in the picture.

/**  More room between light and dark: what is bright stays, what lies in the middle grows deeper and purer.  The show's own
 * exposure lifts the whole picture afterwards, so its lights shine instead of standing there grey.
 *
 * @param c  The lit colour. (in)
 *
 * @return
 *   The same with more contrast.
 **/
vec3 richer(vec3 c)
{
    float l = luma(c), m = 0.5 * (l + max(c.r, max(c.g, c.b)));
    return max(mix(vec3(l), c, 1.12), 0.0) * (0.46 + 0.62 * smoothstep(0.05, 0.95, m));
}

/**  Turns a colour round the grey axis, as palOf() does with the harmony.
 *
 * @param c  The colour. (in)
 * @param a  The angle. (in)
 *
 * @return
 *   The turned colour.
 **/
vec3 hueTurn(vec3 c, float a)
{
    float ca = cos(a), sa = sin(a);
    vec3  g = vec3(0.57735027);
    return max(c * ca + cross(g, c) * sa + g * dot(g, c) * (1.0 - ca), 0.0);
}

/**  Takes the glare out of a pale colour: it grows deeper and more coloured, so that a large body stays a colour in the light.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The colour, deeper where it was pale.
 **/
vec3 deeper(vec3 c)
{
    // palOf() turns its colours a little with the harmony, sometimes quickly; the power would make a leap of it, so the
    // turn is taken out first and put back afterwards
    float turn0 = 0.10 * sin(hueP);
    c = hueTurn(c, -turn0);
    float k = smoothstep(0.35, 0.80, luma(c));
    return hueTurn(pow(clamp(c, 0.0, 1.0), vec3(1.0 + 2.1 * k)) * mix(1.0, 0.76, k), turn0);
}

/**  A saturated colour in the shade goes deeper, not dirtier: orange to garnet and never to brown.
 *
 * @param lit   The lit colour. (in)
 * @param base  The material's colour. (in)
 *
 * @return
 *   The colour.
 **/
vec3 inShade(vec3 lit, vec3 base)
{
    vec3 pure = base / max(max(base.r, max(base.g, base.b)), 0.05);
    return lit * mix(vec3(1.0), 1.35 * pow(pure, vec3(0.8)), smoothstep(0.65, 0.15, luma(lit) / max(luma(base), 0.04)));
}

/**  Polished stone under one lamp: a clean light with a sharp edge and no room mirrored in it, so no face looks smoky.
 *
 * @param base  The colour. (in)
 * @param n     The normal in the picture. (in)
 * @param wet   How strongly the lamp is mirrored, 0..1. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 polished(vec3 base, vec3 n, float wet)
{
    const vec3 LAMP = vec3(-0.424, 0.566, 0.707);
    float s = max(dot(reflect(vec3(0.0, 0.0, -1.0), n), LAMP), 0.0);
    return base * (0.24 + 0.10 * n.y + 1.08 * max(dot(n, LAMP), 0.0)) + vec3(1.0, 0.97, 0.92) * wet * (0.62 * smoothstep(0.900, 0.955, s) + 0.10 * s * s * s * s);
}

/**  The product of two complex numbers.
 *
 * @param a  The one. (in)
 * @param b  The other. (in)
 *
 * @return
 *   The product.
 **/
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }

/**  How far a place of a bay lies inside its opening: a round arch down to the floor.
 *
 * @param q     The place: across from the bay's middle, up from the floor, in bays. (in)
 * @param broad Half the opening's width. (in)
 * @param foot  Where the arch's round part begins. (in)
 *
 * @return
 *   The distance to the opening's edge, positive inside.
 **/
float archAt(vec2 q, float broad, float foot) { return q.y > foot ? broad - length(q - vec2(0.0, foot)) : broad - abs(q.x); }

void main()
{
    float t = 0.085 * sceneTime + 0.20 * audioAdvance, side = startSeed.x < 0.5 ? -1.0 : 1.0;
    float turn = side * (0.34 + 0.10 * sin(0.043 * sceneTime + TAU * startSeed.y));
    vec2  p = rot2(turn) * screenP();
    // a bend that keeps angles makes the wells unequal
    const float KB = 1.15, AB = 0.26;
    vec2  s = vec2(KB * p.x + 0.027 * sceneTime + TAU * startSeed.z, KB * p.y);
    float e1 = exp(s.y), ch = 0.5 * (e1 + 1.0 / e1), sh = 0.5 * (e1 - 1.0 / e1);
    vec2  z = p + AB / KB * vec2(sin(s.x) * ch, cos(s.x) * sh), fz = vec2(1.0 + AB * cos(s.x) * ch, -AB * sin(s.x) * sh);
    float gapD = mix(1.10, 1.40, rowP);
    z += vec2(mod(0.034 * sceneTime + 7.0 * startSeed.y, 2.0 * gapD), 0.10 * sin(0.057 * sceneTime + 5.0 * startSeed.x));
    // the logarithm of the tangent, and how it changes from place to place
    vec2  w = TAU / 2.0 / gapD * z;
    e1 = exp(w.y);
    ch = 0.5 * (e1 + 1.0 / e1);
    sh = 0.5 * (e1 - 1.0 / e1);
    float sx = sin(w.x), cx = cos(w.x);
    vec2  L = vec2(0.5 * log(max(ch - cx, 1e-7) / max(ch + cx, 1e-7)), atan(sh, sx)), sz = vec2(sx * ch, cx * sh);
    vec2  G = TAU / 2.0 / gapD * cmul(vec2(sz.x, -sz.y) / max(dot(sz, sz), 1e-9), fz);
    float bays = floor(mix(15.0, 21.99, windP)), wind = 0.5 * bays;
    vec2  c0 = vec2(wind, -1.0) / TAU, F = cmul(c0, L), C = cmul(c0, G);                        // one ramp round every well
    float H = F.x + t, K = 2.0 * (F.y + 0.35 * t), steep = max(length(C), 1e-4), W = 1.0 / steep, px = 1.0 / resolution.y;
    mat2  back = rot2(-turn);
    vec2  up = back * vec2(C.x, -C.y) * W, along = back * vec2(C.y, C.x) * W;
    float idx = floor(H), f = H - idx, bay = floor(K), x = K - bay - 0.5, unit = 0.5 * W, pb = px / unit;   // a bay's breadth, a pixel in bays
    // the arch's number along the whole ramp, the same whichever way round a well it is counted
    float num = bays * idx - bay, group = floor(num / 5.0), who = hash11(mod(group, 211.0) + 3.0);
    // colours belong to the arches, not to the place
    float wave = 0.5 + 0.5 * sin(TAU * num / (7.0 * bays) + TAU * startSeed.x);
    vec3  c1 = deeper(palOf(1.0)), c2 = deeper(palOf(2.0)), hot = palOf(3.0), pale = palOf(4.0);
    float side2 = smoothstep(0.47, 0.53, wave);                // every arch has the one colour or the other: halfway between two strong colours lies mud
    vec3  wallC = mix(c1, c2, side2), floorC = 0.58 * c1 + 0.42 * palOf(0.0);    // the floor always of the main colour, deep: the light on it is the accent's
    float show = smoothstep(6.0, 19.0, 1.0 / pb), glow = 0.90 + 0.28 * clamp(audioSwell, 0.0, 1.0);
    vec3  fire = mix(hot * (0.92 / max(max(hot.r, max(hot.g, hot.b)), 0.2)), pale, 0.22), lit;
    // where the accent is pale or of the stone's own hue, the rooms burn amber: their light must stand out from the stone
    float full = max(hot.r, max(hot.g, hot.b)), lost = max(smoothstep(0.50, 0.36, 1.0 - min(hot.r, min(hot.g, hot.b)) / max(full, 0.05)), smoothstep(0.945, 0.970, dot(normalize(hot + 1e-3), normalize(palOf(1.0) + 1e-3))));
    vec3  beam = mix(fire, vec3(1.0, 0.95, 0.88), 0.85 * lost);                                      // what of it lies on the stone
    fire = mix(fire, vec3(1.0, 0.64, 0.22), lost);
    // the opening of this bay: one wide arch, or twin windows under a round one
    bool  twin = who < 0.25 + 0.4 * twinP;
    // the doors of this arch: a wave of opening runs along the ramp; ajar is how far from the middle the leaves stand
    float open = smoothstep(0.05, 0.45, 0.5 + 0.5 * sin(0.60 * num - 0.80 * sceneTime - 0.75 * audioAdvance)), ajar = 0.205 * open;
    vec3  trim = 0.90 * mix(pale, fire, 0.55);                // mouldings: never white in mass
    if (f < FOOT)
    {
        // the floor: three steps a bay, each a slab with a rounded nose, with an inlaid border before the ramp's edge
        float y = 2.0 * (FOOT - f), steps = 3.0 * (x + 0.5), nth = floor(steps), s1 = steps - nth;              // y from the wall's foot, in bays
        float fine = smoothstep(18.0, 45.0, 1.0 / pb), slab = hash11(mod(3.0 * num + nth, 613.0) + 17.0);
        float inlay = fine * smoothstep(0.605 - pb, 0.605 + pb, y) * smoothstep(0.715 + pb, 0.715 - pb, y) * smoothstep(0.10, 0.10 + 6.0 * pb, s1) * smoothstep(0.90, 0.90 - 6.0 * pb, s1);
        vec3  stone = matGrain(floorC * (1.0 + 0.30 * fine * (slab - 0.5)), 0.5 + 0.10 * vec2(x, y) + 0.13 * mod(num, 7.0), 3.0, 0.12);
        stone = mix(stone, mix(c2, pale, 0.18), inlay);
        // near by every slab has a fine inlaid frame
        float frame1 = min(min(s1, 1.0 - s1) / 3.0 - 0.050, min(y - 0.130, 0.545 - y));
        stone = mix(stone, mix(c2, pale, 0.18) * 0.85, 0.80 * smoothstep(30.0, 60.0, 1.0 / pb) * smoothstep(0.0035 + pb, 0.0035 - pb, abs(frame1)));
        vec2  slope = up * matRound(2.0 * f, 0.055) * 0.9 + along * fine * 0.85 * matRound(s1, 0.12);
        lit = polished(stone, matNormal(slope), 0.55);
        lit *= 0.45 + 0.55 * smoothstep(0.0, 0.16, y);                                              // the wall's foot
        lit *= 1.0 - fine * 0.55 * smoothstep(0.72, 1.0, s1);                                       // the foot of the next step
        // the light of the room lies on the steps, on each a little farther out than on the one below
        float in0 = archAt(vec2(x, 1.28 * y + 0.040 * (nth - 1.0) * fine), 0.27, 0.50), soft = 0.010 + 0.022 * y + pb;
        in0 = min(in0, 0.020 + 1.25 * ajar - abs(x));                                                // only as broad as the doors stand open
        lit += ((3.4 * stone + 0.12) * beam + 0.50 * fire * exp(-7.0 * y)) * glow * (0.35 + 0.65 * open) * (smoothstep(-soft, soft, in0) * exp(-2.1 * y) * (0.55 + 0.45 * fine * smoothstep(1.0, 0.6, s1) + 0.45 * (1.0 - fine)) + 0.07 * exp(-2.5 * y)) * show;
        // the rounded edge toward the next wall catches the light
        lit += 0.42 * trim * smoothstep(0.055, 0.02, 2.0 * f) * (0.45 + 0.55 * dot(up, LAMP)) * show;
    }
    else
    {
        float y = 2.0 * (f - FOOT), high = 0.9 + 0.5 * clamp(audioBassSlow, 0.0, 1.0);          // 0..1.2 up the wall
        vec2  q = vec2(x, y), tilt = up * high;
        float d = archAt(q, 0.31, 0.58);
        vec3  other = mix(c2, c1, side2), plaster = wallC;
        // round every arch a ring of wedge stones, over every column an inlaid fan between the arches and the cornice
        float vs = y > 0.58 ? 9.0 / 3.14159265 * atan(y - 0.58, x) : (x > 0.0 ? 1.0 : -1.0) * (y - 0.58) / 0.143, near1 = smoothstep(16.0, 34.0, 1.0 / pb);
        float stones = smoothstep(-22.0 * pb, 22.0 * pb, sin(3.14159265 * vs)), panel = min(min(-d - 0.140, 0.985 - y), y - 0.745), xs = x > 0.0 ? x - 0.5 : x + 0.5;
        plaster = mix(plaster, plaster * mix(0.62, 1.12, stones), near1 * smoothstep(0.126 + pb, 0.126 - pb, -d));
        plaster = mix(plaster, mix(other, palOf(0.0), 0.22) * (1.0 + 0.30 * smoothstep(34.0, 70.0, 1.0 / pb) * cos(16.0 * atan(xs, y - 0.70))), near1 * smoothstep(-pb, pb, panel));
        plaster = mix(plaster, 0.85 * trim, near1 * smoothstep(0.010 + pb, 0.010 - pb, abs(panel)));
        lit = inShade(matGloss(plaster, matNormal(tilt), 0.35) * 0.80 + 0.10 * plaster, plaster);
        // the moulding round the arch
        if (d < 0.0 && d > -0.072)
        {
            vec2 o = y > 0.58 ? normalize(q - vec2(0.0, 0.58)) : vec2(x > 0.0 ? 1.0 : -1.0, 0.0);
            lit = matGloss(trim, matNormal(tilt * 0.6 - (along * o.x + up * o.y) * (-d / 0.036 - 1.0) * 1.2), 0.3) * (0.45 + 0.55 * smoothstep(0.0, 1.6 * pb, min(-d, d + 0.072)));
        }
        else lit *= 0.70 + 0.30 * smoothstep(0.072, 0.14, -d);
        // half columns between the bays, up to where the arches spring
        if (y < 0.70)
        {
            float from = x > 0.0 ? x - 0.5 : x + 0.5, thick = 0.066 * (1.0 + 0.35 * smoothstep(0.09, 0.03, y) + 0.45 * smoothstep(0.57, 0.63, y)), r = from / thick;
            if (abs(r) < 1.0) lit = matGloss(mix(other, trim, 0.16), matNormal(tilt * 0.4 - along * r * 1.35), 0.22) * (0.65 + 0.35 * smoothstep(1.0, 0.7, abs(r)));
            else lit *= 0.55 + 0.45 * smoothstep(0.0, 0.07, abs(from) - thick);
        }
        // the room behind
        if (d > -pb)
        {
            // three arches one behind the other lead into it, each a little darker; in the last one there is light
            // and it stands on a stair that climbs away from us
            float flow = 0.45 * sceneTime + 0.55 * audioAdvance, st = 7.0 * y - flow, kk = floor(st), fr = st - kk, near = smoothstep(16.0, 40.0, 1.0 / pb), lip = min(0.05 + 7.0 * pb, 0.6);
            float lower = mix(smoothstep(1.05, 0.0, y), smoothstep(1.05, 0.0, (kk + flow + smoothstep(1.0 - lip, 1.0, fr)) / 7.0 + 0.05) * (1.0 - 0.30 * smoothstep(0.55, 1.0 - lip, fr) * smoothstep(1.0, 1.0 - 0.5 * lip, fr)), near), order = floor(min(d / 0.045, 2.999)), in1 = d - 0.045 * order, dl = d - 0.09;
            vec3  frame = matGloss(order < 0.5 ? other : mix(wallC, trim, 0.25), matNormal(tilt * 0.5), 0.3) * (0.42 + 0.50 * smoothstep(0.0, 0.028, in1));
            frame += fire * glow * 0.20 * lower;
            vec3  room = (fire * glow * (0.10 + 1.10 * lower * lower) + 0.10 * c1 + 0.3 * palOf(0.0)) * (0.55 + 0.45 * smoothstep(0.0, 0.10, dl));
            // the two leaves, hinged at the jambs: they foreshorten as they open, and the light stands on their free edges
            float leaf = max(0.225 - ajar, 0.012), at = clamp((0.225 - abs(x)) / leaf, 0.0, 1.0), yy = fract(y / 0.40 + 0.04);
            // in each two sunk panels with an inlaid line round them and a lozenge in the middle
            float rim = min((min(at, 1.0 - at) - 0.17) * leaf, (min(yy, 1.0 - yy) - 0.10) * 0.40), sunk = smoothstep(-pb, pb, rim), big = smoothstep(24.0, 44.0, 1.0 / pb);
            float drawn = big * max(smoothstep(0.0045 + pb, 0.0045 - pb, abs(rim - 0.004)), smoothstep(-1.4 * pb, 1.4 * pb, 0.034 - 0.20 * abs(at - 0.5) - 0.27 * abs(yy - 0.5)) * smoothstep(0.04, 0.12, leaf));
            vec3  door = inShade(mix(other, palOf(0.0), 0.12) * (0.95 - 0.40 * open) * (1.0 - 0.42 * near1 * sunk), other) * (1.0 - drawn) + 0.62 * trim * drawn * (0.95 - 0.40 * open) + fire * glow * 0.55 * smoothstep(0.80, 1.0, at) * smoothstep(0.02, 0.25, open);
            room = mix(room * (0.65 + 0.35 * open), door * (0.60 + 0.40 * smoothstep(0.0, 0.05, dl)), smoothstep(-pb, pb, abs(x) - ajar));
            if (twin)
            {
                // a slim column stands in it and parts into two ribs
                vec2  way = vec2(abs(x) - 0.62, y - 0.58);
                float rib = 0.021 - (y < 0.58 ? abs(x) : abs(length(way) - 0.62));
                room *= 0.55 + 0.45 * smoothstep(0.0, 0.05, -rib);
                room = mix(room, matGloss(trim, matNormal(tilt * 0.7), 0.3), smoothstep(-pb, pb, rib));
            }
            room = mix(frame, room, smoothstep(-pb, pb, dl));
            lit = mix(lit, room, smoothstep(-pb, pb, d));
        }
        // the cornice, and its shade
        float cy = y - 1.05;
        if (cy > 0.090) lit = matGloss(mix(wallC, trim, 0.12), matNormal(up * (0.2 - 1.2 * ((cy - 0.090) / 0.030 - 1.0))), 0.22) * (0.55 + 0.45 * smoothstep(0.0, 0.018, cy - 0.090));
        else if (cy > 0.0) lit = matGloss(trim, matNormal(up * (0.3 - 1.2 * (cy / 0.045 - 1.0))), 0.22) * (0.45 + 0.55 * smoothstep(0.0, 1.6 * pb, min(cy, 0.090 - cy)));
        else lit *= 0.45 + 0.55 * smoothstep(0.0, 0.13, -cy);
        lit *= 0.62 + 0.38 * smoothstep(0.0, 0.10, y);
    }
    lit = mix(0.36 * wallC + 0.40 * floorC + 0.18 * fire + 0.10 * pale, lit, show);
    // deep down the light of the rooms gathers; high up it grows pale
    float down = smoothstep(-2.8, -5.0, L.x), above = smoothstep(2.8, 5.0, L.x);
    lit = mix(lit, fire * (0.55 + 0.45 * down), 0.85 * down);
    lit = mix(lit, mix(pale, fire, 0.55) * 0.95, 0.80 * above);
    matFinish(richer(1.38 * lit));
}
