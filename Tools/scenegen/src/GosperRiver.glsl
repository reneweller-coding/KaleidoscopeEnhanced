//@doc
 * @brief GOSPER RIVER: a river along the flowsnake, the curve that fills the plane in islands of seven hexagons.  It never
 * crosses itself and never leaves a place out, so it parts the whole plane into two lands that reach into each other
 * like the teeth of two zips, one colour on its left bank and one on its right.  The eye sinks into it without an end: as
 * the banks draw apart every straight reach begins to wind, seven bends to a reach, until it is the flowsnake again; then
 * its bends begin to wind.  The river stays equally broad on the screen, and the world in it flows at one steady speed
 * through all the turns.  Where a place lies along the river is counted exactly, in numbers to the base seven.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance   -> the way in and with it the river's flow (integrated)
 *   audioSwell     -> how broad the river is
 *   audioBassSlow  -> how steeply the banks rise from it
 *
 * Knobs: sizeP (how large the bends are), broadP (the river's breadth), bankP (terraces on the banks), hueP.
//@params sizeP broadP bankP
//@audio audioSwell audioBassSlow
//@body
/// The seven places in an island: the six ways 60 degrees apart, and its middle (whole numbers for 1 and exp(i pi/3)).
const int   PLACE_X[7] = int[7](1, 0, -1, -1, 0, 1, 0);
const int   PLACE_Y[7] = int[7](0, 1, 1, 0, -1, -1, 0);        ///< ... and the second coordinates.
const int   PLACE_OF[7] = int[7](6, 0, 2, 1, 4, 5, 3);        ///< Which of them a cell is, from (a + 3 b) mod 7.
const int   ORDER[7] = int[7](6, 1, 0, 3, 4, 5, 2);           ///< When the river comes to it.
const int   SORT[7] = int[7](0, 1, 1, 0, 0, 0, 1);            ///< On which side of the cell it passes there (0 left, 1 right) ...
const int   VEER[7] = int[7](0, 5, 3, 4, 0, 0, 1);            ///< ... and which way, in steps of 60 degrees.
/// The corners of the seven bends that a reach of length 1 turns into.
const vec2  BEND[8] = vec2[8](vec2(0.0), vec2(0.3571429, 0.1237179), vec2(0.6428571, -0.1237179), vec2(0.2857143, -0.2474358),
                              vec2(0.2142857, -0.6185896), vec2(0.5714286, -0.4948717), vec2(0.9285714, -0.3711537), vec2(1.0, 0.0));
const int   LEVELS = 5;                                       ///< So many islands stand in each other round the screen.

/**  The product of two complex numbers.
 *
 * @param a  The one. (in)
 * @param b  The other. (in)
 *
 * @return
 *   The product.
 **/
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }

/**  How the river passes a cell of the hexagon lattice.
 *
 * @param c    The cell, counted from the eye's place. (in)
 * @param odd  Whether the depth of the island round everything is odd. (in)
 *
 * @return
 *   x on which side of the cell it passes (0 left, 1 right), y its way in steps of 60 degrees, z the cell's number along it.
 **/
ivec3 passing(ivec2 c, bool odd)
{
    int at[LEVELS];
    for (int i = 0; i < LEVELS; ++i) {                        // up: which island, and which place in it
        int m = c.x + 3 * c.y + 700000;
        m -= m / 7 * 7;
        int e = PLACE_OF[m];
        at[i] = e;
        c -= ivec2(PLACE_X[e], PLACE_Y[e]);
        ivec2 up = ivec2(2 * c.x - c.y, c.x + 3 * c.y);       // whole multiples of seven
        c = ivec2(floor(vec2(up) / 7.0 + 0.5));
    }
    int side = odd ? 1 : 0, way = odd ? 3 : 0, n = 0;
    for (int i = LEVELS - 1; i >= 0; --i) {                   // and down again: side, way and number
        int e = at[i];
        int r = e == 6 ? 6 : e - way - 3 * side + 12;
        if (e != 6) r -= r / 6 * 6;
        int k = ORDER[r];
        n = n * 7 + (side == 1 ? 6 - k : k);
        side = SORT[k] == 1 ? 1 - side : side;
        way = way + VEER[k];
        way -= way / 6 * 6;
    }
    return ivec3(side, way, n);
}

