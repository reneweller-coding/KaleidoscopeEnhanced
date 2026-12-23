//@doc
 * @brief SELF MAP LAB: the photo is its own map.  In every other chain lab a formula says where a pixel looks; here
 * the picture does: the pixel reads the photo's colour where it stands, takes that colour as a direction, goes a step
 * that way, reads again, and so on for three to nine steps -- a dynamical system whose law is the photo itself (its
 * broad masses, so that neighbours stay neighbours).  Where the photo sends its places together, cells and veins of
 * one colour gather; where it sends them apart, the picture opens into marbled bands.  No geometry is drawn: every
 * line of the pattern comes from the photo, and another photo is another pattern.  The first stage says how a colour
 * becomes a direction (red, green and blue as three points of the compass, the brightness as an angle, uphill to the
 * light, along the contours, the hue as an angle, the colour of the photo before, round the middle and back, inward
 * and outward by the light), the second how the steps follow each other (even, shrinking, growing, to and fro, turning by the
 * golden angle, with momentum), the third what is read (the last place, the mean of the path, the lightest place of
 * the path, the last place in the photo before), the fourth the room the journey starts in.  The compass turns slowly,
 * so the whole marbling flows.  The walk changes one stage at a time and cross-fades; a new section changes all four.
 *
 * Audio Reactivity (structure, not only light):
 *   audioSwell      -> the length of the steps: the marbling winds further in as the music swells
 *   audioPhase      -> the turn of the compass (integrated)
 *   audioSectionId/Age -> a new section re-rolls every stage
 *   voiceP          -> the voices' roles (voiceRoles()): kick, snare, hi-hat, melody, stereo, build-up and bar phase
 *                      each light a part of the picture of their own; 0 = none
 *
 * Knobs: seedP (the walk's seed), stepP (how far a colour sends a pixel), bendP (the compass' bearing: which
 *        way a colour sends), hueP.
//@params seedP stepP bendP
//@audio audioSwell
//@depth
//@body
/**  One texture at a mip level, smooth to the second order (a cubic B-spline out of four linear reads): a coarse mip
 *  read linearly has corners at every texel, and a path steered by it would show them as a grid.
 *
 * @param s    The texture. (in)
 * @param uv   The point (mirrored at the edges by the caller). (in)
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

/**  The photo's broad masses, smooth to the second order.
 *
 * @param uv   The point. (in)
 * @param lod  The mip level, a whole number. (in)
 *
 * @return
 *   The colour.
 **/
vec3 mass(vec2 uv, float lod)
{
    uv = mirrorUV(uv);
    vec3 c = vec3(0.0);
    if (interpolation > 0.001) c += interpolation * softTex(tex0, uv, lod);
    if (interpolation < 0.999) c += (1.0 - interpolation) * softTex(tex1, uv, lod);
    return c;
}

/**  Three brightnesses as a direction: three points of the compass, a third of a turn apart.
 *
 * @param c  The colour (its grey part cancels out). (in)
 *
 * @return
 *   The direction; its length is the colour's strength.
 **/
vec2 compass(vec3 c) { return vec2(c.r - 0.5 * (c.g + c.b), 0.8660254 * (c.g - c.b)); }

/**  Where a colour sends a pixel.
 *
 * @param kind  The law, 0..7: compass, brightness as angle, uphill, along the contours, hue as angle, the photo
 *              before, round the middle, inward and outward. (in)
 * @param vi    The law's variant 0..99: strengths, turns. (in)
 * @param q     The place in the photo. (in)
 * @param nm    How strong the photo's masses are: one over the spread of its light and of its colours. (in)
 * @param avg   The photo's mean colour. (in)
 * @param lod   The mip level of the masses that steer. (in)
 *
 * @return
 *   The step, about 0..1 long.
 **/
