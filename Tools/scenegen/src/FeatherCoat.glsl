//@doc
 *
 * @brief A coat of peacocks' fans, great ones and small ones: out of the heart of every open wheel a new one rises as a folded bundle of
 * plumes, spreads to both sides until its ends meet at the back, and lies over its parent and its neighbours; so one after
 * another opens, somewhere every moment.  Broad plumes with eyes stand outside, plain ones in the middle, short ones round a scaly bud.
 *
 * Why it works: a fan is three rings of feathers with one common root, and a ring has always the same feathers, only the angle from one
 * to the next grows until they fill the circle.  In a ring every feather lies over the next one; how broad a feather is
 * at a place's distance from the root tells at once which one is the uppermost there, in a closed bundle as in an open wheel.  All
 * feathers are bent by turning the plane a little more the farther out it lies.  A vane is made of barbs; every barb carries its own
 * piece of the eye, so that the eye is grown and not painted on, and barbs that come near split into finer ones.
 * A bend of the picture that keeps angles makes giants here and small ones there.
 *
 * The music: the beat's energy spreads the fans (integrated); the slow bass lifts the feathers; the swell makes the eyes larger.
 *
 * Knobs: sizeP how large, swirlP how strongly the feathers are bent, sheenP how much of beetle and peacock colour, schemeP
 * the palette.
//@params sizeP swirlP sheenP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const float TAU = 6.2831853;                                  ///< A full turn.
const float PI = 3.14159265;                                  ///< Half a turn.
const float LONG[3] = float[3](0.40, 0.70, 1.02);             ///< The rings' lengths.
const float MANY[3] = float[3](8.0, 11.0, 14.0);              ///< How many feathers a ring has.
const float WIDTH[3] = float[3](0.105, 0.160, 0.215);         ///< Half their width.

/**  The third colour: the palette's accent, or, where that is only a paler kind of one of the other two, one that is of its own hue.
 *
 * @return
 *   The colour.
 **/
vec3 thirdOf()
{
    int s = clamp(int(schemeP * 14.999), 0, 14);
    if (s == 4 || s == 7) return vec3(0.96, 0.66, 0.20);
    if (s == 5 || s == 12) return vec3(0.98, 0.72, 0.24);
    if (s == 9 || s == 14) return vec3(0.82, 0.15, 0.28);
    return palOf(3.0);
}

/**  A palette's colour made fit for a large body: neither so dark that its folds drown nor so pale that it glares.
 *
 * @param c   The colour. (in)
 * @param lo  Its least brightness. (in)
 * @param hi  Its greatest. (in)
 *
 * @return
 *   The colour.
 **/
vec3 bodyOf(vec3 c, float lo, float hi)
{
    float l = max(luma(c), 0.02), k = clamp(l, lo, hi) / l;
    vec3  d = c * k;
    return max(mix(vec3(luma(d)), d, 1.0 + 0.9 * smoothstep(0.45, 0.80, l)), 0.0);
}

/**  Silk whose gleam keeps the colour: matSatin() with less white in it, so that a pale feather in full light stays a feather of its colour.
 *
 * @param base   The colour. (in)
 * @param along  The threads' run in the picture. (in)
 * @param n      The normal. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 silkOf(vec3 base, vec2 along, vec3 n)
{
    vec3  c = matSatin(base, along, n, 2.2);
    float l = luma(c), k = l / max(luma(base), 0.02);
    return mix(c, base * k, 0.55 * smoothstep(0.7, 1.6, k)) * (1.0 - 0.16 * smoothstep(0.45, 0.95, l));
}

/**  A wheel of one generation.
 *
 * @param g     Its place in the lattice. (in)
 * @param e     0 the present generation, 1 the one before. (in)
 * @param t     The clock. (in)
 * @param age   Its age, 0..2. (out)
 * @param who   Its number. (out)
 * @param born  When it began, in the clock's time. (out)
 *
 * @return
 *   Its middle.
 **/
vec2 wheelAt(vec2 g, int e, float t, out float age, out float who, out float born)
{
    vec2  h = hash22(g + 23.0);
    float rate = 0.88 + 0.24 * h.x, off = 9.0 * h.y, ph = t * rate + off, num = float(int(floor(ph)) - e);
    age = ph - num;
    born = (num - off) / rate;
    who = hash21(g + 5.9 * num);
    return g + 0.5 + 0.07 * (hash22(g + 7.3) - 0.5);
}