void main()
{
    float a0 = 0.15 + 0.07 * clamp(sizeP, 0.0, 1.0);          // a reach's length on the screen when it begins to wind
    float z = 0.043 * sceneTime + 0.07 * audioAdvance + 0.4;
    float lap = floor(z), f = z - lap;
    float grown = pow(7.0, 0.5 * f);                          // since then all has grown by this
    float turn = -0.3334731 * lap + 0.021 * sceneTime + 0.03 * audioPhase;
    vec2  p = screenP() - vec2(0.17, 0.06);
    vec2  x = rot2(-turn) * p / (a0 * grown);                 // in the lattice of the hexagons
    vec2  ab = vec2(x.x - x.y / 1.7320508, x.y / 0.8660254);
    ivec2 low = ivec2(floor(ab)), cell = low;
    float best = 1e3;
    for (int i = 0; i < 4; ++i) {
        ivec2 c = low + ivec2(i & 1, i >> 1);
        vec2  v = x - vec2(float(c.x) + 0.5 * float(c.y), 0.8660254 * float(c.y));
        if (dot(v, v) < best) { best = dot(v, v); cell = c; }
    }
    int   under = int(lap) - LEVELS + 1000;
    bool  odd = (under & 1) == 1;
    ivec3 here = passing(ivec2(0), odd);                      // the eye's own cell: all is counted from it
    int   home = here.z;
    float first = here.x == 1 ? 4.0 : 2.0;                    // the next eye's cell is this one of its seven bends
    float wind = smoothstep(0.02, 0.98, f);                   // how far the reaches have become seven bends
    float far = 1e3, along = 0.0, hand = 1.0;
    vec2  toRiver = vec2(0.0, 1.0);
    for (int i = 0; i < 7; ++i) {
        ivec2 c = cell + ivec2(PLACE_X[i], PLACE_Y[i]);
        ivec3 way = passing(c, odd);
        float a = 1.0471976 * float(way.y);
        vec2  dir = vec2(cos(a), sin(a));
        vec2  start = vec2(float(c.x) + 0.5 * float(c.y), 0.8660254 * float(c.y)) + cmul(vec2(-0.5, way.x == 1 ? -0.2886751 : 0.2886751), dir);
        vec2  q = cmul(x - start, vec2(dir.x, -dir.y));       // from the reach's start, along it and to its left
        vec2  from = vec2(0.0);
        for (int j = 1; j < 8; ++j) {
            vec2  corner = way.x == 1 ? vec2(1.0, 0.0) - BEND[7 - j] : BEND[j];
            vec2  to = mix(vec2(float(j) / 7.0, 0.0), corner, wind);
            vec2  e = to - from, v = q - from;
            float t = clamp(dot(v, e) / dot(e, e), 0.0, 1.0);
            vec2  off = v - e * t;
            float d = length(off), cross1 = e.x * v.y - e.y * v.x;
            float rank = d - 2e-4 * abs(cross1) / (length(e) * max(length(v), 1e-4) + 1e-4);
            if (rank < far) {
                far = rank;
                along = float(way.z - home) + (float(j) - 1.0 + t) / 7.0;
                hand = cross1 < 0.0 ? -1.0 : 1.0;
                toRiver = cmul(off, dir);
            }
            from = to;
        }
    }
    float d = length(toRiver) * a0 * grown;                   // on the screen
    vec2  away = rot2(turn) * toRiver / max(length(toRiver), 1e-5);
    float broad = a0 * (0.17 + 0.07 * clamp(broadP, 0.0, 1.0) + 0.06 * clamp(audioSwell, 0.0, 1.0));
    float px = 1.0 / resolution.y;
    float fh = famHue();
    // the world in the river: two scales of it, seven to one, that take over from each other; each stands still in
    // the growing river but for a flow that is exactly as fast as the screen wants it
    const float ONCE = 0.26, FLOW = 1.1;
    float take = smoothstep(0.32, 0.68, f);
    float over = hand * d / broad;
    float lodR = log2(1024.0 * ONCE * px / a0);
    float shrink = pow(7.0, -f);
    // (beside the photo's middle line: there the mirror worlds have their hearts, which beat with the kick, and every
    // bend would show one; and never magnified, or the beat's push grows with the picture)
    vec2  uv0 = vec2(0.24 + 0.11 * over, ONCE * along + FLOW * shrink);
    vec2  uv1 = vec2(0.24 + 0.11 * over, ONCE * (7.0 * along - first) + 7.0 * FLOW * shrink);
    vec3  river = mix(richOf(uv0, clamp(lodR + 0.9, 0.7, 6.0)), richOf(uv1, clamp(lodR + 3.3 - 2.4 * f, 0.7, 6.0)), take);
    float lr = luma(river);
    river = mix(river, famLight(fh, 0.5, 0.25) * (0.42 + 0.8 * lr), 0.8) * 1.12;
    vec2  lamp = vec2(-0.6, 0.8);
    river *= 0.62 + 0.5 * sqrt(max(1.0 - over * over, 0.0)) - 0.25 * over * hand * dot(away, lamp);
    // the two lands: the world lies on them, in two scales as well
    vec2  xNext = cmul(x, vec2(2.5, -0.8660254));
    const float LAND = 0.24;
    float lodB = log2(1024.0 * LAND * px / a0);
    vec2  own = hand > 0.0 ? vec2(0.13, 0.41) : vec2(0.71, 0.87);
    vec3  land = mix(richOf(own + LAND * x, clamp(lodB + 0.9 - 1.4 * f, 0.7, 6.0)), richOf(own + LAND * xNext, clamp(lodB + 2.3 - 1.4 * f, 0.7, 6.0)), take);
    float ll = luma(land);
    vec3  tint = hand > 0.0 ? famCol(fract(fh + 0.42), 0.4) * 0.85 : famCol(fract(fh + 0.08), 0.2) * 0.4;
    land = mix(land * (hand > 0.0 ? 0.9 : 0.45), tint * (0.42 + 0.95 * ll), 0.74);
    float up = d - broad;
    float stair = 0.042 + 0.035 * clamp(bankP, 0.0, 1.0);       // terraces, each a little lighter than the one below
    float level = up / stair, whole = floor(level), part = level - whole;
    float climb = whole + smoothstep(0.0, 0.45, part);
    float steep = (0.3 + 0.35 * clamp(audioBassSlow, 0.0, 1.0)) * (1.0 - smoothstep(0.35, 0.5, part));
    land *= (0.72 + 0.13 * min(climb, 5.0)) * (1.0 - steep * dot(away, lamp));
    land *= 0.3 + 0.7 * smoothstep(0.0, 0.02, up);
    vec3  col = mix(river, land, smoothstep(-px, px, up));
    col *= 1.0 - 0.7 * exp(-abs(up) / (0.004 + px));
    finish(col);
}
