//@doc
 * @brief METER LAB: the bar as geometry -- the picture divided by the counts of a metre into cells, one column to a
 * beat and one row to a bar of the eight-bar phrase, and each cell showing the photo in a mapping of its own: its
 * accented beats larger, its counts turned a step further, its windows moved. The vocabulary of metres is 4/4, 3/4,
 * 6/8, 5/4 (three and two), 7/8 (two, two and three), a three-against-four polyrhythm, the tresillo 3-3-2 and the
 * Euclidean rhythm E(5,8). A second stage chooses the cell mapping, a third how the counting shows (a glow on the
 * playing beat, accent contrast, a sweep that carries half a bar of filled cells, a fading trail), a fourth the
 * layout (a grid, rings, a slanted grid, a spiral). The counting itself comes from the music's beat, bar and phrase
 * phases, which are continuous, so every glow rises and falls without a jump; the cells keep their place. It plays in
 * acts (labActs()): every act shows another class in every stage and stands in a room of its own -- a plane, a
 * ground, balls, cloth, panels --, and a new section of the music brings another look.
 *
 * Audio Reactivity (structure, not only light):
 *   audioBeatPhase, audioBarPhase, audioPhrasePos -> the counting: which beat, bar and phrase position glows
 *   audioSwell      -> the contrast of the glow and the mapping's spread
 *   audioPhase      -> the windows' slow drift (integrated)
 *   audioSectionId/Age -> a new section re-rolls every stage (a new metre, a new mapping)
 *
 *   voiceP          -> the voices' roles (voiceRoles(), plan 26.11.2026): kick, snare, hi-hat, melody, stereo,
 *                      build-up and bar phase each light a part of the picture of their own; 0 = as before
 *   depthLook 4     -> the subject anchor (plan M2, 26.11.2026): each photo is sampled shifted by its own
 *                      subject's offset from the centre (photoFocus; none without a sure subject), so the
 *                      lab's centre shows the subject; 0 = the old look
 *   depthLook 6     -> the anchor and frequency by depth (freqDepth(), plan P3, 27.11.2026): the bass brightens
 *                      the photo's near layer, the mids raise the colour of its middle layer, the highs set
 *                      fine round glints into its far layer; light and colour only; depthVar = its variant
 * Knobs: seedP (the acts' seed), rowsP (how many bars show), spreadP (how far the cells' windows differ), hueP.
//@params seedP rowsP spreadP
//@audio audioSwell audioBeatPhase audioBarPhase audioPhrasePos
//@depth
//@body
uniform float depthLook;   // 4: the subject anchor (plan M2) -- each photo is sampled around its own subject; 6: the anchor and frequency by depth (plan P3); 0: the old look
uniform float depthVar;    // the variant of look 6, 0..99: freqDepth()'s constants; 0 = the middle of every range
float gPhD = 0.0;   // the photo's depth at the look's photo lookup, 0 far .. 1 near (photoDepthLod)
/**  The metre's beats per bar.
 *
 * @param m  The metre, 0..7. (in)
 *
 * @return
 *   The number of columns.
 **/
float meterBeats(int m)
{
    return m == 0 ? 4.0 : (m == 1 ? 3.0 : (m == 2 ? 6.0 : (m == 3 ? 5.0 : (m == 4 ? 7.0 : (m == 5 ? 12.0 : 8.0)))));
}

/**  The accent of a beat in a metre.
 *
 * @param m   The metre, 0..7. (in)
 * @param vi  The metre's variant 0..99: where the bar starts and how hard the accents are. (in)
 * @param j0  The beat, 0-based. (in)
 *
 * @return
 *   The accent, 0..1.
 **/
