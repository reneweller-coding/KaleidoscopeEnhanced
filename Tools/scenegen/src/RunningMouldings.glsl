//@doc
 *
 * @brief The carved mouldings of old cornices as rivers: a rope of laurel, eggs in their shells with darts between, a
 * plait round a row of stones, beads, reels and twisted cords lie side by side, wind through the picture in broad waves
 * and run against each other, and each swells where its neighbours give way.
 *
 * Why it works: all of them share one winding middle line and are measured across and along it, so they bend together and
 * never part; the borders between them sway a little on top.  Every motif is laid out in its own steps along the run, and
 * the clocks of neighbours run opposite ways.
 *
 * The music: the beat's energy drives the runs (integrated); the swell opens the leaves and the shells; the slow bass
 * rounds the beads.
 *
 * Knobs: sizeP how large, windP how strongly they wind, schemeP the palette.
//@params sizeP windP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.

/**  The scene's own clock: every appearance begins somewhere else on its endless way.
 *
 * @return
 *   The seconds.
 **/
float clockNow() { return sceneTime + 300.0 * startSeed.x; }

vec3  gTone;                                                  ///< The motif's colour here.
float gMetal;                                                 ///< 1 where it is gold, 0 enamel, -1 pearl.
float gShade;                                                 ///< Its own shadows.
vec2  gSlope;                                                 ///< How it rises, across and along the run.

/**  Lays a rounded piece over what is there: colour, relief and the shadow round it.
 *
 * @param d     The distance to its outline, positive inside. (in)
 * @param px    A pixel's size. (in)
 * @param tone  Its colour. (in)
 * @param metal 1 gold, 0 enamel, -1 pearl. (in)
 * @param sl    Its slope. (in)
 * @param reach  How far its shadow reaches. (in)
 **/
void lay(float d, float px, vec3 tone, float metal, vec2 sl, float reach)
{
    gShade *= mix(0.30, 1.0, smoothstep(0.0, reach, -d + 0.15 * reach));
    float on = step(0.0, d);
    gTone = mix(gTone, tone, on); gMetal = mix(gMetal, metal, on); gSlope = mix(gSlope, sl, on);
    gShade = mix(gShade, mix(0.45, 1.0, smoothstep(0.0, 0.006 + px, d)), on);
}

/**  A row of beads, now and then two thin reels between them.
 *
 * @param q  Across and along, from the run's middle. (in)
 * @param w  Half the run's breadth. (in)
 * @param px A pixel's size. (in)
 * @param r  Its number: decides what it is. (in)
 **/
void beads(vec2 q, float w, float px, float r)
{
    float bass = clamp(audioBassSlow, 0.0, 1.0);
    gTone = palOf(0.4) * 0.6; gSlope = vec2(1.2 * q.x / w, 0.0);
    if (r < 0.5)
    {
        // a twisted cord
        float x = q.x / w, s = q.y / (1.7 * w) + 0.55 * x, f = abs(fract(s) - 0.5);
        vec2  sl = vec2(-1.1 * x / sqrt(max(1.0 - x * x, 0.15)), 0.0) + vec2(0.4, 0.9) * -2.0 * (fract(s) - 0.5);
        lay(w * 0.94 - abs(q.x), px, mod(floor(s) + 900.0, 3.0) < 0.5 ? palOf(4.0) : vec3(1.0, 0.76, 0.36), mod(floor(s) + 900.0, 3.0) < 0.5 ? 0.0 : 1.0, sl, 0.02);
        gShade *= mix(0.35, 1.0, smoothstep(0.5, 0.40, f));
        return;
    }
    float P = 3.5 * w, n = floor(q.y / P + 0.5), y = q.y - n * P, R = w * (0.86 + 0.08 * bass);
    vec2  a = vec2(q.x, y);
    float l = length(a);
    // two reels in the gap
    vec2  b = vec2(q.x, abs(abs(y) - 0.5 * P) - 0.17 * w);
    float dr = min(0.72 * w - abs(b.x), 0.12 * w - abs(b.y));
    lay(dr, px, vec3(1.0, 0.76, 0.36), 1.0, vec2(-0.9 * b.x / w, 0.0), 0.3 * w);
    lay(R - l, px, r < 1.5 ? palOf(4.0) : palOf(3.0), r < 1.5 ? -1.0 : 0.0, -a / sqrt(max(R * R - l * l, 0.1 * R * R)), 0.5 * w);
}

