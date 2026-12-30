//@doc
 *
 * @brief Wreaths of heavy plaited cord and rolls of silk bound with a slender cord grow out of several hearts, one ring out of the other without end; as
 * they widen they slide over the rings of the next heart or under them, each turning against the one before it.
 *
 * Why it works: a strand of a plait swings to and fro once while it rises and falls twice; three of them a third of a swing
 * apart always pass over and under by turns, and because the ring holds a whole number of swings they close.  The swing runs on, so
 * the cords travel through their own knot.  Every ring is a disc that grows at the same rate as all the others, and the smaller one always lies on
 * top: so no two ever change their places in the pile, and a ring is born as a point.  Small ones are plain; as they grow, the cord round the
 * silk, the pleats in it and the yarns of the plait come to light.
 *
 * The music: the beat's energy lets the rings grow and runs the cords (integrated); the swell widens the plaits; the slow bass
 * rounds the cords.
 *
 * Knobs: sizeP how far apart the hearts are, bightP how many bends a plait has, schemeP the palette.
//@params sizeP bightP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;            ///< Three random numbers of this appearance.
const float TAU = 6.2831853;       ///< A full turn.
const float STEP = 2.50;           ///< So many times larger is a ring than the next one inside it.

/**  A heart.
 *
 * @param g  Its place in the hexagonal order. (in)
 *
 * @return
 *   Its middle, its rings' phase and how far its rings give way to those of the others.
 **/
vec4 heartAt(vec2 g)
{
    vec2 h = hash22(g + 7.0), k = hash22(g * 1.3 + 40.0);
    return vec4((g.x + 0.5 * mod(g.y + 400.0, 2.0)) + 0.34 * (h.x - 0.5), g.y * 0.8660254 + 0.34 * (h.y - 0.5), k.x, 1.3 * k.y);
}

/**  A ring of plaited cord.
 *
 * @param col  The picture. (inout)
 * @param r    From the wreath's middle, its outer radius being 1. (in)
 * @param th   The angle round it. (in)
 * @param o    The way outward on the screen. (in)
 * @param mid  The ring's radius. (in)
 * @param amp  How far the strands swing. (in)
 * @param w    Half a cord's breadth. (in)
 * @param q    How many swings go round, times three; a multiple of three. (in)
 * @param run  How far the cords have run. (in)
 * @param px   A pixel. (in)
 * @param cA   Two strands' colour. (in)
 * @param cB   The third one's. (in)
 **/
