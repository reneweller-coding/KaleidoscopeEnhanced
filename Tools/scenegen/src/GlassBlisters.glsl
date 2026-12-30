//@doc
 *
 * @brief A flight through a cloud of glass balls: weights with ribbons drawn into a whirl under their domes, ribbed balls of
 * deep coloured glass, and clear ones, in which all that lies behind them stands upside down and small; they come out of
 * a dark depth as beads, clear to the last one, swell to the size of half the picture and pass by at the sides.
 *
 * Why it works: the balls hang in layers whose sizes shrink by one factor from layer to layer, so after one step the picture
 * is made like the one before.  In every layer the way of the eye goes through a gap between four balls; that gap grows with
 * the layer until it is wider than the picture, so a layer leaves at the sides and nothing need be taken away.  A clear ball
 * turns the look and lets it go on to the next layers: a true lens, for the price of one multiplication.
 *
 * The music: the beat's energy carries the flight and turns the whirls (integrated); the slow bass draws the ribbons deeper; the
 * swell bends the clear balls' look farther.
 *
 * Knobs: stepP how closely the layers follow, clearP how many balls are clear, ribsP how many ribbons, schemeP the palette.
//@params stepP clearP ribsP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const float TAU = 6.2831853;                                  ///< A turn.

/**  A ball of a layer.
 *
 * @param g  Its cell. (in)
 * @param k  Its layer. (in)
 * @param h  Three numbers of its own, 0..1. (out)
 *
 * @return
 *   Its middle and its radius, in the layer's measure; it never leaves its cell.  Below nought: no ball here.
 **/
vec3 ballAt(vec2 g, float k, out vec3 h)
{
    vec2 a = hash22(g + 17.0 * mod(k, 53.0) + 3.0), b = hash22(g * 1.3 + 11.0 * mod(k, 53.0) + 40.0);
    h = vec3(b, hash21(g + 7.0 * mod(k, 53.0) + 90.0));
    float r = mix(0.30, 0.47, sqrt(a.x));
    vec2  c = (0.5 - r) * vec2(cos(TAU * a.y), sin(TAU * a.y)), m = g + 0.5;
    // the four round the eye's way keep off it
    if (abs(m.x) < 1.0 && abs(m.y) < 1.0) { r = min(r, 0.40); c = (0.5 - r) * sign(m) * 0.9; }
    if (hash21(g * 1.7 + 23.0 * mod(k, 53.0) + 61.0) > 0.80) r = -1.0;   // an empty place: air between the balls
    return vec3(m + c, r);
}

/**  A colour for glass: full, never too dark to let light through.
 *
 * @param role  The role in the palette. (in)
 *
 * @return
 *   The colour.
 **/
vec3 glassOf(float role)
{
    vec3  c = palOf(role);
    float l = luma(c);
    return max(mix(vec3(l), c, 1.15), 0.0) * clamp(0.18 / max(l, 0.01), 1.0, 1.9);
}