/**  A rope of laurel leaves: shingled, the tips along the run, berries between.
 *
 * @param q    Across and along. (in)
 * @param w    Half the breadth. (in)
 * @param px   A pixel's size. (in)
 * @param one  The leaves' colour. (in)
 * @param two  Every third row's. (in)
 **/
void laurel(vec2 q, float w, float px, vec3 one, vec3 two)
{
    float P = 0.78 * w, x = q.x / w, open = 0.85 + 0.25 * clamp(audioSwell, 0.0, 1.0);
    gTone = one * 0.25; gSlope = vec2(-x, 0.0);
    float k0 = floor(q.y / P);
    // from the rows further along to the ones behind them: each lies over the next one's foot
    for (int k = 1; k >= -2; --k)
    {
        float n = k0 + float(k), odd = mod(n + 900.0, 2.0);
        for (int c = -1; c <= 1; ++c)
        {
            float cx = float(c) * 0.72;
            if (odd > 0.5) cx = (float(c) + 0.5) * 0.72;
            if (cx > 1.0) continue;
            vec2  a = vec2(q.x - cx * w * 0.86, q.y - n * P);
            float lean = cx * 0.42 * open, L = 2.1 * P;
            a = vec2(a.x * cos(lean) - a.y * sin(lean), a.x * sin(lean) + a.y * cos(lean));
            float v = a.y / L;                                  // 0 at the foot, 1 at the tip
            if (v < 0.0 || v > 1.0) continue;
            float wide = w * 0.40 * open * pow(max(4.0 * v * (1.0 - v), 0.0), 0.62) * (1.2 - 0.45 * v), d = (wide - abs(a.x)) * 0.8;
            float y = a.x / max(wide, 1e-4), rib = exp(-abs(a.x) / w * 22.0);
            vec2  sl = vec2(-0.55 * y + 0.75 * sign(a.x) * rib - 0.8 * x, -0.55 * (v - 0.25));
            float vein = abs(fract((a.y - 0.7 * abs(a.x)) / (0.13 * L)) - 0.5) * 2.0, seen = smoothstep(2.0, 6.0, 0.13 * L / px);
            vec3  tone = (mod(n + 900.0, 3.0) < 0.5 ? two : one) * (0.72 + 0.4 * v) * (1.0 - 0.16 * seen * smoothstep(0.5, 1.0, vein));
            lay(d, px, tone, 0.0, sl, 0.22 * w);
        }
    }
}

/**  Eggs in their shells, darts between them.
 *
 * @param q    Across and along. (in)
 * @param w    Half the breadth. (in)
 * @param px   A pixel's size. (in)
 * @param one  The eggs' colour. (in)
 * @param two  The ground's. (in)
 **/
void eggs(vec2 q, float w, float px, vec3 one, vec3 two)
{
    float P = 1.75 * w, n = floor(q.y / P + 0.5), y = q.y - n * P, x = q.x + 0.10 * w, open = 1.0 + 0.10 * clamp(audioSwell, 0.0, 1.0);
    gTone = two * 0.7; gSlope = vec2(0.35, 0.0);
    // the dart: a slender blade in the gap
    float g = 0.5 * P - abs(y), blade = 0.13 * w * (1.0 - 0.75 * abs(x / w + 0.1));
    lay(min(blade - g, 0.86 * w - abs(x)), px, vec3(1.0, 0.76, 0.36), 1.0, vec2(0.0, sign(y) * -1.1 * step(0.0, blade - g)), 0.10 * w);
    // the shell: a hoop open at one side
    float egg = 1.0 + 0.16 * x / w;
    vec2  a = vec2(x * 0.86, y * egg / open);
    float l = length(a), R1 = 0.70 * w, R0 = 0.52 * w, m = 0.5 * (R1 + R0), h = 0.5 * (R1 - R0);
    vec2  o = a / max(l, 1e-4);
    lay(h - abs(l - m), px, mix(palOf(4.0), one, 0.12), 0.0, -o * 1.3 * (l - m) / h, 0.10 * w);
    lay(R0 - 0.03 * w - l, px, one, 0.0, -a / sqrt(max(R0 * R0 - l * l, 0.10 * R0 * R0)) * 0.95, 0.12 * w);
}

