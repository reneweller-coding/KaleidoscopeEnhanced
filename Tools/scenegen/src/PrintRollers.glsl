//@doc
 * @brief PRINT ROLLERS: broad ink rollers cross the plane, side by side in lanes, every second one from the other end, and
 * each prints its own pattern in its own colours over whatever was there.  When a set is through, the next one comes from
 * another direction.  A roller is a real cylinder: its relief comes over the top twice as fast as the roller goes, and the
 * same figure that dips under it stands on the ground behind it, wet at first, then drying.  For every place the moment
 * when each roller passed is known, and the last one wins; no picture is kept.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance, audioPhase -> the rollers' way (integrated)
 *   audioBassSlow            -> how fat the printed figures are
 *   audioSwell               -> how long the ink stays wet
 *
 * Knobs: laneP (how broad the lanes are), figureP (which figures are cut into the rollers), turnP (the directions they come from), hueP.
//@params laneP figureP turnP
//@audio audioSwell audioBassSlow
//@body
const vec2  LAMP = vec2(-0.55, 0.835);                        ///< Where the light comes from.
const float PI = 3.1415927;                                   ///< Half a turn.
const float ROLL = 0.105;                                     ///< A roller's radius on the screen.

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

/**  The figure cut into a roller, as a height: above 0 is ink.
 *
 * @param u     Along the way, in rounds of the roller. (in)
 * @param v     Across the lane, -0.5..0.5. (in)
 * @param kind  Which figure. (in)
 * @param fat   How fat it is, 0 the usual. (in)
 *
 * @return
 *   The height, about -1..1.
 **/
float figureOf(float u, float v, float kind, float fat)
{
    if (kind < 0.5) {                                         // broad chevrons
        float s = fract(3.0 * u + 1.3 * abs(v));
        return 0.32 + fat - 1.35 * abs(s - 0.5) * 2.0 + 0.35;
    }
    if (kind < 1.5) {                                         // discs in rows, every second row set off, with an eye
        float row = floor(4.0 * u), s = 4.0 * u - row - 0.5, t = 2.0 * v + 0.5 * mod(row, 2.0);
        t = t - floor(t + 0.5);
        float r = length(vec2(0.36 * s, 0.5 * t)) / 0.2;
        return min(1.0 + fat - r, 3.0 * (r - 0.42));
    }
    if (kind < 2.5) {                                         // scales with rings, row over row, six rows to a round
        float g = -1.0;
        for (int i = 2; i >= 0; --i) {
            float row = floor(6.0 * u) - float(i), t = v + 0.5 * mod(row, 2.0);
            t -= floor(t + 0.5);
            float r = length(vec2((6.0 * u - row) * 0.33, t)) / 0.57;
            if (r < 1.0) { g = cos(PI * 4.0 * r + 0.4) + 1.2 * fat + 0.15; break; }
        }
        return g;
    }
    // waves that run on from lane edge to lane edge
    float s = fract(2.0 * u + 0.16 * sin(4.0 * PI * v) + 1.0 * v);
    return 1.0 + fat - 3.4 * abs(s - 0.5);
}

