//@doc
 * @brief PEELING GLOBES: globes that are peeled like an orange, each in one long ribbon.  The ribbon loosens and stretches
 * into an open helix, so that one looks through between its turns at its other side, at the smaller globe inside and at
 * the globes behind; then it winds itself up again without a gap.  Two layers of globes, close together, every one in
 * another state and with its axis another way, sliding past each other.  A ray meets a stretched globe twice; whether
 * there is paper at either place is one number -- the turns counted from pole to pole minus the angle round the axis.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance  -> the peeling and winding up (integrated)
 *   audioPhase    -> the globes' turning (integrated)
 *   audioSwell    -> how far the helices stretch
 *   audioBassSlow -> how large the globes inside are
 *
 * Knobs: sizeP (the globes' size), turnsP (how many turns a ribbon has), coreP (the inner globes' size), hueP.
//@params sizeP turnsP coreP
//@audio audioPhase audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const vec3  LAMP = vec3(-0.50, 0.60, 0.624);                   ///< The direction to the lamp.
const float PI = 3.14159265;

/**  The ribbon on a globe: how far a place is from its middle line.
 *
 * @param h      The place on the unit globe, the third coordinate along its axis. (in)
 * @param turns  The ribbon's turns from pole to pole. (in)
 * @param spin   The globe's turn. (in)
 * @param share  How much of the surface the ribbon covers. (in)
 * @param along  How far along the ribbon the place is, in turns. (out)
 *
 * @return
 *   -1..1 on the ribbon from edge to edge; beyond that it is open.
 **/
float ribbonAt(vec3 h, float turns, float spin, float share, out float along)
{
    float lat = asin(clamp(h.z, -1.0, 1.0)) / PI + 0.5;
    float g = turns * lat - (atan(h.y, h.x) + spin) / (2.0 * PI);
    float f = g - floor(g);
    along = turns * lat - f;
    return (2.0 * f - 1.0) / share;
}

