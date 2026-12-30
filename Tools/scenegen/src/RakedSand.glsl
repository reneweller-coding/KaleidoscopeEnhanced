//@doc
 * @brief RAKED SAND: wide rakes draw their combed grooves through coloured sand, bundle beside bundle, bend round the
 * stones that lie in their way and close up again behind them; and before they are through, the next ones come from another
 * side and rake everything over.  The way round a stone is that of water round a pillar: a groove is a line on which the
 * stream function of the flow keeps its value, so grooves never cross and never end at a stone, and the flow's potential
 * tells for every place when the rake was there.  The last one wins; no picture is kept.  Round every stone goes a small
 * rake of its own that draws rings.  Every pass turns up sand of another colour.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance, audioPhase -> the way of the rakes (integrated)
 *   audioBassSlow            -> how deep the grooves are
 *   audioSwell               -> how large the stones are
 *
 * Knobs: laneP (how wide the rakes are), toothP (how far apart their teeth), turnP (where they come from), hueP.
//@params laneP toothP turnP
//@audio audioSwell audioBassSlow
//@body
const vec2  LAMP = vec2(-0.72, 0.694);                        ///< Where the light comes from: low, from the side.
const float PI = 3.1415927;                                   ///< Half a turn.
const float APART = 0.82;                                     ///< The stones' mean distance.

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

/**  A stone.
 *
 * @param g  Its place in the lattice. (in)
 *
 * @return
 *   Its middle and the radius of the rings raked round it.
 **/
vec3 stoneAt(vec2 g)
{
    vec2 h = hash22(g + 0.5);
    return vec3((g + 0.5 + 0.44 * (h - 0.5)) * APART, 0.125 + 0.085 * fract(h.x * 7.0));
}

/**  The flow round the stones.
 *
 * @param q  The place. (in)
 * @param d  The direction the flow has far away. (in)
 *
 * @return
 *   The potential (how far along) and the stream function (which groove).
 **/
vec2 flowAt(vec2 q, vec2 d)
{
    vec2 across = vec2(-d.y, d.x), base = floor(q / APART);
    vec2 w = vec2(dot(q, d), dot(q, across));
    for (int j = -1; j <= 1; ++j) {
        for (int i = -1; i <= 1; ++i) {
            vec3  s = stoneAt(base + vec2(float(i), float(j)));
            vec2  v = q - s.xy;
            float r2 = max(dot(v, v), 0.25 * s.z * s.z);
            float k = s.z * s.z / r2 * smoothstep(0.62 * APART, 0.3 * APART, sqrt(r2));   // out of its reach before the next one begins
            w += k * vec2(dot(v, d), -dot(v, across));
        }
    }
    return w;
}