float meterAccent(int m, int vi, float j0)
{
    float j = mod(j0 + float(lk(vi, 2.0, 3)), meterBeats(m));
    float r = j;
    float a;
    if (m == 0) a = j < 0.5 ? 1.0 : (j > 1.5 && j < 2.5 ? 0.7 : 0.35);
    else if (m == 1) a = j < 0.5 ? 1.0 : 0.35;
    else if (m == 2) a = j < 0.5 ? 1.0 : (j > 2.5 && j < 3.5 ? 0.7 : 0.3);
    else if (m == 3) a = j < 0.5 ? 1.0 : (j > 2.5 && j < 3.5 ? 0.7 : 0.3);
    else if (m == 4) a = j < 0.5 ? 1.0 : ((j > 1.5 && j < 2.5) || (j > 3.5 && j < 4.5) ? 0.65 : 0.3);
    else if (m == 5) a = mod(r, 4.0) < 0.5 ? 1.0 : (mod(r, 3.0) < 0.5 ? 0.8 : 0.25);
    else if (m == 6) a = (j < 0.5 || (j > 2.5 && j < 3.5) || (j > 5.5 && j < 6.5)) ? 1.0 : 0.25;
    else a = (j < 0.5 || (j > 1.5 && j < 3.5) || (j > 4.5 && j < 6.5)) ? 1.0 : 0.25;
    return pow(a, lv(vi, 1.0, 0.5, 1.5));
}

/**  One look of the lab.
 *
 * @param k    The classes: x the metre, y the cell mapping, z the way the counting shows, w the layout. (in)
 * @param kv   The variants of those classes (the constants of each). (in)
 * @param p    The place. (in)
 * @param t    The clock. (in)
 * @param nr   The number of bars shown (rows), a whole number. (in)
 * @param sp   How far the cells' windows differ, 0..1. (in)
 * @param sw   The swell. (in)
 *
 * @return
 *   The colour.
 **/
