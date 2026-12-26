//@doc
 * @brief KALEIDO ALCHEMY: mirrors that do not only turn the picture round but change what it is made of.  In the star in the
 * middle stands the photo; in its reflection the photo has become stained glass, in the reflection's reflection a copperplate
 * engraving, then threads of gold on dark cloth, and at the far end of the tube star dust.  Every change of matter lies
 * exactly on a mirror.  The order wanders slowly outwards and back, so each star passes through several matters.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance     -> the wave of change runs on (integrated)
 *   audioPhase       -> the photo turns behind the mirrors (integrated)
 *   audioHarmAdvance -> chord changes carry the chamber on to another part of the photo (integrated)
 *   audioSwell       -> the light behind the glass and on the gold
 *   audioHat         -> glints in the star dust
 *
 * Knobs: tubeP (the triangle: stars of six, of eight or of twelve), sizeP (how large the stars are), orderP (how soon the
 * matter changes on the way out), pieceP (how much of the photo a star shows), hueP.
//@params tubeP sizeP orderP pieceP
//@audio audioSwell audioHat audioHarmAdvance
//@body
/**  A star's place on the photo for a place between the mirrors, as mirrorChamber() gives it.
 *
 * @param q     The place in the chamber, 1 on the circle that holds it. (in)
 * @param k     The chamber's radius on the photo. (in)
 * @param turn  The chamber's turn. (in)
 * @param c     Its middle on the photo. (in)
 *
 * @return
 *   The place on the photo.
 **/
vec2 mirrorSpot(vec2 q, float k, float turn, vec2 c) { return c + k * (rot2(turn) * q); }

/**  Stained glass: panes of one colour each, the photo's colour there, in lead.
 *
 * @param q     The place in the chamber. (in)
 * @param px    A pixel's size there. (in)
 * @param k     The chamber's radius on the photo. (in)
 * @param turn  Its turn. (in)
 * @param c     Its middle on the photo. (in)
 * @param mean  What the chamber shows on the mean. (in)
 *
 * @return
 *   The light.
 **/
vec3 mirrorPanes(vec2 q, float px, float k, float turn, vec2 c, vec3 mean)
{
    const float Many = 5.5;
    vec2 g = q * Many, i = floor(g), f = g - i, near = vec2(0.0), at = vec2(0.0);
    float best = 9.0, edge = 9.0;
    for (int n = 0; n < 9; ++n) {
        vec2 o = vec2(n % 3, n / 3) - 1.0, d = o + 0.12 + 0.76 * hash22(i + o) - f;
        float l = dot(d, d);
        if (l < best) { best = l; near = d; at = o; }
    }
    for (int n = 0; n < 25; ++n) {
        vec2 o = at + vec2(n % 5, n / 5) - 2.0, d = o + 0.12 + 0.76 * hash22(i + o) - f, e = d - near;
        if (dot(e, e) > 1e-5) edge = min(edge, dot(0.5 * (near + d), normalize(e)));
    }
    vec3 pane = mirrorShine(mirrorTap(mirrorSpot((g + near) / Many, k, turn, c), max(log2(1024.0 * k * 0.55 / Many), 0.0)), mean);
    vec3 streak = mirrorShine(mirrorTap(mirrorSpot(q, k, turn, c), max(log2(1024.0 * k * 0.10), 0.0)), mean);
    float w = 0.055, soft = 0.75 * Many * px;
    vec3 col = mix(pane, streak, 0.35);
    float l = luma(col);
    col = max(mix(vec3(l), col, 1.55), 0.0) * (0.95 + 0.35 * audioSwell) * mix(0.78, 1.12, smoothstep(w, w + 0.22, edge));
    float lead = 1.0 - smoothstep(w - soft, w + soft, edge);
    return mix(col, vec3(0.035, 0.032, 0.036) + 0.10 * smoothstep(0.6 * w, 0.0, edge), lead);
}

/**  A copperplate engraving: lines that swell where the photo is dark and bend over its forms, crossed in the deep shades.
 *
 * @param q     The place in the chamber. (in)
 * @param px    A pixel's size there. (in)
 * @param at    The place on the photo. (in)
 * @param k     The chamber's radius on the photo. (in)
 * @param mean  What the chamber shows on the mean. (in)
 *
 * @return
 *   The light.
 **/