void main()
{
    vec2  p = screenP(), drift = vec2(0.011, 0.008) * sceneTime, q = p + drift;
    float lane = 0.3 + 0.16 * clamp(laneP, 0.0, 1.0);
    float teeth = 7.0 - floor(2.99 * clamp(toothP, 0.0, 1.0));
    float beat = 0.085 * sceneTime + 0.14 * audioAdvance + 0.06 * audioPhase;
    float px = 1.0 / resolution.y;
    float fh = famHue();
    float setNo = floor(beat);
    const float FROM = 1.25;                                  // the rakes start and end outside the picture
    const float PACE = 1.15;                                  // their way in the time from set to set
    float carve = 0.75 + 0.45 * clamp(audioBassSlow, 0.0, 1.0);

    // the stone whose rings it lies in, if any
    vec2  base = floor(q / APART), sv = vec2(1.0);
    float sr = 0.1, sd = 1e3, sWho = 0.0;
    for (int j = -1; j <= 1; ++j) {
        for (int i = -1; i <= 1; ++i) {
            vec2  g = base + vec2(float(i), float(j));
            vec3  s = stoneAt(g);
            float d = length(q - s.xy) - s.z;
            if (d < sd) { sd = d; sv = q - s.xy; sr = s.z; sWho = hash21(g + 0.7); }
        }
    }
    float age, tone, rakeY = 1e3, shade = 1.0, v = 0.0, tooth, stoneR = sr * (0.5 + 0.1 * clamp(audioSwell, 0.0, 1.0));
    vec2  flow = vec2(0.0), slopeDir = vec2(1.0, 0.0), rakeDir = vec2(1.0, 0.0), own = vec2(0.0);
    float phase;                                              // where between two grooves
    if (sd < 0.0) {
        // the rings: a small rake goes round
        float r = length(sv), th = atan(sv.y, sv.x), sgn = sWho < 0.5 ? 1.0 : -1.0;
        float turn = sgn * (6.2831853 * sWho - th) / (2.0 * PI) + 0.42 * beat;
        age = fract(turn) / 0.42 * PACE;
        float back = fract(-turn) / 0.42 * PACE;
        rakeY = min(back, 9.0) * r * 2.0;
        rakeDir = sgn * vec2(-sv.y, sv.x) / max(r, 1e-3);
        tone = fract(sWho * 3.7);
        float n = max(floor(0.45 * sr * teeth / lane + 0.5), 2.0);   // how many rings: by the place's size alone, so none comes or goes with the swell
        phase = (r - stoneR) / (sr - stoneR) * n;
        slopeDir = sv / max(r, 1e-3);
        own = vec2(sWho, fract(sWho * 9.0) + 0.7 * r);
        v = 0.0;
        tooth = (sr - stoneR) / n;
        flow = vec2(r, 0.0);
    } else {
        float best = -1e4, bestSet = 0.0, bestLane = 0.0, bestHand = 1.0;
        for (int m1 = 0; m1 < 5; ++m1) {
            float m = setNo - float(m1), th = 6.2831853 * clamp(turnP, 0.0, 1.0) + 2.0 * m + 0.5 * sin(1.7 * m);
            vec2  d = vec2(cos(th), sin(th)), w = flowAt(q, d);
            float lat = w.y / lane + fract(0.37 * m), l = floor(lat), late = mod(l, 2.0);
            float hand = late < 0.5 ? 1.0 : -1.0, s = (w.x - dot(drift, d)) * hand;
            float who = hash21(vec2(l + 0.5, m + 0.25)), pass = m + 0.75 * who + (s + FROM) / PACE;
            if (pass <= beat && pass > best) { best = pass; bestSet = m; bestLane = l; bestHand = hand; flow = w; v = lat - l - 0.5; }
            float y = (pass - beat) * PACE;
            if (y > 0.0 && y < rakeY) { rakeY = y; rakeDir = d * hand; }
        }
        age = (beat - best) * PACE;
        float who = hash21(vec2(bestLane + 0.5, bestSet + 0.25)), th = 6.2831853 * clamp(turnP, 0.0, 1.0) + 2.0 * bestSet + 0.5 * sin(1.7 * bestSet);
        vec2  d = vec2(cos(th), sin(th));
        tone = fract(0.41 * bestSet + 0.5 * mod(bestLane, 2.0) + 0.17 * who);
        phase = (v + 0.5) * teeth;
        const float E = 0.004;
        slopeDir = vec2(flowAt(q + vec2(E, 0.0), d).y - flow.y, flowAt(q + vec2(0.0, E), d).y - flow.y) / E;
        tooth = lane / teeth / max(length(slopeDir), 0.2);
        slopeDir /= max(length(slopeDir), 1e-3);
        own = vec2(who + 0.16 * flow.x, fract(who * 9.0) + 0.55 * v * lane);
    }
    vec3  tint = tone < 0.25 ? famCol(fract(fh + 0.02), 0.5) * 0.9 : tone < 0.5 ? famCol(fract(fh + 0.46), 0.4) : tone < 0.75 ? famLight(fh, 0.5, 0.75) : famCol(fract(fh + 0.55), 0.6) * 0.75;
    vec3  col = skin(own, 2.3, tint, 0.62);
    // ridge and groove, lit from the side; where they are finer than the picture can show they go over into their mean
    float fine = smoothstep(2.5 * px, 6.0 * px, tooth), sway = 2.0 * PI * phase;
    float up = 0.5 - 0.5 * cos(sway), lean = sin(sway) / sqrt(1.0 + 0.6 * cos(sway) * cos(sway));
    float fresh = 0.75 + 0.45 * exp(-1.3 * age);
    col *= mix(1.0, (0.42 + 0.72 * up) * (1.0 - 0.75 * carve * lean * dot(slopeDir, LAMP)), fine) * fresh;
    if (sd >= 0.0) col *= 1.0 + 0.5 * (smoothstep(0.42, 0.47, abs(v)) - 1.4 * smoothstep(0.475, 0.5, abs(v)));
    else col *= 0.55 + 0.45 * smoothstep(0.0, 0.008, -sd);
    // the rake: a bar across the lane, its teeth behind it, sand heaped up before it
    float bar = 0.034;
    if (sd >= 0.0 || length(sv) > stoneR + 0.006) {
        shade = 0.45 + 0.55 * smoothstep(bar, bar + 0.06, rakeY);
        col *= rakeY < 5.0 ? shade : 1.0;
        float side = sd >= 0.0 ? 1.0 : 0.0;
        if (rakeY < bar && side > 0.5) {
            float h = rakeY / bar * 2.0 - 1.0;
            vec3  wood = skin(vec2(0.3, 0.2) + 0.25 * q, 3.0, famLight(fh, 0.5, 0.7), 0.7);
            wood *= 0.55 + 0.6 * sqrt(max(1.0 - h * h, 0.0)) + 0.35 * h * dot(rakeDir, LAMP);
            col = mix(col, wood, smoothstep(0.0, 2.0 * px, rakeY) * smoothstep(bar, bar - 2.0 * px, rakeY));
        }
    }
    // the stone, and its shadow
    if (sd < 0.0) {
        float r = length(sv), k = r / stoneR;
        float dark = length(sv + 0.035 * LAMP) - stoneR;
        col *= 0.3 + 0.7 * smoothstep(-0.012, 0.03, dark);
        if (r < stoneR + px) {
            float h = sqrt(max(1.0 - k * k, 0.0));
            vec3  n = normalize(vec3(sv / stoneR, 0.6 + h)), c = skin(vec2(fract(sWho * 31.0), sWho) + 1.3 * sv / (0.7 + 0.5 * h), 1.4, famLight(fract(fh + 0.46), 0.5, 0.35), 0.4);
            c *= 0.3 + 1.0 * max(dot(n, normalize(vec3(LAMP, 0.8))), 0.0) + 0.6 * pow(max(dot(n, normalize(vec3(LAMP, 1.6))), 0.0), 24.0);
            col = mix(col, c, smoothstep(stoneR + px, stoneR - px, r));
        }
    }
    finish(col);
}
