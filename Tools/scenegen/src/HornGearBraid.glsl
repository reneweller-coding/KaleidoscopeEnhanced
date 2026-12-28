//@doc
 * @brief HORN GEAR BRAID: the machine that braids ropes, seen from above and without an end.  Notched wheels stand on a
 * square lattice, neighbours turning opposite ways, and hand bobbins to each other wherever they touch: a bobbin rides a
 * quarter round on one wheel, changes over, rides a quarter round the other way on the next, and so winds across the plane
 * in a long serpentine.  Four families go to the four corners at once and pass each other on the same wheels without ever
 * meeting, because at any moment only every second wheel is loaded.  Every bobbin draws its broad ribbon behind it, and
 * whatever was laid last lies on top: over one, under the next.  How long ago a place was passed is known in closed form
 * (the wheel's beat less the place's angle), so ribbon, order and identity follow without a memory.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance, audioPhase     -> the wheels' turning, and with it all the bobbins (integrated)
 *   audioBassSlow, audioHighSlow -> how broad the ribbons of the two pairs of families are
 *   audioSwell                   -> how long the ribbons trail
 *
 * Knobs: sizeP (how large the wheels are), wideP (how broad the ribbons are), bandP (how the ribbons are striped), hueP.
//@params sizeP wideP bandP
//@audio audioSwell audioBassSlow audioHighSlow
//@body
const vec2  LAMP = vec2(-0.55, 0.835);                        ///< Where the light comes from.
const float HALF_PI = 1.5707963;                              ///< A quarter of a turn.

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

