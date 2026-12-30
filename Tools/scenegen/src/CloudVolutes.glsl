//@doc
 *
 * @brief Banks of ornamental clouds, lacquered and hemmed with gold, slide past each other; every cloud head is wound of
 * bands that run in volutes, rise out of pearls, cross over from one curl to the next and vanish under the hem.
 *
 * Why it works: the bands are the levels of one phase: the soft distance from the cloud's outline plus three times the
 * SUM of the angles seen from its curls.  A sum of angles has no seam anywhere -- once round a curl it has grown by three
 * whole bands, and the colours repeat after three --, so real spirals of three arms sit in every curl and their arms
 * flow into one another by themselves.  The banks lie one before the other; each hangs down far enough to fill the
 * valleys of the one in front, wherever that has slid to.
 *
 * The music: the beat's energy winds the bands (integrated); the swell puffs the curls up; the slow bass rounds the
 * bands.
 *
 * Knobs: sizeP how large, bandP how broad the bands, puffP how full the curls, schemeP the palette.
//@params sizeP bandP puffP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.

/**  The scene's own clock: every appearance begins somewhere else on its endless way.
 *
 * @return
 *   The seconds.
 **/
float clockNow() { return sceneTime + 300.0 * startSeed.x; }

const float TAU = 6.2831853;                                  ///< A turn.
const float K = 17.0;                                         ///< How sharply the discs of a cloud meet.
vec3 gDisc[4];                                                ///< A cloud's discs: middle and radius; three curls and the body.

/**  Puts a cloud's discs in place: fills gDisc.
 *
 * @param h     The cloud's two random numbers. (in)
 * @param t     The clock. (in)
 * @param full  How full the curls are. (in)
 **/
void cloud(vec2 h, float t, float full)
{
    float a = 0.33 * t + TAU * h.x, b = 0.27 * t + TAU * h.y, side = h.x < 0.5 ? 1.0 : -1.0, big = mix(0.86, 1.16, h.y);
    gDisc[0] = vec3(vec2(0.07 * side + 0.05 * sin(a), 0.21 + 0.04 * sin(b)), 0.310 + 0.030 * sin(a + 2.0) + full) * big;
    gDisc[1] = vec3(vec2(0.37 + 0.04 * sin(b + 1.0), -0.03 + 0.05 * cos(a)), 0.225 + 0.035 * sin(b) + full) * big;
    gDisc[2] = vec3(vec2(-0.37 + 0.04 * cos(a + 1.0), -0.04 + 0.05 * sin(b + 2.0)), 0.235 + 0.035 * cos(a) + full) * big;
    gDisc[3] = vec3(0.0, -0.40, 0.56);
}

/**  The soft distance to a cloud's outline.
 *
 * @param q  The place from the cloud's middle. (in)
 *
 * @return
 *   The distance, negative inside.
 **/
float outline(vec2 q)
{
    float sum = 0.0;
    for (int i = 0; i < 4; ++i) sum += exp(-K * (length(q - gDisc[i].xy) - gDisc[i].z));
    return -log(max(sum, 1e-20)) / K;
}

