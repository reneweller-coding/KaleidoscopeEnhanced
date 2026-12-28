//@doc
 * @brief GEROTOR NEST: a gerotor pump in a gerotor pump in a gerotor pump.  A wheel with n lobes rolls inside a ring
 * with n + 1 hollows; the ring's own outer rim has n + 1 lobes and rolls inside the next ring, and so on outwards without
 * an end.  Every lobe of every wheel touches its ring all the time, so the room between two neighbours is always cut into
 * n + 1 shut pockets, and these swell, wander round and are squeezed to nothing again.  Neighbouring rings turn opposite ways.
 * The rims are true ones: the outer rim is a trochoid drawn inwards by the radius of a roller, the inner one a row of such
 * rollers, and the line between two centres turns by (n + 1) times the ring's angle less n times the wheel's.  Every pocket
 * holds a piece of the photo's world of its own, pressed together as the pocket closes; the rings carry the world round.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance, audioPhase -> the rolling (integrated)
 *   audioSpectrumSlow        -> how deep the lobes of each ring are: the inner rings follow the bass, the outer ones the highs
 *   audioSwell               -> how far the pockets' filling bulges
 *
 * Knobs: lobesP (two to four lobes on the innermost wheel), stepP (how broad the rings are), rollP (how thick the rollers are), hueP.
//@params lobesP stepP rollP
//@audio audioSwell audioSpectrumSlow[32]
//@body
const int RINGS = 11;                                         ///< So many rings are drawn: beyond the corners of the screen.
const vec2 LAMP = vec2(-0.55, 0.835);                         ///< Where the light comes from.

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

/**  How far a point is outside a wheel's rim: a trochoid drawn inwards by the radius of the rollers it runs on.
 *
 * @param q      The point in the wheel's own frame. (in)
 * @param lobes  The wheel's number of lobes. (in)
 * @param big    The radius of the circle the rollers stand on. (in)
 * @param ecc    The distance of the wheel's middle from the ring's. (in)
 * @param rol    The rollers' radius. (in)
 * @param n      The rim's outward direction there. (out)
 *
 * @return
 *   The distance, negative inside.
 **/
float rimAway(vec2 q, float lobes, float big, float ecc, float rol, out vec2 n)
{
    // the rim repeats itself, mirrored, from lobe to lobe: the nearest point lies in the same half of a lobe, found by halving
    float part = 6.2831853 / lobes, th = atan(q.y, q.x), j = floor(th / part + 0.5), many = lobes + 1.0;
    float a = th - part * j, side = a < 0.0 ? -1.0 : 1.0, lo = 0.0, hi = 0.5 * part;
    vec2  w = length(q) * vec2(cos(a), abs(sin(a))), at, go;
    for (int i = 0; i < 9; ++i) {
        float s = 0.5 * (lo + hi);
        at = big * vec2(cos(s), sin(s)) - ecc * vec2(cos(many * s), sin(many * s));
        go = big * vec2(-sin(s), cos(s)) - ecc * many * vec2(-sin(many * s), cos(many * s));
        if (dot(w - at, go) > 0.0) lo = s; else hi = s;
    }
    vec2  e = vec2(go.y, -go.x) / max(length(go), 1e-4);
    float d = dot(w - at, e);
    n = rot2(-part * j) * vec2(e.x, side * e.y);
    return d + rol;
}

