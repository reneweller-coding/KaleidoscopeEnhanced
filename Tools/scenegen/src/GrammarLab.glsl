//@doc
 * @brief GRAMMAR LAB: the picture as a sentence.  A chain here runs down the scales, not from map to map: a whole room is
 * the first word, a rule writes it out as two to five smaller ones, the next rule writes each of those out again, and
 * so on for two to five levels (a derivation in a split grammar; the other chain labs repeat one map over the whole
 * plane).  Every part shows the photo in a window of its own, and the parts of a part stay inside it, so the eye finds
 * the same thought in the large and in the small.  The walls are never still: every cut glides to and fro in its own
 * time, carrying everything that was ever written inside its two halves -- a Mondrian that breathes.  The first
 * stage picks the rule of the first, third and fifth level (halves, thirds, the golden cut, quarters, a pinwheel of
 * five, a frame in a frame), the second the rule of the levels between and how deep a derivation goes (two to five
 * levels, everywhere alike or ending early by chance), the third what a part does with its photo (shows it whole and
 * small, zooms in with every level, mirrors it, turns it a quarter, shows a piece of its own, folds it at the diagonal
 * like a quilt), the fourth the room the first word fills (a mirrored room, six wedges, four wedges, rings round the
 * middle, a room standing on its corner).  The walk changes one stage at a time and cross-fades; a new section changes all four.
 *
 * Audio Reactivity (structure, not only light):
 *   audioSwell      -> how far the walls glide from the middle of their range
 *   audioAdvance    -> the glide itself: the music's advance moves the walls (integrated)
 *   audioSectionId/Age -> a new section re-rolls every stage (another grammar)
 *   voiceP          -> the voices' roles (voiceRoles()): kick, snare, hi-hat, melody, stereo, build-up and bar phase
 *                      each light a part of the picture of their own; 0 = none
 *
 * Knobs: seedP (the walk's seed), glideP (how far the walls glide), edgeP (how deep the shadow in the joints lies), hueP.
//@params seedP glideP edgeP
//@audio audioSwell
//@depth
//@body
/**  A random number of a part of the derivation.
 *
 * @param id  The part's number (its path from the first word). (in)
 * @param j   The stream. (in)
 *
 * @return
 *   0..1.
 **/
float partRnd(float id, float j) { return hash21(vec2(id * 0.173 + j * 5.31, j * 1.7 + 3.1)); }

/**  Writes a part out by a rule and goes on to the piece the place lies in.
 *
 * @param rule  The rule, 0..6: halves, thirds, the golden cut, quarters, the pinwheel, a frame in a frame, a diagonal. (in)
 * @param vi    The rule's variant 0..99: where the cuts lie. (in)
 * @param gl    The glide of this part's walls, -1..1 for each of its two cuts. (in)
 * @param wide  Whether the part is cut across its width: told by its size at rest, so the glide never turns a cut. (in)
 * @param c     The part's middle. (inout)
 * @param h     Half its size. (inout)
 * @param p     The place. (in)
 * @param id    The part's number; the piece's afterwards. (inout)
 * @param ed    The distance to the nearest wall so far. (inout)
 **/
void rewrite(int rule, int vi, vec2 gl, bool wide, inout vec2 c, inout vec2 h, vec2 p, inout float id, inout float ed)
{
    vec2 q = p - c;                                       // in the part, -h .. h
    float e = 0.0;
    if (rule == 0 || rule == 1 || rule == 2) {
        float a = wide ? h.x : h.y, x = wide ? q.x : q.y;
        float lo = -a, hi = a, n;
        if (rule == 1) {
            float g = lv(vi, 1.0, 0.26, 0.4) * a;
            float w0 = -g + 0.3 * a * gl.x, w1 = g + 0.3 * a * gl.y;
            n = x < w0 ? 0.0 : (x < w1 ? 1.0 : 2.0);
            if (n > 0.5) lo = n > 1.5 ? w1 : w0;
            if (n < 1.5) hi = n < 0.5 ? w0 : w1;
        } else {
            float w = (rule == 0 ? 0.0 : (partRnd(id, 1.0) < 0.5 ? -1.0 : 1.0) * lv(vi, 2.0, 0.18, 0.29)) * a + 0.42 * a * gl.x;
            n = x < w ? 0.0 : 1.0;
            if (n > 0.5) lo = w; else hi = w;
        }
        e = min(x - lo, hi - x);
        if (wide) { c.x += 0.5 * (lo + hi); h.x = 0.5 * (hi - lo); } else { c.y += 0.5 * (lo + hi); h.y = 0.5 * (hi - lo); }
        id = id * 3.0 + n + 1.0;
    } else if (rule == 3) {
        vec2 w = 0.4 * h * gl;
        vec2 s = vec2(q.x < w.x ? 0.0 : 1.0, q.y < w.y ? 0.0 : 1.0);
        vec2 lo = mix(-h, w, s), hi = mix(w, h, s);
        vec2 d = min(q - lo, hi - q);
        e = min(d.x, d.y);
        c += 0.5 * (lo + hi);
        h = 0.5 * (hi - lo);
        id = id * 5.0 + s.x + 2.0 * s.y + 1.0;
    } else if (rule == 4) {
        // the pinwheel: four strips round a middle, each beginning where the last one ends
        float tw = partRnd(id, 2.0) < 0.5 ? -1.0 : 1.0;
        vec2 k = vec2(q.x * tw, q.y);
        vec2 a = h * (lv(vi, 3.0, 0.24, 0.42) + 0.16 * gl.x);
        vec2 b = h * (lv(vi, 3.0, 0.24, 0.42) + 0.16 * gl.y);
        vec2 lo, hi;
        float n;
        if (k.x < b.x && k.y > a.y) { lo = vec2(-h.x, a.y); hi = vec2(b.x, h.y); n = 0.0; }
        else if (k.x > b.x && k.y > -b.y) { lo = vec2(b.x, -b.y); hi = h; n = 1.0; }
        else if (k.x > -a.x && k.y < -b.y) { lo = vec2(-a.x, -h.y); hi = vec2(h.x, -b.y); n = 2.0; }
        else if (k.x < -a.x && k.y < a.y) { lo = -h; hi = vec2(-a.x, a.y); n = 3.0; }
        else { lo = vec2(-a.x, -b.y); hi = vec2(b.x, a.y); n = 4.0; }
        vec2 d = min(k - lo, hi - k);
        e = min(d.x, d.y);
        vec2 m = 0.5 * (lo + hi);
        c += vec2(m.x * tw, m.y);
        h = 0.5 * (hi - lo);
        id = id * 5.0 + n + 1.0;
    } else {
        // a frame in a frame: the middle goes on being written, the frame's four strips are cut at the corners
        float w = (lv(vi, 4.0, 0.3, 0.5) + 0.18 * gl.x) * min(h.x, h.y);
        vec2 in2 = h - w;
        vec2 aq = abs(q);
        if (aq.x < in2.x && aq.y < in2.y) {
            e = min(in2.x - aq.x, in2.y - aq.y);
            h = in2;
            id = id * 5.0 + 1.0;
        } else {
            // the frame's four strips go round like the pinwheel's, so every corner belongs to one of them
            vec2 lo, hi;
            float n;
            if (q.x < in2.x && q.y > in2.y) { lo = vec2(-h.x, in2.y); hi = vec2(in2.x, h.y); n = 0.0; }
            else if (q.x > in2.x && q.y > -in2.y) { lo = vec2(in2.x, -in2.y); hi = h; n = 1.0; }
            else if (q.x > -in2.x && q.y < -in2.y) { lo = vec2(-in2.x, -h.y); hi = vec2(h.x, -in2.y); n = 2.0; }
            else { lo = -h; hi = vec2(-in2.x, in2.y); n = 3.0; }
            vec2 d = min(q - lo, hi - q);
            e = min(d.x, d.y);
            c += 0.5 * (lo + hi);
            h = 0.5 * (hi - lo);
            id = id * 5.0 + 2.0 + n;
        }
    }
    id = mod(id, 8191.0);
    ed = min(ed, e);
}

/**  One look of the lab: the sentence written out at a place, and the photo in the last part.
 *
 * @param k    The classes: x the rule of the odd levels, y of the even ones, z what a part does with its photo, w the
 *             room. (in)
 * @param kv   The variants of those classes. (in)
 * @param p    The place. (in)
 * @param t    The clock of the walls. (in)
 * @param gd   How far they glide. (in)
 * @param edge How deep the shadow in the joints lies. (in)
 * @param rt   The slow turn of a round room. (in)
 * @param pan  The slow pan over the photo. (in)
 * @param dep  The photo's depth where the colour is taken. (out)
 *
 * @return
 *   The colour.
 **/
vec3 grammarLook(ivec4 k, ivec4 kv, vec2 p, float t, float gd, float edge, float rt, vec2 pan, out float dep)
{
    // the first word: a room whose copies fill the plane, so the sentence goes on for ever
    vec2 room = vec2(lv(kv.w, 1.0, 0.75, 1.05), lv(kv.w, 2.0, 0.5, 0.75));
    vec2 z = p;
    float squeeze = 1.0;
    if (k.w == 1 || k.w == 2) {
        float sec = k.w == 1 ? 1.0471976 : 1.5707963;
        float r = length(p), a = atan(p.y, p.x) + rt;
        a = abs(mod(a + 0.5 * sec, sec) - 0.5 * sec);
        z = r * vec2(cos(a), sin(a)) - vec2(0.5 * room.x, 0.0);
    } else if (k.w == 3) {
        // rings: the logarithm of the radius and the angle, a whole number of rooms round the middle
        float r = max(length(p), 0.02);
        float n = 2.0 * float(1 + lk(kv.w, 3.0, 2));
        z = vec2((atan(p.y, p.x) + rt) / 6.2831853 * n * 2.0 * room.x, log(r) * n * 2.0 * room.x / 6.2831853 + 0.3 * room.y);
        squeeze = n * 2.0 * room.x / (6.2831853 * r);
    } else if (k.w == 4) z = rot2(0.7853982) * p;
    vec2 q = (mirrorUV(z / (2.0 * room) + 0.5) - 0.5) * 2.0 * room;
    vec2 c = vec2(0.0), h = room, h0 = room;
    float id = 1.0, ed = 1.0, zoom = 0.7, scl = 1.0;
    vec2 at = q * zoom;                                   // the place in the photo, rewritten along with the parts
    int  deep = kv.y == 0 ? 3 : 2 + lk(kv.y, 11.0, 4);
    bool early = kv.y != 0 && lk(kv.y, 12.0, 2) == 1;
    for (int i = 0; i < 5; ++i) {
        if (i >= deep) break;
        if (i > 0 && early && partRnd(id, 3.0) < 0.3) break;
        float r = partRnd(id, 5.0), r2 = partRnd(id, 6.0);
        vec2 gl = gd * vec2(sin((0.6 + 0.8 * r) * t + 6.2831853 * r2), sin((0.6 + 0.8 * r2) * t + 6.2831853 * r));
        bool odd = i - 2 * (i / 2) == 1;
        int  rule = odd ? k.y : k.x;
        rewrite(rule, odd ? kv.y : kv.x, gl, h0.x > h0.y, c, h, q, id, ed);
        if (rule < 3) { float f = rule == 1 ? 0.34 : 0.5; if (h0.x > h0.y) h0.x *= f; else h0.y *= f; } else h0 *= 0.5;
        float n = partRnd(id, 7.0);
        vec2 m = c * zoom;                                // a part's own turns happen about its own middle
        if (k.z == 1) { float f = lv(kv.z, 1.0, 0.6, 0.8); at = (at - m) * f + m; scl *= f; }
        if (k.z == 2) { if (n < 0.4) at.x = 2.0 * m.x - at.x; else if (n < 0.8) at.y = 2.0 * m.y - at.y; }
        if (k.z == 3) { vec2 d = at - m; if (n < 0.7) d = n < 0.35 ? vec2(-d.y, d.x) : vec2(d.y, -d.x); at = d + m; }
    }
    vec2 uv = at;
    float n = partRnd(id, 8.0), n2 = partRnd(id, 9.0);
    if (k.z == 0) {
        scl = 0.5 / max(max(h.x, h.y), 0.04);             // the whole photo, as large as its part lets it be
        uv = (q - c) * scl * (n < 0.5 ? vec2(-1.0, 1.0) : vec2(1.0));
        scl /= zoom;
    }
    if (k.z == 4) { scl = lv(kv.z, 2.0, 0.7, 1.1); uv = (q - c) * scl * zoom + vec2(n, n2) * 2.0; }
    if (k.z == 5) {
        vec2 d = (q - c) / h;                             // -1..1: folded at one of its diagonals
        if (n < 0.5) d.x = -d.x;
        if (d.x < d.y) d = d.yx;
        scl = lv(kv.z, 3.0, 0.35, 0.6);
        uv = d * scl * mix(vec2(max(h0.x, h0.y)), h, 0.5) * 1.6 + 1.3 * vec2(n2, fract(7.0 * n2));
        scl *= 2.0;
    }
    uv += 0.5 + pan;
    float lod = clamp(log2(max(0.7 * scl * squeeze * 1024.0 / resolution.y, 1.0)), 0.0, 5.0);
    dep = photoDepthLod(uv, max(lod, 1.0));
    // the walls: a soft shadow, and in the last two pixels one colour for both sides, so a gliding wall moves in
    // fractions of a pixel instead of jumping from column to column
    float px = squeeze / resolution.y;
    float shade = smoothstep(0.0, 1.0, clamp(ed / (0.012 + 2.0 * px), 0.0, 1.0));
    float in1 = smoothstep(0.0, 1.0, clamp(ed / (2.2 * px), 0.0, 1.0));
    vec3 col = imgLod(uv, lod) * mix(1.0, 0.25 + 0.75 * shade, edge) * (0.9 + 0.2 * n2);
    return mix(0.45 * imgLod(p * 0.35 + 0.5 + pan, 7.0), col, in1);
}

void main()
{
    vec2 p = screenP();
    labWalk(seedP * 83.0, ivec4(6, 6, 6, 5), 1.0);
    float sw = clamp(audioSwell, 0.0, 1.0);
    float t = 0.16 * sceneTime + 3.0 * sceneAdvance;
    float gd = mix(0.5, 1.0, clamp(glideP, 0.0, 1.0)) * (0.7 + 0.3 * sw);
    float edge = mix(0.3, 0.9, clamp(edgeP, 0.0, 1.0));
    vec2 pan = 0.35 * vec2(sin(0.031 * sceneTime + 6.0 * seedP), cos(0.027 * sceneTime + 1.1));
    vec3 col = vec3(0.0);
    float ws = 0.0, dsum = 0.0;
    for (int i = 0; i < 4; ++i) {
        if (gLabW[i] > 0.002) {
            float d;
            col += gLabW[i] * grammarLook(gLabK[i], gLabV[i], p, t, gd, edge, 0.02 * sceneTime + 0.4 * audioPhase, pan, d);
            dsum += gLabW[i] * d;
            ws += gLabW[i];
        }
    }
    photoDepthOut(dsum / max(ws, 1e-3));
    finish(voiceRoles(max(col / max(ws, 1e-3), 0.0) * 1.2, screenP()));
}
