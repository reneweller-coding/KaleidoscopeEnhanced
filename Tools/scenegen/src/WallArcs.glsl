//@doc
 * @brief WALL ARCS: a wall of large squares, and in every square bands of arcs about two of its corners.  The corners of the
 * wall take turns: from every second one the bands run outwards, into the others they run back.  On the side between two
 * corners both say the same -- a band that has left the one by so much is as much short of the other -- so whatever
 * corners a square draws about, its bands meet its neighbours' band to band and colour to colour, at every moment.
 * Therefore a square may change its rule at any time: arcs about the two other corners open over the old ones, and
 * nothing breaks at its sides.  Where the arcs of both corners overlap, the two bands together name a third colour.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance  -> the bands run on (integrated)
 *   audioMidSlow  -> the arcs' rule itself: from almost straight cuts through circles to squares with round corners (the
 *                    sides of the squares do not feel it, so all still meets)
 *   audioBassSlow -> every second band swells, the others give way
 *   audioSwell    -> how high the bands lie over each other
 *
 * Knobs: sizeP (the squares), bandsP (how many bands to a square), changeP (how often a square changes its rule), hueP.
//@params sizeP bandsP changeP
//@audio audioSwell audioBassSlow audioMidSlow
//@body
/**  The hue the scene's flat colours are built on: one rolled for each appearance, pulled toward the hue of the picture's
 * mean by no more than a ninth of the circle.  The pull goes by the sine of the way between the two hues: nothing when
 * they are the same or opposite, so it never flips.  famHue() beside a mirror world works the same way about the hue knob;
 * here the hue is the appearance's own and the harmony moves it only a little, since every colour of the frame hangs on it.
 *
 * @return
 *   The hue in turns, 0..1.
 **/
float steadyHue()
{
    vec3  a = textureLod(tex0, vec2(0.5), 9.0).rgb, b = textureLod(tex1, vec2(0.5), 9.0).rgb;
    float own = 6.2831853 * fract(7.3 * sizeP) + 0.35 * sin(hueP);
    float pull = interpolation * smoothstep(0.03, 0.3, satOf(a)) * sin(6.2831853 * hue_of(a) - own)
               + (1.0 - interpolation) * smoothstep(0.03, 0.3, satOf(b)) * sin(6.2831853 * hue_of(b) - own);
    return fract((own + 0.7 * pull) / 6.2831853 + 2.0);
}

/**  A flat colour of the wall.
 *
 * @param h  The family's hue. (in)
 * @param k  Which one, counted round in six. (in)
 *
 * @return
 *   The colour.
 **/
vec3 wallPaint(float h, float k)
{
    k = mod(k + 0.5, 6.0);
    if (k < 1.0) return hsv2rgb(vec3(fract(h), 0.85, 0.95));
    if (k < 2.0) return hsv2rgb(vec3(fract(h + 0.53), 0.8, 0.3));
    if (k < 3.0) return mix(vec3(1.0, 0.95, 0.86), hsv2rgb(vec3(fract(h + 0.05), 0.5, 1.0)), 0.3);
    if (k < 4.0) return hsv2rgb(vec3(fract(h + 0.45), 0.75, 0.85));
    if (k < 5.0) return hsv2rgb(vec3(fract(h - 0.07), 0.9, 0.62));
    return hsv2rgb(vec3(fract(h + 0.12), 0.75, 1.0));
}

/**  The band at a place on the way between two corners.
 *
 * @param u     The way, in bands. (in)
 * @param swap  How much of a pair of bands the first takes from the second. (in)
 *
 * @return
 *   The band's number, the place across it (0..1) and the way to its nearer side, in bands.
 **/
vec3 bandAt(float u, float swap)
{
    float j = floor(0.5 * u), h = u - 2.0 * j, cut = 1.0 + swap;
    bool  second = h > cut;
    float from = second ? cut : 0.0, to = second ? 2.0 : cut;
    return vec3(2.0 * j + (second ? 1.0 : 0.0), (h - from) / (to - from), min(h - from, to - h));
}