void main()
{
    vec2  p = screenP() - vec2(0.3 * cos(0.031 * sceneTime + 1.0), 0.17 * sin(0.023 * sceneTime + 4.0));
    float first = 2.0 + floor(2.99 * clamp(lobesP, 0.0, 1.0));
    float broad = 0.135 + 0.03 * clamp(stepP, 0.0, 1.0);      // from one ring to the next
    float most = broad / 4.3;                                 // the deepest lobes: thinner, and the rings would break
    float rol = most * (2.2 + 0.6 * clamp(rollP, 0.0, 1.0));
    float inner = 0.037 * first + 0.115;
    float run = 0.36 * sceneTime + 0.5 * audioAdvance + 0.22 * audioPhase;
    float px = 1.0 / resolution.y;
    float fh = famHue();

    vec2  c = vec2(0.0), nRim = vec2(0.0), nWall = vec2(0.0), nBefore = vec2(0.0), q = p;
    float a = 0.0, aBefore = 0.0, dRim = 1.0, dBefore = 1.0, dWall = 1.0, lobes = first, eBefore = most, bigBefore = inner;
    float pocket = 0.0, along = 0.0, turnIt = 0.0;
    int   hit = RINGS;
    for (int k = 0; k < RINGS; ++k) {
        float fk = float(k);
        lobes = first + fk;
        float way = (k & 1) == 0 ? 1.35 : -0.75;              // neighbours turn opposite ways
        a = (way * run + 2.4 * fk + 1.7 * sin(5.0 * fk)) / lobes;
        float big = inner + broad * fk;
        float ecc = most * (0.62 + 0.38 * clamp(1.5 * audioSpectrumSlow[1 + 2 * k], 0.0, 1.0));
        if (k > 0) {                                          // the wheel before lies off this ring's middle, in this direction
            turnIt = lobes * a - (lobes - 1.0) * aBefore;
            c -= eBefore * vec2(cos(turnIt), sin(turnIt));
        }
        q = p - c;
        float r = length(q);
        if (r < big + ecc + 0.09) {                           // near enough to its rim, or inside
            vec2 own = rot2(a) * q, n;
            float root = big - ecc - rol;                     // so far in, there is no need to look for the rim's nearest point
            if (r < 0.75 * root) { dRim = r - root; n = own / max(r, 1e-4); }
            else dRim = rimAway(own, lobes, big, ecc, rol, n);
            nRim = rot2(-a) * n;
            if (dRim < 0.0) {
                hit = k;
                if (k > 0) {                                  // its hollow: a round wall with rollers standing out of it
                    float part = 6.2831853 / lobes, th = atan(own.y, own.x);
                    float j = floor(th / part + 0.5);
                    vec2  mid = bigBefore * vec2(cos(j * part), sin(j * part));
                    float dRol = length(own - mid) - rol, dOut = bigBefore + 2.0 * eBefore - rol - r;
                    dWall = smin(dOut, dRol, 0.012);
                    vec2  nr = dRol < dOut ? (own - mid) / max(length(own - mid), 1e-4) : -own / max(r, 1e-4);
                    nWall = rot2(-a) * nr;
                    // a pocket ends where a roller touches the wheel: on the line from the roller to the rolling point
                    vec2  roll = rot2(a) * (lobes * eBefore * vec2(cos(turnIt), sin(turnIt)));
                    vec2  s1 = mid - roll, s2 = own - roll;
                    float side = s1.x * s2.y - s1.y * s2.x > 0.0 ? 0.0 : -1.0;
                    pocket = j + side;
                    along = th / part - pocket - 0.5;
                    pocket = mod(pocket + lobes, lobes);
                }
                break;
            }
        }
        dBefore = dRim;
        nBefore = nRim;
        aBefore = a;
        eBefore = ecc;
        bigBefore = big;
        dRim = 1.0;
    }
    vec3  col = vec3(0.0);
    float fk = float(hit), warm = (hit & 1) == 0 ? 0.0 : 1.0;
    if (hit > 0 && dWall > 0.0) {
        // a pocket: its filling is pressed together between the two rims
        float who = pocket + 13.0 * fk, room = max(dWall + dBefore, 1e-4), v = dWall / room;
        vec2  own = vec2(hash11(who + 0.31), hash11(1.7 * who + 5.1));
        float len = 6.2831853 * bigBefore / lobes;
        vec3  tint = hash11(3.1 * who + 0.7) < 0.5 ? famCol(fract(fh + 0.5), hash11(who + 2.0)) : famCol(fract(fh + 0.36), hash11(who + 4.0));
        col = skin(own + vec2(0.9 * along * len, 0.2 * (v - 0.5)), 1.8, tint, 0.68) * 1.12;
        float bulge = 4.0 * v * (1.0 - v);
        col *= 0.35 + (0.8 + 0.4 * clamp(audioSwell, 0.0, 1.0)) * sqrt(max(bulge, 0.0));
        vec2  up = mix(nBefore, -nWall, v);
        col *= 1.0 + 0.45 * dot(-up, LAMP) * (2.0 * v - 1.0);
        col *= 0.3 + 0.7 * smoothstep(0.0, 0.035, room);
        col *= 0.4 + 0.6 * smoothstep(0.0, 0.02, dWall + 0.004) * smoothstep(0.0, 0.02, dBefore + 0.004);
    } else {
        // a ring, or the wheel in the middle: the world turns with it
        vec2  own = rot2(a) * q;
        vec3  tint = warm < 0.5 ? famLight(fh, 0.3, 0.5) : famCol(fract(fh + 0.03), 0.6) * 0.62;
        col = skin(vec2(hash11(fk + 0.2), hash11(fk + 7.7)) + 0.85 * own, 1.7, tint, 0.62) * (warm < 0.5 ? 1.05 : 0.85);
        float in1 = -dRim, in2 = hit > 0 ? -dWall : 1.0, wide = 0.0095;
        col *= 1.0 + 0.95 * dot(nRim, LAMP) * exp(-pow(in1 / wide, 2.0)) + 0.95 * dot(nWall, LAMP) * exp(-pow(in2 / wide, 2.0));
        col *= 0.12 + 0.88 * smoothstep(0.0, 2.2 * px, min(in1, in2));
        if (hit == 0) {
            float hub = length(own) - 0.4 * inner;
            col *= 1.0 - 0.7 * exp(-abs(hub) / 0.005);
        }
    }
    finish(col);
}