/**  Two strands plaited round a row of stones.
 *
 * @param q    Across and along. (in)
 * @param w    Half the breadth. (in)
 * @param px   A pixel's size. (in)
 * @param one  One strand's colour. (in)
 * @param two  The other's. (in)
 **/
void plait(vec2 q, float w, float px, vec3 one, vec3 two)
{
    float P = 1.9 * w, u = q.y / P, n = floor(u), f = u - n, A = 0.62 * w, T = 0.27 * w;
    gTone = palOf(0.5) * 0.5; gSlope = vec2(0.5 * q.x / w, 0.0);
    // the stone in the eye
    vec2  a = vec2(q.x, (f - 0.5) * P);
    float R = 0.34 * w, l = length(a);
    lay(R + 0.05 * w - l, px, vec3(1.0, 0.76, 0.36), 1.0, -a / max(l, 1e-4) * 1.2 * step(R - 0.05 * w, l), 0.08 * w);
    lay(R - 0.05 * w - l, px, palOf(3.0), 0.0, -a / sqrt(max(R * R - l * l, 0.10 * R * R)) * 0.9, 0.05 * w);
    // the strands meet at whole u; which one lies on top there changes from meeting to meeting
    float meet = floor(u + 0.5), firstUp = mod(meet + 900.0, 2.0) < 0.5 ? 1.0 : 0.0;
    for (int k = 0; k < 2; ++k)
    {
        float who = (k == 0) == (firstUp > 0.5) ? 1.0 : 0.0;    // the lower one first
        float s = who > 0.5 ? 1.0 : -1.0, c = s * A * sin(3.14159265 * u), dc = s * A * 3.14159265 / P * cos(3.14159265 * u);
        float e = (q.x - c) / sqrt(1.0 + dc * dc), z = e / T;
        vec2  na = normalize(vec2(1.0, -dc));
        float groove = abs(z) < 0.36 ? 0.0 : 1.0;
        vec2  sl = na * -1.15 * z / sqrt(max(1.0 - 0.85 * z * z, 0.12));
        lay(T - abs(e), px, groove > 0.5 ? (who > 0.5 ? one : two) : mix(who > 0.5 ? one : two, palOf(4.0), 0.75), 0.0, sl, k == 1 ? 0.16 * w : 0.10 * w);
        if (abs(e) < T) gShade *= mix(0.55, 1.0, smoothstep(0.0, 0.05 * w + px, abs(abs(e) - 0.36 * T)));
    }
}

