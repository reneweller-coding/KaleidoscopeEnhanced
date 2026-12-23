//@doc
 * @brief TWIST LAB: the photo as a twisty puzzle.  A chain here is no formula but a sequence of moves, one after the
 * other in time: every move takes a part of the plane -- discs on a honeycomb or a square lattice, strips, rings,
 * square tiles, hexagons, two overlapping wheels, one side of a fault line -- and turns or slides it by a fraction of
 * a full turn, rigidly, and the next move cuts through what the last one left.  Nothing is ever stretched, squeezed or
 * folded: every shard shows the photo at its own scale, only cut, turned and slid (a word in a group of piecewise
 * isometries, where the other chain labs compose maps that bend the plane).  The newest move turns whole discs in
 * plain sight; at the same time the oldest one still in force unwinds deep inside the mosaic, so the word is always
 * the same number of moves long, never starts over and never jumps.  The second stage writes the word (two moves in
 * turn, the commutator a b A B that leaves only small islands displaced, three moves, random moves, a word that goes
 * and comes back, moves of one to three steps) and its length (two to nine moves), the third the room it stands in
 * (the open plane, mirrored rooms, a six-fold or a four-fold kaleidoscope, a honeycomb of mirrors -- reflections are
 * rigid too), the fourth how a move is carried out (one at a time, in canon, as a wave from cell to cell, never quite
 * at rest).  The walk changes one stage at a time and
 * cross-fades; a new section changes all four.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance    -> the word goes on: the music's own advance makes the next move (integrated)
 *   audioSwell      -> how deep the shadow lies along the edge of a part that is turning
 *   audioSectionId/Age -> a new section re-rolls every stage (another puzzle, another word)
 *   voiceP          -> the voices' roles (voiceRoles()): kick, snare, hi-hat, melody, stereo, build-up and bar phase
 *                      each light a part of the picture of their own; 0 = none
 *
 * Knobs: seedP (the walk's seed), cellP (the size of the parts), turnP (how far a move turns), hueP.
//@params seedP cellP turnP
//@audio audioSwell
//@depth
//@body
/** The seed of the word's random letters. */
float gWord = 0.0;

/**  A random number of a move.
 *
 * @param i  The move's number in the word. (in)
 * @param j  The stream. (in)
 *
 * @return
 *   0..1, the same as long as the move is in force.
 **/
float moveRnd(int i, float j) { return hash21(vec2(float(i) * 1.37 + gWord, j * 7.31 + 2.3)); }

/**  How far a move has been carried out: it eases in, stays in force and eases out again when it is the oldest.
 *
 * @param age   The time since the move began, in moves. (in)
 * @param n     The word's length. (in)
 * @param ease  How many moves the turn takes. (in)
 *
 * @return
 *   0 (not begun, or unwound) .. 1 (in force).
 **/
float moveShare(float age, float n, float ease)
{
    return smoothstep(0.0, ease, age) * (1.0 - smoothstep(n, n + ease, age));
}

/**  The nearest centre of a honeycomb lattice.
 *
 * @param q  The place, in lattice spacings. (in)
 *
 * @return
 *   The centre.
 **/
vec2 hexCentre(vec2 q)
{
    const vec2 S = vec2(1.0, 1.7320508);
    vec2 a = S * floor(q / S + 0.5);
    vec2 b = S * (floor(q / S) + 0.5);
    return dot(q - a, q - a) < dot(q - b, q - b) ? a : b;
}

/**  Takes one move back at a place: where the picture stood before the move.
 *
 * @param kind   The puzzle, 0..7: discs on a honeycomb, discs on squares, strips, rings, square tiles, hexagons, two
 *               wheels, faults. (in)
 * @param vi     The puzzle's variant 0..99: sizes, overlaps, steps of a full turn. (in)
 * @param letter Which of the puzzle's moves, 0..2. (in)
 * @param i      The move's number in the word. (in)
 * @param pw     The move's signed number of steps. (in)
 * @param age    The time since the move began, in moves. (in)
 * @param n      The word's length. (in)
 * @param tm     The timing: x the ease in moves, y the spread of the parts' delays, z the tremble's depth, w its clock. (in)
 * @param cell   The size of the parts, in screen heights. (in)
 * @param p      The place. (in)
 * @param seam   The shadow along the edges of the parts that are turning, summed up. (inout)
 *
 * @return
 *   The place before the move.
 **/
vec2 moveBack(int kind, int vi, int letter, int i, float pw, float age, float n, vec4 tm, float cell, vec2 p, inout float seam)
{
    float L = float(letter);
    vec2 c = vec2(0.0);                                   // the part's centre
    float id = 0.0, sg = 1.0, ed = 1.0;                   // its number, its sense, the distance to its edge
    float ang = 0.0;                                      // the turn of one step
    vec2 sl = vec2(0.0);                                  // or the slide of one step
    if (kind == 0 || kind == 5) {
        float s = cell * (kind == 0 ? lv(vi, 1.0, 1.0, 1.5) : lv(vi, 1.0, 0.8, 1.2));
        vec2 off = vec2(L * 0.5, L * 0.2886751) + vec2(0.13, 0.31);
        vec2 h = hexCentre(p / s + off);
        c = (h - off) * s;
        vec2 d = p - c;
        id = h.x * 1.7 + h.y * 2.9;
        if (kind == 0) {
            ed = 0.5 * lv(vi, 2.0, 0.9, 1.0) * s - length(d);
            ang = 6.2831853 / float(3 + lk(vi, 3.0, 4));
        } else {
            vec2 a = abs(d);
            ed = 0.5 * s - max(a.x, 0.5 * a.x + 0.8660254 * a.y);
            ang = 1.0471976;
        }
    } else if (kind == 1 || kind == 4) {
        float s = cell * (kind == 1 ? lv(vi, 1.0, 1.0, 1.4) : lv(vi, 1.0, 0.7, 1.1));
        vec2 off = vec2(0.5 * mod(L, 2.0), 0.5 * floor(L * 0.5)) + 0.21;
        vec2 h = floor(p / s + off);
        c = (h + 0.5 - off) * s;
        vec2 d = p - c;
        id = h.x * 1.7 + h.y * 2.9;
        float par = mod(h.x + h.y, 2.0);
        ang = 1.5707963;
        if (kind == 1) {
            ed = 0.5 * lv(vi, 2.0, 0.9, 1.0) * s - length(d);
            sg = par > 0.5 ? -1.0 : 1.0;
            ang = 6.2831853 / float(4 + lk(vi, 3.0, 3));
        } else {
            ed = par > 0.5 ? 0.5 * s - max(abs(d.x), abs(d.y)) : -1.0;
        }
    } else if (kind == 2) {
        float w = cell * lv(vi, 1.0, 0.35, 0.65);
        float a = L * 3.14159265 / float(2 + lk(vi, 2.0, 2)) + lv(vi, 3.0, -0.3, 0.3);
        vec2 u = vec2(cos(a), sin(a));
        float x = dot(p, vec2(-u.y, u.x)) / w + 0.5;
        id = floor(x);
        sg = mod(id, 2.0) > 0.5 ? -1.0 : 1.0;
        ed = (0.5 - abs(fract(x) - 0.5)) * w;
        sl = u * w * lv(vi, 4.0, 0.7, 1.3);
    } else if (kind == 3) {
        float w = cell * lv(vi, 1.0, 0.3, 0.6);
        c = lv(vi, 2.0, 0.25, 0.5) * vec2(cos(2.0943951 * L + 0.5), sin(2.0943951 * L + 0.5));
        float x = length(p - c) / w;
        id = floor(x);
        sg = mod(id, 2.0) > 0.5 ? -1.0 : 1.0;
        ed = (0.5 - abs(fract(x) - 0.5)) * w;
        ang = 6.2831853 / float(5 + lk(vi, 3.0, 4));
    } else if (kind == 6) {
        float r = cell * lv(vi, 1.0, 1.0, 1.3);
        float dst = r / (vi == 0 ? 2.148961 : lv(vi, 2.0, 1.5, 2.3));   // 2.148961: five steps, and the islands are a fractal
        c = vec2(mod(L, 2.0) > 0.5 ? dst : -dst, L > 1.5 ? dst : 0.0);
        ed = r - length(p - c);
        sg = 1.0;
        ang = 6.2831853 / float(5 + lk(vi, 3.0, 4));
    } else {
        float a = 6.2831853 * moveRnd(i, 1.0);
        vec2 u = vec2(cos(a), sin(a));
        float x = dot(p, vec2(-u.y, u.x)) - 0.7 * (moveRnd(i, 2.0) - 0.5);
        sg = x > 0.0 ? 1.0 : -1.0;
        ed = abs(x);
        sl = 0.5 * u * cell * lv(vi, 1.0, 0.25, 0.6);
    }
    if (ed <= 0.0) { seam += 0.5 * exp(ed / 0.006) * 4.0 * moveShare(age, n, tm.x) * (1.0 - moveShare(age, n, tm.x)); return p; }
    float w = moveShare(age - tm.y * hash11(id * 0.37 + 1.7), n, tm.x);
    float f = w * (pw + tm.z * sin(tm.w + 2.4 * float(i - 7 * (i / 7)) + 1.3 * id));
    seam += exp(-ed / 0.006) * 4.0 * w * (1.0 - w);
    if (kind == 2 || kind == 7) return p - sg * f * sl;
    return c + rot2(sg * f * ang) * (p - c);
}

/**  The room the puzzle stands in: the plane folded by mirrors, rigidly.
 *
 * @param kind  The room, 0..4: none, mirrored rectangles, six wedges, four wedges, a honeycomb of mirrors. (in)
 * @param vi    The room's variant 0..99: its size, its turn. (in)
 * @param cell  The size of the puzzle's parts. (in)
 * @param rt    The slow turn of the wedges, in radians. (in)
 * @param p     The place. (in)
 *
 * @return
 *   The place in the room.
 **/
vec2 roomFold(int kind, int vi, float cell, float rt, vec2 p)
{
    if (kind == 0) return p;
    if (kind == 1) {
        vec2 room = vec2(lv(vi, 1.0, 0.7, 1.1), lv(vi, 2.0, 0.55, 0.85));
        return (mirrorUV(p / room + 0.5) - 0.5) * room;
    }
    if (kind == 2 || kind == 3) {
        float sec = kind == 2 ? 1.0471976 : 1.5707963;
        float r = length(p), a = atan(p.y, p.x) + rt;
        a = abs(mod(a + 0.5 * sec, sec) - 0.5 * sec);
        return r * vec2(cos(a), sin(a)) - vec2(lv(vi, 3.0, 0.1, 0.4), 0.05);
    }
    float s = lv(vi, 4.0, 0.7, 1.1);
    vec2 d = p - s * hexCentre(p / s);
    float a = atan(d.y, d.x);
    a = abs(mod(a + 0.5235988, 1.0471976) - 0.5235988);
    return length(d) * vec2(cos(a), sin(a)) - vec2(0.2 * s, 0.05);
}

/**  One look of the lab: the photo after the last moves of the word.
 *
 * @param k    The classes: x the puzzle, y the word (its variant: the length), z the room, w how a move is carried out. (in)
 * @param kv   The variants of those classes. (in)
 * @param p0   The place. (in)
 * @param t    The word's clock, in moves. (in)
 * @param cell The size of the parts. (in)
 * @param tn   How far a move turns, about 1. (in)
 * @param rt   The slow turn of the room's wedges. (in)
 * @param pan  The slow pan of the photo below the puzzle. (in)
 * @param sw   The swell. (in)
 * @param dep  The photo's depth where the colour is taken. (out)
 *
 * @return
 *   The colour.
 **/
vec3 twistLook(ivec4 k, ivec4 kv, vec2 p0, float t, float cell, float tn, float rt, vec2 pan, float sw, out float dep)
{
    int   n = kv.y == 0 ? 4 : 2 + lk(kv.y, 1.0, 8);       // the word's length: 2..9 moves in force
    vec4  tm = vec4(0.8, 0.0, 0.0, 0.0);
    if (k.w == 1) tm = vec4(lv(kv.w, 1.0, 2.0, 2.8), 0.0, 0.0, 0.0);
    if (k.w == 2) tm = vec4(lv(kv.w, 2.0, 0.9, 1.3), lv(kv.w, 3.0, 1.0, 1.6), 0.0, 0.0);
    if (k.w == 3) tm = vec4(lv(kv.w, 4.0, 1.4, 2.0), 0.0, lv(kv.w, 5.0, 0.1, 0.3), 1.1 * t);
    int   last = int(floor(t));
    float f = t - float(last);
    vec3  col = vec3(0.0);
    dep = 0.0;
    // the shards are photo at its own scale with hard cuts: four places in the pixel, so the cuts are smooth
    for (int s = 0; s < 4; ++s) {
        vec2 o = vec2(s == 0 ? 0.125 : (s == 1 ? -0.125 : (s == 2 ? 0.375 : -0.375)), s == 0 ? 0.375 : (s == 1 ? -0.375 : (s == 2 ? -0.125 : 0.125)));
        vec2 p = p0 + o / resolution.y;
        float seam = 0.0;
        p = roomFold(k.z == 0 && k.x == 6 ? 1 : k.z, kv.z, cell, rt, p);   // the two wheels never stand alone in the open plane
        for (int j = 0; j < 13; ++j) {
            if (j >= n + 4) break;
            int i = last - j;
            float pw = 1.0;
            int letter;
            int i4 = i - 4 * (i / 4), i6 = i - 6 * (i / 6);
            if (k.y == 0) letter = i - 2 * (i / 2);
            else if (k.y == 1) { letter = i - 2 * (i / 2); pw = i4 < 2 ? 1.0 : -1.0; }
            else if (k.y == 2) letter = i - 3 * (i / 3);
            else if (k.y == 3) { letter = int(min(floor(3.0 * moveRnd(i, 3.0)), 2.0)); pw = moveRnd(i, 4.0) < 0.5 ? 1.0 : -1.0; }
            else if (k.y == 4) { letter = i6 < 3 ? i6 : 5 - i6; pw = i6 < 3 ? 1.0 : -1.0; }
            else { letter = i - 2 * (i / 2); pw = 1.0 + floor(3.0 * moveRnd(i, 5.0)); }
            p = moveBack(k.x, kv.x, letter, i, pw * tn, float(j) + f, float(n), tm, cell, p, seam);
        }
        vec2 uv = p * 0.5 + 0.5 + pan;
        col += imgLod(uv, 0.0) * (1.0 - (0.3 + 0.35 * sw) * min(seam, 1.0));
        if (s == 0) dep = photoDepthLod(uv, 1.0);
    }
    return 0.25 * col;
}

void main()
{
    vec2 p = screenP();
    labWalk(seedP * 83.0, ivec4(8, 6, 5, 4), 1.0);
    gWord = floor(seedP * 97.0) + 3.0;
    float sw = clamp(audioSwell, 0.0, 1.0);
    float t = 64.0 + 0.1 * sceneTime + 2.2 * sceneAdvance;
    float cell = mix(0.26, 0.46, clamp(cellP, 0.0, 1.0));
    float tn = mix(0.7, 1.0, clamp(turnP, 0.0, 1.0));
    vec2 pan = 0.35 * vec2(sin(0.031 * sceneTime + 6.0 * seedP), cos(0.023 * sceneTime + 1.1)) + 0.1 * vec2(sin(0.6 * audioPhase), 0.0);
    vec3 col = vec3(0.0);
    float ws = 0.0, dsum = 0.0;
    for (int i = 0; i < 4; ++i) {
        if (gLabW[i] > 0.002) {
            float d;
            col += gLabW[i] * twistLook(gLabK[i], gLabV[i], p, t, cell, tn, 0.02 * sceneTime + 0.5 * audioPhase, pan, sw, d);
            dsum += gLabW[i] * d;
            ws += gLabW[i];
        }
    }
    photoDepthOut(dsum / max(ws, 1e-3));
    finish(voiceRoles(max(col / max(ws, 1e-3), 0.0) * 1.12, screenP()));
}