vec3 meterLook(ivec4 k, ivec4 kv, vec2 p, float t, float nr, float sp, float sw)
{
    float nb = meterBeats(k.x);
    float X = p.x / 1.7778 + 0.5;
    float Y = p.y + 0.5;
    float bx, by;
    float rad = lv(kv.w, 1.0, 1.0, 2.0);
    if (k.w == 0) { bx = X * nb; by = Y * nr; }
    else if (k.w == 1) { bx = (atan(p.y, p.x) / 6.2831853 + 0.5) * nb; by = length(p) * nr * rad; }
    else if (k.w == 2) { bx = (X + lv(kv.w, 2.0, 0.15, 0.55) * Y) * nb; by = (Y - lv(kv.w, 3.0, 0.1, 0.3) * X) * nr + 0.5; }
    else { float r = length(p); bx = (atan(p.y, p.x) / 6.2831853 + 0.5) * nb + r * lv(kv.w, 4.0, 0.8, 2.2) * nb; by = r * nr * rad; }
    float j = floor(bx);
    float i = floor(by);
    vec2 f = vec2(fract(bx), fract(by)) - 0.5;
    vec2 cs = vec2(1.7778 / nb, 1.0 / nr);
    f *= cs / max(cs.x, cs.y);                       // a window that keeps the photo's proportions
    float jj = j - nb * floor(j / nb);
    float ii = i - nr * floor(i / nr);
    float acc = meterAccent(k.x, kv.x, jj);
    float h = hash21(vec2(jj + 3.0, ii + 7.0));
    // the counting
    float pb = audioBarPhase * nb;
    float dj = abs(jj + 0.5 - pb);
    dj = min(dj, nb - dj);
    float glowB = exp(-dj * dj / lv(kv.z, 1.0, 0.25, 0.65));
    float pr = audioPhrasePos * nr;
    float di = abs(ii + 0.5 - pr);
    di = min(di, nr - di);
    float glowR = exp(-di * di / lv(kv.z, 2.0, 0.7, 1.7));
    // the cell's window
    vec2 uvc = vec2(X, Y) * 0.8 + 0.1;
    float sz = lv(kv.y, 12.0, 0.3, 0.6);
    float ang = 0.0;
    vec2 off = vec2(0.0);
    float par = (jj - 2.0 * floor(jj * 0.5)) > 0.5 ? -1.0 : 1.0;
    if (k.y == 0) sz = (lv(kv.y, 1.0, 0.15, 0.45) + lv(kv.y, 2.0, 0.5, 1.1) * (1.0 - acc)) * (lv(kv.y, 3.0, 0.4, 0.8) + lv(kv.y, 4.0, 0.3, 0.7) * sp);
    else if (k.y == 1) ang = sp * ((jj + 1.0) * lv(kv.y, 5.0, 0.2, 0.56) + ii * lv(kv.y, 6.0, 0.05, 0.15)) + lv(kv.y, 7.0, 0.0, 0.08) * t;
    else if (k.y == 2) off = sp * (hash22(vec2(jj, ii) + 5.0) - 0.5) * lv(kv.y, 8.0, 0.3, 0.9);
    else if (k.y == 3) f.x *= mix(1.0, par, sp);
    else if (k.y == 4) off = lv(kv.y, 9.0, 0.1, 0.3) * sp * vec2(sin(lv(kv.y, 10.0, 0.1, 0.3) * t + 0.9 * jj), cos(lv(kv.y, 13.0, 0.08, 0.26) * t + 0.6 * ii));
    else { uvc = vec2(0.5); sz = lv(kv.y, 11.0, 0.6, 1.2); }
    vec2 uv = uvc + off + rot2(ang) * (f * sz);
    vec2 puv = uv;
    float plod = 0.4 + gLabLod;
    vec3 col;
    if (depthLook > 3.5) {   // the subject anchor (plan M2); without it the colour stays bit for bit
        vec4 aq = imgDepthOff(puv, anchorOff(photoFocus.xy, photoSubject.y, photoDepthAmt.x),
                              anchorOff(photoFocus.zw, photoSubject.w, photoDepthAmt.y), plod);
        gPhD = aq.w;
        col = aq.rgb;
    } else {
        gPhD = photoDepthLod(puv, plod);   // the depth where the colour is taken (26.11.2026)
        col = labImg(puv, plod);
    }
    float m = 1.0;
    float st = 0.6 + 0.5 * sw;
    if (k.z == 0) m = lv(kv.z, 3.0, 0.25, 0.65) + lv(kv.z, 4.0, 0.65, 1.25) * st * glowB * (0.6 + 0.4 * glowR);
    else if (k.z == 1) { col = mix(vec3(luma(col)), col, lv(kv.z, 5.0, 0.1, 0.5) + lv(kv.z, 6.0, 0.5, 1.3) * acc); m = lv(kv.z, 7.0, 0.4, 0.8) + lv(kv.z, 8.0, 0.3, 0.7) * acc * st; }
    // the beats since the count passed the cell's middle, 0 .. nb: both looks below are 0 at both ends, so a cell
    // never switches -- the sweep filled to the bar line and emptied every cell at the downbeat, the trail lit a cell
    // in one frame (MeterLab, the jump screening of the labs, 02.12.2026)
    float dc = mod(pb - (jj + 0.5) + nb, nb);
    if (k.z == 2) {   // a sweep: the half bar behind the count is filled
        float fill = smoothstep(0.0, 1.0, dc) * (1.0 - smoothstep(0.5 * nb - 1.0, 0.5 * nb + 1.0, dc));
        m = lv(kv.z, 9.0, 0.2, 0.6) + lv(kv.z, 10.0, 0.5, 1.3) * fill * (0.7 + 0.3 * glowR);
    } else if (k.z == 3) {   // a trail: lit over one count, faded to nothing when the count comes round (lit over a
                             // third of a count, a spiral arm -- a fifth of the picture -- flashed with every beat)
        float c = lv(kv.z, 11.0, 1.5, 3.5) / max(nb * 0.5, 1.0);
        float tr = smoothstep(0.0, 1.0, dc) * max(exp(-c * dc) - exp(-c * nb), 0.0) / max(1.0 - exp(-c * nb), 1e-3);
        m = lv(kv.z, 9.0, 0.2, 0.6) + lv(kv.z, 4.0, 0.65, 1.25) * st * tr * (0.7 + 0.3 * glowR);
    }
    return col * m;
}

void main()
{
    vec2 p = screenP();
    labActs(seedP * 83.0, ivec4(8, 6, 4, 4), LabRoomsPlain, p);
    float sw = clamp(audioSwell, 0.0, 1.0);
    float nr = floor(4.0 + 4.99 * clamp(rowsP, 0.0, 1.0));
    float sp = clamp(0.25 + 0.55 * clamp(spreadP, 0.0, 1.0) + 0.3 * sw, 0.0, 1.0);
    float t = sceneTime * 0.6 + 4.0 * audioPhase;
    vec3 col = vec3(0.0);
    float ws = 0.0;
    float dsum = 0.0;   // the looks' photo depth, weighted like their colours
    for (int i = 0; i < 4; ++i) {
        if (gLabW[i] > 0.002) {
            vec3 lt;
            vec2 q = labStand(i, p, lt);
            col += gLabW[i] * labShown(i, meterLook(gLabK[i], gLabV[i], q, t, nr, sp, sw), lt, p);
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