void main()
{
    float scale = mix(0.82, 1.25, sizeP), t = 0.55 * clockNow() + 1.0 * audioAdvance, turn = 0.50 + 0.012 * clockNow();
    vec2  p = rot2(turn) * screenP() * scale;
    float px = scale / resolution.y;
    // the common middle line, and across and along it
    float A = mix(0.16, 0.30, windP), k1 = 2.7, k2 = 1.45, f1 = 0.15 * t, f2 = 0.10 * t + 1.3;
    float m = A * sin(k1 * p.y + f1) + 0.6 * A * sin(k2 * p.y - f2), sl = A * k1 * cos(k1 * p.y + f1) + 0.6 * A * k2 * cos(k2 * p.y - f2);
    float L = sqrt(1.0 + sl * sl), X = p.x - m + 0.022 * clockNow();
    // the runs: six to a set, their borders sway
    float set1 = floor(X), x = X - set1, y0 = p.y;
    float edge[7] = float[7](0.0, 0.31, 0.39, 0.61, 0.675, 0.915, 1.0);
    float lo = 0.0, hi = 1.0;
    int   lane = 0;
    for (int i = 0; i < 6; ++i)
    {
        float fi = float(i), a = edge[i], b = edge[i + 1];
        a += 0.028 * sin(1.9 * y0 + 0.31 * t + 2.4 * mod(fi, 6.0) + 2.0 * set1 * step(0.5, fi)) * step(0.5, fi);
        b += 0.028 * sin(1.9 * y0 + 0.31 * t + 2.4 * mod(fi + 1.0, 6.0) + 2.0 * set1) * step(fi, 4.5);
        if (x >= a && x < b) { lane = i; lo = a; hi = b; }
    }
    float w = 0.5 * (hi - lo) / L, dx = x - 0.5 * (lo + hi), h = hash11(set1 * 1.7 + 0.3);
    float way = lane % 2 == 0 ? 1.0 : -1.0, speed = (0.048 + 0.028 * hash11(float(lane) + 9.0 * h)) * way;
    float w0 = 0.5 * (edge[lane + 1] - edge[lane]) * 0.92;      // the steps along the run keep their length
    vec2  q = vec2(dx / L, p.y + dx * sl / (L * L) - speed * t + 7.0 * h);
    q.x *= w0 / w;                                             // the motif fills the run
    gTone = vec3(0.0); gMetal = 0.0; gShade = 1.0; gSlope = vec2(0.0);
    bool  swap1 = mod(set1 + 300.0, 2.0) < 0.5;
    vec3  c1 = palOf(1.0), c2 = palOf(2.0), c3 = palOf(3.0);
    if (lane == 0) laurel(q, w0, px, swap1 ? c1 : c2, swap1 ? mix(c2, palOf(4.0), 0.2) : c1);
    else if (lane == 1) beads(q, w0, px, 1.0);
    else if (lane == 2) eggs(q, w0, px, swap1 ? c2 : c1, swap1 ? c1 : c2);
    else if (lane == 3) beads(q, w0, px, 0.0);
    else if (lane == 4) plait(q, w0, px, swap1 ? c1 : c3, swap1 ? c2 : c1);
    else beads(q, w0, px, 2.0);
    // back to the picture: across and along the run
    vec2  T = vec2(sl, 1.0) / L, N = vec2(T.y, -T.x);
    float rim = (0.5 * (hi - lo) - abs(dx)) / L;
    vec2  slope = N * gSlope.x + T * gSlope.y;
    vec3  tone = matGrain(gTone, 0.5 + 0.4 * q + h, 3.5, 0.22), nn = matNormal(rot2(-turn) * slope);
    vec3  col = gMetal > 0.5 ? matMetal(gTone, nn, 0.3)
              : gMetal < -0.5 ? matGloss(gTone * mix(vec3(1.0), 0.6 + 0.8 * matFilm(1.1 + 0.9 * (1.0 - nn.z)), 0.35), nn, 0.15)
              : matGloss(tone, nn, 0.14) * 1.12;
    col *= gShade;
    // a fine golden fillet parts the runs, dark in the joint
    float fil = 0.0085;
    vec3  gold = matMetal(vec3(1.0, 0.76, 0.36), matNormal(rot2(-turn) * N * sign(dx) * (rim - 0.5 * fil) / fil * 2.4 * smoothstep(0.6, 2.6, fil / px)), 0.3);
    col *= mix(0.35, 1.0, smoothstep(0.0, 0.022, rim - fil));
    col = mix(col, gold * mix(0.4, 1.0, smoothstep(0.0, 0.5 * fil + px, rim)), smoothstep(fil + px, fil - px, rim));
    matFinish(col);
}