/**  How large a wheel is; an old one draws itself in again when it is covered.
 *
 * @param age  Its age in generations, 0..2. (in)
 *
 * @return
 *   Its size: an outermost feather is 1.02 of it.
 **/
float sizeAt(float age) { return 0.94 * (1.0 - exp(-3.0 * max(age, 0.0))) * (1.0 - 0.36 * smoothstep(1.45, 2.0, age)); }

/**  How far a ring's feathers are spread.
 *
 * @param m    The ring, 0 the innermost. (in)
 * @param age  The wheel's age. (in)
 *
 * @return
 *   The angle from the first to one beyond the last: a full turn when it is open.
 **/
float spreadAt(int m, float age)
{
    float late = 0.07 * float(2 - m);
    return TAU * mix(0.130, 1.0, smoothstep(0.08 + late, 0.66 + late, age));
}

/**  How much the feathers' bend turns the plane at one unit of the way outward.
 *
 * @param age  The wheel's age. (in)
 *
 * @return
 *   An angle.
 **/
float bendAt(float age) { return mix(0.40, 0.95, swirlP) * (1.0 + 0.8 * (1.0 - smoothstep(0.05, 0.95, age))); }

/**  A direction in a wheel's own frame, where its feathers run straight and the fan's middle lies at nought.
 *
 * @param r    The way from its middle, in its own size. (in)
 * @param a    The direction in the plane. (in)
 * @param who  Its number. (in)
 * @param age  Its age. (in)
 *
 * @return
 *   The angle, -half a turn .. half a turn.
 **/
float frameAt(float r, float a, float who, float age)
{
    float hand = who < 0.5 ? 1.0 : -1.0, x = hand * a + bendAt(age) * r + 0.10 * sceneTime + 0.9 * smoothstep(0.0, 1.0, age) + TAU * 7.0 * who + 0.05 * sin(a + 0.55 * sceneTime + 9.0 * who) * r;
    return x - TAU * floor(x / TAU + 0.5);
}

/**  The distance to a feather's edge.
 *
 * @param o  The place in the feather's frame: along the shaft from the root, across. (in)
 * @param l  Its length. (in)
 * @param w  Half its width. (in)
 *
 * @return
 *   The distance, positive inside.
 **/
float vaneAt(vec2 o, float l, float w)
{
    float e = 1.7 * w, c = l - e;
    if (o.x > c) { vec2 k = vec2((o.x - c) / e, o.y / w); return (1.0 - length(k)) * w; }
    return w * mix(0.30, 1.0, smoothstep(-0.1 * c, 0.80 * c, o.x)) - abs(o.y);
}

/**  How deep a place lies inside a fan: inside the nearest one of its outermost feathers.
 *
 * @param r    The way from its middle, in its own size. (in)
 * @param x    The direction in its frame. (in)
 * @param age  Its age. (in)
 *
 * @return
 *   The distance to its edge in its own size, negative outside.
 **/
float insideAt(float r, float x, float age)
{
    float s = spreadAt(2, age) / MANY[2], mid = 0.5 * (MANY[2] - 1.0), f = x - (clamp(floor(x / s + mid + 0.5), 0.0, MANY[2] - 1.0) - mid) * s;
    return vaneAt(r * vec2(cos(f), sin(f)), LONG[2], WIDTH[2]);
}