/**  The arcs about two opposite corners of a square.
 *
 * @param f      The place in the square, 0..1. (in)
 * @param even   True: the corners whose bands run outwards. (in)
 * @param base   The square's own parity: true if its lower left corner is one of those. (in)
 * @param open   How far the arcs have opened, 0..1. (in)
 * @param bend   The rule: 1 straight cuts, 2 circles, more: squares with round corners. (in)
 * @param many   Bands to a side. (in)
 * @param run    How far the bands have run. (in)
 * @param swap   How much every first band takes from the second. (in)
 * @param px     A pixel in units of the square. (in)
 * @param h      The family's hue. (in)
 * @param under  What lies there already. (in)
 *
 * @return
 *   The colour.
 **/
vec3 arcsOver(vec2 f, bool even, bool base, float open, float bend, float many, float run, float swap, float px, float h, vec3 under)
{
    vec2  a = even == base ? f : vec2(1.0 - f.x, f.y), b = 1.0 - a;                      // from the one corner, from the other
    float ra = pow(pow(max(a.x, 1e-4), bend) + pow(max(a.y, 1e-4), bend), 1.0 / bend);
    float rb = pow(pow(max(b.x, 1e-4), bend) + pow(max(b.y, 1e-4), bend), 1.0 / bend);
    bool  first = ra < rb;
    float ro = first ? ra : rb, rx = first ? rb : ra;
    vec2  o = first ? a : b;
    vec3  mine = bandAt((even ? ro * many : many - ro * many) - run, swap);
    vec3  other = bandAt((even ? rx * many : many - rx * many) - run, swap);
    float ang = atan(o.y, o.x);
    float id = mod(mine.x, 24.0);
    vec2  uv = vec2(hash11(id + 0.3), hash11(id + 9.1)) + vec2(0.5 * min(ang, 1.5707963 - ang), 0.75 * mine.y / many * 2.0);
    vec3  photo = richOf(uv, 2.4);
    float both = smoothstep(open + px, open - px, rx);         // here the other corner's arcs lie as well
    vec3  one = wallPaint(h, mine.x), two = wallPaint(h, mine.x + 2.0 * other.x + 3.0);
    vec3  flatOne = mix(one, two, both);
    vec3  c = mix(photo, flatOne * (0.72 + 0.5 * min(luma(photo), 2.0)), 0.82);
    float deep = 0.3 + 0.35 * clamp(audioSwell, 0.0, 1.0);
    c *= 1.0 - deep * exp(-mine.y * 4.5) - 0.8 * deep * both * exp(-other.y * 4.5);       // each band lies under the last one
    c *= 0.5 + 0.5 * smoothstep(0.0, 1.8 * px * many, mine.z);
    c *= mix(1.0, 0.5 + 0.5 * smoothstep(0.0, 1.8 * px * many, other.z), both);
    c *= 1.0 - 0.45 * (1.0 - both) * exp(-(rx - open) * 22.0) * step(open, rx);          // the shadow of the other disc's rim
    float in1 = smoothstep(open + px, open - px, ro);
    return mix(under * (1.0 - 0.55 * exp(-max(ro - open, 0.0) * 16.0) * smoothstep(0.0, 0.08, open)), c, in1);
}

void main()
{
    float size = 0.5 + 0.24 * clamp(sizeP, 0.0, 1.0);
    float many = 5.0 + floor(3.99 * clamp(bandsP, 0.0, 1.0));
    float turn = 0.35 + 0.011 * sceneTime + 3.7 * sizeP;
    vec2  q = rot2(turn) * screenP() / size + vec2(0.031, 0.021) * sceneTime + 7.3;
    vec2  c = floor(q), f = q - c;
    bool  base = mod(c.x + c.y, 2.0) < 0.5;
    float run = 0.24 * sceneTime + 0.7 * audioAdvance;
    float swap = 0.6 * clamp(audioBassSlow, 0.0, 1.0) - 0.15;
    float bend = 1.35 + 2.2 * clamp(audioMidSlow, 0.0, 1.0);
    float px = 1.0 / (resolution.y * size);
    float fh = steadyHue();
    // the square's own clock: at every step the arcs about the other two corners open over the old ones
    float beat = (0.05 + 0.06 * clamp(changeP, 0.0, 1.0)) * sceneTime + 0.05 * audioAdvance + 2.0 * hash21(c + 0.5);
    float k = floor(beat), g = beat - k;
    bool  even = mod(k, 2.0) < 0.5;
    vec3  col = arcsOver(f, !even, base, 1.02, bend, many, run, swap, px, fh, vec3(0.0));
    col = arcsOver(f, even, base, 1.02 * smoothstep(0.0, 0.8, g), bend, many, run, swap, px, fh, col);
    finish(col);
}
