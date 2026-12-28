//@doc
 * @brief RESCH TUCKS: the triangular folding of Ron Resch.  Rigid triangles hang together by their corners, neighbours turn
 * opposite ways, and as they turn they slide together until they close to a plane without a gap; the paper between them, the
 * other side's colour, folds away under them in six-cornered tucks.  Waves of closing and opening run through the sheet.
 * They can only do so because of a theorem: a sheet of such triangles can shrink differently from place to place exactly
 * if the map from the open sheet to the picture keeps angles.  So the waves are complex exponentials, each triangle
 * takes its place and its turn from that map, and stays rigid -- the corners meet everywhere.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance  -> the waves' way (integrated)
 *   audioSwell    -> how far the sheet opens as a whole
 *   audioBassSlow -> how deep the tucks fall
 *
 * Knobs: sizeP (the triangles' size), waveP (the waves' direction), bevelP (how thick the triangles are), hueP.
//@params sizeP waveP bevelP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const vec3 LAMP = vec3(-0.46, 0.62, 0.635);                    ///< The direction to the lamp.
vec2  gK;                                                      ///< The waves' number, as a complex one.
vec2  gT;                                                      ///< The two waves' phases.
float gMean;                                                   ///< How far open the sheet is without the waves.
float gAmp;                                                    ///< The waves' height.

/**  Multiplies two complex numbers.
 *
 * @param a  The first. (in)
 * @param b  The second. (in)
 *
 * @return
 *   The product.
 **/
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }

/**  Divides two complex numbers.
 *
 * @param a  The first. (in)
 * @param b  The second. (in)
 *
 * @return
 *   The quotient.
 **/
