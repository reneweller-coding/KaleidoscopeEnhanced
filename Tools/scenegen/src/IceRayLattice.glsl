//@doc
 * @brief ICE RAY LATTICE: the windows with cracked-ice lattices, as a window that never comes to rest.  A pane is
 * split by a slanted lead bar, each part by another across it, and once more, down to a handful of corners.  The bars
 * glide: in every pane they come out of one side, cross it and go into the other, so on one side the glass is pressed to a
 * splinter and gone while on the other a new piece opens, at all three sizes at once and in every pane its own way.  A
 * bar's two ends run at slightly different times, which gives the slant, the triangles and the kites.  Every piece of glass
 * keeps its colour and its piece of the photo's world for life; a light stands behind the window.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance   -> the bars' glide (integrated)
 *   audioSwell     -> how strongly the bars slant
 *   audioBassSlow  -> how thick the lead is
 *
 * Knobs: sizeP (the panes' size), manyP (how many pieces a pane has), pairP (how far the glasses' colours lie apart), hueP.
//@params sizeP manyP pairP
//@audio audioSwell audioBassSlow
//@body
/**  A corner of the great panes: it wanders on a small orbit.
 *
 * @param c  The corner's place in the lattice. (in)
 *
 * @return
 *   Where it is now.
 **/
vec2 cornerAt(vec2 c)
{
    vec2 h = hash22(c + 71.0) * 6.2831853;
    return c + 0.27 * vec2(cos(0.13 * sceneTime + h.x), sin(0.11 * sceneTime + h.y));
}

/**  On which side of a line a place lies, and how far.
 *
 * @param q  The place. (in)
 * @param a  The line's one point. (in)
 * @param b  The line's other point. (in)
 *
 * @return
 *   The distance, above zero to the left of the way from a to b.
 **/
float sideOf(vec2 q, vec2 a, vec2 b)
{
    vec2 e = b - a;
    return (e.x * (q.y - a.y) - e.y * (q.x - a.x)) / max(length(e), 1e-4);
}

/**  How far along its two rails a gliding bar stands.
 *
 * @param k     The bar's number. (in)
 * @param name  The pane's name. (in)
 * @param run   The pane's clock, in bars. (in)
 * @param many  How many bars the pane holds. (in)
 *
 * @return
 *   The places on the one rail and on the other, 0..1.
 **/
vec2 barAt(int k, float name, float run, float many)
{
    float lean = 0.62 + 0.3 * clamp(audioSwell, 0.0, 1.0);
    vec2  h = hash22(vec2(float(k) * 1.37 + 0.5, 97.0 * name + 3.0)) - 0.5;
    return clamp((float(k) + 0.5 + lean * h - run) / many, 0.0, 1.0);
}