void main()
{
    float scale = mix(1.45, 2.15, sizeP), t = 0.7 * clockNow() + 1.1 * audioAdvance, turn = 0.16 * sin(0.05 * clockNow() + 0.6);
    vec2  p = rot2(turn) * screenP() * scale + vec2(0.0, 0.030) * clockNow();
    float px = scale / resolution.y, full = 0.05 * puffP + 0.045 * clamp(audioSwell, 0.0, 1.0), way0 = 0.040 * clockNow() + 0.05 * t;
    mat2  back = rot2(-turn);
    const float DY = 0.50;                                    // from bank to bank; in a bank the clouds stand one apart
    float j0 = ceil((p.y - 0.86) / DY), shade = 1.0;
    vec2  q = vec2(0.0), id = vec2(0.0), h = vec2(0.0);
    float e = -1.0;
    for (int j = 0; j < 5; ++j)
    {
        float row = j0 + float(j), x = p.x + way0 * (mod(row, 2.0) < 0.5 ? 1.0 : -1.0) * (0.8 + 0.4 * hash11(row + 3.0)) - 0.5 * mod(row, 2.0);
        float i0 = floor(x + 0.5), top = -1.0, near1 = 1e3;
        for (int i = -1; i <= 1; ++i)
        {
            vec2  o = vec2(i0 + float(i), row), hh = hash22(o + 13.0), qq = vec2(x - o.x, p.y - row * DY) - vec2(0.10, 0.09) * (hh - 0.5);
            cloud(hh, t, full);
            float d = outline(qq), high = fract(hh.x * 7.0 + hh.y * 3.0) + (mod(o.x, 2.0) < 0.5 ? 1.0 : 0.0);
            if (d < 0.0)
            {
                if (high > top) { top = high; q = qq; id = o; h = hh; e = -d; }
            }
        }
        if (top >= 0.0)
        {
            // what lies higher in the same bank throws its shadow
            for (int i = -1; i <= 1; ++i)
            {
                vec2  o = vec2(i0 + float(i), row), hh = hash22(o + 13.0), qq = vec2(x - o.x, p.y - row * DY) - vec2(0.10, 0.09) * (hh - 0.5);
                float high = fract(hh.x * 7.0 + hh.y * 3.0) + (mod(o.x, 2.0) < 0.5 ? 1.0 : 0.0);
                if (high <= top) continue;
                cloud(hh, t, full);
                shade = min(shade, mix(0.22, 1.0, smoothstep(-0.01, 0.13, outline(qq - rot2(turn) * vec2(0.020, -0.030)))));
            }
            break;
        }
        // the bank in front: its shadow on the ones behind
        for (int i = -1; i <= 1; ++i)
        {
            vec2 o = vec2(i0 + float(i), row), hh = hash22(o + 13.0), qq = vec2(x - o.x, p.y - row * DY) - vec2(0.10, 0.09) * (hh - 0.5);
            cloud(hh, t, full);
            near1 = min(near1, outline(qq));
        }
        shade = min(shade, mix(0.22, 1.0, smoothstep(-0.01, 0.17, near1)));
    }
    cloud(h, t, full);
    // the phase: the distance, and the sum of the angles seen from the curls
    float turnSum = 0.0, sum = 0.0, dot1 = 1e3;
    vec2  grad = vec2(0.0), swirl = vec2(0.0), knob = vec2(0.0);
    for (int i = 0; i < 4; ++i)
    {
        vec2  v = q - gDisc[i].xy;
        float r = max(length(v), 1e-3), w = exp(-K * (r - gDisc[i].z - e));
        sum += w; grad += w * v / r;
        if (i == 3) continue;
        float s = i == 0 ? (h.x < 0.5 ? 1.0 : -1.0) : i == 1 ? -1.0 : 1.0;
        turnSum += s * atan(v.y, v.x);
        swirl += s * vec2(-v.y, v.x) / (r * r);
        if (r < dot1) { dot1 = r; knob = v; }
    }
    grad /= -max(sum, 1e-9);                                   // the way inward: the distance grows along it
    const float ARMS = 3.0;                                   // as many as there are colours
    float B = mix(0.062, 0.088, bandP);
    float phase = e / B + ARMS * turnSum / TAU + 0.42 * t * (0.8 + 0.4 * h.y) + 20.0 * h.x;
    vec2  dir = grad / B + swirl * ARMS / TAU;
    float steep = max(length(dir), 1e-3), n = floor(phase), x = phase - n, wide = 1.0 / steep;   // a band's breadth here
    dir /= steep;
    float three = mod(n + 3000.0, 3.0), bank = mod(id.y + 300.0, 3.0), seen = smoothstep(2.0 * px, 6.0 * px, wide);
    // colours: every bank has its family, one arm of the three is the light one
    vec3  tone = bank < 0.5 ? (three < 0.5 ? palOf(1.0) * 0.6 : three < 1.5 ? palOf(1.0) * 1.15 : palOf(4.0) * 0.95)
               : bank < 1.5 ? (three < 0.5 ? palOf(2.0) * 0.62 : three < 1.5 ? palOf(2.0) : mix(palOf(2.0), palOf(4.0), 0.72))
               :              (three < 0.5 ? palOf(1.0) * 0.8 : three < 1.5 ? palOf(3.0) : palOf(2.0));
    tone = matGrain(tone, 0.5 + 0.35 * q + h, 3.5, 0.28) * 1.08;
    // each band a rounded roll, the whole cloud a cushion
    float y = 2.0 * x - 1.0, round1 = 0.75 + 0.35 * clamp(audioBassSlow, 0.0, 1.0);
    vec2  puff = grad * matRound(e, 0.20) * 0.55;
    vec2  slope = -dir * y * round1 / sqrt(max(1.0 - 0.8 * y * y, 0.1)) * seen + puff;
    vec3  nn = matNormal(back * slope);
    vec3  col = mix(matGloss(tone, nn, 0.15), matSatin(tone, back * vec2(-dir.y, dir.x), nn, 2.2 + 0.2 * sin(0.2 * clockNow())) * 1.4, 0.3) * 1.1;
    float seam = min(x, 1.0 - x) * wide;
    col *= mix(1.0, 0.25 + 0.75 * smoothstep(0.0, 0.008 + px, seam), seen);
    vec3  gold = vec3(1.0, 0.76, 0.36);
    // a golden wire along the light arm
    float lead = three < 0.5 ? x * wide : three > 1.5 ? (1.0 - x) * wide : 1e3, wire = 0.0075;
    vec3  thread = matMetal(gold, matNormal(back * dir * (three < 0.5 ? -1.0 : 1.0) * 1.3 * lead / wire * smoothstep(0.6, 2.6, wire / px) + 0.5 * back * puff), 0.3);
    col = mix(col, thread, smoothstep(wire + px, wire - px, lead) * smoothstep(0.02, 0.04, wide));
    // the pearl in the curl
    float R = 0.040 + 0.012 * h.y, rim = 0.013;
    vec2  o = knob / max(dot1, 1e-4);
    col *= mix(0.3, 1.0, smoothstep(-0.2 * R, 0.8 * R, length(knob - rot2(turn) * vec2(0.010, -0.015)) - R - rim));
    vec3  np = matNormal(back * o * -1.6 * dot1 / R);
    vec3  pearl = matGloss(palOf(4.0) * mix(vec3(1.0), 0.6 + 0.8 * matFilm(1.1 + 0.9 * (1.0 - np.z)), 0.35), np, 0.15);
    vec3  ring = matMetal(gold, matNormal(back * o * -1.5 * (dot1 - R - 0.5 * rim) / (0.5 * rim) * smoothstep(0.6, 2.6, rim / px)), 0.3);
    col = mix(col, dot1 < R ? pearl : ring, smoothstep(px, -px, dot1 - R - rim));
    // the hem
    float hem = 0.026, z = (e - 0.5 * hem) / (0.5 * hem);
    vec3  edge = matMetal(gold, matNormal(back * -grad * z * 1.5 * smoothstep(0.6, 2.6, 0.5 * hem / px)), 0.3);
    col *= mix(0.4, 1.0, smoothstep(0.0, 0.022, e - hem));
    col = mix(col, edge, smoothstep(hem + px, hem - px, e));
    col *= mix(0.35, 1.0, smoothstep(0.0, 0.004 + px, e)) * shade;
    matFinish(col);
}
