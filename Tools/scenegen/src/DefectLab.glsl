//@doc
 * @brief DEFECT LAB: a photo kaleidoscope with crystal flaws -- the photo folded into the fundamental triangle of a
 * hexagonal or a square lattice of mirrors, and then the lattice damaged: a pair of dislocations (an extra half row
 * of cells), a disclination (a sector of the pattern too few or too many, round one of its centres), a twin boundary
 * (the pattern mirrored across a line), two grains turned against each other with the lattice bent between them, or a
 * disclination before a twin boundary. The flaws wander, circle, and approach one another until the pair of dislocations cancels and the lattice
 * heals, then split again. The second stage chooses the flaw, the third how the flaws move, the fourth how fine the
 * lattice is. The photo lies in the fundamental domain and shows the flaws as faults of the pattern; every seam is a
 * true crystallographic one. It plays in acts (labActs()): every act shows another class in every stage and stands in
 * a room of its own -- a plane, a ground, balls, cloth, panels --, and a new section of the music brings another
 * look.
 *
 * Audio Reactivity (structure, not only light):
 *   audioSwell      -> how far the lattice gives way round the flaws and the grains' misorientation
 *   audioPhase      -> the flaws' wandering (integrated)
 *   audioHarmAdvance -> the pair of dislocations approaches or parts with each harmonic change (integrated)
 *   audioSectionId/Age -> a new section re-rolls every stage (a new lattice, a new flaw)
 *   voiceP          -> the voices' roles (voiceRoles(), plan 26.11.2026): kick, snare, hi-hat, melody, stereo,
 *                      build-up and bar phase each light a part of the picture of their own; 0 = as before
 *   depthLook 4     -> the subject anchor (plan M2, 26.11.2026): each photo is sampled shifted by its own
 *                      subject's offset from the centre (photoFocus; none without a sure subject), so the
 *                      lab's centre shows the subject; 0 = the old look
 *   depthLook 6     -> the anchor and frequency by depth (freqDepth(), plan P3, 27.11.2026): the bass brightens
 *                      the photo's near layer, the mids raise the colour of its middle layer, the highs set
 *                      fine round glints into its far layer; light and colour only; depthVar = its variant
 *
 * Knobs: seedP (the acts' seed), cellP (the lattice's size), flawP (how strong the flaws are), hueP.
//@params seedP cellP flawP
//@audio audioSwell audioHarmAdvance
//@depth
//@body
uniform float depthLook;   // 4: the subject anchor (plan M2) -- each photo is sampled around its own subject; 6: the anchor and frequency by depth (plan P3); 0: the old look
uniform float depthVar;    // the variant of look 6, 0..99: freqDepth()'s constants; 0 = the middle of every range
float gPhD = 0.0;   // the photo's depth at the look's photo lookup, 0 far .. 1 near (photoDepthLod)
/**  How the lattice of triangles is turned.
 *
 * @param vi  The lattice's variant 0..99. (in)
 *
 * @return
 *   The angle in radians.
 **/
float defTurn(int vi) { return lv(vi, 3.0, -0.5, 0.5); }

/**  Folds a point into the fundamental triangle of a mirror lattice.
 *
 * @param lat  The lattice: 0 hexagonal (the 30-60-90 triangle), 1 square (the 45-45-90 triangle). (in)
 * @param vi   The lattice's variant 0..99: its orientation and offset. (in)
 * @param q    The point (the lattice's cells are one unit across). (in)
 * @param off  How far the lattice stands off its own middle, 0..1: 0 keeps a centre of its turns at the origin. (in)
 *
 * @return
 *   The point inside the fundamental triangle.
 **/
