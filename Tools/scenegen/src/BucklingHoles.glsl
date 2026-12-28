//@doc
 * @brief BUCKLING HOLES: a thick rubber sheet with a square lattice of round holes.  Pressed, it buckles all at once: every
 * hole turns into an ellipse, one upright, the next lying, and pressed further they close to slits; let go, they swing back
 * through the circle and into the opposite order.  The rubber between them turns to and fro in little crosses and carries
 * its picture along.  The press comes in slow waves from three directions; through the holes, past their thick walls,
 * another world drifts by.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance  -> the waves of pressure (integrated)
 *   audioSwell    -> how wide the holes are punched
 *   audioBassSlow -> how far the holes are squeezed
 *
 * Knobs: sizeP (the holes' distance), thickP (how thick the rubber is), waveP (the direction of the waves), hueP.
//@params sizeP thickP waveP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const vec2 LAMP2 = vec2(-0.59, 0.807);                         ///< The direction to the lamp, in the plane.
float gRound;                                                  ///< An unpressed hole's radius.
float gPress;                                                  ///< How far the press squeezes at most, 0..1.
vec3  gWay;                                                    ///< The three waves' phases.
float gTurn;                                                   ///< The waves' direction.

/**  The press at a place: 0 let go, 1 and -1 the two orders of upright and lying holes.
 *
 * @param x  The place, in holes. (in)
 *
 * @return
 *   The press.
 **/
float pressAt(vec2 x)
{
    vec2  a = rot2(gTurn) * x;
    float s = sin(0.62 * a.x - gWay.x) + 0.85 * sin(0.31 * a.x + 0.50 * a.y - gWay.y) + 0.6 * sin(-0.27 * a.x + 0.66 * a.y - gWay.z);
    s *= 1.05;
    return s / sqrt(1.0 + s * s);                              // it gives way soon and then holds
}

/**  How far a place is from the holes round it.
 *
 * @param x     The place, in holes. (in)
 * @param lean  The slope away from the holes, all of them together. (out)
 *
 * @return
 *   The distance to the nearest rim, negative inside a hole.
 **/
float holesAt(vec2 x, out vec2 lean)
{
    vec2  c = floor(x + 0.5);
    float best = 1e3;
    lean = vec2(0.0);
    for (int k = 0; k < 5; ++k) {
        vec2  i = c + (k == 0 ? vec2(0.0) : k == 1 ? vec2(1.0, 0.0) : k == 2 ? vec2(-1.0, 0.0) : k == 3 ? vec2(0.0, 1.0) : vec2(0.0, -1.0));
        float odd = i.x + i.y;
        odd -= 2.0 * floor(0.5 * odd);
        float e = pressAt(i) * gPress * (odd < 0.5 ? 1.0 : -1.0), t = abs(e);
        float longer = mix(gRound, 0.61, t), shorter = mix(gRound, 0.055, t * (1.2 - 0.2 * t));
        vec2  ab = e > 0.0 ? vec2(longer, shorter) : vec2(shorter, longer), q = x - i;
        float k1 = length(q / ab), k2 = length(q / (ab * ab));
        float d = k1 * (k1 - 1.0) / max(k2, 1e-4);
        vec2  g = q / (ab * ab);
        lean += g / max(length(g), 1e-4) * exp(-max(d, 0.0) / 0.085);
        best = min(best, d);
    }
    return best;
}

void main()
{
    vec2  p = screenP();
    float many = 4.4 - 1.3 * clamp(sizeP, 0.0, 1.0);           // holes over the screen's height
    float way = 0.52 * sceneTime + 0.75 * audioAdvance + 6.28 * startSeed.x;
    gWay = way * vec3(1.0, 0.77, 0.61);
    gTurn = 6.2831853 * clamp(waveP, 0.0, 1.0);
    gRound = 0.375 + 0.045 * clamp(audioSwell, 0.0, 1.0);
    gPress = 0.76 + 0.22 * clamp(audioBassSlow, 0.0, 1.0);
    float slant = 0.35 + 0.05 * sin(0.03 * sceneTime);
    vec2  x = rot2(slant) * p * many + vec2(0.09, 0.055) * sceneTime + 20.0 * startSeed.yz;
    vec2  a = rot2(gTurn) * x;
    x += 0.10 * rot2(-gTurn) * vec2(cos(0.62 * a.x - gWay.x), 0.7 * cos(0.31 * a.x + 0.50 * a.y - gWay.y));  // it is shoved along, too
    vec2  lean, leanB, leanS;
    float d = holesAt(x, lean), px = many / resolution.y;
    lean = rot2(-slant) * lean;
    float fh = famHue();
    float lod = clamp(log2(1024.0 * 0.34 * many / resolution.y) + 0.3, 0.5, 5.0);
    // the world below
    float thick = 0.07 + 0.09 * clamp(thickP, 0.0, 1.0);
    vec2  see = rot2(slant) * (p * 0.75 + vec2(0.35, -0.5));   // the eye looks into the holes a little from aside
    float dB = holesAt(x + see * thick * 2.0, leanB);
    vec3  photo = richOf(0.55 * p + vec2(-0.031, 0.022) * sceneTime + 0.2, lod + 0.3);
    photo /= 1.0 + 0.3 * luma(photo);
    vec3  low = mix(photo, mix(famCol(fract(fh + 0.48), 0.5), vec3(1.0, 0.93, 0.8), 0.25) * (0.18 + 1.25 * luma(photo)), 0.5);
    float dS = holesAt(x + rot2(slant) * LAMP2 * (0.10 + 0.55 * thick), leanS);   // the sheet's shadow falls in from the lamp's side
    low *= (0.22 + 1.05 * smoothstep(0.03, -0.06, dS)) * (0.80 + 0.20 * smoothstep(0.0, 0.10, -dB));
    // the hole's wall
    leanB = rot2(-slant) * leanB;
    leanB /= max(length(leanB), 1e-3);
    float press = pressAt(x) * gPress;
    vec3  tint = mix(famCol(fract(fh + 0.13 * press), 0.5), vec3(1.0, 0.9, 0.78), 0.12 + 0.18 * press * press);
    vec3  wall = tint * (0.10 + 0.78 * max(-dot(leanB, LAMP2), 0.0)) * (0.62 + 0.38 * smoothstep(0.12, 0.0, -d));
    vec3  col = mix(low, wall, smoothstep(-px, px, dB));
    // the rubber: its picture turns with the crosses between the holes
    const float PI = 3.14159265;
    vec2  m = x - 0.17 * press * vec2(sin(PI * x.x) * cos(PI * x.y), -cos(PI * x.x) * sin(PI * x.y));
    photo = richOf(0.31 * m, lod);
    photo /= 1.0 + 0.3 * luma(photo);
    vec3  rub = mix(photo, tint * (0.26 + 0.95 * luma(photo)), 0.74) * 0.92;
    vec3  n = normalize(vec3(-1.25 * lean, 1.0));              // it rounds off toward every hole
    vec3  lamp = normalize(vec3(LAMP2, 0.85));
    float lit = max(dot(n, lamp), 0.0) / lamp.z;
    rub *= 0.16 + 0.80 * lit;
    float gloss = pow(max(dot(n, normalize(lamp + vec3(0.0, 0.0, 1.0))), 0.0), 38.0);
    rub += mix(tint, vec3(1.0, 0.97, 0.9), 0.65) * 0.42 * gloss * smoothstep(0.35, 0.05, d);
    col = mix(col, rub, smoothstep(-px, px, d));
    finish(col * 1.1);
}
