//@doc
 * @brief ROOTS ROTORS: the inside of a lobe pump, over the whole plane.  Rotors with three lobes stand on a honeycomb, or
 * rotors with four or six on a square lattice; neighbours turn opposite ways and comb their lobes into each other, so
 * closely that nothing gets through between them.  The lobes are the curves a circle's point draws when the circle rolls
 * outside and inside the rolling circles, which is what lets them slide along each other all the time; how large the one
 * and the other rolling circle are may change while they run, and what one kind of rotor gains its neighbours lose.
 * (Two lobes would not do here: across the lattice's diagonal they would strike each other, and three on a square lattice
 * do not meet.)  Between the rotors are chambers that change their shape all the time; the line from middle to middle
 * through the touching point, known exactly, parts them.  Every rotor carries its piece of the photo's world round, every
 * chamber kneads another.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance, audioPhase     -> the turning (integrated)
 *   audioBassSlow, audioHighSlow -> which kind has the fat lobes: the bass gives them to one, the highs to the other
 *   audioSwell                   -> how far the hubs open
 *
 * Knobs: kindP (three, four or six lobes), sizeP (how large the rotors are), hubP (how broad their rims are), hueP.
//@params kindP sizeP hubP
//@audio audioSwell audioBassSlow audioHighSlow
//@body
const vec2  LAMP = vec2(-0.55, 0.835);                        ///< Where the light comes from.
const float PI = 3.1415927;                                   ///< Half a turn.

/**  A piece of the photo's world as a material: its lights held below white, mixed with a colour of the scene.
 *
 * @param uv    Where in the world. (in)
 * @param lod   The mip level. (in)
 * @param tint  The colour of the scene. (in)
 * @param k     How much of that colour, 0..1. (in)
 *
 * @return
 *   The material's colour.
 **/
vec3 skin(vec2 uv, float lod, vec3 tint, float k)
{
    vec3  c = richOf(uv, lod);
    float l = luma(c), m = 1.4 * l / (0.45 + l);
    c = max(mix(vec3(m), c * (m / max(l, 0.004)), 1.3), 0.0);
    return mix(c, tint * (0.06 + 1.25 * m), k);
}

/**  A direction.
 *
 * @param a  The angle. (in)
 *
 * @return
 *   The unit vector.
 **/
vec2 toward(float a) { return vec2(cos(a), sin(a)); }

/**  How far a point is outside a rotor whose rolling circle has the radius 1.
 *
 * @param q      The point in the rotor's own frame, a lobe along x. (in)
 * @param lobes  The number of lobes. (in)
 * @param r1     The radius of the circle that draws the lobes. (in)
 * @param r2     The radius of the circle that draws the hollows. (in)
 * @param n      The outward direction at the nearest place of the rim. (out)
 *
 * @return
 *   The distance, negative inside.
 **/
float rotorAway(vec2 q, float lobes, float r1, float r2, out vec2 n)
{
    float r = length(q), part = 2.0 * PI / lobes, an = atan(q.y, q.x);
    float j = floor(an / part + 0.5), a = an - part * j, side = a < 0.0 ? -1.0 : 1.0;
    a = abs(a);
    vec2  v = r * toward(a), w = r * toward(0.5 * part - a);
    float lo = 0.0, hi = PI * r1, lo2 = 0.0, hi2 = PI * r2;   // the nearest place on the lobe and in the hollow, by halving
    for (int i = 0; i < 8; ++i) {
        float t = 0.5 * (lo + hi), u = t * (1.0 + r1) / r1;
        vec2  e = toward(t), f = toward(u);
        if (dot(v - (1.0 + r1) * e - r1 * f, vec2(-e.y - f.y, e.x + f.x)) > 0.0) lo = t; else hi = t;
        t = 0.5 * (lo2 + hi2);
        u = -t * (1.0 - r2) / r2;
        e = toward(t);
        f = toward(u);
        if (dot(w - (1.0 - r2) * e + r2 * f, vec2(-e.y - f.y, e.x + f.x)) > 0.0) lo2 = t; else hi2 = t;
    }
    float t1 = 0.5 * (lo + hi), t2 = 0.5 * (lo2 + hi2);
    vec2  P = (1.0 + r1) * toward(t1) + r1 * toward(t1 * (1.0 + r1) / r1);
    vec2  Q = (1.0 - r2) * toward(t2) - r2 * toward(-t2 * (1.0 - r2) / r2);
    float d1 = length(v - P), d2 = length(w - Q);
    bool  within;
    if (r > 1.0) {
        float c = (r * r - (1.0 + r1) * (1.0 + r1) - r1 * r1) / (2.0 * r1 * (1.0 + r1));
        float t = r1 * acos(clamp(c, -1.0, 1.0));
        vec2  R = (1.0 + r1) * toward(t) + r1 * toward(t * (1.0 + r1) / r1);
        within = r < 1.0 + 2.0 * r1 && a < atan(R.y, R.x);
    } else {
        float c = ((1.0 - r2) * (1.0 - r2) + r2 * r2 - r * r) / (2.0 * r2 * (1.0 - r2));
        float t = r2 * acos(clamp(c, -1.0, 1.0));
        vec2  R = (1.0 - r2) * toward(t) - r2 * toward(-t * (1.0 - r2) / r2);
        within = r < 1.0 - 2.0 * r2 || 0.5 * part - a > atan(R.y, R.x);
    }
    float d = min(d1, d2) * (within ? -1.0 : 1.0);
    vec2  g = d1 < d2 ? v - P : w - Q;
    g *= (within ? -1.0 : 1.0) / max(length(g), 1e-4);
    float base = d1 < d2 ? part * j : part * j + side * 0.5 * part;
    float hand = d1 < d2 ? side : -side;                      // the folded picture is turned over on the one side
    g.y *= hand;
    n = rot2(-base) * g;
    return d;
}