vec2 defFold(int lat, int vi, vec2 q, float off)
{
    q += off * vec2(lv(vi, 1.0, -0.5, 0.5), lv(vi, 2.0, -0.5, 0.5));
    if (lat == 1) {
        q = abs(fract(q + 0.5) * 2.0 - 1.0) * 0.5;
        return vec2(max(q.x, q.y), min(q.x, q.y));
    }
    float ro = defTurn(vi);
    for (int i = 0; i < 6; ++i) {
        for (int j = 0; j < 3; ++j) {
            float a = 1.0471976 * float(j) + 1.5707963 + ro;
            vec2 n = vec2(cos(a), sin(a));
            float d = dot(q, n);
            float f = abs(fract(d + 0.5) * 2.0 - 1.0) * 0.5;
            q += n * (f - d);
        }
    }
    return q;
}

/**  The place in the lattice a flaw brings to a place on the screen.
 *
 * Every flaw closes: once round a dislocation the way is a whole step of the lattice, once round a disclination a turn
 * the lattice has, so no line of the flaw's making runs through the picture.
 *
 * @param flaw  The flaw, 0..5: dislocation pair, a sector too few, a sector too many, twin boundary, bend, a sector too
 *              few before a twin boundary. (in)
 * @param vi    The flaw's variant 0..99: its centre's path, the translation, the boundary's angle. (in)
 * @param p     The place. (in)
 * @param t     The clock. (in)
 * @param sep   The separation of a dislocation pair, 0 (cancelled) .. 1. (in)
 * @param st    How far the lattice gives way round the flaw. (in)
 * @param lat   The lattice (defFold()). (in)
 * @param ro    The lattice's orientation (defTurn()). (in)
 * @param size  The lattice's cells per screen height. (in)
 *
 * @return
 *   The place in the lattice, its cells one unit across.
 **/
vec2 defFlaw(int flaw, int vi, vec2 p, float t, float sep, float st, int lat, float ro, float size)
{
    vec2 c1 = lv(vi, 1.0, 0.1, 0.4) * vec2(cos(lv(vi, 2.0, 0.08, 0.26) * t), sin(lv(vi, 3.0, 0.06, 0.2) * t));
    if (flaw == 0) {
        float w = lv(vi, 5.0, 0.1, 0.3) * t + 1.0;
        vec2 d1 = p - c1, d2 = d1 - sep * lv(vi, 4.0, 0.2, 0.5) * vec2(cos(w), sin(w));
        float a = lat == 1 ? 1.5707963 * float(lk(vi, 6.0, 2)) : 1.5707963 + ro + 3.1415927 * float(lk(vi, 6.0, 2));
        vec2 b = (lat == 1 ? 1.0 : 2.0) * vec2(cos(a), sin(a));   // a translation of the lattice
        return p * size + b * (atan(d1.y, d1.x) - atan(d2.y, d2.x)) / 6.2831853
               + 0.12 * st * vec2(-b.y, b.x) * log((dot(d1, d1) + 0.01) / (dot(d2, d2) + 0.01));
    }
    if (flaw == 3 || flaw == 5) {
        float ta = lv(vi, 8.0, -0.6, 1.0) + lv(vi, 9.0, 0.02, 0.08) * t;
        vec2 n = vec2(cos(ta), sin(ta));
        float s = dot(flaw == 3 ? p - c1 : p + c1, n);
        if (s < 0.0) p -= 2.0 * s * n;
        if (flaw == 3) return p * size;
    }
    vec2 d = p - c1;
    if (flaw == 4) {   // two grains, turned against each other; between them the lattice bends
        float ga = lv(vi, 8.0, -0.1, 1.1) + lv(vi, 9.0, 0.02, 0.06) * t;
        float s = dot(d, vec2(cos(ga), sin(ga)));
        return (c1 + rot2(lv(vi, 10.0, 0.12, 0.38) * st * smoothstep(0.16, -0.16, s)) * d) * size;
    }
    float turn = (flaw == 2 ? -1.0 : 1.0) * atan(d.y, d.x) / (lat == 1 ? 4.0 : 3.0);
    return rot2(turn + 0.5 * st * lv(vi, 7.0, -0.3, 0.9) * exp(-5.0 * dot(d, d))) * d * size;
}