void plait(inout vec3 col, float r, float th, vec2 o, float mid, float amp, float w, float q, float run, float px, vec3 cA, vec3 cB)
{
    float y = r - mid;
    if (abs(y) > amp + 2.4 * w) return;
    vec2  si = vec2(-o.y, o.x);
    float fat = 0.95 + 0.25 * clamp(audioBassSlow, 0.0, 1.0), ph = q * th / 3.0 + run, one = 3.0 * mid / q, topZ = -9.0, topE = 0.0, topD = 0.0, topK = 0.0, topG = 0.0, dark1 = 1.0;
    vec3  es = vec3(0.0), zs = vec3(0.0);
    // the highest strand here; the distance is taken from the foot on the strand's middle line, or it would be kinked in its bends
    for (int k = 0; k < 3; ++k)
    {
        float f = ph + TAU / 3.0 * float(k), g = f, c, d;
        for (int i = 0; i < 3; ++i)
        {
            c = amp * sin(g); d = amp * cos(g);
            g += clamp((one * one * (f - g) + (y - c) * d) / max(one * one + d * d + (y - c) * c, 0.3 * one * one), -0.6, 0.6);
        }
        c = amp * sin(g);
        float dc = amp * cos(g) / one, e = ((g - f) * one * dc + y - c) / sqrt(1.0 + dc * dc), z = sin(2.0 * g);
        vec3  me = vec3(equal(ivec3(k), ivec3(0, 1, 2)));
        es += me * abs(e); zs += me * z;
        if (abs(e) < w && z > topZ) { topZ = z; topE = e; topD = dc; topK = float(k); topG = g; }
    }
    // what lies higher throws its shadow here
    vec3  sh = topZ < -8.0 ? mix(vec3(0.36), vec3(1.0), smoothstep(w, 2.2 * w, es))
                           : mix(vec3(1.0), mix(vec3(0.36), vec3(1.0), smoothstep(w, 1.9 * w, es)), smoothstep(0.05, 0.6, zs - topZ) * vec3(notEqual(ivec3(int(topK)), ivec3(0, 1, 2))));
    dark1 = min(sh.x, min(sh.y, sh.z));
    if (topZ < -8.0) { col *= dark1; return; }
    float x = topE / w, l = sqrt(1.0 + topD * topD);
    vec2  across = (o - si * topD) / l, along = (si + o * topD) / l;   // on the screen
    vec3  c = topK < 1.5 ? cA : cB;
    vec2  sl = -across * fat * x / sqrt(max(1.0 - 0.87 * x * x, 0.10)) + along * 0.22 * cos(2.0 * topG);
    if (topK > 1.5)
    {
        // the third strand is twisted
        float tw = 2.0 * floor(8.264 * q + 0.5) / TAU * th + 1.1 * x + 3.0 * run, tf = 2.0 * (tw / 2.0 - floor(tw / 2.0)) - 1.0, see = smoothstep(5.0, 14.0, w / px);
        sl -= (along + 0.5 * across) * 0.60 * tf * see;
        dark1 *= mix(1.0, 0.55 + 0.45 * smoothstep(1.0, 0.65, abs(tf)), see);
    }
    else
    {
        // the two others are plain while they are small; a large one is seen to be laid of long slanting yarns, which travel with it
        float see = smoothstep(0.040, 0.090, w / (px * resolution.y)), lw = 3.0 * q / TAU * (th + 3.0 * run / q) - 0.85 * asin(clamp(x, -0.99, 0.99)), lf = 2.0 * (lw - floor(lw)) - 1.0;
        sl -= normalize(along * 3.0 * q / (TAU * mid) - across * 0.85 / w) * lf * (0.5 + 0.5 * lf * lf) * 0.70 * see;
        dark1 *= mix(1.0, 0.52 + 0.48 * smoothstep(1.0, 0.70, abs(lf)), see);
    }
    vec3  nn = matNormal(sl), lit = mix(matGloss(c, nn, 0.14), matSatin(c, along, nn, 2.2) * 1.5, 0.35) * 1.05;
    lit *= (0.42 + 0.58 * smoothstep(1.0, 0.76, abs(x))) * (1.02 + 0.12 * topZ);
    col = mix(col * min(dark1, 0.36), lit * dark1, smoothstep(0.0, 1.2 * px, w - abs(topE)));
}

/**  A light colour made deeper and fuller, so that the white beside it stays the lightest; a dark one stays as it is.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The colour.
 **/
vec3 deeper(vec3 c)
{
    float k = smoothstep(0.32, 0.74, luma(c));
    return c * mix(vec3(1.0), 0.80 * c / max(max(c.r, max(c.g, c.b)), 1e-3), k);
}