void main()
{
    float pick = clamp(kindP, 0.0, 1.0);
    float lobes = pick < 0.42 ? 3.0 : pick < 0.8 ? 4.0 : 6.0;
    // the rolling circle's radius on the screen: the more lobes, the larger
    float one = (0.17 + 0.055 * clamp(sizeP, 0.0, 1.0)) * (lobes == 3.0 ? 1.0 : lobes == 4.0 ? 1.15 : 1.35);
    vec2  p = (rot2(0.3 + 0.012 * sceneTime) * screenP() + vec2(0.017, -0.011) * sceneTime) / one;
    float run = 0.28 * sceneTime + 0.36 * audioAdvance + 0.14 * audioPhase;
    float px = 1.0 / (one * resolution.y);
    vec2  lamp = rot2(0.3 + 0.012 * sceneTime) * LAMP;
    // the two circles that draw the rims: together they always make one part of the rolling circle
    float give = 0.34 * sin(0.19 * sceneTime) + 0.5 * (clamp(audioBassSlow, 0.0, 1.0) - clamp(audioHighSlow, 0.0, 1.0));
    float r1 = (1.0 + clamp(give, -0.6, 0.6)) / (2.0 * lobes), r2 = 1.0 / lobes - r1;

    // the nearest rotor of either kind
    vec2  A, B;
    if (lobes == 3.0) {
        vec2 s = vec2(3.4641016, 6.0), a1 = s * floor(p / s + 0.5), a2 = s * (floor(p / s) + 0.5);
        A = dot(p - a1, p - a1) < dot(p - a2, p - a2) ? a1 : a2;
        vec2 o = p - vec2(0.0, 2.0);
        a1 = s * floor(o / s + 0.5);
        a2 = s * (floor(o / s) + 0.5);
        B = (dot(o - a1, o - a1) < dot(o - a2, o - a2) ? a1 : a2) + vec2(0.0, 2.0);
    } else {
        float u = floor((p.x + p.y) / 4.0 + 0.5), v = floor((p.x - p.y) / 4.0 + 0.5);
        A = 2.0 * vec2(u + v, u - v);
        u = floor((p.x - 2.0 + p.y) / 4.0 + 0.5);
        v = floor((p.x - 2.0 - p.y) / 4.0 + 0.5);
        B = 2.0 * vec2(u + v, u - v) + vec2(2.0, 0.0);
    }
    float angA = run, angB = -run + PI + PI / lobes + (lobes == 3.0 ? PI : 0.0);
    vec2  nA, nB;
    vec2  qa = rot2(angA) * (p - A), qb = rot2(angB) * (p - B);
    float slack = 0.018;                                      // so little room is left between them
    float dA = rotorAway(qa, lobes, r1, r2, nA) + slack, dB = rotorAway(qb, lobes, r2, r1, nB) + slack;
    float fh = famHue();
    vec3  col;
    if (min(dA, dB) < 0.0) {
        bool  isA = dA < dB;
        vec2  q = isA ? qa : qb, home = isA ? A : B;
        vec2  n = isA ? rot2(-angA) * nA : rot2(-angB) * nB;
        float d = isA ? dA : dB, r = length(q);
        float who = hash21(floor(home * 3.0 + 0.5) + 0.5);
        vec3  tint = isA ? famLight(fh, 0.4, 0.4) : famCol(fract(fh + 0.42), 0.5) * 0.85;
        col = skin(vec2(fract(17.3 * who), fract(91.7 * who)) + 0.2 * q, 1.7, tint, 0.5);
        col *= 1.0 + 1.0 * dot(n, lamp) * exp(-pow(d / 0.07, 2.0));
        // a second step, as if the rotor were turned from a thicker piece, and the hub
        float stepD = d + 0.15 + 0.12 * clamp(hubP, 0.0, 1.0);
        col *= 1.0 - 0.55 * exp(-abs(stepD) / 0.016) + 0.35 * dot(n, lamp) * exp(-pow((stepD - 0.035) / 0.03, 2.0));
        vec3  deep = skin(vec2(fract(37.1 * who), fract(71.3 * who)) + 0.27 * q, 1.7, isA ? famCol(fract(fh + 0.42), 0.4) : famLight(fh, 0.6, 0.5), 0.55);
        col = mix(col, deep * (0.8 + 0.2 * smoothstep(0.0, -0.12, stepD)), smoothstep(px, -px, stepD));
        float hub = (1.0 - 2.0 * max(r1, r2)) * (0.36 + 0.36 * clamp(audioSwell, 0.0, 1.0));
        vec2  way = r > 1e-3 ? (p - home) / r : vec2(1.0, 0.0);
        if (r < hub + 0.1) {
            vec3  core = skin(vec2(fract(37.1 * who), fract(71.3 * who)) + 0.4 * q, 1.7, isA ? famLight(fh, 0.5, 0.75) : famCol(fract(fh + 0.42), 0.4), 0.6);
            core *= 1.0 - 0.8 * dot(way, lamp) * exp(-pow((r - hub) / 0.05, 2.0));
            col = mix(core, col, smoothstep(hub - px, hub + px, r));
            col *= 1.0 - 0.6 * exp(-abs(r - hub) / 0.018);
        }
        col *= 0.12 + 0.88 * smoothstep(0.0, 2.2 * px, -d);
    } else {
        // the chamber: on which side of the line from middle to middle through the touching point
        vec2  axis = (B - A) / max(length(B - A), 1e-3), across = vec2(-axis.y, axis.x);
        float part = 2.0 * PI / lobes, al = angA - atan(axis.y, axis.x);
        al -= part * floor(al / part + 0.5);
        vec2  K;
        if (abs(al) < PI * r1) K = vec2(1.0 + r1 + r1 * cos(al / r1), -r1 * sin(al / r1));
        else {
            float be = al - (al < 0.0 ? -0.5 : 0.5) * part;
            K = vec2(1.0 - r2 - r2 * cos(be / r2), -r2 * sin(be / r2));
        }
        vec2  l = vec2(dot(p - A, axis), dot(p - A, across));
        float over = l.x < K.x ? K.x * l.y - K.y * l.x : (2.0 - K.x) * (l.y - K.y) + K.y * (l.x - K.x);
        vec2  room = 0.5 * (A + B) + (over > 0.0 ? 1.0 : -1.0) * (lobes == 3.0 ? 1.7320508 : 1.0) * across;
        float who = hash21(floor(room * 1.7 + 0.5) + 0.5);
        vec2  z = p - room;
        // the filling is kneaded as the rotors go round: drawn out one way, pressed together the other
        float knead = 0.3 * sin(lobes * run + 6.28 * who);
        z = rot2(-0.6 * run * (who < 0.5 ? 1.0 : -1.0)) * z;
        z *= vec2(exp(knead), exp(-knead));
        vec3  tint = who < 0.34 ? famCol(fract(fh + 0.5), 0.5) : who < 0.67 ? famCol(fract(fh + 0.12), 0.5) : famCol(fract(fh + 0.9), 0.5);
        col = skin(vec2(fract(53.3 * who), fract(29.9 * who)) + 0.24 * z, 1.7, tint, 0.6);
        float d = min(dA, dB);
        col *= 0.4 + 0.75 * smoothstep(0.0, 0.25, d);
        // the shadow the rotors throw into it
        vec2 no;
        float sh = min(rotorAway(rot2(angA) * (p + 0.13 * lamp - A), lobes, r1, r2, no), rotorAway(rot2(angB) * (p + 0.13 * lamp - B), lobes, r2, r1, no));
        col *= 0.55 + 0.45 * smoothstep(-0.04, 0.08, sh);
    }
    finish(col);
}
