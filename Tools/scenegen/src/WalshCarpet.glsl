//@doc
 * @brief WALSH CARPET: the square brothers of the sine waves.  A Walsh function is plus or minus one and nothing between; the
 * first changes its sign once, the second twice, and so on, the changes at halves, quarters and eighths.  Here three sheets lie
 * over each other, each cut out where the product of one such function across and one down is minus (the topmost where either of
 * them is), and each walks from one function to the next: its borders glide to their new places, a new one comes in from the edge
 * of the repeat, two lie down on each other and are gone.  So large rectangles slide, open, divide and join over the whole plane.
 * Where both functions are plus a sheet has its one colour, where both are minus its other; it is cut from one piece of the
 * photo's world, which moves with it, and throws its shadow on the sheets below.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance  -> the walk from function to function, for every sheet at its own pace (integrated)
 *   audioSwell    -> how high the sheets float above each other
 *   audioMidSlow  -> the rectangles grow over their borders
 *
 * Knobs: sizeP (the size of the repeat), highP (the shadows' length), paleP (how much of the colours is laid over the world), hueP.
//@params sizeP highP paleP
//@audio audioSwell audioMidSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
/// Where the Walsh functions 1 to 7 change their signs, in eighths of the repeat (8: not at all, it waits at the edge).
const float CHANGES[56] = float[56](8.0, 8.0, 8.0, 8.0, 8.0, 8.0, 8.0, 4.0, 8.0, 8.0, 8.0, 8.0, 8.0, 8.0, 2.0, 6.0, 8.0, 8.0, 8.0, 8.0, 8.0,
                                    2.0, 4.0, 6.0, 8.0, 8.0, 8.0, 8.0, 1.0, 3.0, 5.0, 7.0, 8.0, 8.0, 8.0, 1.0, 3.0, 4.0, 5.0, 7.0, 8.0, 8.0,
                                    1.0, 2.0, 3.0, 5.0, 6.0, 7.0, 8.0, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0);

/**  One gliding Walsh function.
 *
 * @param x     The place. (in)
 * @param walk  Which function: 1 to 7, whole numbers are the functions themselves. (in)
 *
 * @return
 *   The distance to the next border, with the function's sign.
 **/
float walshAt(float x, float walk)
{
    float n = floor(walk), f = walk - n;
    f = f - 0.7 * sin(6.2831853 * f) / 6.2831853;
    int   a = 7 * int(n), b = 7 * min(int(n) + 1, 7);
    float y = x - 8.0 * floor(x / 8.0), s = 1.0, near1 = 8.0, last = 0.0;
    for (int k = 0; k < 7; ++k) {
        float at = mix(CHANGES[a + k], CHANGES[b + k], f);
        if (at >= 7.9999) break;
        if (y >= at) s = -s;
        near1 = min(near1, min(abs(y - at), 8.0 - abs(y - at)));
        last = at;
    }
    // over the repeat's edge a border stands while the function before the next one has an even number
    if (mod(n, 2.0) < 0.5 && f > 1e-5) near1 = min(near1, min(y, 8.0 - y));
    return s * near1;
}

/**  A sheet at a place.
 *
 * @param x     The place. (in)
 * @param walk  The functions across and down. (in)
 * @param top   Whether it is the topmost sheet, cut out where either function is minus. (in)
 *
 * @return
 *   How far inside the sheet the place is (below zero: in a hole), and which of its colours it has there.
 **/
vec2 sheetAt(vec2 x, vec2 walk, bool top)
{
    float a = walshAt(x.x, walk.x), b = walshAt(x.y, walk.y);
    float in1 = top ? min(a, b) : (a * b > 0.0 ? 1.0 : -1.0) * min(abs(a), abs(b));
    return vec2(in1, a > 0.0 ? 0.0 : 1.0);
}

/**  A walk up and down between two functions.
 *
 * @param t   The clock. (in)
 * @param lo  The first function. (in)
 * @param hi  Just below the last. (in)
 *
 * @return
 *   Where the walk is.
 **/
float walkOf(float t, float lo, float hi) { return mix(lo, hi, 0.5 + 0.5 * cos(t)); }

void main()
{
    float size = 8.0 / (1.15 + 0.5 * clamp(sizeP, 0.0, 1.0)); // eighths of a repeat over the picture's height
    float tilt = 6.2831853 * startSeed.x + 0.019 * sceneTime;
    vec2  p = rot2(tilt) * screenP() * size;
    float run = 0.075 * sceneTime + 0.17 * audioAdvance;
    float high = (0.24 + 0.22 * clamp(highP, 0.0, 1.0)) * (0.7 + 0.9 * clamp(audioSwell, 0.0, 1.0));
    vec2  lamp = rot2(tilt) * normalize(vec2(-0.6, 0.8));
    float grow = 0.03 + 0.07 * clamp(audioMidSlow, 0.0, 1.0), px = size / resolution.y;
    float fh = famHue(), pale = 0.55 + 0.2 * clamp(paleP, 0.0, 1.0);
    vec3  ground = richOf(0.5 + 0.09 * p + 0.03 * vec2(run, -run), 1.8);
    vec3  col = mix(ground, famCol(fh, 0.5) * (0.1 + 0.9 * luma(ground)), pale) * 0.35;
    for (int k = 0; k < 3; ++k) {
        float f = float(k), lo = k == 0 ? 2.0 : 1.0, hi = k == 0 ? 5.99 : k == 1 ? 4.99 : 3.99;
        vec2  way = vec2(cos(2.4 * f + 0.4), sin(2.4 * f + 0.4)) * (0.6 + 0.35 * f) * run + 8.0 * startSeed.yz + 3.7 * f;
        vec2  walk = vec2(walkOf(0.5 * run * (1.0 - 0.17 * f) + 1.7 * f + 6.0 * startSeed.y, lo, hi), walkOf(0.43 * run * (1.0 + 0.13 * f) + 2.9 * f + 6.0 * startSeed.z, lo, hi));
        // the sheet's shadow on what lies below it: longer the higher it floats
        float over = sheetAt(p + way + lamp * high * (1.0 + 0.4 * f), walk, k == 2).x + grow;
        col *= 1.0 - 0.68 * smoothstep(-0.4 * high, 0.7 * high, over);
        vec2  d = sheetAt(p + way, walk, k == 2);
        float in1 = d.x + grow;
        vec3  photo = richOf(0.31 * f + 0.075 * (rot2(1.3 * f) * (p + way)), 1.8);
        photo *= 1.35 / (0.45 + luma(photo));                 // its lights stay below white
        vec3  tint = k == 0 ? (d.y < 0.5 ? famCol(fract(fh + 0.5), 0.3) * 0.75 : famCol(fract(fh + 0.42), 0.8))
                   : k == 1 ? (d.y < 0.5 ? famCol(fh, 0.4) : famCol(fract(fh + 0.08), 0.8) * 0.35)
                            : famLight(fract(fh + 0.5), 0.5, 0.5) * 0.9;
        vec3  c = mix(photo, tint * (0.25 + 0.8 * luma(photo)), pale);
        c *= 1.0 + 0.55 * smoothstep(0.09, 0.0, in1);         // the cut edge
        col = mix(col, c, smoothstep(-px, px, in1));
    }
    finish(col);
}
