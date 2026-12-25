//@doc
 * @brief PHASE LAB: everything flows and nothing moves.  This lab has no map at all: every pixel looks at its own place
 * of the photo and nowhere else.  What it changes is the phase.  The photo is taken apart into five octaves of detail,
 * and each octave into what it is and what it would be a quarter wave further on (its Riesz transform, the picture's
 * own sine to its cosine); turning the one into the other lets every edge and every grain travel across its place,
 * forever and in any direction, while the picture as a whole stays where it is -- motion without movement (Freeman,
 * Adelson and Heeger 1991).  The chain is a chain of laws for that phase.  The first stage says which way it runs
 * (outwards from the middle, round it, along a spiral, to one side, round four eddies, along the photo's own colours,
 * inwards from mirrored cells), the second how the octaves run against each other (together, coarse to fine, the fine
 * ones against the coarse, each in its own golden time, standing waves), the third how loud the octaves are (as they
 * are, the fine ones raised, all equally strong, the middle ones, the coarse ones), the fourth the room (labRoom(): open, near by, a
 * ground, a shaft, balls, drums, cloth, panels, sheets, two kinds of mirrors).  A look is an act: it breaks out of the
 * whole photo or comes in along an edge, and gives way to the next one the same way (labActs()).
 *
 * Audio Reactivity (structure, not only light):
 *   audioSwell      -> how far the phase takes over from the still photo
 *   audioAdvance    -> the phase itself: the music's advance carries the flow (integrated)
 *   audioSectionId/Age -> a new section re-rolls every stage
 *   voiceP          -> the voices' roles (voiceRoles()): kick, snare, hi-hat, melody, stereo, build-up and bar phase
 *                      each light a part of the picture of their own; 0 = none
 *
 * Knobs: seedP (the walk's seed), depthP (how strong the flowing octaves are), curlP (how far the direction bends), hueP.
//@params seedP depthP curlP
//@audio audioSwell
//@depth
//@body
/**  One texture at a mip level, smooth to the second order (a cubic B-spline out of four linear reads), so the octaves'
 *  slopes show no grid.
 *
 * @param s    The texture. (in)
 * @param uv   The point. (in)
 * @param lod  The mip level, a whole number. (in)
 *
 * @return
 *   The smooth value.
 **/
vec3 softTex(sampler2D s, vec2 uv, float lod)
{
    vec2 sz = vec2(textureSize(s, int(lod)));
    vec2 q = uv * sz - 0.5;
    vec2 i = floor(q), f = q - i;
    vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w3 = f * f * f / 6.0;
    vec2 w1 = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f), w2 = 1.0 - w0 - w1 - w3;
    vec2 g0 = w0 + w1, g1 = w2 + w3;
    vec2 a = (i - 0.5 + w1 / g0) / sz, b = (i + 1.5 + w3 / g1) / sz;
    return g0.y * (g0.x * textureLod(s, a, lod).rgb + g1.x * textureLod(s, vec2(b.x, a.y), lod).rgb)
           + g1.y * (g0.x * textureLod(s, vec2(a.x, b.y), lod).rgb + g1.x * textureLod(s, b, lod).rgb);
}

/**  One photo smooth to the second order, beyond its edge its surroundings (as photoTap()).
 *
 * @param s    The photo. (in)
 * @param e    Its tile of 2 x 2 photos. (in)
 * @param on   How much of that it shows, 0..1. (in)
 * @param uv   The point. (in)
 * @param lod  The mip level, a whole number. (in)
 *
 * @return
 *   The smooth value.
 **/
vec3 softTap(sampler2D s, sampler2D e, float on, vec2 uv, float lod)
{
    vec3 c = vec3(0.0);
    if (on < 1.0) c = (1.0 - on) * softTex(s, mirrorUV(uv), lod);
    if (on > 0.0) c += on * softTex(e, 0.5 * uv, lod);
    return c;
}

/**  The photo at one scale, smooth.
 *
 * @param uv   The point. (in)
 * @param lod  The scale: a mip level, a whole number. (in)
 *
 * @return
 *   The colour.
 **/
vec3 scaleAt(vec2 uv, float lod)
{
    vec3 c = vec3(0.0);
    if (interpolation > 0.001) c += interpolation * softTap(tex0, texEndless0, endlessAmt.x, uv, lod);
    if (interpolation < 0.999) c += (1.0 - interpolation) * softTap(tex1, texEndless1, endlessAmt.y, uv, lod);
    return c;
}

/**  Which way the phase runs at a place.
 *
 * @param kind  The law, 0..6: outwards, round the middle, a spiral, to one side, four eddies, along the photo's
 *              colours, inwards in mirrored cells. (in)
 * @param vi    The law's variant 0..99. (in)
 * @param p     The place on the screen. (in)
 * @param mc    The photo's broad colour there. (in)
 * @param an    The slow turn of the direction. (in)
 * @param cu    How far the direction bends. (in)
 * @param far   How far the place lies along the way, in radians of the phase. (out)
 *
 * @return
 *   The direction, a unit vector (shorter near a pole, so the pole itself is still).
 **/