vec3 mirrorEngraved(vec2 q, float px, vec2 at, float k, vec3 mean)
{
    const float Lines = 26.0;
    float m = max(log2(1024.0 * k * 0.035), 0.0), l = luma(mirrorShine(mirrorTap(at, m), mean)), form = luma(mirrorShine(mirrorTap(at, m + 2.0), mean));
    float tone = clamp(0.92 - 1.15 * l, 0.05, 0.85), soft = max(1.2 * Lines * px, 0.02);
    float a = dot(q, vec2(0.86, 0.51)) * Lines + 2.2 * form, b = dot(q, vec2(-0.39, 0.92)) * Lines + 1.6 * form;
    float x = abs(fract(a) - 0.5), y = abs(fract(b) - 0.5);
    float ink = smoothstep(0.5 - 0.42 * tone - soft, 0.5 - 0.42 * tone + soft, x);
    float cross = clamp(1.6 * (tone - 0.5), 0.0, 0.8);
    ink = max(ink, step(0.001, cross) * smoothstep(0.5 - 0.36 * cross - soft, 0.5 - 0.36 * cross + soft, y));
    // printed in the photo's own colours: a deep ink on a light paper, both with the hue of the place
    vec3 h = mirrorShine(mirrorTap(at, m + 1.5), mean);
    h = mix(mean, h, smoothstep(0.02, 0.12, luma(h))); h /= max(max(h.r, max(h.g, h.b)), 0.03);
    vec3 paper = mix(vec3(1.0, 0.94, 0.83), h, 0.45);
    return mix(paper, h * h * (0.06 + 0.42 * h), min(ink, 1.0) * 0.96);
}

/**  Threads of gold laid along the photo's heights, on dark cloth.
 *
 * @param q     The place in the chamber. (in)
 * @param at    The place on the photo. (in)
 * @param step1 A pixel's size on the photo. (in)
 * @param k     The chamber's radius on the photo. (in)
 * @param mean  What the chamber shows on the mean. (in)
 *
 * @return
 *   The light.
 **/
vec3 mirrorThread(vec2 q, vec2 at, float step1, float k, vec3 mean)
{
    vec3 h = mirrorHill(at, log2(1024.0 * k * 0.11));
    const float Threads = 5.0;
    float g = max(length(h.yz), 1e-4), x = h.x * Threads, d = (abs(fract(x) - 0.5)) / (Threads * g);       // on the photo, from the thread's middle
    float w = 0.0125 * k / 0.3 + 0.6 * step1, wide = min(w, 0.32 / (Threads * g));
    float on = 1.0 - smoothstep(wide - step1, wide + step1, d);
    vec2 n = h.yz / g * sign(fract(x) - 0.5) * clamp(d / wide, 0.0, 1.0);
    vec2 lamp = vec2(cos(0.13 * sceneTime), sin(0.13 * sceneTime));
    float shine = 0.68 + 0.40 * dot(n, lamp) + 0.9 * pow(clamp(1.0 - length(n - 0.45 * lamp), 0.0, 1.0), 3.0) * (0.7 + 0.8 * audioSwell);
    vec3 photo = mirrorShine(mirrorTap(at, max(log2(1024.0 * k * 0.12), 0.0)), mean);
    vec3 gold = mix(vec3(1.0, 0.74, 0.34), photo / max(max(photo.r, max(photo.g, photo.b)), 0.05), 0.25);
    float weave = 0.85 + 0.15 * sin(140.0 * q.x) * sin(140.0 * q.y) * (1.0 - smoothstep(0.004, 0.012, step1 / k));
    vec3 cloth = mirrorShade(photo, mean, 0.42) * weave;
    float under = 1.0 - 0.6 * (1.0 - smoothstep(wide, 2.6 * wide, d));                                       // the thread's shadow on the cloth
    return mix(cloth * under, gold * shine, on * (1.0 - smoothstep(0.25, 0.45, wide * Threads * g)));
}

/**  Star dust: round grains of many sizes in the photo's colours, over its faint afterglow.
 *
 * @param q     The place in the chamber. (in)
 * @param px    A pixel's size there. (in)
 * @param k     The chamber's radius on the photo. (in)
 * @param turn  Its turn. (in)
 * @param c     Its middle on the photo. (in)
 * @param mean  What the chamber shows on the mean. (in)
 *
 * @return
 *   The light.
 **/
