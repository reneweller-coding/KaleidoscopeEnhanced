//@doc
 * @brief JACOB'S LADDER CASCADE: the wooden toy over the whole picture.  Tablets hang under each other in columns, held by
 * ribbons, and a tablet seems to tumble down the ladder end over end; in truth each one only turns to its other side when
 * the wave comes by.  So a slot changes its face at the one moment when the tumbling tablet lies flat on it, and nobody
 * sees the exchange.  Several waves run down every column, one behind the other, the next column runs upwards.  The
 * tumbling tablets are solid boxes seen in perspective, cut exactly by every pixel's ray, and throw their shadows.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance  -> the tumbling (integrated)
 *   audioBassSlow -> how thick the tablets are
 *   audioSwell    -> how deep the shadows reach
 *
 * Knobs: slotP (the tablets' height), gapP (how many slots lie between two waves), eyeP (how close the eye stands), hueP.
//@params slotP gapP eyeP
//@audio audioBassSlow audioSwell
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const vec3 LAMP = vec3(-0.44, 0.60, 0.668);                    ///< The direction to the lamp.

/**  How a column runs.
 *
 * @param i    The column's number. (in)
 * @param way  The waves' way in slots. (out)
 * @param dir  1: upwards, -1: downwards. (out)
 *
 * @return
 *   How far the whole column has drifted, in slots.
 **/
float columnOf(float i, out float way, out float dir)
{
    float odd = i - 2.0 * floor(0.5 * i);
    dir = odd < 0.5 ? -1.0 : 1.0;
    way = 0.23 * sceneTime + 0.28 * audioAdvance + 17.0 * hash11(i + 0.3) + 6.0 * startSeed.x;
    return -(0.055 + 0.03 * hash11(i + 4.1)) * sceneTime + 9.0 * hash11(i + 9.7);
}

/**  A tablet's face: a piece of the photo's world, a bevelled rim, and the ribbons that lie on it.
 *
 * @param u     Across the tablet, -1..1. (in)
 * @param v     Along the tablet, -1..1. (in)
 * @param side  0: one broad ribbon in the middle, 1: two at the sides. (in)
 * @param who   The face's own number. (in)
 * @param fh    The family's hue. (in)
 * @param lod   The picture's mip level. (in)
 * @param dir   Which way the column runs, for the lamp. (in)
 *
 * @return
 *   The face's colour, lit for a flat tablet.
 **/
vec3 faceOf(float u, float v, float side, float who, float fh, float lod, float dir)
{
    vec2  own = vec2(hash11(who * 0.37 + 1.7), hash11(who * 0.73 + 4.4));
    vec3  photo = richOf(own + vec2(0.17 * u, 0.15 * v), lod);
    photo /= 1.0 + 0.3 * luma(photo);
    float l = luma(photo);
    vec3  tint = side < 0.5 ? famCol(fh, 0.2 + 0.6 * hash11(who + 0.2)) : mix(famCol(fract(fh + 0.47), 0.5), vec3(1.0, 0.92, 0.8), 0.25);
    vec3  c = mix(photo, tint * (0.14 + 1.25 * l), 0.62) * (side < 0.5 ? 0.78 : 1.15);
    // the bevel, from the rounded rim
    vec2  d = vec2(1.0 - abs(u), (1.0 - abs(v)) * 0.85);
    vec2  s = vec2(u < 0.0 ? -1.0 : 1.0, v < 0.0 ? -1.0 : 1.0);
    vec2  rim = vec2(exp(-d.x / 0.045), exp(-d.y / 0.045)) * s;
    c *= clamp(1.0 + 1.1 * dot(rim, vec2(LAMP.x, LAMP.y * dir)), 0.25, 1.9);
    // the ribbons
    float at = side < 0.5 ? abs(u) : abs(abs(u) - 0.62);
    float w = side < 0.5 ? 0.17 : 0.11;
    float in1 = smoothstep(w + 0.012, w - 0.012, at);
    c *= 1.0 - 0.45 * smoothstep(w + 0.10, w, at);
    vec3  band = famLight(fract(fh + (side < 0.5 ? 0.45 : 0.02)), 0.5, 0.35) * (0.72 + 0.35 * cos(1.4 * at / w));
    return mix(c, band, in1);
}

/**  The tumbling tablet: cuts a ray with the box that swings round the joint between two slots.
 *
 * @param ro    The ray's start in the column: across, along in slots, up. (in)
 * @param rd    The ray's direction. (in)
 * @param at    Across: the column's middle; along: the joint. (in)
 * @param ang   The swing: 0 lying before the joint, pi behind it. (in)
 * @param size  The tablet's half width, length and thickness. (in)
 * @param hit   Where on the box it enters, -1..1 in each of its axes. (out)
 * @param far1  How long the ray runs inside. (out)
 *
 * @return
 *   How far the box is, or 1e3 if the ray misses it.
 **/
float tumble(vec3 ro, vec3 rd, vec2 at, float ang, vec3 size, out vec3 hit, out float far1)
{
    float c = cos(ang), s = sin(ang);
    vec3  o = ro - vec3(at.x, at.y, 0.5 * size.z);
    // the box's own axes: across, from the joint outwards, and out of its upper face
    vec3  a = vec3(o.x, -c * o.y + s * o.z - 0.5 * size.y, s * o.y + c * o.z);
    vec3  b = vec3(rd.x, -c * rd.y + s * rd.z, s * rd.y + c * rd.z);
    b = mix(b, vec3(1e-5), vec3(lessThan(abs(b), vec3(1e-5))));
    vec3  h = 0.5 * size * vec3(1.0, 0.95, 1.0);
    vec3  m = -a / b, k = h / abs(b);
    vec3  t0 = m - k, t1 = m + k;
    float tn = max(max(t0.x, t0.y), t0.z), tf = min(min(t1.x, t1.y), t1.z);
    far1 = tf - tn;
    hit = (a + tn * b) / h;
    return tf > tn && tf > 0.0 ? tn : 1e3;
}

void main()
{
    vec2  p = screenP();
    float high = 0.24 + 0.10 * clamp(slotP, 0.0, 1.0);         // a slot's height
    float wide = 0.285;                                        // a column's width
    float apart = 2.0 + floor(1.99 * clamp(gapP, 0.0, 1.0));   // slots from wave to wave
    float eye = 1.9 - 0.7 * clamp(eyeP, 0.0, 1.0);
    float thick = 0.035 + 0.035 * clamp(audioBassSlow, 0.0, 1.0);
    float fh = famHue(), px = 1.0 / resolution.y;
    float lod = clamp(log2(1024.0 * 0.34 / (0.9 * wide * resolution.y)) + 1.0, 1.0, 5.0);
    float side0 = 0.045 * sceneTime + 9.0 * startSeed.y;               // all columns wander slowly sideways
    vec3  ro = vec3(side0, 0.0, eye), rd = normalize(vec3(p, -eye));
    vec3  size = vec3(0.92 * wide, high, thick);
    float best = 1e3, bestCol = 0.0, bestShut = 0.0, bestWho = 0.0, bestAng = 0.0;
    vec3  bestHit = vec3(0.0);
    float col0 = floor((p.x + side0) / wide);
    float lean = p.x > 0.0 ? -1.0 : 1.0;                       // what stands up leans away from the middle
    for (int c = 0; c < 2; ++c) {
        float i = col0 + lean * float(c), way, dir;
        float drift = columnOf(i, way, dir);
        vec3  o = vec3(ro.x, dir * ro.y - drift * high, ro.z), d = vec3(rd.x, dir * rd.y, rd.z);
        float y = (dir * p.y) / high - drift, now = floor(way), f = way - now;
        float ang = 3.14159265 * (f - 0.11 * sin(6.2831853 * f));
        float m0 = floor((y - now) / apart);
        for (int k = 0; k < 2; ++k) {
            float m = m0 + (dir * p.y > 0.0 ? -1.0 : 1.0) * float(k), slot = now + m * apart;
            vec3  h;
            float fr, t = tumble(o, d, vec2((i + 0.5) * wide, (slot + 1.0) * high), ang, size, h, fr);
            if (t < best) { best = t; bestHit = h; bestCol = i; bestWho = m; bestShut = dir; bestAng = ang; }
        }
    }
    vec3  col;
    // the ladder itself: tablets at rest in their slots, their faces changed by every wave that has passed
    float way, dir;
    float drift = columnOf(col0, way, dir);
    float y = (dir * p.y) / high - drift, slot = floor(y), now = floor(way);
    float passed = floor((now - slot) / apart);
    float u = 2.0 * (p.x + side0 - (col0 + 0.5) * wide) / (0.92 * wide), v = 2.0 * (y - slot - 0.5) / 0.95;
    float kind = slot + passed;
    kind -= 2.0 * floor(0.5 * kind);
    float who = slot * 3.17 + passed * 7.31 + 41.0 * col0;
    col = faceOf(clamp(u, -1.0, 1.0), clamp(v, -1.0, 1.0), kind, who, fh, lod, dir);
    vec3  dark = famCol(fh, 0.3) * 0.03;
    float gap = max(abs(u) - 1.0, 0.0) * 0.46 * wide;
    col = mix(col, dark, smoothstep(0.0, 2.0 * px, gap));
    // between two tablets the ribbons cross from one side to the other
    float slit = (abs(v) - 1.0) * 0.475 * high;
    if (slit > 0.0 && abs(u) < 1.0) {
        float w1 = smoothstep(0.182, 0.158, abs(u)), w2 = smoothstep(0.122, 0.098, abs(abs(u) - 0.62));
        vec3  b = dark + famLight(fract(fh + 0.45), 0.5, 0.35) * 0.4 * w1 + famLight(fract(fh + 0.02), 0.5, 0.35) * 0.4 * w2;
        col = mix(col, b, smoothstep(0.0, 1.5 * px, slit));
    }
    // the shadows of the tumbling tablets on it
    float shade = 0.0;
    vec3  foot = vec3(p.x + side0, dir * p.y - drift * high, 0.0);
    for (int c = 0; c < 2; ++c) {
        float i = col0 - float(c), wayS, dirS;
        float driftS = columnOf(i, wayS, dirS);
        vec3  o = vec3(foot.x, dirS * p.y - driftS * high, 0.0), d = vec3(LAMP.x, dirS * LAMP.y, LAMP.z);
        float yS = (dirS * p.y) / high - driftS, nowS = floor(wayS), f = wayS - nowS;
        float ang = 3.14159265 * (f - 0.11 * sin(6.2831853 * f));
        float m0 = floor((yS - nowS) / apart);
        for (int k = 0; k < 2; ++k) {
            vec3  h;
            float fr, t = tumble(o, d, vec2((i + 0.5) * wide, (nowS + (m0 + dirS * float(k)) * apart + 1.0) * high), ang, size, h, fr);
            if (t < 1e2) shade = max(shade, smoothstep(0.0, 0.05, fr) * smoothstep(-0.002, 0.012, t + fr));
        }
    }
    col *= 1.0 - (0.5 + 0.28 * clamp(audioSwell, 0.0, 1.0)) * shade;
    // the tumbling tablet that lies before it
    if (best < 1e2) {
        vec3  a = abs(bestHit), n;
        float c = cos(bestAng), s = sin(bestAng), up = bestHit.z > 0.0 ? 1.0 : -1.0;
        float nowB, wayB, dirB;
        columnOf(bestCol, wayB, dirB);
        nowB = floor(wayB);
        vec3  lampB = vec3(LAMP.x, dirB * LAMP.y, LAMP.z);
        if (a.z > a.x && a.z > a.y) {
            float even = nowB - 2.0 * floor(0.5 * nowB);       // which of its two faces lay up when it last lay flat
            float kindB = up > 0.0 ? even : 1.0 - even;
            col = faceOf(bestHit.x, bestHit.y * (up > 0.0 ? -1.0 : 1.0), kindB, bestWho * 5.3 + 77.0 * bestCol + 300.0 * kindB, fh, lod, dirB);
            n = up * vec3(0.0, s, c);
        } else {
            vec3 wood = famLight(fract(fh + 0.04), 0.5, 0.55);
            col = wood * (0.8 + 0.2 * sin(26.0 * bestHit.z));
            n = a.y > a.x ? vec3(0.0, -c, s) * (bestHit.y > 0.0 ? 1.0 : -1.0) : vec3(bestHit.x > 0.0 ? 1.0 : -1.0, 0.0, 0.0);
        }
        col *= 0.30 + 0.95 * max(dot(n, lampB), 0.0) / LAMP.z * 0.75 + 0.12 * s;
    }
    finish(col * 1.05);
}
