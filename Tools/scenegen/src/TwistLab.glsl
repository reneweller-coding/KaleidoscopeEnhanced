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
 * and comes back, moves of one to three steps) and its length (two to nine moves), the third how a move is carried
 * out (one at a time, in canon, as a wave from cell to cell, never quite at rest) and what the shards show (the photo,
 * the photo lit by each shard's own tilt, or here and there the second photo), the fourth the room the puzzle stands in
 * (labRoom(): open, near by, a ground, a shaft, balls, drums, cloth, panels, sheets, two kinds of mirrors).  A look is an
 * act: it breaks out of the whole photo or comes in along an edge, and gives way to the next one the same way
 * (labActs()).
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

/**  One look of the lab: the photo after the last moves of the word.
 *
 * @param k    The classes: x the puzzle, y the word (its variant: the length), z how a move is carried out and what the
 *             shards show, w the room. (in)
 * @param kv   The variants of those classes. (in)
 * @param p0   The place. (in)
 * @param t    The word's clock, in moves. (in)
 * @param cell The size of the parts. (in)
 * @param tn   How far a move turns, about 1. (in)
 * @param am   How far the look has left the whole photo. (in)
 * @param pan  The slow pan of the photo below the puzzle. (in)
 * @param sw   The swell. (in)
 * @param dep  The photo's depth where the colour is taken. (out)
 *
 * @return
 *   The colour.
 **/
vec3 twistLook(ivec4 k, ivec4 kv, vec2 p0, float t, float cell, float tn, float am, vec2 pan, float sw, out float dep)
{
    int   n = kv.y == 0 ? 4 : 2 + lk(kv.y, 1.0, 8);       // the word's length: 2..9 moves in force
    vec4  tm = vec4(0.8, 0.0, 0.0, 0.0);
    int   way = k.z - 4 * (k.z / 4), show = k.z == 0 ? 0 : k.z - 3 * (k.z / 3);   // how a move is made; plain, facets, two photos
    if (way == 1) tm = vec4(lv(kv.z, 1.0, 2.0, 2.8), 0.0, 0.0, 0.0);
    if (way == 2) tm = vec4(lv(kv.z, 2.0, 0.9, 1.3), lv(kv.z, 3.0, 1.0, 1.6), 0.0, 0.0);
    if (way == 3) tm = vec4(lv(kv.z, 4.0, 1.4, 2.0), 0.0, lv(kv.z, 5.0, 0.1, 0.3), 1.1 * t);
    vec3  lt;
    vec2  z = labUpright(labRoom(k.w, kv.w, p0, lt));
    int   last = int(floor(t));
    float f = t - float(last);
    vec3  col = vec3(0.0);
    dep = 0.0;
    // the shards are photo at its own scale with hard cuts: four places in the pixel, so the cuts are smooth
    for (int s = 0; s < 4; ++s) {
        vec2 o = vec2(s == 0 ? 0.125 : (s == 1 ? -0.125 : (s == 2 ? 0.375 : -0.375)), s == 0 ? 0.375 : (s == 1 ? -0.375 : (s == 2 ? -0.125 : 0.125)));
        vec2 p = z + o * lt.y / resolution.y;
        float seam = 0.0;
        vec2 at = p;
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
        vec2 uv = mix(labWhole(p0 + o / resolution.y), p * 0.5 + 0.5 + pan, am);
        float lod = max(log2(max(lt.y, 1.0)) * am, 0.0);
        vec3 c = imgLod(uv, lod);
        // what a shard shows: the photo, the photo in the light of its own tilt, or the second photo where the moves took it far
        vec2 gone = p - at;
        if (show == 2) c = mix(c, imgB(uv, lod), am * smoothstep(0.34, 0.5, length(gone)));   // the way itself: it grows as the shard moves, no draw
        if (show == 1) c *= 1.0 + am * 0.45 * sin(5.0 * gone.x + 1.3) * cos(4.0 * gone.y - 0.4);
        col += c * (1.0 - (0.3 + 0.35 * sw) * am * min(seam, 1.0));
        if (s == 0) dep = photoDepthLod(uv, 1.0);
    }
    dep = labDepth(dep, lt, am);
    return labLit(0.25 * col, lt, p0, am);
}

void main()
{
    vec2 p = screenP();
    labActs(seedP * 83.0, ivec4(8, 6, 7, LabRooms), p);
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
            gLabGo = gLabT[i];
            col += gLabW[i] * twistLook(gLabK[i], gLabV[i], p, t, cell, tn, gLabAm[i], pan, sw, d);
            dsum += gLabW[i] * d;
            ws += gLabW[i];
        }
    }
    photoDepthOut(dsum / max(ws, 1e-3));
    finish(voiceRoles(max(col / max(ws, 1e-3), 0.0) * 1.12 * gLabShade, screenP()));
}