/**  One look of the lab.
 *
 * @param k    The classes: x the lattice, y the flaw, z the flaws' motion, w the lattice's fineness. (in)
 * @param kv   The variants of those classes (the constants of each). (in)
 * @param p    The place. (in)
 * @param t    The clock. (in)
 * @param hd   The harmonic advance. (in)
 * @param cs   The lattice's base size. (in)
 * @param st   The flaws' strength. (in)
 *
 * @return
 *   The colour.
 **/
vec3 defLook(ivec4 k, ivec4 kv, vec2 p, float t, float hd, float cs, float st)
{
    float size = cs * (k.w == 0 ? 0.6 : (k.w == 1 ? 1.0 : 1.7)) * lv(kv.w, 1.0, 0.8, 1.2);
    float sep = k.z == 2 ? 0.5 + lv(kv.z, 2.0, 0.3, 0.7) * cos(lv(kv.z, 1.0, 0.15, 0.35) * t + 0.6 * hd) : lv(kv.z, 3.0, 0.4, 1.0);
    float tt = k.z == 1 ? t * lv(kv.z, 4.0, 1.0, 2.4) : t;
    vec2 q = defFlaw(k.y, kv.y, p, tt, sep, st, k.x, defTurn(kv.x), size);
    vec2 f = defFold(k.x, kv.x, q, k.y == 1 || k.y == 2 || k.y == 5 ? 0.0 : 1.0);
    vec2 puv = f * lv(kv.x, 4.0, 1.0, 2.2) + lv(kv.x, 5.0, 0.0, 0.2);
    float plod = 0.5 + gLabLod;
    if (depthLook > 3.5) {   // the subject anchor (plan M2); without it the colour stays bit for bit
        vec4 aq = imgDepthOff(puv, anchorOff(photoFocus.xy, photoSubject.y, photoDepthAmt.x),
                              anchorOff(photoFocus.zw, photoSubject.w, photoDepthAmt.y), plod);
        gPhD = aq.w;
        return aq.rgb;
    }
    gPhD = photoDepthLod(puv, plod);   // the depth where the colour is taken (26.11.2026)
    return labImg(puv, plod);
}

void main()
{
    vec2 p = screenP();
    labActs(seedP * 83.0, ivec4(2, 6, 3, 3), LabRoomsPlain, p);
    float sw = clamp(audioSwell, 0.0, 1.0);
    float cs = 1.6 + 1.8 * clamp(cellP, 0.0, 1.0);
    float st = (0.7 + 0.5 * clamp(flawP, 0.0, 1.0)) * (0.8 + 0.4 * sw);
    float t = sceneTime * 0.6 + 4.0 * audioPhase;
    vec3 col = vec3(0.0);
    float ws = 0.0;
    float dsum = 0.0;   // the looks' photo depth, weighted like their colours
    for (int i = 0; i < 4; ++i) {
        if (gLabW[i] > 0.002) {
            vec3 lt;
            vec2 q = labStand(i, p, lt);
            col += gLabW[i] * labShown(i, defLook(gLabK[i], gLabV[i], q, t, audioHarmAdvance, cs, st), lt, p);
            dsum += gLabW[i] * labDepth(gPhD, lt, gLabAm[i]);
            ws += gLabW[i];
        }
    }
    float phD = dsum / max(ws, 1e-3);
    photoDepthOut(phD);
    col = max(col / max(ws, 1e-3), 0.0);
    if (depthLook > 5.5)   // look 6: the subject anchor and frequency by depth (plan P3, 27.11.2026)
        col = freqDepth(col, phD, screenP(), imgLod(screenP() * 0.5 + 0.5, 6.0), int(clamp(depthVar, 0.0, 99.0) + 0.5));
    finish(voiceRoles(col * gLabShade, screenP()));
}