vec2 phaseWay(int kind, int vi, vec2 p, vec3 mc, float an, float cu, out float far)
{
    vec2 d;
    float lg = lv(vi, 5.0, 5.0, 11.0);                     // the length of the waves the phase runs in
    far = lg * length(p);
    if (kind == 3) { float a = an + cu * sin(2.0 * p.x + an) + cu * cos(2.3 * p.y); far = lg * dot(p, vec2(cos(an), sin(an))); return vec2(cos(a), sin(a)); }
    if (kind == 4) {
        vec2 q = p * lv(vi, 1.0, 2.2, 4.2) + 0.6 * vec2(cos(an), sin(an));
        d = vec2(sin(q.y) + 0.4 * sin(1.7 * q.y + 1.0), -sin(q.x) - 0.4 * sin(1.3 * q.x));
        far = 0.4 * lg * (cos(q.x) + cos(q.y));
        return d / (0.25 + length(d));
    }
    if (kind == 5) { float a = an + lv(vi, 2.0, 4.0, 8.0) * luma(mc) + 2.0 * (mc.r - mc.b); far = 1.6 * lg * luma(mc); return vec2(cos(a), sin(a)); }
    if (kind == 6) {
        vec2 q = p * lv(vi, 3.0, 2.5, 4.5);
        d = vec2(sin(q.x), sin(q.y));
        far = 0.4 * lg * (cos(q.x) + cos(q.y));
        return -d / (0.2 + length(d));
    }
    float r = length(p), a = kind == 0 ? 0.0 : (kind == 1 ? 1.5707963 : lv(vi, 4.0, 0.5, 1.1));
    a += cu * 0.6 * sin(5.0 * r - an);
    if (kind == 1) far = lg * 0.3 * r;
    return rot2(a) * p / (0.06 + r);
}

/**  One look of the lab.
 *
 * @param k    The classes: x the way of the phase, y the octaves against each other, z their loudness, w the room. (in)
 * @param kv   The variants of those classes. (in)
 * @param p    The place. (in)
 * @param ph   The phase, in radians. (in)
 * @param an   The slow turn of the directions. (in)
 * @param cu   How far they bend. (in)
 * @param dp   How strong the flowing octaves are. (in)
 * @param am   How far the look has left the whole photo. (in)
 * @param pan  The slow pan over the photo. (in)
 * @param dep  The photo's depth there. (out)
 *
 * @return
 *   The colour.
 **/
vec3 phaseLook(ivec4 k, ivec4 kv, vec2 p, float ph, float an, float cu, float dp, float am, vec2 pan, out float dep)
{
    vec3 lt;
    vec2 z = labUpright(labRoom(k.w, kv.w, p, lt)), uv = mix(labWhole(p), z * lv(kv.y, 9.0, 0.5, 0.8) + 0.5 + pan, am);
    float fine = am * log2(max(0.65 * lt.y * 1024.0 / resolution.y, 1.0));      // the octave that is a pixel wide
    vec3 lo = scaleAt(uv, 6.0);
    float far;
    vec2 u = phaseWay(k.x, kv.x, z, lo, an, cu, far);
    vec3 col = lo;
    for (int b = 0; b < 5; ++b) {
        float fb = float(b) + 1.0;
        float e = exp2(fb) / 1024.0;
        vec3 a = scaleAt(uv, fb), c = scaleAt(uv, fb + 1.0);
        vec3 band = a - c;
        // the quarter wave: the octave's slope along the way, over the octave's own wave number
        vec2 u1 = uv + e * u, u0 = uv - e * u;
        vec3 gr = (scaleAt(u1, fb) - scaleAt(u0, fb)) - (scaleAt(u1, fb + 1.0) - scaleAt(u0, fb + 1.0));
        float w = ph - far;
        if (k.y == 1) w += 1.2 * fb;
        if (k.y == 2) w *= (b - 2 * (b / 2)) == 0 ? 1.0 : -1.0;
        if (k.y == 3) w = ph * (0.7 + 0.15 * fb) - far + 2.4 * fb;
        if (k.y == 4) w = 1.9 * sin(ph - far + 0.8 * fb);
        float g = 1.0;
        if (k.z == 1) g = 2.2 - 0.3 * fb;
        if (k.z == 2) { float s = length(band) + length(gr); g = 0.22 / (0.05 + s); }
        if (k.z == 3) g = b == 2 || b == 3 ? 2.0 : 0.5;
        if (k.z == 4) g = 0.5 + 0.28 * fb;
        // the light flows, the colours stay the photo's own: turned as well they would show its complement half the time
        float l = luma(band), m = l * cos(w) - 0.9 * luma(gr) * sin(w);
        col += (band - l + mix(l, dp * g * m, am)) * smoothstep(fine - 1.2, fine - 0.2, fb);
    }
    dep = photoDepthLod(uv, 1.0);
    dep = labDepth(dep, lt, am);
    return labLit(col, lt, p, am);
}

void main()
{
    vec2 p = screenP();
    labActs(seedP * 83.0, ivec4(7, 5, 5, LabRooms), p);
    float sw = clamp(audioSwell, 0.0, 1.0);
    float ph = 1.1 * sceneTime + 6.0 * sceneAdvance;
    float an = 0.05 * sceneTime + 0.4 * audioPhase + 6.2831853 * seedP;
    float cu = 1.2 * clamp(curlP, 0.0, 1.0);
    float dp = mix(0.85, 1.35, clamp(depthP, 0.0, 1.0)) * (0.8 + 0.4 * sw);
    vec2 pan = 0.3 * vec2(sin(0.017 * sceneTime + 5.0 * seedP), cos(0.013 * sceneTime + 0.7));
    vec3 col = vec3(0.0);
    float ws = 0.0, dsum = 0.0;
    for (int i = 0; i < 4; ++i) {
        if (gLabW[i] > 0.002) {
            float d;
            gLabGo = gLabT[i];
            col += gLabW[i] * phaseLook(gLabK[i], gLabV[i], p, ph, an, cu, dp, gLabAm[i], pan, d);
            dsum += gLabW[i] * d;
            ws += gLabW[i];
        }
    }
    photoDepthOut(dsum / max(ws, 1e-3));
    finish(voiceRoles(max(col / max(ws, 1e-3), 0.0) * 1.1 * gLabShade, screenP()));
}