void main()
{
    float scale = mix(1.12, 1.45, sizeP), t = 0.080 * sceneTime + 0.080 * audioAdvance, turnAll = -0.35 + 0.008 * sceneTime;
    // a bend that keeps angles: giants here, small ones there
    const float KB = 1.6, AB = 0.36;
    vec2  p = rot2(turnAll) * screenP(), s = vec2(KB * p.x - 0.042 * sceneTime + TAU * startSeed.x, KB * p.y);
    float e1 = exp(s.y), ch = 0.5 * (e1 + 1.0 / e1), sh = 0.5 * (e1 - 1.0 / e1);
    vec2  bent = vec2(1.0 + AB * cos(s.x) * ch, -AB * sin(s.x) * sh);
    p = scale * (p + AB / KB * vec2(sin(s.x) * ch, cos(s.x) * sh)) + vec2(-0.026, 0.032) * sceneTime + 20.0 * startSeed.yz;
    float lean = turnAll - atan(bent.y, bent.x), px = scale * length(bent) / resolution.y, bAge = 1.0, bWho = 0.0, bBorn = -1e5, age, who, born;
    mat2  back = rot2(-lean);                                 // into the picture
    vec2  base = floor(p), bC = p;
    for (int j = -1; j <= 1; ++j)
        for (int i = -1; i <= 1; ++i)
            for (int e = 0; e < 2; ++e)
            {
                vec2  q = p - wheelAt(base + vec2(i, j), e, t, age, who, born);
                float size = sizeAt(age), r = length(q) / max(size, 1e-3);
                if (born < bBorn || r > 1.04) continue;
                if (r < 0.09 || insideAt(r, frameAt(r, atan(q.y, q.x), who, age), age) > 0.0) { bAge = age; bWho = who; bBorn = born; bC = p - q; }
            }
    // the wheels above throw their shadow
    vec2  toLamp = rot2(lean) * vec2(-0.055, 0.075);
    float dark = 1.0;
    for (int j = -1; j <= 1; ++j)
        for (int i = -1; i <= 1; ++i)
            for (int e = 0; e < 2; ++e)
            {
                vec2  q = p - wheelAt(base + vec2(i, j), e, t, age, who, born), o = q + toLamp;
                float size = sizeAt(age);
                if (born <= bBorn + 1e-3 || length(q) > 1.04 * size + 0.20) continue;
                float r = length(q) / max(size, 1e-3), ro = length(o) / max(size, 1e-3);
                float at = -insideAt(r, frameAt(min(r, 1.1), atan(q.y, q.x), who, age), age) * size, over = -insideAt(ro, frameAt(min(ro, 1.1), atan(o.y, o.x), who, age), age) * size;
                float strong = smoothstep(0.0, 0.25, size);
                dark = min(dark, 1.0 - 0.54 * strong * smoothstep(0.08, -0.05, over));
                dark *= mix(1.0, 0.62 + 0.38 * smoothstep(0.0, 0.05, at), strong);
            }
    vec2  q = p - bC;
    float size = max(sizeAt(bAge), 1e-3), r = length(q) / size, a = atan(q.y, q.x), x = frameAt(r, a, bWho, bAge), pw = px / size;
    float hand = bWho < 0.5 ? 1.0 : -1.0, shear = -hand * r * bendAt(bAge);          // how the bend leans the shafts
    vec2  outw = q / max(length(q), 1e-4), side = vec2(-outw.y, outw.x);
    // two kinds of wheel, three colours in each
    bool  kind = fract(0.57 * bBorn + 3.7 * bWho) < 0.5;
    vec3  T1 = bodyOf(palOf(1.0), 0.15, 0.40), T2 = bodyOf(palOf(2.0), 0.18, 0.46), T3 = bodyOf(thirdOf(), 0.22, 0.56), T0 = palOf(0.0);
    vec3  cOut = kind ? bodyOf(T1, 0.13, 0.30) : bodyOf(T2, 0.16, 0.34), cMid = kind ? T2 : T1, lit = 0.12 * cOut;
    float shade = 1.0;
    // first which feather it is, then its picture, once: inside the loop the card would work through it at every step
    bool  found = false;
    float ring = 0.0, id = 0.0, w = 1.0, l = 1.0, d = 1.0, whole = 1.0, strip = 1.0;
    vec2  o = vec2(1.0, 0.0);
    for (int m = 0; m < 3 && !found; ++m)
    {
        w = WIDTH[m];
        l = LONG[m];
        if (r > l + 0.12) continue;
        // so far to either side a feather reaches at this distance from the root: the first one that reaches here lies uppermost
        float e = 1.7 * w, c = l - e, half1 = asin(clamp(w * mix(0.30, 1.0, smoothstep(-0.1 * c, 0.80 * c, r)) / max(r, 1e-3), 0.0, 1.0));
        if (r > c)
        {
            float A = 1.0 / (e * e) - 1.0 / (w * w), B = c / (r * e * e), C = (c * c / (e * e) - 1.0) / (r * r) + 1.0 / (w * w);
            half1 = min(half1, acos(clamp((B - sqrt(max(B * B - A * C, 0.0))) / A, -1.0, 1.0)));
        }
        float s0 = spreadAt(m, bAge) / MANY[m], mid = 0.5 * (MANY[m] - 1.0), i0 = max(ceil((x - half1) / s0 + mid) - 1.0, -2.0);
        strip = 0.8 * s0 * r;                                  // so much of a feather looks out from under the next one
        for (int k = 0; k < 5 && !found; ++k)
        {
            float i = i0 + float(k), own = mod(i + MANY[m] + 0.5, MANY[m]) - 0.5, f = x - (own - mid) * s0;
            f -= TAU * floor(f / TAU + 0.5);
            o = r * vec2(cos(f), sin(f));
            if (i > MANY[m] + 1.0 || o.x < 0.0) continue;
            d = whole = vaneAt(o, l, w);
            if (m < 2)
            {
                // the vane is torn here and there along its barbs, and the next feather looks through
                float z = hash11(own + 40.0 * float(m) + 9.0 * bWho), b = o.x - 0.62 * abs(o.y), where = l * (0.42 + 0.30 * fract(7.0 * z)), y = (z < 0.5 ? o.y : -o.y) / w;
                d = min(d, abs(b - where) + 0.003 - 0.014 * max(y - 0.35, 0.0) * step(z, 0.40) - (y < 0.35 ? -1.0 : 0.0));
            }
            if (d < 0.0) { shade = min(shade, 0.44 + 0.56 * smoothstep(0.0, min(0.045 + 0.02 * float(m), strip), -d)); continue; }
            found = true;
            ring = float(m);
            id = own;
        }
    }
    if (found)
    {
        float h = fract(0.37 * id + 5.0 * bWho + 0.21 * ring), way = clamp(o.y / (0.10 * w), -1.0, 1.0), av = abs(o.y), along0 = o.x / l, b = o.x - 0.95 * av;
        // the barbs: as fine as the eye can still follow, those that come near split in two
        float fine = max(log2(0.030 / (5.0 * pw)), 0.0), f0 = floor(fine), f1 = smoothstep(0.25, 0.75, fine - f0), step0 = 0.030 * exp2(-f0), show = smoothstep(2.5, 5.0, 0.030 / pw);
        float comb0 = b / step0, comb1 = 2.0 * comb0, wave0 = mix(cos(TAU * comb0), cos(TAU * comb1), f1), groove = mix(0.5 - 0.5 * sin(TAU * comb0), 0.5 - 0.5 * sin(TAU * comb1), f1);
        vec3  c = ring < 0.5 ? T3 : ring < 1.5 ? cMid : cOut;
        c = mix(c, 0.64 * c, smoothstep(0.70, 0.15, along0));                             // deeper toward the root
        // every barb has a tone of its own, and ends where it likes
        float tone0 = hash11(floor(comb0) + 31.0 * h + 0.5), rag = (tone0 - 0.5) * show;
        c *= 1.0 + 0.22 * rag;
        if (ring > 1.5)
        {
            // the eye, barb by barb: a broad soft halo, a clear ring, the field, and a dark heart
            float big = (0.80 + 0.10 * clamp(audioSwell, 0.0, 1.0)) * w, bc = l - 2.05 * w, y = av / big + 0.09 * rag, bb = (o.x - 0.35 * av - bc) / big + 0.06 * rag, soft = 0.03 + 1.2 * pw / big;
            float g = length(vec2(y, 0.86 * bb)), hollow = length(vec2(y, 0.86 * (bb - 0.16)));
            vec3  halo = mix(T3, cMid, 0.12), field = kind ? mix(T2, T3, 0.10) : T1 * 1.25;
            c *= mix(0.62, 1.0, smoothstep(0.0, 0.34 * w, whole + 0.05 * rag * w));
            c = mix(c, 0.55 * halo, smoothstep(1.10, 0.96, g));
            c = mix(c, 1.10 * halo, smoothstep(0.86 + soft, 0.86 - soft, g));
            c = mix(c, field, smoothstep(0.62 + soft, 0.62 - soft, g));
            c = mix(c, 0.35 * T1 + 0.5 * T0, smoothstep(0.36 + soft, 0.36 - soft, hollow));
        }
        else
        {
            // laced: a hem of the next ring's colour, a dark line inside it
            float hem = (0.17 + 0.05 * rag) * w, soft = 0.012 * w + 1.2 * pw;
            c = mix(c, 0.40 * c, smoothstep(hem + 0.09 * w + soft, hem + 0.09 * w - soft, whole) * smoothstep(0.30, 0.55, along0));
            c = mix(c, ring > 0.5 ? cOut : cMid, smoothstep(hem + soft, hem - soft, whole) * smoothstep(0.30, 0.55, along0));
        }
        vec3  film = matFilm(1.15 + 0.9 * (along0 - 0.6) + 0.35 * av / w + 0.10 * h);
        c = mix(c, film * (0.35 + 0.95 * luma(c)) + 0.25 * c, (0.06 + 0.22 * sheenP) * smoothstep(0.35, 0.95, along0));
        vec3  col = matGrain(c, 0.5 + 0.5 * o + h, 3.5, 0.10);
        float lift = 0.5 + 0.5 * sin(2.0 * a - 0.8 * sceneTime + 1.4 * ring + 9.0 * bWho);
        vec2  along = normalize(outw + side * shear), across = hand * vec2(-along.y, along.x);
        // the vane is a flat roof, its tip bends down, the edge that lies on the next feather is raised
        vec2  slope = -across * (0.90 * o.y / w + way * 0.45 * matRound(d, 0.16 * w)) + along * (0.30 - 0.80 * smoothstep(0.55, 1.0, along0) - 0.30 * lift * (0.6 + 0.8 * clamp(audioBassSlow, 0.0, 1.0)));
        slope -= across * 0.35;
        slope += (across * way * 0.72 - along * 0.69) * 0.22 * wave0 * show;
        vec3  n = matNormal(back * slope);
        vec2  barb = back * (across * way * 0.72 + along * 0.69);
        lit = silkOf(col, barb, n) * 1.35 + 0.52 * matGloss(col, n, 0.85);
        lit *= 1.0 - 0.24 * show * groove;
        // the shaft: a slim quill of the feather's own colour, it ends in the eye
        float thick = 0.0085 * (1.25 - along0), thin = smoothstep(1.2 * pw, 4.5 * pw, strip), quill = thin * smoothstep(l - 1.3 * w, l - 2.2 * w, o.x);
        lit *= 1.0 - 0.45 * quill * smoothstep(0.018, 0.0, av - thick);
        vec3  bone = matGloss(mix(c, palOf(4.0), 0.22) * 1.1, matNormal(back * (-across * clamp(o.y / thick, -1.0, 1.0))), 0.6);
        lit = mix(lit, bone, smoothstep(pw, -pw, av - max(thick, 0.9 * pw)) * quill);
        // (in a bundle so tight that hardly a pixel of each is seen, the single edges are left out)
        lit *= mix(0.52, mix(1.0, shade, smoothstep(0.02, 0.35, bAge)) * mix(0.35, 1.0, smoothstep(0.0, min(1.8 * pw, 0.4 * strip), d)), thin);
    }
    // the bud that holds the roots: small scales in two sets of spirals
    float R = mix(0.30, 0.080, smoothstep(0.03, 0.35, bAge)), rho = r / R, dh = r - R;
    vec2  o0 = back * outw;
    if (dh < 0.10)
    {
        lit *= 0.35 + 0.65 * smoothstep(0.0, 0.07, dh);
        float s1 = 9.0 * x / TAU, u1 = s1 + 2.6 * rho, u2 = -s1 + 2.6 * rho, v1 = fract(u1), v2 = fract(u2), up = min(v1, v2), clear = smoothstep(2.0, 5.0, 0.14 * R / pw);
        vec3  bn = matNormal(-o0 * (1.1 * rho / sqrt(max(1.0 - 0.85 * min(rho * rho, 1.0), 0.15)) - 1.5 * clear * (0.4 - up)));
        vec3  bud = (0.8 * matGloss(T3, bn, 0.55) + 0.7 * matSatin(T3, o0, bn, 2.2)) * mix(1.0, 0.30 + 0.85 * smoothstep(0.0, 0.34, up), clear);
        lit = mix(lit, bud, smoothstep(pw, -pw, dh));
    }
    matFinish(1.25 * lit * dark);
}