void main()
{
    float big = 1.95 - 0.5 * clamp(sizeP, 0.0, 1.0);           // great panes over the window's height
    float lean = 0.25 + 0.011 * sceneTime;
    vec2  q = rot2(-lean) * screenP() * big + vec2(0.03, 0.02) * sceneTime + vec2(0.06, -0.05) * audioAdvance;
    float px = big / resolution.y;
    // the great pane round this place
    vec2  base = floor(q), a, b, c, d, cell = base;
    for (int i = 0; i < 9; ++i) {
        vec2 t = base + vec2(float(i - i / 3 * 3), float(i / 3)) - 1.0;
        a = cornerAt(t); b = cornerAt(t + vec2(1.0, 0.0)); c = cornerAt(t + vec2(1.0, 1.0)); d = cornerAt(t + vec2(0.0, 1.0));
        if (sideOf(q, a, b) >= 0.0 && sideOf(q, b, c) >= 0.0 && sideOf(q, c, d) >= 0.0 && sideOf(q, d, a) >= 0.0) { cell = t; break; }
    }
    float name = hash21(cell + 7.0);
    float lead = 0.021 + 0.017 * clamp(audioBassSlow, 0.0, 1.0);
    // the nearest bar: how far beyond its edge, how thick it is, and the way from it
    float near1 = 1e3, thick = lead, over = 0.0;
    vec2  from = vec2(0.0, 1.0);
    vec2  v0 = a, v1 = b;
    for (int i = 0; i < 4; ++i) {
        vec2  s = i == 0 ? a : i == 1 ? b : i == 2 ? c : d, e = i == 0 ? b : i == 1 ? c : i == 2 ? d : a;
        float w = sideOf(q, s, e);
        if (w - lead < near1) { near1 = w - lead; thick = lead; over = w; from = normalize(vec2(s.y - e.y, e.x - s.x) + 1e-6); }
    }
    vec2 mid = 0.25 * (a + b + c + d);
    for (int l = 0; l < 3; ++l) {
        float many = (l == 0 ? 1.35 : l == 1 ? 1.2 : 0.95) + 0.5 * clamp(manyP, 0.0, 1.0) + 0.3 * fract(name * 53.0);
        float own = lead * (l == 0 ? 0.8 : l == 1 ? 0.62 : 0.48);
        float run = (0.10 - 0.012 * float(l)) * sceneTime + 0.17 * audioAdvance + 19.0 * fract(name * 31.7);
        int   k = int(floor(run)) - 1;
        vec2  t0 = vec2(0.0), t1 = vec2(1.0);
        int   piece = k;
        for (int i = 0; i < 6; ++i) {                         // between which two bars?
            vec2  t = barAt(k + i, name, run, many);
            if (sideOf(q, mix(a, b, t.x), mix(d, c, t.y)) > 0.0) { t1 = t; break; }
            t0 = t;
            piece = k + i + 1;
        }
        vec2 p0 = mix(a, b, t0.x), p1 = mix(a, b, t1.x), p2 = mix(d, c, t1.y), p3 = mix(d, c, t0.y);
        float w0 = -sideOf(q, p0, p3), w1 = sideOf(q, p1, p2);
        // a bar swells as it leaves the pane's side, and thins again before the other
        vec2  m0 = min(t0, 1.0 - t0), m1 = min(t1, 1.0 - t1);
        float own0 = own * smoothstep(0.0, 0.2, max(m0.x, m0.y)) + 1e-4, own1 = own * smoothstep(0.0, 0.2, max(m1.x, m1.y)) + 1e-4;
        if (w0 - own0 < near1) { near1 = w0 - own0; thick = own0; over = w0; from = normalize(vec2(p3.y - p0.y, p0.x - p3.x) + 1e-6); }
        if (w1 - own1 < near1) { near1 = w1 - own1; thick = own1; over = w1; from = normalize(vec2(p1.y - p2.y, p2.x - p1.x) + 1e-6); }
        name = hash21(vec2(float(piece) * 0.73 + 0.5, 61.0 * name + 1.7));
        // the piece, a quarter turned: the next bars cross it the other way
        a = p1; b = p2; c = p3; d = p0;
        mid = 0.25 * (a + b + c + d);
    }
    float fh = famHue(), apart = 0.16 + 0.3 * clamp(pairP, 0.0, 1.0);
    float uvScale = 0.42;
    vec3  photo = richOf(vec2(fract(name * 17.3), fract(name * 91.7)) + rot2(6.2831853 * fract(name * 41.3)) * (q - mid) * uvScale, clamp(log2(1024.0 * uvScale * px) + 0.5, 0.5, 5.0));
    float lum = luma(photo), pick = fract(name * 7.31);
    vec3  tint = pick < 0.34 ? famCol(fh, 0.2) : pick < 0.6 ? famCol(fract(fh + apart), 0.5) : pick < 0.8 ? famLight(fh, 0.6, 0.7) : famCol(fract(fh + 0.5 * apart), 0.8) * 0.42;
    // the light behind: broad and slow, brighter where the photo's world is
    float back = luma(imgLod(0.35 * screenP() + 0.5 + vec2(0.013, 0.009) * sceneTime, 6.0));
    vec3  col = mix(photo, tint * (0.25 + 1.25 * lum), 0.62) * (0.75 + 0.7 * back);
    col *= 0.62 + 0.5 * smoothstep(0.0, 0.16, near1);         // the glass is darker at the lead
    float edge = 1.0 - smoothstep(0.0, 0.02, near1);
    vec2  lamp = vec2(-0.6, 0.8);
    col *= 1.0 + 0.55 * edge * -dot(rot2(lean) * from, lamp);
    // the lead: round, and lit from the upper left
    float round1 = clamp(1.0 - over / thick, 0.0, 1.0);
    vec3  bar = famLight(fh, 0.5, 0.6) * (0.12 + 0.3 * round1 + 0.75 * max(dot(rot2(lean) * from, lamp), 0.0) * (1.0 - round1));
    col = mix(bar, col, smoothstep(-px, px, near1));
    finish(col);
}