vec2 cdiv(vec2 a, vec2 b) { return vec2(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / dot(b, b); }

/**  The map from the open sheet to the picture; it keeps angles.
 *
 * @param z   The place on the open sheet. (in)
 * @param d   The map's derivative: how much it shrinks and turns there. (out)
 * @param d2  The second derivative: which way it opens. (out)
 *
 * @return
 *   The place in the picture.
 **/
vec2 sheetMap(vec2 z, out vec2 d, out vec2 d2)
{
    vec2  k = cmul(gK, z);
    vec2  e1 = gAmp * exp(-k.y) * vec2(cos(k.x - gT.x), sin(k.x - gT.x));
    vec2  e2 = gAmp * exp(k.y) * vec2(cos(-k.x + gT.y), sin(-k.x + gT.y));
    vec2  ik = vec2(-gK.y, gK.x);
    d = vec2(gMean, 0.0) + e1 + e2;
    d2 = cmul(ik, e1 - e2);
    return gMean * z + cdiv(e1 - e2, ik);
}

void main()
{
    vec2  p = screenP();
    float side = 0.20 + 0.09 * clamp(sizeP, 0.0, 1.0);         // a triangle's side
    float r = side * 0.57735027;                               // from its middle to a corner
    float way = 0.27 * sceneTime + 0.34 * audioAdvance + 6.28 * startSeed.x;
    float dirW = 0.16 * (2.0 * clamp(waveP, 0.0, 1.0) - 1.0);  // the waves run more or less along the picture
    gK = 1.5 * vec2(cos(dirW), -sin(dirW));
    gT = vec2(1.31 * way, 0.87 * way + 1.0);
    gAmp = 0.074;
    gMean = 0.745 + 0.035 * clamp(audioSwell, 0.0, 1.0) + 0.03 * sin(0.11 * sceneTime);
    // back from the picture to the open sheet
    vec2  z = p / gMean, d, d2;
    for (int i = 0; i < 4; ++i) {
        vec2 w = sheetMap(z, d, d2);
        z -= cdiv(w - p, d);
    }
    vec2  drift = vec2(0.031, 0.019) * sceneTime + 5.0 * startSeed.yz;
    // the triangles that may lie here: three that point up, three that point down
    vec2  s = z + drift;
    const float R3 = 1.7320508;
    float best = 1e3, lid = 0.0;
    vec2  bestQ = vec2(0.0), bestN = vec2(0.0), bestId = vec2(0.0), bestLean = vec2(0.0);
    for (int kind = 0; kind < 2; ++kind) {
        vec2  base = kind == 0 ? vec2(0.0) : vec2(0.0, 2.0 * r);
        vec2  g = (s - base) / (2.0 * side);
        vec2  l = vec2(g.x - g.y / R3, 2.0 * g.y / R3), i = floor(l), f = l - i;   // along the lattice's two ways
        for (int c = 0; c < 3; ++c) {
            vec2  j = c == 0 ? i + vec2(1.0, 0.0) : c == 1 ? i + vec2(0.0, 1.0) : f.x + f.y < 1.0 ? i : i + 1.0;
            vec2  at = 2.0 * side * vec2(j.x + 0.5 * j.y, 0.5 * R3 * j.y) + base - drift, e, e2;
            vec2  mid = sheetMap(at, e, e2);
            float open1 = clamp(length(e), 0.5, 1.0), th = acos(open1);            // 1: open, 1/2: closed
            float up = kind == 0 ? 1.0 : -1.0;
            vec2  q = rot2(up * th) * (cdiv(p - mid, e) * length(e));               // upright in its own frame
            if (kind == 1) q = -q;
            float s0 = -q.y, s1 = 0.8660254 * q.x + 0.5 * q.y, s2 = -0.8660254 * q.x + 0.5 * q.y;
            float m = max(s0, max(s1, s2)) - 0.5 * r;
            if (m < best) {
                best = m;
                bestQ = q;
                bestId = j;
                lid = float(kind);
                vec2 n = s0 >= s1 && s0 >= s2 ? vec2(0.0, -1.0) : s1 >= s2 ? vec2(0.8660254, 0.5) : vec2(-0.8660254, 0.5);
                bestN = cmul(rot2(-up * th) * (up * n), e / length(e));
                bestLean = vec2(e2.x, -e2.y);
            }
        }
    }
    float fh = famHue(), px = 1.0 / resolution.y;
    float lod = clamp(log2(1024.0 * 1.5 / resolution.y) + 0.3, 0.5, 5.0);
    float who = hash21(bestId + vec2(41.0 * lid, 7.0 * lid) + 0.5);
    vec2  own = vec2(hash21(vec2(who, 37.7)), hash21(vec2(who, 91.1)));
    vec3  photo, tint, col, tuck = vec3(0.0);
    if (best > -2.0 * px) {
        // the tuck between six triangles: six folds from their sides down to a point under the sheet
        vec2  g = (s - vec2(0.0, -2.0 * r)) / (2.0 * side);
        vec2  l = vec2(g.x - g.y / R3, 2.0 * g.y / R3), i = floor(l), f = l - i;
        float inmost = -1e3;
        for (int c = 0; c < 3; ++c) {
            vec2  j = c == 0 ? i + vec2(1.0, 0.0) : c == 1 ? i + vec2(0.0, 1.0) : f.x + f.y < 1.0 ? i : i + 1.0;
            vec2  ref = 2.0 * side * vec2(j.x + 0.5 * j.y, 0.5 * R3 * j.y) - vec2(0.0, 2.0 * r) - drift, e, e2;
            vec2  mid = sheetMap(ref, e, e2), rimAt[6];
            float shut = clamp(length(e), 0.5, 1.0), share = clamp((2.0 * shut * shut - 0.5) / 1.5, 0.0, 1.0);
            float deep = 1.5 * r * sqrt(1.0 - share * share) * (0.75 + 0.5 * clamp(audioBassSlow, 0.0, 1.0));   // the paper keeps its length
            for (int k = 0; k < 3; ++k) {                      // the six corners, two from each triangle that points up
                float a = 1.5707963 + 2.0943951 * float(k);
                vec2  d1, at = sheetMap(ref + 2.0 * r * vec2(cos(a), sin(a)), d1, e2);
                float th = acos(clamp(length(d1), 0.5, 1.0));
                vec2  o = r * cmul(d1 / length(d1), vec2(cos(th), sin(th)));
                float b0 = a + 4.1887902, b1 = a + 2.0943951;
                rimAt[2 * k] = at + cmul(o, vec2(cos(b0), sin(b0)));
                rimAt[2 * k + 1] = at + cmul(o, vec2(cos(b1), sin(b1)));
            }
            for (int k = 0; k < 6; ++k) {
                vec2  A = rimAt[k], B = rimAt[(k + 1) % 6], u = A - mid, v = B - mid, w = p - mid;
                float det = u.x * v.y - u.y * v.x;
                if (abs(det) < 1e-7) continue;
                float wa = (w.x * v.y - w.y * v.x) / det, wb = (u.x * w.y - u.y * w.x) / det, low = 1.0 - wa - wb;
                float within = min(wa, min(wb, low));
                if (within > inmost) {
                    inmost = within;
                    vec3  n = normalize(cross(vec3(u, deep), vec3(v, deep)));
                    if (n.z < 0.0) n = -n;
                    float whoT = hash21(j + vec2(3.0 * float(k), 91.0) + 0.5);
                    photo = richOf(vec2(hash21(vec2(whoT, 37.7)), hash21(vec2(whoT, 91.1))) + 1.5 * vec2((wb - wa) * 0.5 * side, 1.5 * r * low), lod + 0.3);
                    photo /= 1.0 + 0.3 * luma(photo);
                    tint = (k & 1) == 0 ? mix(famCol(fract(fh + 0.46), 0.5), vec3(1.0, 0.9, 0.75), 0.25) : famCol(fract(fh + 0.52), 0.6);
                    tuck = mix(photo, tint * (0.2 + 1.2 * luma(photo)), 0.65);
                    tuck *= 0.42 + 0.72 * max(dot(n, LAMP), 0.0) / LAMP.z;
                    tuck *= exp(-0.65 * low * deep / r);
                }
            }
        }
        tuck *= 0.40 + 0.60 * smoothstep(0.0, 0.026, best);
    }
    // the triangle: rigid, a little bevelled, tilted as the sheet domes
    photo = richOf(own + 1.5 * rot2(2.0943951 * floor(3.0 * hash21(vec2(who, 11.0)))) * bestQ, lod);
    photo /= 1.0 + 0.3 * luma(photo);
    tint = lid < 0.5 ? famCol(fh, 0.2 + 0.6 * own.x) : famLight(fract(fh + 0.1), 0.5, 0.62);
    col = mix(photo, tint * (0.16 + 1.2 * luma(photo)), 0.58) * (lid < 0.5 ? 0.85 : 1.0);
    float bevel = 0.007 + 0.011 * clamp(bevelP, 0.0, 1.0);
    float edge = smoothstep(-bevel - px, -bevel + px, best);
    vec3  nB = normalize(vec3(-0.55 * bestLean + 1.1 * bestN * edge, 1.0));
    col *= clamp(0.10 + 0.92 * dot(nB, LAMP) / LAMP.z, 0.12, 1.8);
    col *= 1.0 - 0.25 * smoothstep(bevel + 2.0 * px, bevel, abs(best + bevel + px));
    col = mix(col, tuck, smoothstep(-px, px, best));
    finish(col * 1.1);
}
