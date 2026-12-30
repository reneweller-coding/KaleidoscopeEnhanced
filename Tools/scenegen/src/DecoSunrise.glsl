//@doc
 *
 * @brief Hills and valleys of suns in lacquer, chrome and mother-of-pearl: they come up from far away as small as buttons, ride over a
 * long swell that runs through the whole land, roll past each other to the left and to the right, grow to giants as high as half the
 * picture and sink away in front.
 *
 * Why it works: the rows stand at distances that shrink by the same factor from row to row, and so do the suns; when the way
 * forward has gone on by one row, the picture is the same again.  So it never ends, and there are always tiny, middle and
 * giant suns in it.  Every sun is a whole wheel, rolling on the row before it; just its upper part is seen.  Who stands
 * before whom is fixed for ever: the nearer row, and in a row the larger wheel.  No row stays a line: a swell, one long wave in the
 * measure in which all rows are alike, lifts and sinks the wheels, so that they gather to hills with a lit and a shaded side; colours
 * go in drifts over many wheels, not by the row.
 *
 * The music: the beat's energy brings the rows nearer, rolls the wheels and drives the long wave (integrated); the swell lets every sun
 * rise a little higher in its turn; the slow bass rounds their bodies.
 *
 * Knobs: sizeP how closely the rows stand, raysP how many rays, plainP how many suns stay plain, schemeP the palette.
//@params sizeP raysP plainP schemeP
//@audio audioSwell audioBassSlow
//@body
const float TAU = 6.2831853;                                  ///< A turn.
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const float WIDE = 0.80;                                      ///< From wheel to wheel in a row, in the row's own measure.

/**  A wheel's radius and how far it has risen, in its row's measure.
 *
 * @param i  Its number in the row; the even ones are the large ones and stand in front. (in)
 * @param k  The row's number. (in)
 * @param t  The clock. (in)
 *
 * @return
 *   The radius, the rise.
 **/
vec2 wheelOf(float i, float k, float t)
{
    vec2  h = hash22(vec2(mod(i, 128.0), mod(k, 128.0)) + 5.0);
    float big = mod(i, 2.0) < 0.5 ? 1.0 : 0.0;
    return vec2(mix(0.44, 0.575, big) + 0.080 * (h.x - 0.5), (0.030 + 0.035 * clamp(audioSwell, 0.0, 1.0)) * sin(0.35 * t * (0.8 + 0.4 * h.x) + TAU * h.y));
}

/**  The long swell of the land: hills and valleys that run through all rows.
 *
 * @param x   Sideways, in the row's own measure. (in)
 * @param l   The logarithm of the row's measure: the way into the depth. (in)
 * @param t   The clock. (in)
 * @param up  How steeply it rises to the right there. (out)
 *
 * @return
 *   How far a wheel stands above its row's line; -0.40 to 0.10, so that no wheel ever outgrows the first row that is asked.
 **/
float swellOf(float x, float l, float t, out float up)
{
    float a = 0.95 * x + 1.50 * l - 0.42 * t, b = 0.52 * x - 0.85 * l + 0.23 * t + 2.0;
    up = 0.155 * 0.95 * cos(a) + 0.095 * 0.52 * cos(b);
    return -0.15 + 0.155 * sin(a) + 0.095 * sin(b);
}

/**  The way the wheels of a row have rolled, in steps from wheel to wheel.
 *
 * @param k  The row's number. (in)
 * @param t  The clock. (in)
 *
 * @return
 *   The way, growing to the right in even rows.
 **/
float rolled(float k, float t)
{
    float h = hash11(mod(k, 128.0) + 3.0);
    return (mod(k, 2.0) < 0.5 ? 1.0 : -1.0) * (0.085 + 0.040 * h) * t + 17.0 * h;
}