void main()
{
    vec2  p = screenP();
    float R = 0.175 + 0.05 * clamp(sizeP, 0.0, 1.0);
    float turns = 3.0 + floor(2.99 * clamp(turnsP, 0.0, 1.0));
    float run = 0.36 * sceneTime + 0.42 * audioAdvance + 6.28 * startSeed.x;
    float most = 0.75 + 0.25 * clamp(audioSwell, 0.0, 1.0);
    float core = R * (0.40 + 0.12 * clamp(coreP, 0.0, 1.0) + 0.10 * clamp(audioBassSlow, 0.0, 1.0));
    float apart = 2.02 * R;
    float best = -1e3, what = 0.0, bestAcross = 0.0, bestAlong = 0.0, bestWho = 0.0, bestShare = 1.0, bestSpin = 0.0, bestZ = 0.0;
    vec3  bestN = vec3(0.0, 0.0, 1.0), bestH = vec3(0.0), bestU = vec3(0.0), bestV = vec3(0.0), bestA = vec3(0.0);
    vec2  bestAB = vec2(1.0), bestP = vec2(0.0);
    for (int layer = 0; layer < 2; ++layer) {
        float lay = float(layer);
        vec2  drift = (layer == 0 ? vec2(0.034, 0.021) : vec2(-0.013, 0.018)) * sceneTime + 9.0 * startSeed.yz + vec2(0.0, 0.9 * lay);
        vec2  x = rot2(0.24) * p + drift;
        vec2  l = vec2(x.x - 0.57735027 * x.y, 1.1547005 * x.y) / apart, c0 = floor(l + 0.5);
        float zc = layer == 0 ? 0.0 : -1.75 * R;
        for (int k = 0; k < 7; ++k) {
            vec2  j = c0 + (k == 0 ? vec2(0.0) : k == 1 ? vec2(1.0, 0.0) : k == 2 ? vec2(-1.0, 0.0) : k == 3 ? vec2(0.0, 1.0) : k == 4 ? vec2(0.0, -1.0) : k == 5 ? vec2(1.0, -1.0) : vec2(-1.0, 1.0));
            vec2  q = rot2(-0.24) * (x - apart * vec2(j.x + 0.5 * j.y, 0.8660254 * j.y));
            float who = hash21(j + vec2(57.0 * lay, 13.0 * lay) + 0.5), h2 = hash21(vec2(who, 57.31)), h3 = hash21(vec2(who, 211.7));
            float open1 = 0.5 - 0.5 * cos(run * (0.85 + 0.3 * h2) + 6.2831853 * h3);
            open1 = open1 * open1 * (3.0 - 2.0 * open1) * most;
            float a = R * (1.0 + 0.52 * open1), b = R * (1.0 - 0.17 * open1);
            if (dot(q, q) > a * a) continue;
            // the globe's axis and two directions across it
            float az = 6.2831853 * who + (h2 - 0.5) * 0.16 * sceneTime, el = 0.15 + 0.5 * h3;
            vec3  n = vec3(cos(az) * cos(el), sin(az) * cos(el), sin(el));
            vec3  u = normalize(vec3(n.y, -n.x, 0.0)), v = cross(n, u);
            vec3  o = vec3(dot(q, u.xy) / b, dot(q, v.xy) / b, dot(q, n.xy) / a), d = vec3(u.z / b, v.z / b, n.z / a);
            float dd = dot(d, d), od = dot(o, d), disc = od * od - dd * (dot(o, o) - 1.0);
            float share = 1.0 - 0.58 * open1;
            float spin = (h3 < 0.5 ? 1.0 : -1.0) * ((0.20 + 0.25 * h2) * sceneTime + 0.20 * audioPhase) + 2.4 * open1;
            if (disc > 0.0) {
                float s = sqrt(disc);
                for (int side = 0; side < 2; ++side) {         // the near wall, then the far one from inside
                    float z = (-od + (side == 0 ? s : -s)) / dd;
                    if (z + zc < best) continue;
                    vec3  h = o + z * d;
                    float along, across = ribbonAt(h, turns, spin, share, along);
                    if (abs(across) > 1.0) continue;
                    best = z + zc; what = side == 0 ? 0.0 : 1.0;
                    bestAcross = across; bestAlong = along; bestWho = who; bestShare = share; bestSpin = spin; bestZ = z;
                    bestN = normalize(h.x / b * u + h.y / b * v + h.z / a * n);
                    bestH = h; bestU = u; bestV = v; bestA = n; bestAB = vec2(a, b); bestP = q;
                }
            }
            float in2 = core * core - dot(q, q);               // the smaller globe inside
            if (in2 > 0.0 && sqrt(in2) + zc > best) {
                float z = sqrt(in2);
                best = z + zc; what = 2.0; bestWho = who; bestShare = share; bestSpin = spin; bestZ = z;
                bestN = vec3(q, z) / core;
                bestH = vec3(dot(bestN, u), dot(bestN, v), dot(bestN, n));
                bestU = u; bestV = v; bestA = n; bestAB = vec2(a, b); bestP = q;
            }
        }
    }
    float fh = famHue(), px = 1.0 / resolution.y;
    float lod = clamp(log2(1024.0 * 0.62 / (2.0 * R * resolution.y)) + 0.6, 0.5, 5.0);
    vec3  photo = richOf(0.5 * p + vec2(0.011, -0.017) * sceneTime, lod + 1.5);
    vec3  col = famCol(fract(fh + 0.5), 0.5) * (0.05 + 0.10 * luma(photo));   // far behind
    if (best > -1e2) {
        vec2  own = vec2(hash21(vec2(bestWho, 37.0)), hash21(vec2(bestWho, 83.0)));
        float two = floor(3.0 * hash21(vec2(bestWho, 7.7)));         // three kinds of globes
        vec3  tint, n = bestN;
        if (what < 1.5) {
            photo = richOf(own + vec2(0.30 * bestAlong, 0.11 * bestShare * bestAcross), lod);
            vec3 outer = two < 0.5 ? famCol(fh, 0.5) : two < 1.5 ? famLight(fract(fh + 0.08), 0.5, 0.72) : mix(famCol(fract(fh + 0.46), 0.5), vec3(1.0, 0.9, 0.7), 0.12);
            vec3 inner = two < 0.5 ? mix(famCol(fract(fh + 0.46), 0.5), vec3(1.0, 0.9, 0.7), 0.25) : two < 1.5 ? famCol(fract(fh + 0.40), 0.4) : famLight(fh, 0.4, 0.45);
            tint = what < 0.5 ? outer : inner;
        } else {
            float al, ac = ribbonAt(vec3(bestH.xy, -bestH.z), 3.0, -1.7 * bestSpin, 1.0, al);
            photo = richOf(own.yx + vec2(0.22 * al, 0.13 * ac), lod);
            tint = abs(ac) < 0.5 ? famCol(fract(fh + 0.46), 0.5) : famLight(fh, 0.5, 0.8);
        }
        photo /= 1.0 + 0.3 * luma(photo);
        col = mix(photo, tint * (0.17 + 1.2 * luma(photo)), 0.60);
        if (what > 0.5 && what < 1.5) n = -n;                  // one sees the far wall's inner side
        float lit = max(dot(n, LAMP), 0.0);
        // inside, the ribbon's own shadow falls in stripes
        if (what > 0.5) {
            vec3  at = vec3(bestP, bestZ);
            float a = bestAB.x, b = bestAB.y;
            vec3  o = vec3(dot(at, bestU) / b, dot(at, bestV) / b, dot(at, bestA) / a);
            vec3  d = vec3(dot(LAMP, bestU) / b, dot(LAMP, bestV) / b, dot(LAMP, bestA) / a);
            float dd = dot(d, d), od = dot(o, d), disc = max(od * od - dd * (dot(o, o) - 1.0), 0.0);
            vec3  h = o + (-od + sqrt(disc)) / dd * d;
            float al, ac = abs(ribbonAt(h, turns, bestSpin, bestShare, al)) * bestShare;
            lit *= smoothstep(-0.10, 0.10, ac - bestShare);
        }
        vec3 half1 = normalize(LAMP + vec3(0.0, 0.0, 1.0));
        float base = what < 0.5 ? 0.26 : what < 1.5 ? 0.20 : 0.34;
        col *= base + (what < 0.5 ? 1.05 : 1.0) * lit + 0.10 * n.z;
        if (what < 0.5) {
            col += tint * 0.30 * pow(max(dot(n, half1), 0.0), 30.0);
            col *= 0.45 + 0.55 * smoothstep(0.0, 0.09, (1.0 - abs(bestAcross)) * bestShare);     // the cut
            col += tint * 0.30 * smoothstep(0.16, 0.05, (1.0 - abs(bestAcross)) * bestShare) * (1.0 - bestShare) * lit;
        } else {
            col *= 0.7 + 0.3 * smoothstep(0.0, 0.10, (1.0 - abs(bestAcross)) * bestShare);
        }
        col *= smoothstep(-2.7 * R, 0.55 * R, best) * 0.80 + 0.28; // the lower layer lies in the upper one's shade
    }
    finish(col * 1.1);
}
