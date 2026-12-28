//@doc
 * @brief PRISM TRIANGLES: rows of tall slender triangles without a gap, one row pointing up, the next one down, all rows
 * gliding against each other.  Every triangle is a stair of five to seven opaque steps through a spectrum, from light to
 * dark and from warm to cold, and the steps run steadily from its tip to its base; between two of them stands the counter
 * triangle, a darker stair that runs the other way.  A row is one zigzag line between two lines of corners, and the
 * corners swing along the row like a wave of sound: where they crowd the triangles close to needles, where they thin out
 * they open wide, and yet the row never gets a gap.  Neighbouring rows reach a little into each other; in that one zone
 * their colours are printed over each other.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance  -> the rows glide, the steps run, the wave of opening travels (integrated)
 *   audioSwell    -> how far the triangles open and close
 *   audioBassSlow -> how far the rows reach into each other
 *
 * Knobs: rowsP (how high the rows are), stepsP (steps to a triangle), cutP (steps as arcs about the tip, or straight cuts), hueP.
//@params rowsP stepsP cutP
//@audio audioSwell audioBassSlow
//@body
/**  Where a corner stands along its row: its even place, moved by a wave that runs along the row.  The wave's slope stays
 * under one, so no corner ever overtakes its neighbour.
 *
 * @param at   Its even place, in triangles. (in)
 * @param t    How far the wave has run. (in)
 * @param amp  How strong the wave is, at most 0.55. (in)
 * @param row  The row. (in)
 *
 * @return
 *   The place, in triangles.
 **/
float cornerAt(float at, float t, float amp, float row)
{
    return at + amp * (sin(0.9 * at + t + 2.3 * row) + 0.45 * sin(1.7 * at - 0.7 * t + 4.1 * row));
}

/**  A step's colour in the spectrum.
 *
 * @param s     Where in the spectrum, 0 light .. 1 dark. (in)
 * @param front Whether it belongs to a pointing triangle (or to the counter triangle between two). (in)
 * @param h     The family's hue. (in)
 *
 * @return
 *   The colour.
 **/
vec3 spectrumAt(float s, bool front, float h)
{
    if (front) return hsv2rgb(vec3(fract(h + 0.1 - 0.3 * s), mix(0.2, 0.92, smoothstep(0.0, 0.5, s)), mix(1.0, 0.6, s * s)));
    // the counter triangles keep close to one hue; where that is yellow they are gold, since a dark yellow is only mud
    float hue = fract(h + 0.47 + 0.07 * s), gold = exp(-pow((hue - 0.16) / 0.085, 2.0));
    return hsv2rgb(vec3(hue - 0.035 * gold, mix(0.66, 0.88, s), mix(0.68, 0.27, s) * (1.0 + 0.55 * gold)));
}

/**  A triangle's stair of steps.
 *
 * @param d      The place from the tip, y toward the base, in rows. (in)
 * @param many   Steps to a round of the spectrum. (in)
 * @param run    How far the steps have run. (in)
 * @param id     The triangle's number. (in)
 * @param front  Whether it is a pointing triangle. (in)
 * @param h      The family's hue. (in)
 * @param px     A pixel, in rows. (in)
 *
 * @return
 *   The colour.
 **/
vec3 stairAt(vec2 d, float many, float run, float id, bool front, float h, float px)
{
    float far1 = cutP < 0.62 ? length(d) : dot(d, vec2(0.36, 0.933));
    float ph = many * far1 - run + 2.0 * id, k = floor(ph), f = ph - k;
    float s0 = mod(k, many) / (many - 1.0), s1 = mod(float(int(k) - 1), many) / (many - 1.0);
    vec3  c = mix(spectrumAt(s1, front, h), spectrumAt(s0, front, h), smoothstep(0.0, 2.5 * px * many, f));
    // every step lies under the one nearer to the tip
    c *= (0.86 + 0.2 * f) * (1.0 - 0.34 * exp(-7.0 * f));
    // the world is only the grain of the material
    vec2  uv = vec2(hash11(id + 0.31), hash11(id + 5.7)) + 0.6 * d;
    return c * (1.0 + 0.16 * clamp(luma(richOf(uv, 1.5)) - luma(richOf(uv, 3.5)), -0.7, 0.7));
}