vec2 sentBy(int kind, int vi, vec2 q, vec2 nm, vec3 avg, float lod)
{
    if (kind == 2 || kind == 3) {
        float e = 0.9 * exp2(lod) / 1024.0;
        vec2 g = vec2(luma(mass(q + vec2(e, 0.0), lod)) - luma(mass(q - vec2(e, 0.0), lod)),
                      luma(mass(q + vec2(0.0, e), lod)) - luma(mass(q - vec2(0.0, e), lod)));
        g *= lv(vi, 1.0, 1.1, 1.9) * nm.x;
        g /= 1.0 + length(g);
        return kind == 2 ? g : vec2(-g.y, g.x) + lv(vi, 2.0, -0.4, 0.4) * g;
    }
    vec3 c = kind == 5 ? softTex(texPhotoB0, mirrorUV(q), lod) * (1.0 - smoothstep(0.0, 1.0, clamp(photoBMix, 0.0, 1.0)))
                             + softTex(texPhotoB1, mirrorUV(q), lod) * smoothstep(0.0, 1.0, clamp(photoBMix, 0.0, 1.0))
                       : mass(q, lod);
    float l = clamp((luma(c) - luma(avg)) * nm.x, -3.0, 3.0);   // about -1..1, whatever the photo's contrast
    if (kind == 1) { float a = lv(vi, 3.0, 1.0, 1.9) * l; return 0.6 * vec2(cos(a), sin(a)); }
    if (kind == 4) { float a = 6.2831853 * hue_of(c); float g = satOf(c) * nm.y; return 0.9 * g / (0.4 + g) * vec2(cos(a), sin(a)); }
    if (kind == 6 || kind == 7) {
        vec2 d = q - 0.5;
        d *= 1.1 * l / (1.0 + 0.4 * abs(l)) / (0.25 + length(d));
        return kind == 6 ? vec2(-d.y, d.x) : d;
    }
    vec3 d = c - avg;
    vec2 v = lv(vi, 4.0, 0.5, 1.0) * nm.y * compass(d) + lv(vi, 5.0, 0.3, 0.9) * l * vec2(0.6, 0.8);
    return v / (1.0 + 0.6 * length(v));
}

/**  The room a journey starts in.
 *
 * @param kind  The room, 0..4: the photo itself, six wedges, mirrored rectangles, four wedges, the photo slowly turning. (in)
 * @param vi    The room's variant 0..99. (in)
 * @param p     The place on the screen. (in)
 * @param rt    The slow turn, in radians. (in)
 *
 * @return
 *   The place in the photo.
 **/
vec2 startRoom(int kind, int vi, vec2 p, float rt)
{
    if (kind == 1 || kind == 3) {
        float sec = kind == 1 ? 1.0471976 : 1.5707963;
        float r = length(p), a = atan(p.y, p.x) + rt;
        a = abs(mod(a + 0.5 * sec, sec) - 0.5 * sec);
        return r * vec2(cos(a), sin(a)) * lv(vi, 1.0, 0.6, 1.0) + lv(vi, 2.0, -0.2, 0.2);
    }
    if (kind == 2) {
        vec2 room = vec2(lv(vi, 3.0, 0.6, 1.0), lv(vi, 4.0, 0.5, 0.8));
        return (mirrorUV(p / room + 0.5) - 0.5) * room;
    }
    if (kind == 4) return rot2(rt) * p * lv(vi, 5.0, 0.6, 1.1);
    return p * lv(vi, 6.0, 0.6, 1.0);
}

/**  One look of the lab.
 *
 * @param k    The classes: x how a colour sends, y how the steps follow, z what is read, w the room. (in)
 * @param kv   The variants of those classes. (in)
 * @param p    The place. (in)
 * @param al   The compass' turn, in radians. (in)
 * @param rt   The room's slow turn. (in)
 * @param pan  The slow pan over the photo. (in)
 * @param st   The length of a step, in photo widths. (in)
 * @param avg  The photo's mean colour. (in)
 * @param nm   One over the spread of its light and of its colours. (in)
 * @param dep  The photo's depth where the colour is taken. (out)
 *
 * @return
 *   The colour.
 **/