void main()
{
    float t = 0.52 * sceneTime + 0.90 * audioAdvance, S = mix(0.98, 1.28, sizeP), px = S / resolution.y, grow = 0.105 * t, LS = log(STEP);
    float ang = TAU * startSeed.x + 0.012 * sceneTime, swell = clamp(audioSwell, 0.0, 1.0);
    mat2  toH = rot2(ang), toS = rot2(-ang);
    vec2  w = toH * screenP() * S + 20.0 * startSeed.yz + vec2(0.034, 0.022) * t, lamp = toH * vec2(-0.55, 0.75), g, id = vec2(0.0);
    float row0 = floor(w.y / 0.8660254 + 0.5), top = 1e6, shade = 1.0, R = 1.0, num = 0.0;
    vec2  mid = vec2(0.0);
    // the smallest ring over this place: of every heart that ring which just reaches it
    for (int i = 0; i < 9; ++i)
    {
        g.y = row0 + float(i / 3 - 1); g.x = floor(w.x - 0.5 * mod(g.y + 400.0, 2.0) + 0.5) + float(i % 3 - 1);
        vec4  c = heartAt(g);
        float k = ceil(log(max(length(w - c.xy), 1e-5)) / LS - c.z - grow), size = k + c.z + grow;
        if (size + c.w < top) { top = size + c.w; mid = c.xy; R = exp(size * LS); num = k; id = g; }
    }
    // what lies higher throws its shadow here
    for (int i = 0; i < 9; ++i)
    {
        g.y = row0 + float(i / 3 - 1); g.x = floor(w.x - 0.5 * mod(g.y + 400.0, 2.0) + 0.5) + float(i % 3 - 1);
        vec4  c = heartAt(g);
        float k = ceil(log(max(length(w - c.xy), 1e-5)) / LS - c.z - grow), size = k + c.z + grow;
        for (int j = 0; j < 2; ++j)
        {
            size -= 1.0;
            if (size + c.w > top - 0.001) continue;
            float r = exp(size * LS), reach = min(0.16 * r, 0.09);
            shade = min(shade, mix(0.40, 1.0, smoothstep(-0.2 * reach, reach, length(w + lamp * reach * 0.5 - c.xy) - r)));
        }
    }
    vec3  c0 = palOf(0.0), c1 = palOf(1.0), c2 = deeper(palOf(2.0)), c3 = palOf(3.0), c4 = palOf(4.0) * 0.92, col;
    vec2  v = (w - mid) / R, o = toS * v / max(length(v), 1e-5), si = vec2(-o.y, o.x), h = hash22(id * 1.7 + vec2(num, 3.0 * num) + 23.0);
    float r = length(v), pr = px / R, way = mod(num + hash21(id) * 7.0 + 4000.0, 2.0) < 1.0 ? 1.0 : -1.0, th = atan(v.y, v.x) + TAU * h.y + way * 0.17 * t;
    th -= TAU * floor(th / TAU);
    // three colours go round from ring to ring, one of them dark, so that neither neighbour has a ring's own
    float turn = mod(num + 3000.0, 3.0);
    vec3  bed = turn < 0.5 ? c1 : turn < 1.5 ? c2 : mix(c0, c1, 0.28), cA = turn < 0.5 ? c3 : turn < 1.5 ? c1 : c2, cB = turn < 1.5 ? c4 : c3;
    // the bed under the plait: plain satin that falls off to the rim
    vec3  bn = matNormal(o * mix(0.3, -0.8, smoothstep(0.70, 1.0, r)));
    col = mix(bed, c0, 0.62); col = matSatin(col, o, bn, 2.2) * 0.80 + 0.60 * matGloss(col, bn, 0.35);
    plait(col, r, th, o, 0.822, 0.112 + 0.010 * swell, 0.064, bightP < 0.34 ? 12.0 : bightP < 0.67 ? 15.0 : 18.0, way * 0.40 * t, pr, cA, cB);
    // the roll inside it: round and heavy silk; as it grows a cord is seen to be wound round it, and between its turns the silk swells
    float x = (r - 0.526) / 0.128;
    col *= mix(0.40, 1.0, smoothstep(1.0, 1.5, abs(x)));
    if (abs(x) < 1.0)
    {
        const float NW = 14.0, CORD = 0.17;                     // (a whole number of turns)
        float see = smoothstep(0.13, 0.34, R / S), wx = NW / TAU * th + 0.75 * asin(clamp(x, -0.999, 0.999)) - way * 0.22 * t, q = 2.0 * (wx - floor(wx)) - 1.0, c = 1.0 - abs(q), k = c / CORD;
        vec2  gw = normalize(si * NW / TAU / 0.526 + o * 0.75 / 0.128), sl = -o * 1.10 * x / sqrt(max(1.0 - 0.86 * x * x, 0.12));
        float thread = smoothstep(0.7, 1.8, CORD * 0.128 / pr) * see, on = smoothstep(1.0 + 0.10 / CORD, 1.0, k) * thread, f = clamp(q / (1.0 - CORD), -1.0, 1.0);
        // and in a very large one each swelling is pleated once more
        float more = smoothstep(0.55, 1.20, R / S) * (1.0 - on), q3 = 2.0 * (4.0 * wx - floor(4.0 * wx)) - 1.0;
        sl += (mix(-gw * f * (0.45 + 0.55 * f * f) * 0.85, gw * sign(q) * k * 1.3, on) - gw * q3 * 0.40 * more) * see;
        vec3  n = matNormal(sl), tone = mix(bed, cB, on);
        col = (mix(matGloss(tone, n, 0.14), matSatin(tone, normalize(si + 0.6 * o), n, 2.2) * 1.5, 0.35) * 1.05 + 0.08 * tone) * (0.42 + 0.58 * smoothstep(1.0, 0.74, abs(x)));
        col *= 1.0 - 0.32 * more * smoothstep(0.62, 1.0, abs(q3));
        col *= mix(1.0, mix(0.45 + 0.55 * smoothstep(1.0, 2.6, k), 0.60 + 0.40 * smoothstep(1.0, 0.6, k), on), see);
    }
    col *= mix(0.45, 1.0, smoothstep(0.0, max(0.012, 1.5 * pr), 1.0 - r));
    // too small to be seen a ring is only its colour
    col = mix(mix(bed, cA, 0.5) * 0.75, col * shade, smoothstep(6.0, 26.0, 1.0 / pr));
    matFinish(col);
}