void main()
{
    float t = 0.5 * sceneTime + 1.0 * audioAdvance, step1 = mix(0.46, 0.58, stepP), way = 0.215 * t + 50.0 * startSeed.x;
    vec2  eye = 0.16 * vec2(cos(0.031 * sceneTime + TAU * startSeed.y), sin(0.043 * sceneTime + TAU * startSeed.z)), p = screenP() - eye;
    float px = 1.0 / resolution.y, k0 = ceil(way - log(6.0) / step1);
    vec3  col = vec3(0.0), through = vec3(1.0), A = glassOf(1.0), B = glassOf(2.0), light = palOf(4.0), hot = glassOf(3.0), far1;
    const vec3 LAMP = vec3(-0.45, 0.60, 0.66);
    // the depth is dark and clear, no haze: what is far takes on the deep colour and keeps its drawing
    vec3  deepTint = mix(vec3(0.74), 1.5 * A / max(max(A.r, max(A.g, A.b)), 0.2), 0.30) * 0.74;
    far1 = A * 0.20 + 0.006;
    float shade = 1.0;
    bool  open1 = true;
    for (int j = 0; j < 14 && open1; ++j)
    {
        float k = k0 + float(j), s = exp(step1 * (way - k)), mist = smoothstep(0.056, 0.042, s), deep = smoothstep(0.42, 0.045, s);
        if (s < 0.042) break;
        float dir = mod(k, 2.0) < 0.5 ? 1.0 : -1.0, th = 2.4 * mod(k, 64.0) + dir * 0.022 * t;
        vec2  P = rot2(th) * p / s, base = floor(P - 0.5);
        vec3  h, own = vec3(0.0), hit = vec3(0.0);
        float near1 = 1e3;
        for (int i = 0; i < 4; ++i)
        {
            vec3  b = ballAt(base + vec2(i % 2, i / 2), k, h);
            float d = length(P - b.xy) - b.z;
            if (d < near1) { near1 = d; hit = b; own = h; }
        }
        float R = hit.z * s, fuzz = px / R;                    // a pixel, in the ball's own measure
        mist = max(mist, smoothstep(0.12, 0.35, fuzz));        // at a lens's rim whole crowds shrink to dust: there only the deep colour is left
        if (near1 > 0.0)
        {
            shade *= mix(1.0, mix(0.58, 1.0, smoothstep(0.0, 0.16, near1)), smoothstep(5.8, 3.0, s));   // the look goes by; what follows lies in the ball's shade
            continue;
        }
        vec2  w = (P - hit.xy) / hit.z, v = rot2(-th) * w;     // the place on the ball, with its layer's turn and without
        float x = min(length(w), 1.0), z = sqrt(max(1.0 - x * x, 0.0)), ang = atan(w.y, w.x);
        vec2  o = v / max(x, 1e-4);
        vec3  n = normalize(vec3(v * 0.96, max(z, 0.18)));
        vec3  body, tint = own.x < 0.42 ? A : own.x < 0.82 ? B : hot, mate = own.x < 0.42 ? B : A;
        float cover = smoothstep(0.0, 2.0 * fuzz, 1.0 - x), rimDark = mix(0.35, 1.0, cover), leave = max(dot(n, vec3(-LAMP.xy, 0.55)), 0.0);
        float f = 0.05 + 0.62 * pow(1.0 - clamp(n.z, 0.0, 1.0), 2.2);
        vec3  rimTint = mix(vec3(1.0), 1.5 * tint + 0.06, smoothstep(0.62, 0.92, x));   // at the rim the light runs through the glass and takes its colour
        vec3  shine = matRoom(n, 0.0) * f * 1.25 * rimTint;
        shine += vec3(1.0, 0.98, 0.94) * 0.75 * smoothstep(0.045, 0.030, length(rot2(0.656) * (v - vec2(-0.40, 0.52)) * vec2(0.42, 1.0)) - 0.055);
        vec3  bright = shade * mix(vec3(1.0), deepTint, deep);
        if (own.z < 0.22 + 0.22 * clearP)
        {
            // clear: a deep rim, a gathering of light on the far side; then the look goes on, turned over
            vec3  pale = mix(vec3(1.0), tint * 1.5 + 0.10, 0.45 + 0.40 * x * x);
            float bow = smoothstep(0.80, 0.93, x) * smoothstep(1.0, 0.95, x);
            col += through * mix(shine * rimDark * bright + tint * bow * (0.22 + 0.75 * leave * leave) * bright, far1, mist);
            through *= pale * mix(1.0, 0.18, smoothstep(0.80, 0.99, x)) * rimDark * (1.0 - mist) * 0.96;
            float bend = 1.0 + 0.35 * clamp(audioSwell, 0.0, 1.0) + 2.6 * x * x * x * x;
            p = p - v * R * (1.0 + bend);                      // through the middle and out on the other side
            px *= 1.0 + bend + 10.4 * x * x * x * x;           // how much smaller the lens shows what lies behind it, there
            if (max(through.r, max(through.g, through.b)) < 0.03) open1 = false;
            continue;
        }
        if (own.z < 0.80)
        {
            // a weight: ribbons that run down a funnel; the dome makes the middle large
            float rin = x * (0.62 + 0.38 * x * x * x), num = 6.0 + 2.0 * floor(ribsP * 1.999) + 2.0 * floor(own.y * 2.999), wind = mix(0.9, 2.2, own.y) * (own.x < 0.5 ? 1.0 : -1.0);
            float c = num * ang / TAU + wind * log(rin + 0.015) * 1.4 - dir * 0.17 * t, m = mod(floor(c), num), y = fract(c), fz = fuzz * num / (TAU * max(rin, 0.02)) * 1.3;
            float e = min(y, 1.0 - y), odd = mod(m, 2.0);
            vec3  one = odd < 0.5 ? tint : mix(light, hot, 0.16) * 0.94, dark1 = odd < 0.5 ? tint * tint * 0.6 : mate * 0.55;
            // a ribbon stands on edge: light on one side, deep on the other
            float roll = smoothstep(0.0, 0.75, y) * smoothstep(1.0, 0.86, y);
            body = mix(dark1, one, roll);
            body = mix(body, hot * 1.1, smoothstep(0.050 + fz, 0.050 - fz, abs(y - 0.93)) * step(0.5, odd) * 0.9);
            // come near, a ribbon shows the canes it was drawn from
            float close1 = smoothstep(0.16, 0.34, R), cane = y * 3.0, cf = fract(cane) - 0.5;
            body *= mix(1.0, 0.78 + 0.32 * cos(TAU * cf), 0.8 * close1 * smoothstep(0.10, 0.04, fz));
            body = mix(body, (odd < 0.5 ? light : tint) * 0.85, close1 * smoothstep(0.16 + 3.0 * fz, 0.16 - 3.0 * fz, abs(cf)) * step(1.0, cane) * step(cane, 2.0));
            body = mix(body, 0.45 * tint + 0.35 * light, smoothstep(0.25, 0.8, fz));
            float down = smoothstep(0.0, 0.42 + 0.15 * clamp(audioBassSlow, 0.0, 1.0), rin);
            body *= mix(0.22, 1.0, down) * (0.60 + 0.75 * leave);
            // a bubble of air sits at the bottom
            float br = rin / 0.085;
            body = mix(body, (0.75 * matRoom(normalize(vec3(o * br, 0.7)), 0.15) + 0.42) * light * (1.0 - 0.5 * br * br * br), smoothstep(1.0 + 8.0 * fuzz, 1.0 - 8.0 * fuzz, br));
            // the clear coat's rim
            float coat = smoothstep(0.84, 0.95, x);
            body = mix(body, tint * (0.20 + 1.5 * leave * leave), coat);
        }
        else
        {
            // ribbed: deep glass, every rib a lens for the light behind it
            float num = 12.0 + 4.0 * floor(own.y * 2.999), c = num * ang / TAU + 1.6 * x * (own.x < 0.5 ? 1.0 : -1.0), y = fract(c) - 0.5, amp = smoothstep(0.10, 0.45, x);
            vec2  side = vec2(-o.y, o.x);
            n = normalize(n + vec3(side * sin(TAU * y) * 0.38 * amp, 0.0));
            float lens = exp(-y * y * 22.0);
            body = tint * (0.30 + 0.95 * max(dot(n, vec3(-LAMP.xy, 0.55)), 0.0)) + tint * 0.75 * lens * amp * (0.35 + leave);
            // come near, a light thread lies in every rib
            float th1 = smoothstep(0.16, 0.34, R), ty = fuzz * num / (TAU * max(x, 0.05));
            body = mix(body, light * (0.35 + 0.75 * leave), th1 * amp * smoothstep(0.055 + ty, 0.055 - ty, abs(y)) * smoothstep(0.97, 0.88, x));
            shine = matRoom(n, 0.05) * (0.06 + 0.50 * pow(1.0 - clamp(n.z, 0.0, 1.0), 2.2)) * 1.10 * rimTint;
        }
        body = matGrain(body, 0.5 + 0.2 * w + own.xy, 3.6, 0.12);
        col += through * mix((body + shine) * rimDark * bright, far1, mist);
        open1 = false;
    }
    if (open1) col += through * far1 * mix(0.75, 1.0, shade);
    matFinish(col);
}
