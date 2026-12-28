//@doc
 * @brief MORPHING METRIC CELLS: every place belongs to the nearest of some wandering points, but what "near" means keeps
 * changing.  Measured by the way along streets a circle is a diamond, measured as the bird flies it is round, measured by
 * the longer of two sides it is a square; here the measure glides from one to the other, and it differs from place to
 * place.  And every point pulls with a weight of its own that comes and goes: borders bend into arcs, a strong cell bulges
 * over its neighbours, and small ones open as a diamond, a disc or a square in the middle of a large one and are
 * swallowed again.  Lines of equal distance stand as broad steps in every cell, so the measure itself can be seen.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance   -> the points' ways and the steps that run outward (integrated)
 *   audioSwell     -> how much the weights differ: from even cells to large ones with small ones in them
 *   audioBassSlow  -> how high the steps are
 *
 * Knobs: sizeP (the cells' size), stepsP (how many steps a cell has), pairP (how far the colours lie apart), hueP.
//@params sizeP stepsP pairP
//@audio audioSwell audioBassSlow
//@body
/**  The length of a way in the measure in force.
 *
 * @param v  The way. (in)
 * @param e  The measure: 1 along streets, 2 as the bird flies, above it nearer and nearer to the longer side. (in)
 *
 * @return
 *   The length.
 **/
float lengthIn(vec2 v, float e)
{
    vec2  a = abs(v);
    float m = max(max(a.x, a.y), 1e-5);
    a /= m;
    return m * pow(pow(max(a.x, 1e-4), e) + pow(max(a.y, 1e-4), e), 1.0 / e);
}

/**  The slope of that length.
 *
 * @param v  The way. (in)
 * @param e  The measure. (in)
 *
 * @return
 *   How the length grows along x and along y.
 **/
vec2 slopeIn(vec2 v, float e)
{
    float l = max(lengthIn(v, e), 1e-5);
    vec2  a = pow(max(abs(v) / l, 1e-4), vec2(e - 1.0));
    return vec2(v.x < 0.0 ? -a.x : a.x, v.y < 0.0 ? -a.y : a.y);
}

/**  One of the wandering points.
 *
 * @param c  Its home in the lattice. (in)
 *
 * @return
 *   xy its place, z how steeply distance counts from it, w its handicap.
 **/
vec4 pointAt(vec2 c)
{
    vec2  h = hash22(c + 11.0), g = hash22(c + 53.0);
    float t = 0.17 * sceneTime + 0.3 * audioAdvance;
    vec2  at = c + 0.5 + 0.34 * vec2(cos(t * (0.6 + 0.5 * h.x) + 6.2831853 * h.y), sin(t * (0.6 + 0.5 * g.x) + 6.2831853 * g.y));
    float wide = 0.6 + 0.5 * clamp(audioSwell, 0.0, 1.0);
    float w = sin(0.8 * t + 6.2831853 * fract(17.0 * h.x));
    return vec4(at, 1.0 + 0.3 * wide * (g.x - 0.5), wide * (0.42 + 0.42 * w));
}

void main()
{
    float many = 3.4 - 0.9 * clamp(sizeP, 0.0, 1.0);          // points over the screen's height
    float turn = 0.3 + 0.012 * sceneTime;
    vec2  s = screenP();
    vec2  q = rot2(-turn) * s * many + vec2(0.05, 0.03) * sceneTime + vec2(0.05, -0.07) * audioAdvance;
    // the measure here and now
    float m = 0.5 + 0.5 * sin(1.7 * dot(s, vec2(0.8, 0.6)) - 0.16 * sceneTime - 0.21 * audioAdvance + 0.7 * sin(2.1 * s.y + 0.07 * sceneTime));
    float e = m < 0.5 ? mix(1.0, 2.0, smoothstep(0.08, 0.5, m)) : mix(2.0, 9.0, pow(smoothstep(0.5, 0.95, m), 2.0));
    vec2  base = floor(q), n = base;
    float first = 1e3, second = 1e3;
    vec4  a = vec4(0.0), b = vec4(0.0);
    for (int i = 0; i < 25; ++i) {
        vec2  c = base + vec2(float(i - i / 5 * 5), float(i / 5)) - 2.0;
        vec4  w = pointAt(c);
        float d = lengthIn(q - w.xy, e) * w.z + w.w;
        if (d < first) { second = first; b = a; first = d; a = w; n = c; }
        else if (d < second) { second = d; b = w; }
    }
    vec2  va = q - a.xy, vb = q - b.xy, ga = slopeIn(va, e) * a.z, gb = slopeIn(vb, e) * b.z;
    vec2  toWall = ga - gb;
    float deep = (second - first) / max(length(toWall), 0.35);
    float far = lengthIn(va, e);
    float who = hash21(n + 5.0), kind = floor(3.99 * fract(who * 29.0));
    float fh = famHue(), px = many / resolution.y, apart = 0.2 + 0.3 * clamp(pairP, 0.0, 1.0);
    // the steps: broad rings in the measure, running outward
    float broad = 0.27 - 0.1 * clamp(stepsP, 0.0, 1.0);
    float run = far / broad - 0.16 * sceneTime - 0.3 * audioAdvance + 5.0 * fract(who * 13.0);
    float part = fract(run), two = mod(run, 2.0);
    float blur = min(px * length(ga) / broad, 0.3);           // the rings' borders, a pixel broad
    float off = abs(two - 1.5), odd = smoothstep(0.5 + blur, 0.5 - blur, min(off, 2.0 - off));
    float uvScale = 0.2;
    vec3  photo = richOf(vec2(fract(who * 17.3), fract(who * 91.7)) + rot2(6.2831853 * fract(who * 41.3)) * va * uvScale, clamp(log2(1024.0 * uvScale * px) + 0.4, 0.4, 5.0));
    float lum = luma(photo);
    vec3  tint = kind < 0.5 ? famLight(fh, 0.5, 0.7) : kind < 1.5 ? famCol(fh, 0.2) : kind < 2.5 ? famCol(fract(fh + apart), 0.5) : famCol(fract(fh + 0.5 * apart), 0.8) * 0.8;
    vec3  deepTint = kind < 0.5 ? famCol(fract(fh + apart), 0.4) : kind < 1.5 ? famLight(fh, 0.4, 0.6) : kind < 2.5 ? famCol(fh, 0.1) : famCol(fract(fh + apart), 0.7);
    vec3  col = mix(mix(photo, tint * (0.22 + 1.25 * lum), 0.6), mix(photo, deepTint * (0.22 + 1.25 * lum), 0.75) * 0.42, odd);
    vec2  lamp = vec2(-0.6, 0.8);
    vec2  up = rot2(turn) * ga / max(length(ga), 1e-3);
    float high = 0.5 + 0.6 * clamp(audioBassSlow, 0.0, 1.0);
    float w1 = 0.13;
    float lip = (1.0 - smoothstep(0.0, w1, part)) + smoothstep(1.0 - w1, 1.0, part);
    col *= 1.0 + high * dot(up, lamp) * lip * (0.8 - 1.3 * odd);
    col *= 1.0 + 0.28 * dot(up, lamp);
    vec2  wn = rot2(turn) * toWall / max(length(toWall), 1e-3);
    float bev = 1.0 - smoothstep(0.03, 0.1, deep);
    col *= 1.0 + 0.5 * bev * dot(wn, lamp);
    col *= 0.55 + 0.45 * smoothstep(0.0, 0.13, deep);
    float gap = 0.022;
    col = mix(famCol(fh, 0.4) * 0.04, col, smoothstep(gap - px, gap + px, deep));
    finish(col);
}