vec3 mirrorDust(vec2 q, float px, float k, float turn, vec2 c, vec3 mean)
{
    vec3 col = mirrorShade(mirrorShine(mirrorTap(mirrorSpot(q, k, turn, c), max(log2(1024.0 * k * 0.16), 0.0)), mean), mean, 0.30);
    float many = 11.0;
    for (int s = 0; s < 3; ++s) {
        vec2 g = rot2(0.7 + float(s)) * q * many, i = floor(g);
        for (int n = 0; n < 9; ++n) {
            vec2 o = i + vec2(n % 3, n / 3) - 1.0, h = hash22(o + 31.0 * float(s)), at = o + h;
            float big = 0.05 + 0.15 * h.x * h.x * h.y, d = length(g - at), soft = max(many * px, 0.012);
            if (d > 6.0 * big + soft) continue;
            vec3 light = mirrorShine(mirrorTap(mirrorSpot(rot2(-0.7 - float(s)) * at / many, k, turn, c), max(log2(1024.0 * k * 0.05), 0.0)), mean);
            float l = luma(light), glint = 1.0 + 1.6 * audioHat * step(0.8, h.y) + 0.25 * sin(0.7 * sceneTime + 40.0 * h.x);
            float grain = (1.0 - smoothstep(big - soft, big + soft, d)) + 0.16 * exp(-d * d / (5.0 * big * big));
            col += light * (0.6 + 2.2 * l) * glint * grain * min(big / soft, 1.0);
        }
        many *= 1.9;
    }
    return col;
}

/**  One of the matters.
 *
 * @param kind  0 the photo, 1 glass, 2 engraving, 3 gold, 4 dust. (in)
 * @param r     The ray between the mirrors. (in)
 * @param axis  The tube's axis and circle. (in)
 * @param k     The chamber's radius on the photo. (in)
 * @param turn  Its turn. (in)
 * @param w     The wandering's phases. (in)
 * @param mean  What the chamber shows on the mean. (in)
 *
 * @return
 *   The light.
 **/
vec3 mirrorMatter(int kind, vec4 r, vec3 axis, float k, float turn, vec2 w, vec3 mean)
{
    vec4 u = mirrorChamber(r, axis, k, turn, w);
    vec2 q = (r.xy - axis.xy) / axis.z, c = 0.5 + (0.495 - k) * sin(w);
    float px = r.z / axis.z / resolution.y;
    if (kind == 0) return mirrorShine(mirrorForm(u, k, mean) * mirrorPhoto(u, mean), mean);
    if (kind == 1) return mirrorPanes(q, px, k, turn, c, mean);
    if (kind == 2) return mirrorEngraved(q, px, u.xy, k, mean);
    if (kind == 3) return mirrorThread(q, u.xy, u.z / resolution.y, k, mean);
    return mirrorDust(q, px, k, turn, c, mean);
}

void main()
{
    vec2 p = screenP();
    int tube = int(min(floor(3.0 * tubeP), 2.0));
    float d = mix(0.20, 0.32, sizeP) * (tube == 0 ? 0.9 : 1.0);
    vec4 r = mirrorTriangle(mirrorMove(mirrorRay(p), 1.0, 0.010 * sceneTime, vec2(0.0)), tube, d);
    vec3 axis = mirrorAxis(tube, d);
    vec2 wander = vec2(0.0171, 0.0143) * sceneTime + 0.3 * audioHarmAdvance + 6.28 * vec2(sizeP, pieceP);
    float piece = mirrorWiden(mirrorPiece(axis.z, pieceP), wander), turn = 0.022 * sceneTime + 0.15 * audioPhase;
    vec3 mean = mirrorSeen(mirrorMean(), piece, wander);
    // the matter by the reflections: a step at every mirror, a wave that runs out and back
    float far = r.w * mix(0.55, 0.95, orderP) * (tube == 2 ? 0.7 : 1.0) + 1.1 - 1.1 * cos(0.045 * sceneTime + 0.6 * sceneAdvance);
    far = 4.0 - abs(mod(far, 8.0) - 4.0);
    float i = min(floor(far), 3.0), f = smoothstep(0.3, 0.7, far - i);
    vec3 col = f < 1.0 ? mirrorMatter(int(i), r, axis, piece, turn, wander, mean) : vec3(0.0);
    if (f > 0.0) col = mix(col, mirrorMatter(int(i) + 1, r, axis, piece, turn, wander, mean), f);
    finish(col);
}
