//@doc
 * @brief BRANCH LAB: a chain that never chooses.  A map with several answers -- the two square roots of a place, its
 * three cube roots, the two points a lens throws it from, the four mirror images of a room -- makes every other chain
 * lab pick one (that is what a fold is).  This one follows them all: every stage sends every place on along each of its
 * branches, so two to five stages end in a tree of four to thirty-two places of the photo, and the picture is what all
 * of them say together (a transfer operator, where the other labs compose maps).  Because the answers are only ever
 * taken together, no seam can show where one branch turns into another: roots, which tear every single-valued chain
 * along a cut, close here by themselves.  The first stage picks the family of branches, the second the tree's depth
 * and how its constants wander, the third who speaks for the tree (the leaf nearest to a wandering
 * place, the farthest from it, the nearest to a ring round it, the nearest to a turning line, the nearest one in the
 * light of all of them), the fourth the room below (labRoom(): open, near by, a
 * ground, a shaft, balls, drums, cloth, panels, sheets, two kinds of mirrors).  A look is an act: it breaks out of the
 * whole photo or comes in along an edge, and gives way to the next one the same way (labActs()).
 *
 * Audio Reactivity (structure, not only light):
 *   audioSwell      -> how clearly one leaf leads the others: soft passages blend, loud ones cut crisply
 *   audioPhase      -> the turn of the branches against each other (integrated)
 *   audioSectionId/Age -> a new section re-rolls every stage
 *   voiceP          -> the voices' roles (voiceRoles()): kick, snare, hi-hat, melody, stereo, build-up and bar phase
 *                      each light a part of the picture of their own; 0 = none
 *
 * Knobs: seedP (the walk's seed), spreadP (how far the branches lie apart), leadP (how clearly one leaf leads), hueP.
//@params seedP spreadP leadP
//@audio audioSwell
//@depth
//@body
/**  The square root of a complex number (the branch with a positive real part).
 *
 * @param z  The number. (in)
 *
 * @return
 *   The root.
 **/
vec2 cRoot(vec2 z)
{
    // the larger part from the root, the smaller by division: as a difference of near equals it would be noise along
    // the cut, and a faint line would show there
    float m = sqrt(0.5 * (length(z) + abs(z.x)) + 1e-9);
    float o = abs(z.y) / (2.0 * m);
    float sy = z.y < 0.0 ? -1.0 : 1.0;
    return z.x >= 0.0 ? vec2(m, sy * o) : vec2(o, sy * m);
}

/**  One branch of a family at a place.
 *
 * @param kind  The family, 0..7: square roots, cube roots, the roots of z + 1/z, a mirror pair, three turns, a circle's
 *              inside and outside, four corners, five petals. (in)
 * @param vi    The family's variant 0..99. (in)
 * @param d     Which branch. (in)
 * @param s     The stage, 0 the first. (in)
 * @param w     The wandering constants of this stage: xy a place, z an angle. (in)
 * @param sp    How far the branches lie apart. (in)
 * @param z     The place, 0 the middle, about -1..1. (in)
 * @param g     The scale so far: how much the photo is magnified or shrunk. (inout)
 *
 * @return
 *   The place on that branch.
 **/
vec2 branchOf(int kind, int vi, int d, int s, vec3 w, float sp, vec2 z, inout float g)
{
    float fd = float(d);
    if (kind == 0) {
        vec2 ro = cRoot(z - w.xy * sp);
        g *= 0.5 / max(length(ro), 0.12);
        return (d == 0 ? ro : -ro) * lv(vi, 1.0, 0.9, 1.2);
    }
    if (kind == 1) {
        vec2 q = z - 0.7 * w.xy * sp;
        float ro = max(length(q), 1e-4), a = atan(q.y, q.x) / 3.0 + 2.0943951 * fd + 0.4 * w.z;
        float m = pow(ro, 0.3333333);
        g *= 0.3333333 / max(m * m, 0.05);
        return m * vec2(cos(a), sin(a)) * lv(vi, 2.0, 0.8, 1.1);
    }
    if (kind == 2) {
        vec2 q = z * lv(vi, 3.0, 1.4, 2.2) + 0.5 * w.xy;
        vec2 ro = cRoot(vec2(q.x * q.x - q.y * q.y, 2.0 * q.x * q.y) - vec2(4.0 * sp * 0.5, 0.0));
        vec2 u = 0.5 * (d == 0 ? q + ro : q - ro);
        g *= clamp(length(u) / max(length(ro), 0.15), 0.1, 4.0);
        return u * 0.9;
    }
    if (kind == 3) {
        float a = w.z + 1.9 * float(s);
        vec2 n = vec2(cos(a), sin(a));
        vec2 q = z - 0.35 * w.xy;
        if (d == 1) q -= 2.0 * (dot(q, n) - 0.35 * sp) * n;
        g *= lv(vi, 4.0, 1.0, 1.25);
        return q * lv(vi, 4.0, 1.0, 1.25);
    }
    if (kind == 4) {
        float a = 2.0943951 * fd + 0.5 * w.z;
        vec2 c = 0.55 * sp * vec2(cos(a), sin(a));
        float m = lv(vi, 5.0, 1.0, 1.4);
        g *= m;
        return rot2(a + w.z) * (z - c) * m;
    }
    if (kind == 5) {
        if (d == 0) return rot2(0.6 * w.z) * z;
        vec2 q = z - 0.5 * w.xy;
        float rr = max(dot(q, q), 0.02), R = lv(vi, 6.0, 0.35, 0.7) * sp;
        g *= R / rr;
        return q * R / rr;
    }
    if (kind == 6) {
        vec2 c = vec2(d == 0 || d == 2 ? -1.0 : 1.0, d < 2 ? -1.0 : 1.0);
        float m = lv(vi, 7.0, 1.0, 1.5);
        g *= m;
        return rot2(1.5707963 * fd + 0.3 * w.z) * (z - 0.45 * sp * c) * m;
    }
    float a = 1.2566371 * fd + 0.4 * w.z;
    g *= 1.15;
    return rot2(-a) * (z - 0.6 * sp * vec2(cos(a), sin(a))) * 1.15;
}

/**  One look of the lab: the photo at every leaf of the tree, heard together.
 *
 * @param k    The classes: x the family, y the depth and the wandering, z how the leaves are combined, w the room. (in)
 * @param kv   The variants of those classes. (in)
 * @param p    The place. (in)
 * @param t    The clock of the wandering. (in)
 * @param ph   The branches' turn, in radians. (in)
 * @param sp   How far the branches lie apart. (in)
 * @param lead How clearly one leaf leads. (in)
 * @param am   How far the look has left the whole photo. (in)
 * @param pan  The slow pan over the photo. (in)
 * @param dep  The photo's depth where the leading colours are taken. (out)
 *
 * @return
 *   The colour.
 **/
vec3 branchLook(ivec4 k, ivec4 kv, vec2 p, float t, float ph, float sp, float lead, float am, vec2 pan, out float dep)
{
    int b = k.x == 1 || k.x == 4 ? 3 : (k.x == 6 ? 4 : (k.x == 7 ? 5 : 2));     // branches of a stage
    int K = k.y == 0 ? 2 : (k.y == 1 ? 3 : (k.y == 2 ? 4 : 5));                // stages
    if (b == 3) K = min(K, 3);
    if (b > 3) K = 2;
    if (k.x == 0) K = min(K, 4);
    if (k.x == 2) K = min(K, 3);                          // deeper, its scale runs from a blur to a grain within one picture
    // roots draw the plane together stage by stage and would show the photo as a blur: it is laid out finer below them
    // (measured over the screen: every family shows about 0.5 to 1.2 photo heights in a screen height)
    float fine = 0.32 * (k.x == 0 ? pow(1.85, float(K)) : (k.x == 1 ? pow(2.7, float(K)) : (k.x == 2 ? 2.2 * pow(2.15, float(K)) : (k.x == 5 ? 2.3 : 1.0))));
    ph *= k.w == 3 ? 0.35 : (k.w == 2 ? 0.6 : 1.0);          // down a shaft and over a ground every turn has a long lever
    int M = 1;
    for (int s = 0; s < K; ++s) M *= b;
    vec3 w[5];
    for (int s = 0; s < 5; ++s) {
        float fs = float(s);
        float a = lv(kv.y, 1.0, 0.8, 1.2) * t + 1.7 * fs + lv(kv.y, 2.0, 0.0, 6.0);
        w[s] = vec3(0.55 * cos(a), 0.55 * sin(a * lv(kv.y, 3.0, 0.6, 0.95) + 0.8), ph * (s == 1 || s == 3 ? -1.0 : 1.0) + 0.9 * fs);
    }
    vec3 lt;
    float wide = lv(kv.y, 9.0, 1.7, 2.6) * (k.w == 1 ? 1.7 : (k.w == 3 ? 0.6 : 1.0));   // a root near by would show a handful of texels, far down a shaft a grain
    vec2 z0 = labUpright(labRoom(k.w, kv.w, p, lt)) * wide;
    vec3 sum = vec3(0.0), mean = vec3(0.0);
    vec3 avg = imgLod(vec2(0.5), 9.0);
    vec2 home = lv(kv.z, 1.0, 0.3, 0.7) * vec2(cos(0.7 * t + 2.0), sin(0.9 * t));   // the wandering place
    float ws = 0.0, ds = 0.0;
    for (int m = 0; m < 32; ++m) {
        if (m >= M) break;
        vec2 z = z0;
        float g = 1.0;
        int rest = m;
        for (int s = 0; s < 5; ++s) {
            if (s >= K) break;
            int d = rest - b * (rest / b);
            rest /= b;
            z = branchOf(k.x, kv.x, d, s, w[s], sp, z, g);
        }
        vec2 uv = mix(labWhole(p), z * fine + 0.5 + pan, am);
        float lod = am * clamp(log2(max(g * fine * wide * lt.y * 1024.0 / resolution.y, 1.0)), 0.0, 7.0);
        vec3 c = imgLod(uv, lod);
        float q, h = dot(z - home, z - home) + 0.02;
        if (k.z == 2) { h = length(z - home) - lv(kv.z, 4.0, 0.5, 0.9); h = h * h + 0.004; }
        if (k.z == 3) { h = dot(z - 0.5 * home, vec2(cos(ph + 1.0), sin(ph + 1.0))); h = h * h + 0.004; }
        if (k.z == 1) q = pow(min(h, 40.0), 1.1 * lead);
        else q = pow(h, -(b > 3 ? 1.0 : 0.6) * lead);       // a power, not an exponential: as clear far out as near by
        q /= 1.0 + 0.1 * g;                    // a leaf shrunk to a grain speaks softly
        sum += q * c;
        ds += q * photoDepthLod(uv, max(lod, 1.0));
        ws += q;
        mean += c;
    }
    sum /= max(ws, 1e-30);
    dep = ds / max(ws, 1e-30);
    vec3 choir = avg + (mean / float(M) - avg) * sqrt(float(M)) * lv(kv.z, 3.0, 0.7, 1.0);
    if (k.z == 4) sum *= mix(1.0, clamp(mix(1.0, luma(choir) / max(luma(avg), 0.05), 0.5), 0.55, 1.35), am);
    dep = labDepth(dep, lt, am);
    return labLit(sum, lt, p, am);
}

void main()
{
    vec2 p = screenP();
    labActs(seedP * 83.0, ivec4(8, 4, 5, LabRooms), p);
    float sw = clamp(audioSwell, 0.0, 1.0);
    float t = 0.04 * sceneTime + 0.6 * sceneAdvance;
    float ph = 0.015 * sceneTime + 0.4 * sceneAdvance + 0.3 * audioPhase;
    float sp = mix(0.7, 1.2, clamp(spreadP, 0.0, 1.0));
    float lead = mix(3.5, 16.0, clamp(leadP, 0.0, 1.0)) * (0.7 + 0.6 * sw);
    vec2 pan = 0.3 * vec2(sin(0.013 * sceneTime + 5.0 * seedP), cos(0.016 * sceneTime + 0.7));
    vec3 col = vec3(0.0);
    float ws = 0.0, dsum = 0.0;
    for (int i = 0; i < 4; ++i) {
        if (gLabW[i] > 0.002) {
            float d;
            gLabGo = gLabT[i];
            col += gLabW[i] * branchLook(gLabK[i], gLabV[i], p, t, ph, sp, lead, gLabAm[i], pan, d);
            dsum += gLabW[i] * d;
            ws += gLabW[i];
        }
    }
    photoDepthOut(dsum / max(ws, 1e-3));
    finish(voiceRoles(max(col / max(ws, 1e-3), 0.0) * 1.1 * gLabShade, screenP()));
}
