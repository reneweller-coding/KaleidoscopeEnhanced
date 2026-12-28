//@doc
 * @brief ZIPPER SEAMS: the plane is sewn together with curved zippers.  On every seam sliders travel in pairs: the front one
 * opens the teeth, the one behind it closes them again, so that between the two an opening runs along the seam; its banks
 * bend apart, and the world below comes up.  Each tooth is a rigid piece of metal that sits on its bank and turns with it;
 * the two sides' teeth stand half a step apart, and where the banks meet they mesh of themselves.  Neighbouring seams run
 * in opposite directions, and the cloth between them is pulled to and fro.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance  -> the sliders' way (integrated)
 *   audioSwell    -> how wide the seams gape
 *   audioBassSlow -> how plump the cloth is
 *
 * Knobs: tiltP (the seams' direction), openP (how long the openings are), toothP (the teeth's size), hueP.
//@params tiltP openP toothP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const vec2  LAMP2 = vec2(-0.59, 0.807);                        ///< The direction to the lamp, in the plane.
const float WIDE = 0.40;                                       ///< From seam to seam.
const float LAP = 1.45;                                        ///< From one opening to the next along a seam.
float gGape;                                                   ///< The largest half width of an opening.
float gOpen;                                                   ///< Its length, as a share of LAP.
float gWay;                                                    ///< The sliders' way.

/**  Where a seam's middle line runs.
 *
 * @param i  The seam. (in)
 * @param y  Along the seam. (in)
 *
 * @return
 *   How far it swings aside.
 **/
float swayAt(float i, float y)
{
    return 0.050 * sin(2.3 * y + 0.21 * sceneTime + 1.9 * i) + 0.028 * sin(4.1 * y - 0.17 * sceneTime + 4.0 * hash11(i + 2.2));
}

/**  Where in its pair of sliders a place on a seam is: 0 at the closing slider, gOpen at the opening one, 1 at the next pair.
 *
 * @param i  The seam. (in)
 * @param y  Along the seam. (in)
 *
 * @return
 *   The share of the way from pair to pair.
 **/
float lapAt(float i, float y)
{
    float dir = i - 2.0 * floor(0.5 * i) < 0.5 ? 1.0 : -1.0;
    return fract((dir * y - gWay) / LAP + hash11(i * 0.77 + 5.1));
}

/**  How far a seam gapes.
 *
 * @param i  The seam. (in)
 * @param y  Along the seam. (in)
 *
 * @return
 *   Half the width of the opening.
 **/
float gapeAt(float i, float y)
{
    float q = lapAt(i, y) / gOpen;
    float s = q < 1.0 ? sin(3.14159265 * q) : 0.0;
    return gGape * s * (0.75 + 0.25 * s);
}

/**  One row of teeth: the nearest tooth to a place.
 *
 * @param i      The seam. (in)
 * @param at     The place: from the seam's middle, along the seam. (in)
 * @param right  1: the right bank, -1: the left one. (in)
 * @param pitch  From tooth to tooth. (in)
 * @param up     The tooth's roundness there: the slope across it. (out)
 *
 * @return
 *   The distance to its outline, negative inside.
 **/
float teethAt(float i, vec2 at, float right, float pitch, out vec2 up)
{
    float best = 1e3, shift = right > 0.0 ? 0.5 : 0.0;
    up = vec2(0.0);
    float k0 = floor(at.y / pitch - shift + 0.5);
    for (int k = -1; k <= 1; ++k) {
        float y = (k0 + float(k) + shift) * pitch, e = 0.02;
        float g = gapeAt(i, y), slope = (gapeAt(i, y + e) - gapeAt(i, y - e)) / (2.0 * e);
        vec2  across = normalize(vec2(1.0, -slope));           // square to the bank
        vec2  q = vec2(right * at.x - g, at.y - y);
        q = vec2(dot(q, across), dot(q, vec2(-across.y, across.x)));
        // a stem on the tape and a round head that reaches over the middle
        vec2  b = abs(q - vec2(0.18 * pitch, 0.0)) - vec2(0.44 * pitch, 0.15 * pitch);
        float d = length(max(b, 0.0)) + min(max(b.x, b.y), 0.0) - 0.05 * pitch;
        vec2  h = q + vec2(0.15 * pitch, 0.0);
        d = min(d, length(h * vec2(1.0, 1.1)) - 0.30 * pitch);
        if (d < best) { best = d; up = vec2(right * dot(q, vec2(across.x, -across.y)) * 0.4, q.y) / pitch; }
    }
    return best;
}

