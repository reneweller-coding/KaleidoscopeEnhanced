//@doc
 * @brief BRANCHED RIVER: a broad even light runs through a medium that is only slightly uneven -- and yet does not spread evenly.
 * Every gentle hollow bends it a little together, and after a while it gathers in branches like a river's arms, that split and
 * meet and split again (a flow found for electrons, for sea waves and for light in a soap film).  A field of the scene's own
 * follows the wave from row to row, each row made from the two before it.  The picture is the map of that light: a sheet for
 * every doubling, one lying on the other like the bands of an agate, each cut from its own piece of the photo's world.  The
 * medium wanders, the arms sway, tear off and grow together, and the sheets walk from the arms out over the whole plane.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance  -> the medium's way under the light (integrated)
 *   audioMidSlow  -> how strongly the medium bends the light: nearer to its source it begins to branch
 *   audioSwell    -> how high the sheets lie on each other
 *
 * Knobs: roughP (how large the medium's hollows are), bandP (how many sheets lie on each other), hueP.
//@params roughP bandP
//@audio audioSwell audioMidSlow
//@state 384 256 240 32
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
/**  The product of two complex numbers.
 *
 * @param a  The first. (in)
 * @param b  The second. (in)
 *
 * @return
 *   a times b.
 **/
vec2 cxMul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }

/**  The medium's thickness: a few long waves in all directions, whole numbers of them across the field.
 *
 * @param c  The place in cells. (in)
 *
 * @return
 *   About -2 to 2.
 **/
float mediumAt(vec2 c)
{
    float t = 0.3 * sceneTime + 0.6 * audioAdvance, v = 0.0;
    float grain = 0.95 - 0.3 * clamp(roughP, 0.0, 1.0);
    for (int i = 0; i < 12; ++i) {
        float f = float(i), an = 3.14159265 * (f + hash11(f + 0.31)) / 12.0;
        float len = (0.075 + 0.075 * hash11(f + 5.7)) * grain; // radians to a cell
        float across = floor(len * cos(an) * 384.0 / 6.2831853 + 0.5);
        v += sin(6.2831853 * (across * c.x / 384.0 + hash11(f + 2.2 + 20.0 * startSeed.y)) + len * sin(an) * c.y - t * (0.4 + 0.8 * hash11(f + 9.1)));
    }
    return 0.41 * v;
}

/**  One step of the field: every row from the two above it (the wave equation for light that runs one way, by a scheme that
 * neither gains nor loses).  In a step only every third row moves on, the next one in the next step: so a row always finds the
 * two before it as one and the same wave left them.  All rows at once would mix waves of different ages, and that grows.
 *
 * @return
 *   The wave (rg), the light smoothed over its neighbourhood (b), the medium (a).
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    float v = mediumAt(vec2(ip));
    vec4  old = stAt(ip);
    vec2  w = vec2(1.0, 0.0);
    if (ip.y > 0 && mod(stateFrame - float(ip.y) + 768.0, 3.0) > 0.5) w = old.rg;
    else if (ip.y > 0) {
        const float SPREAD = 0.6;                             // 1 / (2 k): how fast light runs apart sideways
        float turn = (0.1 + 0.05 * clamp(audioMidSlow, 0.0, 1.0)) * v;
        vec2  phase = vec2(cos(turn), sin(turn));
        vec2  l = stAt(ip + ivec2(-1, -1)).rg, r = stAt(ip + ivec2(1, -1)).rg;
        if (ip.y == 1) w = cxMul(phase, stAt(ip + ivec2(0, -1)).rg);
        else {
            vec2 b = stAt(ip + ivec2(0, -2)).rg;
            vec2 sum = cxMul(vec2(1.0, -2.0 * SPREAD), cxMul(phase, b)) + cxMul(vec2(0.0, 2.0 * SPREAD), l + r);
            w = cxMul(phase, cxMul(sum, vec2(1.0, -2.0 * SPREAD))) / (1.0 + 4.0 * SPREAD * SPREAD);
        }
        if (stateFrame < 0.5) w = vec2(1.0, 0.0);
        float size = length(w);
        if (size > 6.0) w *= 6.0 / size;
    }
    float near4 = 0.25 * (stAt(ip + ivec2(1, 0)).b + stAt(ip + ivec2(-1, 0)).b + stAt(ip + ivec2(0, 1)).b + stAt(ip + ivec2(0, -1)).b);
    return vec4(w, stateFrame < 0.5 ? 1.0 : mix(near4, dot(w, w), 0.045), v);
}

/**  The light at a place, by a cubic spline, so that the sheets' borders have no corners.
 *
 * @param c  The place in cells. (in)
 *
 * @return
 *   The light, 1 on the average.
 **/