void main()
{
    float one = 0.165 + 0.055 * clamp(sizeP, 0.0, 1.0);         // a wheel's radius on the screen, up to the touching point
    float lean = 0.42 + 0.011 * sceneTime;
    vec2  p = (rot2(lean) * screenP() + vec2(-0.013, 0.016) * sceneTime) / one, lamp = rot2(lean) * LAMP;
    float beat = 0.3 * sceneTime + 0.42 * audioAdvance + 0.18 * audioPhase;       // one step: a quarter round
    float px = 1.0 / (one * resolution.y);
    float fh = famHue();
    float trail = 1.6 + 0.35 * clamp(audioSwell, 0.0, 1.0);
    float broad = 0.27 + 0.07 * clamp(wideP, 0.0, 1.0);
    vec2  widths = broad * (vec2(0.8) + 0.42 * clamp(vec2(audioBassSlow, audioHighSlow), 0.0, 1.0));

    vec2  base = floor(0.5 * p);
    vec4  ages = vec4(9.0), across = vec4(0.0), kinds = vec4(0.0), names = vec4(0.0), outs = vec4(1.0);
    float head = -1.0, headKind = 0.0, headName = 0.0, headShade = 1.0;
    vec2  headAt = vec2(0.0);
    float wheelD = -1.0, wheelR = 0.0, wheelHand = 1.0, wheelWho = 0.0;
    vec2  wheelQ = vec2(0.0), wheelN = vec2(0.0);
    for (int i = 0; i < 4; ++i) {
        vec2  g = base + vec2(float(i & 1), float(i >> 1)), q = p - 2.0 * g;
        float par = mod(g.x + g.y, 2.0), hand = par < 0.5 ? -1.0 : 1.0;      // even wheels turn clockwise and are loaded in even steps
        float r = length(q), th = hand * atan(q.y, q.x) / HALF_PI;
        float quarter = floor(th), f = th - quarter;
        quarter = mod(quarter + 4.0, 4.0);
        float fam = par < 0.5 ? mod(quarter + 2.0, 4.0) : 3.0 - quarter;     // to the NE, SE, SW, NW
        float since = beat - par - f, stepNo = 2.0 * floor(0.5 * since) + par;
        float age = since - 2.0 * floor(0.5 * since);
        float half1 = mod(fam, 2.0) < 0.5 ? widths.x : widths.y;
        float w = half1 * sqrt(max(smoothstep(trail, trail - 0.75, age), 0.0));
        float plus = g.x + g.y, minus = g.x - g.y;
        float along = fam < 0.5 ? plus : fam < 1.5 ? minus : fam < 2.5 ? -plus : -minus;
        float line = fam < 0.5 ? floor(0.5 * (minus + 1.0)) : fam < 1.5 ? floor(0.5 * plus) : fam < 2.5 ? floor(0.5 * minus) : floor(0.5 * (plus + 1.0));
        float name = hash21(vec2(stepNo - along + 0.5, 4.0 * line + fam + 0.25));
        float off = abs(r - 1.0) - w;
        outs[i] = age < trail ? off : 1.0;
        ages[i] = outs[i] < 0.0 ? age : 9.0;
        across[i] = -hand * (r - 1.0) / max(w, 1e-3);
        kinds[i] = fam;
        names[i] = name;
        // the bobbins now on this wheel
        float own = beat - par, now = own - 2.0 * floor(0.5 * own);
        if (now < 1.0) {
            float j = floor(th - now + 0.5);                  // the nearest of the four
            float an = hand * (j + now) * HALF_PI;
            vec2  c = vec2(cos(an), sin(an)), v = q - c;
            float d = 0.27 - length(v);
            float qu = mod(j + 4.0, 4.0), fa = par < 0.5 ? mod(qu + 2.0, 4.0) : 3.0 - qu;
            float al = fa < 0.5 ? plus : fa < 1.5 ? minus : fa < 2.5 ? -plus : -minus;
            float li = fa < 0.5 ? floor(0.5 * (minus + 1.0)) : fa < 1.5 ? floor(0.5 * plus) : fa < 2.5 ? floor(0.5 * minus) : floor(0.5 * (plus + 1.0));
            if (d > head) {
                head = d;
                headAt = v;
                headKind = fa;
                headName = hash21(vec2(2.0 * floor(0.5 * own) + par - al + 0.5, 4.0 * li + fa + 0.25));
            }
            headShade = min(headShade, 0.4 + 0.6 * smoothstep(-0.03, 0.1, length(v + 0.09 * lamp) - 0.27));
        }
        // the wheel itself: notched where the bobbins sit
        if (r < 1.0) {
            float turn = beat - par, an = th - turn;
            an -= floor(an + 0.5);
            vec2  z = r * vec2(cos(an * HALF_PI), sin(an * HALF_PI));
            float notch = length(z - vec2(1.0, 0.0)) - 0.31, rim = 0.93 - r, d = min(notch, rim);
            if (d > wheelD) {
                wheelD = d;
                wheelR = r;
                wheelHand = hand;
                wheelWho = hash21(g + 3.7);
                wheelQ = rot2(hand * turn * HALF_PI) * q;
                wheelN = notch < rim ? (vec2(1.0, 0.0) - z) / max(length(z - vec2(1.0, 0.0)), 1e-3) : vec2(1.0, 0.0);
                float bend = hand * (th - an) * HALF_PI;
                wheelN = notch < rim ? rot2(-bend) * vec2(wheelN.x, hand * wheelN.y) : q / max(r, 1e-3);
            }
        }
    }
    // the ground, and the wheels on it
    vec3  col = skin(0.13 * p + vec2(0.03, -0.02) * beat, 2.6, famCol(fract(fh + 0.25), 0.3) * 0.9, 0.6) * 0.6;
    if (wheelD > -px) {
        vec3  c = skin(vec2(fract(17.3 * wheelWho), fract(91.7 * wheelWho)) + 0.2 * wheelQ, 1.8, wheelHand < 0.0 ? famCol(fract(fh + 0.02), 0.4) * 0.85 : famLight(fh, 0.4, 0.5) * 0.7, 0.5);
        c *= 1.0 + 0.9 * dot(wheelN, lamp) * exp(-pow(wheelD / 0.05, 2.0));
        float hub = 0.3 - wheelR;
        c *= 1.0 - 0.7 * exp(-abs(hub) / 0.014);
        c *= hub > 0.0 ? 1.25 : 1.0;
        c *= 0.12 + 0.88 * smoothstep(0.0, 2.2 * px, wheelD);
        col = mix(col, c, smoothstep(-px, px, wheelD));
    }
    // the ribbons: what was laid last lies on top, and throws its shadow on what lies under it
    float best = min(min(ages.x, ages.y), min(ages.z, ages.w)), shade = 1.0;
    if (best < 8.0) {
        int i = ages.x == best ? 0 : ages.y == best ? 1 : ages.z == best ? 2 : 3;
        float fam = kinds[i], v = across[i], w = max(-outs[i], 0.0) / max(1.0 - abs(v), 1e-3);
        vec3  tint = fam < 0.5 ? famCol(fract(fh + 0.47), 0.3) : fam < 1.5 ? famLight(fh, 0.5, 0.6) : fam < 2.5 ? famCol(fract(fh + 0.55), 0.7) : famCol(fract(fh + 0.03), 0.6);
        vec3  c = skin(vec2(names[i], fract(names[i] * 37.0)) + vec2(0.42 * best, 0.12 * v), 1.6, tint, 0.62);
        float lines = 1.0 + floor(2.99 * clamp(bandP, 0.0, 1.0));
        float fine = abs(fract(0.5 * (v + 1.0) * lines + 0.5) - 0.5) / lines * 2.0 * w;
        c *= 1.0 - 0.45 * exp(-abs(fine - 0.0) / 0.014) * smoothstep(0.05, 0.12, w);
        c *= 0.62 + 0.55 * sqrt(max(1.0 - v * v, 0.0));       // it lies slightly bowed
        c *= 0.12 + 0.88 * smoothstep(0.0, 2.2 * px, -outs[i]);
        for (int j = 0; j < 4; ++j) {
            if (j != i && outs[j] > 0.0 && outs[j] < 0.2) {
                // an edge of another ribbon beside it: is that one the younger?
                vec2  g = base + vec2(float(j & 1), float(j >> 1)), q = p - 2.0 * g;
                float par = mod(g.x + g.y, 2.0), hand = par < 0.5 ? -1.0 : 1.0, th = hand * atan(q.y, q.x) / HALF_PI;
                float s = beat - par - (th - floor(th));
                s -= 2.0 * floor(0.5 * s);
                shade *= mix(1.0, 0.5 + 0.5 * smoothstep(0.0, 0.13, outs[j]), smoothstep(0.0, 0.25, best - s));
            }
        }
        col = mix(0.4 * col, c * shade, smoothstep(0.0, px, -outs[i]));
    } else {
        float gap = min(min(outs.x, outs.y), min(outs.z, outs.w));
        col *= 0.4 + 0.6 * smoothstep(0.0, 0.16, gap);
    }
    // the bobbins
    col *= headShade;
    if (head > -px) {
        float r = 0.27 - head, fam = headKind;
        vec3  tint = fam < 0.5 ? famCol(fract(fh + 0.47), 0.3) : fam < 1.5 ? famLight(fh, 0.5, 0.6) : fam < 2.5 ? famCol(fract(fh + 0.55), 0.7) : famCol(fract(fh + 0.03), 0.6);
        vec2  up = headAt / max(r, 1e-3);
        vec3  c = skin(vec2(fract(headName * 5.3), headName) + 0.3 * headAt, 1.5, mix(tint, vec3(1.0, 0.95, 0.86), 0.45), 0.7);
        c *= 1.05 + 0.75 * dot(up, lamp) * smoothstep(0.14, 0.25, r) - 0.6 * dot(up, lamp) * smoothstep(0.07, 0.12, r) * smoothstep(0.16, 0.13, r);
        c *= 1.0 - 0.75 * exp(-abs(r - 0.13) / 0.012);
        c = mix(c, famCol(fh, 0.4) * 0.12, smoothstep(0.075 + px, 0.075 - px, r));
        c *= 0.12 + 0.88 * smoothstep(0.0, 2.4 * px, head);
        col = mix(col, c, smoothstep(-px, px, head));
    }
    finish(col);
}
