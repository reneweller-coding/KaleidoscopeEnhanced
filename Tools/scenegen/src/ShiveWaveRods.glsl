//@doc
 * @brief SHIVE WAVE RODS: the wave machine of the physics hall, over the whole plane.  Broad flat rods sit across long
 * torsion wires, each a little turned against the next; along every wire half twists travel, some to the left and some to
 * the right, and pass through each other unharmed, because on a wire like that turns simply add up.  The rods of
 * neighbouring wires reach between each other like fingers: lying flat they close to a floor, and wherever a twist comes
 * by they stand up, show their narrow edge, and lie down on their other side.  Solid boxes in perspective, cut exactly.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance  -> the twists' way (integrated)
 *   audioSwell    -> small waves on top of the twists
 *   audioBassSlow -> how thick the rods are
 *
 * Knobs: rodP (the rods' size), twistP (how short the twists are), slantP (how far the twists lag from wire to wire), hueP.
//@params rodP twistP slantP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const vec3  LAMP = vec3(-0.44, 0.58, 0.686);                   ///< The direction to the lamp.
const float PI = 3.14159265;
float gStep;                                                   ///< From one rod to the next, over both kinds of wires.
float gWire;                                                   ///< From wire to wire: also half a rod's length.
float gWay;                                                    ///< The twists' way.

/**  A staircase with rounded steps.
 *
 * @param x  The place, one step to every whole number. (in)
 * @param w  How much of a tread the climb takes. (in)
 *
 * @return
 *   The height.
 **/
float stairs(float x, float w)
{
    float n = floor(x), f = clamp((x - n - 0.5) / w + 0.5, 0.0, 1.0);
    return n + f * f * f * (f * (6.0 * f - 15.0) + 10.0);
}

/**  How far a rod is turned about its wire.
 *
 * @param m  The rod's column. (in)
 * @param j  Its wire. (in)
 *
 * @return
 *   The angle: a multiple of pi lies flat.
 **/
float turnOf(float m, float j)
{
    float x = m * gStep, w = 0.95 - 0.30 * clamp(twistP, 0.0, 1.0), lag = 0.07 + 0.16 * clamp(slantP, 0.0, 1.0);
    float a = stairs(0.82 * x - gWay + lag * j, w), b = stairs(0.63 * x + 0.81 * gWay - 0.7 * lag * j + 0.31, w);
    float ripple = (0.10 + 0.22 * clamp(audioSwell, 0.0, 1.0)) * sin(5.1 * x - 3.1 * gWay + 1.1 * j);
    return PI * (a + b) + ripple;
}

/**  Cuts a ray with a rod.
 *
 * @param o     The ray's start, from the rod's middle. (in)
 * @param d     The ray's direction. (in)
 * @param ang   The rod's turn about the wire. (in)
 * @param h     The rod's half width, length and thickness. (in)
 * @param hit   Where on the box it enters, -1..1 in each of its axes. (out)
 * @param deep  How long the ray runs inside. (out)
 *
 * @return
 *   How far the box is, or 1e3 if the ray misses it.
 **/
float rodHit(vec3 o, vec3 d, float ang, vec3 h, out vec3 hit, out float deep)
{
    float c = cos(ang), s = sin(ang);
    vec3  a = vec3(o.x, c * o.y + s * o.z, -s * o.y + c * o.z), b = vec3(d.x, c * d.y + s * d.z, -s * d.y + c * d.z);
    b = mix(b, vec3(1e-5), vec3(lessThan(abs(b), vec3(1e-5))));
    vec3  m = -a / b, k = h / abs(b), t0 = m - k, t1 = m + k;
    float tn = max(max(t0.x, t0.y), t0.z), tf = min(min(t1.x, t1.y), t1.z);
    deep = tf - tn;
    hit = (a + tn * b) / h;
    return tf > tn && tf > 0.0 ? tn : 1e3;
}

void main()
{
    vec2  p = screenP();
    float slope = 0.27;                                        // the wires run a little uphill
    gStep = 0.098 + 0.034 * clamp(rodP, 0.0, 1.0);
    gWire = 1.75 * gStep;
    gWay = 0.105 * sceneTime + 0.13 * audioAdvance + 9.0 * startSeed.x;
    float eye = 1.55;
    vec3  h = vec3(0.465 * gStep, 0.985 * gWire, 0.012 + 0.012 * clamp(audioBassSlow, 0.0, 1.0));
    vec2  g = rot2(slope) * p;
    vec2  drift = vec2(0.018, 0.024) * sceneTime + 9.0 * startSeed.yz;
    vec3  ro = vec3(drift, eye), rd = normalize(vec3(g, -eye));
    vec3  lamp = vec3(rot2(slope) * LAMP.xy, LAMP.z);
    vec2  x = g + drift;
    float best = 1e3, bestM = 0.0, bestJ = 0.0, bestAng = 0.0, deep;
    vec3  bestHit = vec3(0.0), hit;
    float m0 = floor(x.x / gStep + 0.5);
    for (int c = -1; c <= 1; ++c) {
        float m = m0 + float(c), odd = m - 2.0 * floor(0.5 * m);
        float j0 = 2.0 * floor((x.y / gWire - odd) * 0.5 + 0.5) + odd;   // the nearest wire that carries this column
        float up = x.y > j0 * gWire ? 2.0 : -2.0;
        for (int k = 0; k < 2; ++k) {
            float j = j0 + up * float(k), ang = turnOf(m, j);
            float t = rodHit(ro - vec3(m * gStep, j * gWire, 0.0), rd, ang, h, hit, deep);
            if (t < best) { best = t; bestHit = hit; bestM = m; bestJ = j; bestAng = ang; }
        }
    }
    float fh = famHue(), px = 1.0 / resolution.y;
    float lod = clamp(log2(1024.0 * 1.35 / resolution.y) + 0.3, 0.5, 5.0);
    // the ground far below
    const float DOWN = 0.30;
    float tg = (eye + DOWN) / -rd.z;
    vec3  at = ro + tg * rd;
    vec3  photo = richOf(0.7 * at.xy + 0.1, lod + 1.0);
    photo /= 1.0 + 0.3 * luma(photo);
    vec3  col = mix(photo, famCol(fract(fh + 0.5), 0.5) * (0.2 + luma(photo)), 0.7) * 0.50;
    vec3  n = vec3(0.0, 0.0, 1.0);
    float glint = 0.0;
    if (best < 1e2) {
        at = ro + best * rd;
        vec3  a = abs(bestHit);
        float c = cos(bestAng), s = sin(bestAng), who = hash21(vec2(bestM, bestJ) + 0.5);
        vec3  e1 = vec3(0.0, c, s), e2 = vec3(0.0, -s, c);
        if (a.z >= a.x && a.z >= a.y) {
            float front = bestHit.z > 0.0 ? 1.0 : 0.0;
            n = e2 * (front > 0.5 ? 1.0 : -1.0);
            // the picture runs on from rod to rod: one large world on the fronts, another on the backs
            vec2  uv = vec2(bestM * gStep + bestHit.x * h.x, bestJ * gWire + bestHit.y * h.y);
            photo = richOf(front > 0.5 ? 0.95 * uv : 0.95 * uv.yx + 0.37, lod);
            photo /= 1.0 + 0.3 * luma(photo);
            vec3  tint = front > 0.5 ? famCol(fh, 0.25 + 0.5 * who) : mix(famCol(fract(fh + 0.45), 0.5), vec3(1.0, 0.92, 0.78), 0.38);
            col = mix(photo, tint * (0.18 + 1.2 * luma(photo)), 0.60) * (front > 0.5 ? 0.86 : 1.08);
            vec2  r = (1.0 - a.xy) * h.xy;                     // the rounded rim
            n = normalize(n + 0.75 * vec3(1.0, 0.0, 0.0) * sign(bestHit.x) * exp(-r.x / 0.007) + 0.75 * e1 * sign(bestHit.y) * exp(-r.y / 0.007));
            float hub = length(bestHit.xy * h.xy);             // where the wire holds it
            col = mix(col, famLight(fh, 0.5, 0.5) * 0.55, smoothstep(0.014 + px, 0.014 - px, hub));
        } else {
            n = a.x > a.y ? vec3(sign(bestHit.x), 0.0, 0.0) : e1 * sign(bestHit.y);
            col = famLight(fract(fh + 0.05), 0.5, 0.7) * 0.95;
        }
        glint = pow(max(dot(n, normalize(lamp - rd)), 0.0), 40.0);
    }
    // what stands between the place and the lamp
    float shade = 0.0;
    vec3  from = at + 0.004 * n;
    float s0 = floor((from.x + 0.5 * lamp.x * 0.2) / gStep + 0.5);
    for (int c = -1; c <= 1; ++c) {
        float m = s0 + float(c), odd = m - 2.0 * floor(0.5 * m);
        float yy = from.y + lamp.y * 0.12, j0 = 2.0 * floor((yy / gWire - odd) * 0.5 + 0.5) + odd;
        for (int k = 0; k < 2; ++k) {
            float j = j0 + (yy > j0 * gWire ? 2.0 : -2.0) * float(k);
            if (best < 1e2 && m == bestM && j == bestJ) continue;
            float t = rodHit(from - vec3(m * gStep, j * gWire, 0.0), lamp, turnOf(m, j), h, hit, deep);
            if (t < 1e2) shade = max(shade, smoothstep(0.0, 0.035, deep));
        }
    }
    float lit = max(dot(n, lamp), 0.0) / lamp.z;
    col *= 0.27 + 0.80 * lit * (1.0 - 0.78 * shade);
    col += famLight(fh, 0.5, 0.8) * 0.22 * glint * (1.0 - shade);
    finish(col * 1.1);
}