void main()
{
    float t = 0.45 * sceneTime + 0.85 * audioAdvance, step1 = mix(0.36, 0.43, sizeP), way = 0.165 * t + 50.0 * startSeed.y;
    float tilt = 0.07 * sin(0.023 * sceneTime + 0.7);
    vec2  p = rot2(tilt) * screenP();
    const float FAR = 0.655;                                   // the line where all rows would vanish, above the picture
    float D = FAR - p.y, px1 = 1.0 / resolution.y, x0 = 0.35 * sin(0.017 * sceneTime + TAU * startSeed.x);
    float k0 = ceil(way - log(D / 0.20) / step1), shade = 1.0, k = k0, i = 0.0, s = 1.0, R = 0.5, turn = 0.0;
    vec2  q = vec2(0.0, 0.3);
    float slant = 0.0;                                         // how the land rises where the wheel stands
    // from the nearest row backward: the first wheel over the place is seen, those before it shade it
    for (int j = 0; j < 9; ++j)
    {
        float kj = k0 + float(j), sj = exp(step1 * (way - kj)), go = rolled(kj, t), xr = (p.x - x0) / (sj * WIDE) - go, i1 = floor(xr + 0.5);
        float i2 = i1 + (xr > i1 ? 1.0 : -1.0), hide = 1e3;
        if (mod(i1, 2.0) > 0.5) { float a = i1; i1 = i2; i2 = a; }  // the large one first
        bool  hit = false;
        for (int m = 0; m < 2 && !hit; ++m)
        {
            float im = m == 0 ? i1 : i2;
            float up;
            vec2  w = wheelOf(im, kj, t);
            w.y += swellOf((im + go) * WIDE, step1 * (way - kj), t, up);
            vec2  v = vec2((xr - im) * WIDE, 1.0 - w.y - D / sj);  // upward from the middle, in the row's measure
            float d = length(v) - w.x;
            if (d < 0.0) { hit = true; q = v; R = w.x; i = im; s = sj; k = kj; turn = go * WIDE / w.x; slant = up; }
            else
            {
                // the shade on what lies behind: narrow where they touch, wide on the side away from the lamp
                float near1 = smoothstep(0.0, 0.05, d), soft = smoothstep(-0.02, 0.17, length(v - vec2(0.05, -0.03)) - w.x);
                shade *= mix(0.55, 1.0, soft) * mix(0.70, 1.0, near1);
            }
        }
        if (hit) break;
    }
    float unit = R * s, px = px1 / unit, r = length(q) / R, a = atan(q.x, q.y) - turn, big = mod(i, 2.0) < 0.5 ? 1.0 : 0.0;
    vec2  o = q / max(length(q), 1e-5), side = vec2(o.y, -o.x);  // outward, and the way of a growing angle
    mat2  back = rot2(-tilt);
    vec3  h = vec3(hash22(vec2(mod(i, 128.0), mod(k, 128.0)) + 21.0), hash21(vec2(mod(k, 128.0), mod(i, 128.0)) + 3.0));
    // colour goes in drifts over many wheels, with a stray one here and there
    float fam = sin(0.62 * i + 0.95 * k) + 0.55 * sin(0.37 * k - 0.29 * i + 1.0) + 1.1 * (h.z - 0.5) > 0.0 ? 0.0 : 1.0;
    vec3  A = palOf(fam < 0.5 ? 1.0 : 2.0), B = palOf(fam < 0.5 ? 2.0 : 1.0), light = 0.92 * palOf(4.0), hot = palOf(3.0);
    A *= clamp(0.16 / max(luma(A), 0.01), 1.0, 1.7); B *= clamp(0.16 / max(luma(B), 0.01), 1.0, 1.7);
    vec3  chrome = mix(vec3(0.90, 0.93, 1.0), palOf(4.0), 0.4);
    float lift = 0.75 + 0.55 * clamp(audioBassSlow, 0.0, 1.0), rays = 4.0 * floor(mix(5.0, 8.0, raysP) + 0.5) * (big > 0.5 ? 1.0 : 0.5);
    // four kinds of face: a shell of scales, rays, stair, star; inside a plain round moulding and a chrome hoop
    float kind = h.x < 0.14 + 0.20 * plainP ? 0.0 : h.x < 0.58 ? 1.0 : h.x < 0.75 ? 2.0 : 3.0, edge1 = big > 0.5 ? 0.80 : 0.76;
    vec3  col, base;
    vec2  slope;
    float metal = 0.0, cut = 1.0, glow = 0.0;
    if (r > edge1)
    {
        // the moulding: a broad plain roll of lacquer, then the hoop
        const float HOOP = 0.955;
        if (r < HOOP)
        {
            float y = (r - edge1) / (HOOP - edge1);
            base = kind < 0.5 ? B : kind < 1.5 || kind > 2.5 ? A : A * 0.55;
            if (h.y < 0.11) base = hot * 0.85;                 // the rare third colour
            slope = o * -(2.0 * y - 1.0) * 1.05 * lift;
            cut = smoothstep(0.0, 0.10, min(y, 1.0 - y));
        }
        else
        {
            float y = (r - HOOP) / (1.0 - HOOP);
            base = chrome; metal = 1.0;
            slope = o * -(2.0 * y - 1.0) * mix(0.4, 1.4, smoothstep(2.0, 6.0, (1.0 - HOOP) / px));
            cut = mix(0.55, 1.0, smoothstep(0.0, 0.25, min(y, 1.0 - y)));
        }
    }
    else if (kind < 0.5)
    {
        // a shell of enamelled scales: they are born at the boss, grow, travel outward and slip under the moulding; the inner lie on the outer
        float y = r / edge1, N = big > 0.5 ? 14.0 : 10.0, tier = TAU / N, T = log(max(y, 0.02)) / tier - 0.17 * t, m = floor(T), f = T - m, pt = px / (tier * r);
        float x = 2.0 * fract(a / tier + 0.5 * mod(m, 2.0)) - 1.0, round1 = sqrt(max(1.0 - x * x, 0.0)), e = 0.42 + 0.58 * round1 - f, low = 1.0;
        if (e < 0.0)
        {
            // past its end the next one is seen, in its shade
            low = mix(0.42, 1.0, smoothstep(0.0, 0.42, -e));
            m += 1.0; f -= 1.0;
            x = 2.0 * fract(a / tier + 0.5 * mod(m, 2.0)) - 1.0; round1 = sqrt(max(1.0 - x * x, 0.0)); e = 0.42 + 0.58 * round1 - f;
        }
        else
        {
            // the scale before it may have ended just short of here: its shade goes on
            float xu = 2.0 * fract(a / tier + 0.5 * mod(m + 1.0, 2.0)) - 1.0, ru = sqrt(max(1.0 - xu * xu, 0.0));
            low = mix(0.42, 1.0, smoothstep(0.0, 0.42, f + 0.58 - 0.58 * ru));
        }
        vec2  gone = o + side * 1.16 * x / max(round1, 0.2);   // the way to its edge
        float lg = length(gone), d = e / lg, clear1 = smoothstep(0.20, 0.06, pt), lip = smoothstep(0.13 + pt, 0.13 - pt, d) * smoothstep(0.50, 0.32, e);
        vec3  skin = mod(m, 2.0) < 0.5 ? A : mix(A, light, 0.42);
        base = mix(mix(A, light, 0.15), mix(skin, mod(m, 2.0) < 0.5 ? light : hot, lip), clear1);
        slope = (side * -x * 0.70 + o * 0.20 - gone / lg * 1.15 * smoothstep(0.24, 0.0, d)) * lift * clear1 - o * 0.45 * y * y;
        cut = mix(1.0, low * mix(0.45, 1.0, smoothstep(0.0, 0.03 + 1.5 * pt, d)) * mix(1.0, 0.70, smoothstep(0.045, 0.0, abs(d - 0.15))), clear1) * smoothstep(0.0, 0.07, 1.0 - y) * 1.12;
        // the boss they come from
        float yb = y / 0.20, in1 = smoothstep(1.0 + 5.0 * px, 1.0 - 5.0 * px, yb);
        base = mix(base * mix(0.45, 1.0, smoothstep(1.0, 1.5, yb)), hot, in1);
        slope = mix(slope, -o * 1.5 * yb * yb, in1);
        cut = mix(cut, mix(0.45, 1.0, smoothstep(1.0, 0.75, yb)), in1);
    }
    else if (kind < 1.5)
    {
        // rays, every one a roof with a ridge; light and dark in turn; a plain boss in the middle
        float sc = TAU / rays, b = a / sc, m = floor(b), v = b - m - 0.5, sgn = v < 0.0 ? -1.0 : 1.0, len = sc * r;
        base = mod(m, 2.0) < 0.5 ? light * mix(vec3(1.0), matFilm(1.3 + 0.8 * r + 0.5 * sin(2.0 * a + 6.0 * h.z)) * 1.8, 0.24) : B;
        slope = side * -sgn * 0.62 * lift;
        float ridge = abs(v) * len, valley = (0.5 - abs(v)) * len;
        // at a ridge the pixel sees both faces: their normals' lights are mixed below
        cut = mix(0.35, 1.0, smoothstep(0.0, 1.6 * px, valley)) * mix(0.72, 1.0, smoothstep(0.0, 0.10, valley));
        metal = -0.5 * smoothstep(1.2 * px, 0.0, ridge);
        cut *= mix(0.45, 1.0, smoothstep(0.0, 0.05, edge1 - r));
    }
    else if (kind < 2.5)
    {
        // a stair that glows more and more toward the middle, like the sky round a rising sun; its steps are born there and run outward
        float y = r / edge1 * 4.0, run = y - 0.24 * t, m = floor(run), f = run - m, c = mod(m, 4.0);
        base = c > 2.5 ? A : c > 1.5 ? mix(A, light, 0.35) * 1.15 : c > 0.5 ? mix(light, hot, 0.28) * 1.12 : mix(hot, light, 0.22) * 1.20;
        glow = 0.30 * (1.0 - 0.25 * y);
        slope = o * -matRound((1.0 - f) * edge1 / 4.0, 0.075) * 0.9 * lift;
        // every other step is reeded, the deeper the larger it stands before us
        float reeds = big > 0.5 ? 48.0 : 32.0, v = 2.0 * fract(reeds * a / TAU) - 1.0, fine = mod(m, 2.0) * smoothstep(0.035, 0.085, unit / 4.0) * smoothstep(3.0, 8.0, TAU * r / reeds / px) * smoothstep(0.06, 0.16, f) * smoothstep(0.03, 0.12, 1.0 - f);
        slope -= side * v * 0.95 * fine;
        base *= mix(1.0, mix(0.42, 1.06, smoothstep(1.0, 0.66, abs(v))), fine);
        cut = mix(0.40, 1.0, smoothstep(0.0, 0.055, f * edge1 / 4.0)) * mix(0.6, 1.0, smoothstep(0.0, 1.6 * px, (1.0 - f) * edge1 / 4.0));
    }
    else
    {
        // stars in stars, folded at the points
        float sc = TAU / (rays * 0.5), b = a / sc, v = b - floor(b) - 0.5, sgn = v < 0.0 ? -1.0 : 1.0, len = sc * r, y = r / edge1 + 0.34 * abs(v);
        float gy = length(vec2(1.0 / edge1, 0.34 / len)), e1 = y - 0.50, e2 = y - 0.74, e3 = y - 0.98;
        base = mix(hot, light, smoothstep(-px, px, e1 / gy));
        base = mix(base, B, smoothstep(-px, px, e2 / gy));
        base = mix(base, A * 0.62, smoothstep(-px, px, e3 / gy));
        slope = side * -sgn * 0.52 * lift * smoothstep(px, -px, e3 / gy) - o * 0.15;
        cut = mix(0.35, 1.0, smoothstep(0.0, 0.022, min(min(abs(e1), abs(e2)), abs(e3)) / gy)) * mix(0.70, 1.0, smoothstep(0.0, 0.08, (0.5 - abs(v)) * len));
        metal = -0.5 * smoothstep(1.2 * px, 0.0, min(abs(v), 0.5 - abs(v)) * len) * step(e3, 0.0);
        cut *= mix(0.45, 1.0, smoothstep(0.0, 0.05, edge1 - r));
    }
    base = matGrain(base, 0.5 + 0.35 * q + h.xy, 3.4, 0.06);
    vec3  nn = matNormal(back * (slope + vec2(0.0, 0.12)));
    if (metal > 0.5) col = matMetal(base, nn, mix(0.75, 0.18, smoothstep(3.0, 12.0, 0.045 / px)));
    else
    {
        col = matGloss(base, nn, 0.06) * 1.12;
        if (metal < -0.01) col = mix(col, matGloss(base, matNormal(back * (-slope + vec2(0.0, 0.12))), 0.06) * 1.12, -metal);
    }
    col = (col + base * glow) * cut;
    // the wheel's edge, the row before it, and more light at the crest than below
    col *= mix(0.35, 1.0, smoothstep(0.0, 1.8 * px, 1.0 - r)) * shade * mix(0.86, 1.22, smoothstep(-0.25, 0.85, q.y / R)) * (1.0 + 1.7 * slant);
    // the middle tones lie low, so that the show's exposure leaves the lights their full strength
    col *= mix(0.72, 1.0, smoothstep(0.70, 1.40, luma(col)));
    matFinish(col);
}