void main()
{
    vec2  p = screenP();
    float lane = 0.27 + 0.12 * clamp(laneP, 0.0, 1.0);
    float beat = 0.12 * sceneTime + 0.14 * audioAdvance + 0.05 * audioPhase;
    float px = 1.0 / resolution.y;
    float fh = famHue();
    float setNo = floor(beat);
    const float FROM = 1.2;                                   // the rollers start and end outside the picture
    const float PACE = 1.15;                                  // their way in one set
    float fat = 0.5 * clamp(audioBassSlow, 0.0, 1.0) - 0.12;

    float best = -1e4, bestS = 0.0, bestV = 0.0, bestWho = 0.0, bestKind = 0.0, bestEdge = 0.0;
    float over = 0.0, overY = 0.0, overU = 0.0, overV = 0.0, overWho = 0.0, overKind = 0.0, shade = 1.0;
    vec2  overDir = vec2(1.0, 0.0);
    for (int e = 0; e < 10; ++e) {
        float m = setNo - float(e / 2), late = float(e & 1);
        float th = 6.2831853 * clamp(turnP, 0.0, 1.0) + 2.0 * m + 0.5 * sin(1.7 * m);
        vec2  d = vec2(cos(th), sin(th));
        float lat = dot(p, vec2(-d.y, d.x)) / lane + fract(0.37 * m), l = floor(lat);
        if (mod(l + 1000.0, 2.0) != late) continue;           // the other rollers' lane
        float s = dot(p, d) * (late < 0.5 ? 1.0 : -1.0), v = lat - l - 0.5;
        float who = hash21(vec2(l + 0.5, m + 0.25));
        float wait = 0.75 * who;                              // they do not start all at once
        float pass = m + wait + (s + FROM) / PACE;            // the moment when the roller was here
        if (pass <= beat && pass > best) {
            best = pass;
            bestS = s;
            bestV = v;
            bestWho = who;
            bestKind = floor(4.0 * fract(0.618 * (m + 3.0 * late) + 0.5 * l + clamp(figureP, 0.0, 1.0)));
            bestEdge = (0.5 - abs(v)) * lane;
        }
        if (e < 8 && over < 0.5) {
            float y = (pass - beat) * PACE;                   // so far it is ahead of the axle
            if (abs(y) < ROLL) {
                over = 1.0;
                overY = y / ROLL;
                overU = (s - y + ROLL * (PI - asin(overY))) / (2.0 * PI * ROLL);
                overV = v;
                overWho = who;
                overKind = floor(4.0 * fract(0.618 * (m + 3.0 * late) + 0.5 * l + clamp(figureP, 0.0, 1.0)));
                overDir = d * (late < 0.5 ? 1.0 : -1.0);
            }
            float gone = abs(y + 0.03 * dot(d, LAMP)) - ROLL;
            shade = min(shade, 0.45 + 0.55 * smoothstep(-0.02, 0.09, gone));
        }
    }
    vec3  col;
    if (over > 0.5) {
        float g = figureOf(overU, overV, overKind, fat), up = sqrt(max(1.0 - overY * overY, 0.0));
        vec3  tint = overWho < 0.5 ? famLight(fh, 0.5, 0.65) : famLight(fract(fh + 0.45), 0.5, 0.45);
        float ink = smoothstep(-0.12, 0.12, g);
        vec2  uv = vec2(overWho * 7.0 + abs(fract(overU) - 0.5) * 0.75, 0.42 * overV + 3.0 * overWho);
        col = skin(uv, 3.2, tint, 0.8) * mix(0.62, 1.0, ink);
        float slope = clamp(8.0 * (figureOf(overU + 0.012, overV, overKind, fat) - g), -1.0, 1.0);
        col *= 1.0 - 0.2 * slope;
        float facing = dot(vec3(overDir * overY, up), normalize(vec3(LAMP, 0.9)));
        col *= 0.42 + 0.8 * max(facing, 0.0) + 0.3 * pow(max(facing, 0.0), 10.0);
        float side = (0.5 - abs(overV)) * lane;
        col *= 0.15 + 0.85 * smoothstep(0.002, 0.009, side);
        col *= 0.35 + 0.65 * smoothstep(0.0, 0.45, up);
    } else {
        float round1 = bestS / (2.0 * PI * ROLL);
        float g = figureOf(round1, bestV, bestKind, fat);
        float soft = 0.03 + 6.0 * px, ink = smoothstep(-soft, soft, g);
        float pick = fract(bestWho * 5.3);
        vec3  low = pick < 0.34 ? famCol(fract(fh + 0.03), 0.4) * 0.5 : pick < 0.67 ? famCol(fract(fh + 0.45), 0.4) * 0.65 : famCol(fract(fh + 0.55), 0.6) * 0.5;
        vec3  top = pick < 0.34 ? famLight(fract(fh + 0.45), 0.5, 0.45) : pick < 0.67 ? famLight(fh, 0.5, 0.75) : famCol(fract(fh + 0.02), 0.5);
        vec2  uv = vec2(bestWho * 7.0 + abs(fract(round1) - 0.5) * 0.75, 0.42 * bestV + 3.0 * bestWho);
        col = mix(skin(uv + 0.4, 3.0, low, 0.8), skin(uv, 3.0, top, 0.86), ink);
        float age = (beat - best) * PACE;                     // its way since then
        float wet = exp(-age / (0.35 + 0.5 * clamp(audioSwell, 0.0, 1.0)));
        // the ink stands up a little while it is wet
        float slope = clamp(7.0 * (figureOf(round1 + 0.012, bestV, bestKind, fat) - g), -1.0, 1.0);
        col *= (0.8 + 0.4 * wet) * (1.0 + (0.12 + 0.3 * wet) * slope);
        col *= 0.55 + 0.45 * smoothstep(0.0, 0.006, bestEdge);
        col *= shade;
    }
    finish(col);
}