vec3 selfLook(ivec4 k, ivec4 kv, vec2 p, float al, float rt, vec2 pan, float st, vec3 avg, vec2 nm, out float dep)
{
    vec2 q = startRoom(k.w, kv.w, p, rt) + 0.5 + pan;
    float lod = kv.x == 0 ? 5.0 : 5.0 + float(lk(kv.x, 9.0, 2));   // how broad the masses are that steer
    int  n = kv.y == 0 ? 6 : 3 + lk(kv.y, 1.0, 7);
    vec2 mo = vec2(0.0);
    vec3 sum = vec3(0.0), best = vec3(0.0);
    float ws = 0.0, bs = 0.0;
    mat2 R = rot2(al), G = rot2(k.y == 4 ? lv(kv.y, 2.0, 1.4, 3.4) : 0.0);
    float len = st * 6.0 / float(n);
    for (int i = 0; i < 9; ++i) {
        if (i >= n) break;
        float u = (float(i) + 0.5) / float(n);
        float s = len;
        if (k.y == 1) s *= 2.0 * (1.0 - u);
        if (k.y == 2) s *= 2.0 * u;
        if (k.y == 3) s *= (i - 2 * (i / 2)) == 0 ? 1.7 : -0.7;
        vec2 v = R * sentBy(k.x, kv.x, q, nm, avg, lod);
        if (k.y == 5) { mo = mix(v, mo, lv(kv.y, 3.0, 0.5, 0.75)); v = 1.3 * mo; }
        q += s * v;
        R = G * R;
        if (k.z == 1 || k.z == 2) {
            vec3 c = imgLod(q, lv(kv.z, 1.0, 1.0, 2.0));
            float w = k.z == 2 ? exp(9.0 * luma(c)) : 0.3 + u;
            sum += w * c;
            ws += w;
        }
    }
    // how far the map stretches one pixel: strands finer than a pixel are averaged, not aliased
    vec2 dx = dFdx(q), dy = dFdy(q);
    float lo = clamp(log2(max(max(length(dx), length(dy)) * 1024.0, 1.0)) - 0.6, 0.0, 6.0);
    dep = photoDepthLod(q, max(lo, 1.0));
    vec2 ex = 0.25 * (dx + dy), ey = 0.25 * (dx - dy);
    float lh = max(lo - 0.7, 0.0);
    vec3 end = 0.25 * (imgLod(q + ex, lh) + imgLod(q - ex, lh) + imgLod(q + ey, lh) + imgLod(q - ey, lh));
    if (k.z == 1 || k.z == 2) return mix(sum / max(ws, 1e-4), end, 0.35);
    if (k.z == 3) return mix(imgB(q, lo), end, 0.25);
    return end;
}

void main()
{
    vec2 p = screenP();
    labWalk(seedP * 83.0, ivec4(8, 6, 4, 5), 1.0);
    float sw = clamp(audioSwell, 0.0, 1.0);
    float al = 0.08 * sceneTime + 1.5 * sceneAdvance + 0.4 * audioPhase + 6.2831853 * seedP + 3.0 * clamp(bendP, 0.0, 1.0);
    float rt = 0.015 * sceneTime + 0.3 * audioPhase;
    float st = mix(0.045, 0.09, clamp(stepP, 0.0, 1.0)) * (0.75 + 0.5 * sw);
    vec2 pan = 0.3 * vec2(sin(0.027 * sceneTime + 5.0 * seedP), cos(0.021 * sceneTime + 0.7));
    // the photo's mean and spread from sixteen broad samples: a pale photo steers as firmly as a harsh one
    vec3 avg = vec3(0.0);
    for (int i = 0; i < 16; ++i) avg += imgLod(vec2(float(i & 3) + 0.5, float(i >> 2) + 0.5) * 0.25, 6.0) / 16.0;
    vec2 va = vec2(0.0);
    for (int i = 0; i < 16; ++i) {
        vec3 d = imgLod(vec2(float(i & 3) + 0.5, float(i >> 2) + 0.5) * 0.25, 6.0) - avg;
        vec2 h = compass(d);
        va += vec2(luma(d) * luma(d), dot(h, h)) / 16.0;
    }
    vec2 nm = 1.0 / (sqrt(va) + vec2(0.035, 0.03));
    vec3 col = vec3(0.0);
    float ws = 0.0, dsum = 0.0;
    for (int i = 0; i < 4; ++i) {
        if (gLabW[i] > 0.002) {
            float d;
            col += gLabW[i] * selfLook(gLabK[i], gLabV[i], p, al, rt, pan, st, avg, nm, d);
            dsum += gLabW[i] * d;
            ws += gLabW[i];
        }
    }
    photoDepthOut(dsum / max(ws, 1e-3));
    finish(voiceRoles(max(col / max(ws, 1e-3), 0.0) * 1.15, screenP()));
}