/**  One row of triangles.
 *
 * @param x    The place along the row, in rows. (in)
 * @param y    The place above the row's lower line, 0..tall. (in)
 * @param r    The row's number. (in)
 * @param tall How high the row is, 1 and what it reaches into the next one. (in)
 * @param way  How far the rows have glided. (in)
 * @param many Steps to a round of the spectrum. (in)
 * @param h    The family's hue. (in)
 * @param lamp Where the light comes from, in the rows' own directions. (in)
 * @param px   A pixel, in rows. (in)
 *
 * @return
 *   The colour.
 **/
vec3 rowAt(float x, float y, int r, float tall, float way, float many, float h, vec2 lamp, float px)
{
    float row = float(r), sense = (r & 1) == 0 ? 1.0 : -1.0, wide = 0.7;
    if (sense < 0.0) y = tall - y;                             // this row points down
    float at = x / wide + sense * way * (0.8 + 0.4 * hash11(row + 0.5)) + 0.37 * row;
    float t = 1.6 * way, amp = 0.29 + 0.18 * clamp(audioSwell, 0.0, 1.0), u = y / tall;
    int   i0 = int(floor(at));
    float best = -1e3, tip = 0.0, low = 0.0, side = 1.0, id = 0.0;
    int   lowId = 0;
    for (int n = -2; n <= 2; ++n) {
        int   i = i0 + n;
        float b0 = cornerAt(float(i), t, amp, row), b1 = cornerAt(float(i + 1), t, amp, row), top = cornerAt(float(i) + 0.5, t, amp, row);
        float a0 = (top - b0) * wide / tall, a1 = (top - b1) * wide / tall;
        float s0 = (at - mix(b0, top, u)) * wide / sqrt(1.0 + a0 * a0), s1 = (mix(b1, top, u) - at) * wide / sqrt(1.0 + a1 * a1);
        float s = min(s0, s1);
        if (s > best) {
            best = s;
            tip = top;
            side = s0 < s1 ? -1.0 : 1.0;
            low = side < 0.0 ? b0 : b1;
            lowId = side < 0.0 ? i : i + 1;
            id = float(i);
        }
    }
    float run = 5.0 * way;
    vec3  front = stairAt(vec2((at - tip) * wide, tall - y), many, run, id, true, h, px);
    vec3  back = stairAt(vec2((at - low) * wide, y), many, run, float(lowId) + 0.5, false, h, px);
    front *= 1.0 + 0.4 * side * lamp.x * smoothstep(0.03, 0.0, best);        // its long sides are bevelled
    back *= 1.0 - 0.6 * exp(8.0 * min(best, 0.0));                            // and it throws a soft shadow
    return mix(back, front, smoothstep(-px, px, best));
}

void main()
{
    float high = 0.3 + 0.05 * clamp(rowsP, 0.0, 1.0), many = 5.0 + floor(2.99 * clamp(stepsP, 0.0, 1.0));
    float turn = 0.35 + 5.1 * rowsP + 0.011 * sceneTime, fh = famHue(), px = 1.0 / (resolution.y * high);
    vec2  q = rot2(turn) * screenP() / high + vec2(0.0, 0.035 * sceneTime);
    float way = 0.16 * sceneTime + 0.34 * audioAdvance, reach = 0.14 + 0.16 * clamp(audioBassSlow, 0.0, 1.0);
    vec2  lamp = rot2(turn) * vec2(-0.55, 0.835);
    int   r = int(floor(q.y));
    float v = q.y - floor(q.y), tall = 1.0 + reach;
    vec3  col = rowAt(q.x, v, r, tall, way, many, fh, lamp, px);
    // the only zone with two layers: the row below ends here, and this one is printed over it as a translucent ink (as
    // full colours the two would make black: a warm step times a cold one)
    if (v < reach + px) {
        float deep = 1.0 + v;                                  // a place in that row, not a number of anything
        vec3 below = rowAt(q.x, deep, r - 1, tall, way, many, fh, lamp, px);
        col = mix(col, mix(below, 1.3 * below * mix(vec3(1.0), col, 0.62), smoothstep(0.0, 2.0 * px, v)), smoothstep(reach + px, reach - px, v));
    }
    finish(col);
}