void main()
{
    vec2  p = screenP();
    float tilt = 0.75 * (2.0 * clamp(tiltP, 0.0, 1.0) - 1.0);
    vec2  x = rot2(tilt) * p + vec2(0.017, 0.031) * sceneTime + vec2(8.0 * startSeed.x, 5.0 * startSeed.y);
    gWay = 0.090 * sceneTime + 0.13 * audioAdvance;
    gOpen = 0.52 + 0.20 * clamp(openP, 0.0, 1.0);
    gGape = WIDE * (0.285 + 0.075 * clamp(audioSwell, 0.0, 1.0));
    float pitch = 0.060 + 0.022 * clamp(toothP, 0.0, 1.0);
    float px = 1.0 / resolution.y, fh = famHue();
    float lod = clamp(log2(1024.0 * 1.0 / resolution.y) + 0.3, 0.5, 5.0);
    vec2  lamp = rot2(tilt) * LAMP2;
    // the seam to the left of the place and the one to the right
    float i = floor(x.x / WIDE);
    // (the next seam's number whole, or it is another one in its last bit than the one that seam has for itself)
    float next = float(int(i) + 1);
    if (x.x < i * WIDE + swayAt(i, x.y)) i = float(int(i) - 1);
    else if (x.x > next * WIDE + swayAt(next, x.y)) i = next;
    next = float(int(i) + 1);
    float xl = x.x - i * WIDE - swayAt(i, x.y), xr = x.x - next * WIDE - swayAt(next, x.y);
    float gl = gapeAt(i, x.y), gr = gapeAt(next, x.y);
    float room = xl - xr, share = xl / room;                   // 0 at the left seam, 1 at the right one
    float dl = xl - gl, dr = -xr - gr;                         // from the cloth's two edges, positive on it
    // the world below
    vec3  photo = richOf(0.75 * p + vec2(-0.023, 0.03) * sceneTime + 0.4, lod);
    photo /= 1.0 + 0.3 * luma(photo);
    vec3  low = mix(photo, mix(famCol(fract(fh + 0.48), 0.5), vec3(1.0, 0.92, 0.75), 0.18) * (0.2 + 1.10 * luma(photo)), 0.72);
    float inside = max(-dl, -dr);
    low *= 0.25 + 0.95 * smoothstep(0.0, 0.080, inside);
    vec3  col = low;
    // the cloth between two seams, pulled aside by its openings
    float even = i - 2.0 * floor(0.5 * i), who = hash11(i * 0.61 + 3.3);
    vec2  m = vec2(xl - gl * (1.0 - share) + gr * share, x.y);
    photo = richOf(vec2(hash21(vec2(who, 17.0)), hash21(vec2(who, 41.0))) + 0.95 * m, lod);
    photo /= 1.0 + 0.3 * luma(photo);
    vec3  tint = even < 0.5 ? famCol(fh, 0.35 + 0.3 * who) : mix(famCol(fract(fh + 0.12), 0.5), vec3(1.0, 0.93, 0.82), 0.26);
    vec3  cloth = mix(photo, tint * (0.2 + 1.15 * luma(photo)), 0.62) * (even < 0.5 ? 0.68 : 1.08);
    float plump = 0.55 + 0.45 * clamp(audioBassSlow, 0.0, 1.0);
    float fold = exp(-max(dl, 0.0) / 0.055) - exp(-max(dr, 0.0) / 0.055);
    vec2  slope = vec2(plump * (0.35 * (2.0 * share - 1.0) - fold), 0.0);
    cloth *= clamp(0.95 + dot(slope, lamp) * 0.95, 0.3, 1.8);
    float onCloth = min(dl, dr);
    col = mix(col, cloth, smoothstep(-px, px, onCloth));
    // the tapes that carry the teeth
    float tape = 0.42 * pitch;
    vec3  band = famCol(fract(fh + 0.5), 0.3) * 0.16;
    col = mix(col, band + 0.10 * tint, smoothstep(tape + px, tape - px, onCloth) * smoothstep(-px, px, onCloth));
    // teeth and sliders of the nearer seam
    bool  left = xl < -xr;
    float seam = left ? i : next;
    vec2  at = vec2(left ? xl : xr, x.y), upR, upL;
    float dT = teethAt(seam, at, 1.0, pitch, upR), dU = teethAt(seam, at, -1.0, pitch, upL);
    vec2  low2 = lamp * -0.012;
    vec2  hold;
    float shade = min(teethAt(seam, at - low2, 1.0, pitch, hold), teethAt(seam, at - low2, -1.0, pitch, hold));
    col *= 0.45 + 0.55 * smoothstep(-0.004, 0.012, shade);
    vec3  metal = famLight(fract(fh + 0.03), 0.5, 0.62);
    vec2  up = dT < dU ? upR : upL;
    float d = min(dT, dU);
    vec3  steel = metal * (0.62 + 2.1 * dot(up, lamp) + 0.45 * smoothstep(0.0, -0.22 * pitch, d));

    col = mix(col, max(steel, 0.05), smoothstep(px, -px, d));
    // the sliders: the closing one at 0, the opening one at gOpen, their broad ends toward the opening
    float dir = seam - 2.0 * floor(0.5 * seam) < 0.5 ? 1.0 : -1.0;
    float q = lapAt(seam, x.y);
    float a = (q > 0.5 * (1.0 + gOpen) ? q - 1.0 : q) * LAP, b = (q - gOpen) * LAP;
    bool  first = abs(a) < abs(b);
    float s = first ? a - 0.02 : -(b + 0.02);                  // along the slider, toward its opening
    float big = pitch / 0.07;
    vec2  w = vec2(at.x, s) / big;
    float wideAt = 0.050 + 0.016 * smoothstep(-0.05, 0.06, w.y);
    vec2  box = abs(w) - vec2(wideAt - 0.022, 0.060 - 0.022);
    float body = (length(max(box, 0.0)) + min(max(box.x, box.y), 0.0) - 0.022) * big;
    vec2  t = w - vec2(0.0, -0.01);                            // the tab, which hangs back over the closed teeth
    t = rot2(0.22 * sin(0.9 * sceneTime + 3.0 * seam + (first ? 0.0 : 2.0))) * t;
    vec2  tb = abs(t - vec2(0.0, -0.075)) - vec2(0.012, 0.052);
    float tab = (length(max(tb, 0.0)) + min(max(tb.x, tb.y), 0.0) - 0.011) * big;
    float hole = (length((t - vec2(0.0, -0.105)) * vec2(1.0, 0.7)) - 0.010) * big;
    tab = max(tab, -hole);
    vec2  shift = vec2(lamp.x, (first ? 1.0 : -1.0) * dir * lamp.y);
    float dark = min(body, tab);
    col *= 0.55 + 0.45 * smoothstep(-0.005, 0.030, dark);
    vec3  brass = mix(famCol(fract(fh + 0.46), 0.6), vec3(1.0, 0.9, 0.7), 0.45);
    float rim = smoothstep(-0.020 * big, 0.0, body);
    vec2  nB = normalize(box + 0.03) * sign(w);
    vec3  bodyCol = brass * (0.72 + 0.5 * rim * dot(nB, shift) + 0.35 * dot(w / 0.06, shift) * (1.0 - rim));
    bodyCol *= 1.0 - 0.35 * smoothstep(0.004, 0.0, abs(abs(w.x) - 0.026) - 0.002);
    col = mix(col, max(bodyCol, 0.06), smoothstep(px, -px, body));
    vec3  tabCol = metal * (0.80 + 15.0 * t.x * shift.x);
    tabCol *= 0.6 + 0.4 * smoothstep(0.0, -0.008 * big, tab);
    col = mix(col, max(tabCol, 0.08), smoothstep(px, -px, tab));
    finish(col * 1.1);
}