float lightAt(vec2 c)
{
    vec2 q = c - 0.5, k = floor(q), f = q - k, g = 1.0 - f;
    vec2 w0 = g * g * g / 6.0, w1 = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f), w2 = 2.0 / 3.0 - 0.5 * g * g * (2.0 - g), w3 = f * f * f / 6.0;
    vec2 a = w0 + w1, b = w2 + w3, at0 = k - 0.5 + w1 / a, at1 = k + 1.5 + w3 / b;
    return max(a.y * (a.x * stLin(at0).b + b.x * stLin(vec2(at1.x, at0.y)).b) + b.y * (a.x * stLin(vec2(at0.x, at1.y)).b + b.x * stLin(at1).b), 0.0);
}

void main()
{
    if (statePass == 1) { fragColor = stateStep(); return; }
    const float CELLS = 105.0;                                // cells to the picture's height
    float tilt = 0.42 + 0.12 * sin(0.03 * sceneTime + 6.2831853 * startSeed.x);
    vec2  p = screenP(), u = rot2(tilt) * p;
    vec2  c = vec2(u.x * CELLS + 192.0 + 1.5 * sceneTime, 150.0 - u.y * CELLS);
    float many = 0.7 + 0.4 * clamp(bandP, 0.0, 1.0), rise = 0.07 * sceneTime;
    float h0 = log2(lightAt(c) + 0.12), hx = log2(lightAt(c + vec2(1.0, 0.0)) + 0.12), hy = log2(lightAt(c + vec2(0.0, 1.0)) + 0.12);
    float level = many * h0 - rise, id = floor(level), at = level - id;
    vec2  up = many * vec2(hx - h0, h0 - hy);                 // toward the light, a cell's length
    float steep = max(length(up), 1e-4), px = CELLS / resolution.y;
    float below = at / steep, above = (1.0 - at) / steep;     // cells to the border below and to the one above
    vec2  dir = up / steep, lamp = rot2(tilt) * vec2(-0.6, 0.8);
    float fh = famHue(), who = hash11(id + 3.7), kind = id - 3.0 * floor(id / 3.0);
    vec3  photo = richOf(vec2(who, fract(who * 61.7)) + 0.36 * rot2(2.0 * who) * u + 0.012 * up, 1.8);
    photo *= 1.4 / (0.45 + luma(photo));                      // its lights stay below white
    float l = luma(photo);
    vec3  tint = kind < 0.5 ? famCol(fh, 0.3) * 0.5 : kind < 1.5 ? famCol(fract(fh + 0.46), 0.7) : famLight(fract(fh + 0.03), 0.8, 0.45) * 1.15;
    vec3  col = mix(photo, tint * (0.25 + 1.05 * l), 0.72);
    // the next sheet lies on this one and throws its shadow down from the lamp; this one's own edge is round and lit
    float high = 1.6 + 2.6 * clamp(audioSwell, 0.0, 1.0);
    float shade = exp(-above / (high * (1.0 + 0.7 * dot(dir, lamp)))) * (1.0 - smoothstep(0.0, 0.25, -h0 - 2.6));
    col *= 1.0 - 0.72 * shade;
    float brim = exp(-below / 0.9);
    col *= 1.0 - 1.1 * brim * dot(dir, lamp);
    col *= 0.8 + 0.14 * clamp(h0 + 1.5, 0.0, 4.0);
    col = mix(col * 0.25, col, smoothstep(0.0, 1.6 * px, min(below, above)));
    finish(max(col, 0.0));
}
