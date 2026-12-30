//@doc
 *
 * @brief Pleated whorls, like nautilus shells of folded silk with a smooth cord along the back, grow over each other,
 * giants here and small ones there: every one swells and winds on at its lip until younger ones have covered it.
 *
 * Why it works: a logarithmic spiral is the only one that keeps its shape while it grows; made larger it is the same
 * spiral, turned.  So a shell simply swells, and its lip needs to travel only a third of a turn in its whole life: every
 * part of it moves at a pace the eye can follow.  The logarithm of the way from the middle tells the whorl at once, the
 * whole winding costs a single step.  The outer whorl lies over the inner one and shades it.  The folds are knife pleats:
 * each rises slowly and drops at once, and they sweep forward toward the back as the ribs of an ammonite do.
 *
 * The music: the beat's energy makes the shells grow (integrated); the slow bass raises the pleats; the swell lets them
 * shimmer.
 *
 * Knobs: sizeP how large the shells, windP how fast the whorls widen, ribP how close the pleats, schemeP the palette.
//@params sizeP windP ribP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const float TAU = 6.2831853;                                  ///< A full turn.

/**  More room between light and dark: what is bright stays, what lies in the middle grows deeper and purer.  The show's own
 * exposure lifts the whole picture afterwards, so its lights shine instead of standing there grey.
 *
 * @param c  The lit colour. (in)
 *
 * @return
 *   The same with more contrast.
 **/
vec3 richer(vec3 c)
{
    float l = luma(c), m = 0.5 * (l + max(c.r, max(c.g, c.b)));
    return max(mix(vec3(l), c, 1.12), 0.0) * (0.46 + 0.62 * smoothstep(0.05, 0.95, m));
}

/**  Turns a colour round the grey axis, as palOf() does with the harmony.
 *
 * @param c  The colour. (in)
 * @param a  The angle. (in)
 *
 * @return
 *   The turned colour.
 **/
vec3 hueTurn(vec3 c, float a)
{
    float ca = cos(a), sa = sin(a);
    vec3  g = vec3(0.57735027);
    return max(c * ca + cross(g, c) * sa + g * dot(g, c) * (1.0 - ca), 0.0);
}

/**  Takes the glare out of a pale colour: it grows deeper and more coloured, so that a large body stays a colour in the light.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The colour, deeper where it was pale.
 **/
vec3 deeper(vec3 c)
{
    // palOf() turns its colours a little with the harmony, sometimes quickly; the power would make a leap of it, so the
    // turn is taken out first and put back afterwards
    float turn0 = 0.10 * sin(hueP);
    c = hueTurn(c, -turn0);
    float k = smoothstep(0.35, 0.80, luma(c));
    return hueTurn(pow(clamp(c, 0.0, 1.0), vec3(1.0 + 2.1 * k)) * mix(1.0, 0.76, k), turn0);
}

/**  How large a shell is: the way from its middle to its lip.
 *
 * @param age  The shell's age in generations, 0..2. (in)
 *
 * @return
 *   The way.
 **/
float lipAt(float age) { return 1.92 * (1.0 - exp(-1.35 * max(age, 0.0))); }

/**  A shell of one generation.
 *
 * @param g     Its place in the lattice. (in)
 * @param e     0 the present generation, 1 the one before. (in)
 * @param t     The clock. (in)
 * @param age   Its age, 0..2. (out)
 * @param born  When it began, in the clock's time. (out)
 * @param own   Its number, which way it winds (1 or -1) and the turn at which its lip stands. (out)
 *
 * @return
 *   Its middle.
 **/
vec2 shellAt(vec2 g, int e, float t, out float age, out float born, out vec3 own)
{
    vec2  h = hash22(g + 151.0);
    float rate = 0.88 + 0.24 * h.x, off = 9.0 * h.y, ph = t * rate + off, num = float(int(floor(ph)) - e);
    age = ph - num;
    born = (num - off) / rate;
    float who = hash21(g + 5.3 * num);
    own = vec3(who, fract(who * 13.0) < 0.5 ? 1.0 : -1.0, 3.0 + fract(who * 29.0) + 0.32 * (1.0 - exp(-1.35 * age)));
    return g + 0.5 + 0.30 * (hash22(g + 7.7 * num) - 0.5);
}

/**  Where a place lies on a shell.
 *
 * @param q     The place from the shell's middle. (in)
 * @param own   What shellAt() says of it. (in)
 * @param lip   How far its lip has come. (in)
 * @param wind  The logarithm of how much wider each whorl is. (in)
 * @param u     The turn it belongs to, counted along the winding. (out)
 * @param edge  The outer edge's way from the middle there. (out)
 *
 * @return
 *   The distance to the shell's outline, positive inside.
 **/
float onShell(vec2 q, vec3 own, float lip, float wind, out float u, out float edge)
{
    float rho = max(length(q), 1e-4), turn = own.y * atan(q.y, q.x) / TAU, last = own.z, way = log(rho / max(lip, 1e-3)) / wind + last;
    u = turn + ceil(way - turn);
    edge = lip * exp(wind * (u - last));
    // the lip is drawn forward in the whorl's middle
    float inner = edge * exp(-wind), v = clamp((rho - inner) / (edge - inner), 0.0, 1.0);
    float ahead = (last + 0.10 * v * (1.0 - v) - u) * TAU * rho;
    if (ahead > 0.0)
    {
        // the corner between the lip and the back is round
        float round0 = 0.20 * (edge - inner), d = edge - rho;
        vec2  o = vec2(round0 - ahead, round0 - d);
        return min(o.x, o.y) > 0.0 ? round0 - length(o) : min(ahead, d);
    }
    // outside: to the lip or its outer corner, or to the outermost whorl that is there in this direction
    float gone = (fract(turn - last) - (rho < lip ? 0.10 * v * (1.0 - v) : 0.0)) * TAU * rho;
    return -min(length(vec2(max(gone, 0.0), max(rho - lip, 0.0))), rho - lip * exp(wind * (turn + floor(last - turn) - last)));
}

void main()
{
    float scale = mix(1.50, 2.00, sizeP), t = 0.070 * sceneTime + 0.085 * audioAdvance, wind = log(mix(1.72, 2.08, windP));
    // a bend that keeps angles: giants here, small ones there
    const float KB = 1.6, AB = 0.36;
    vec2  p = screenP(), s = vec2(KB * p.x - 0.040 * sceneTime + TAU * startSeed.x, KB * p.y);
    float e1 = exp(s.y), ch = 0.5 * (e1 + 1.0 / e1), sh = 0.5 * (e1 - 1.0 / e1);
    vec2  bent = vec2(1.0 + AB * cos(s.x) * ch, -AB * sin(s.x) * sh);
    p = scale * (p + AB / KB * vec2(sin(s.x) * ch, cos(s.x) * sh)) + vec2(-0.022, -0.018) * sceneTime;
    float wide = length(bent), px = scale * wide / resolution.y;
    mat2  back = mat2(bent.x, -bent.y, bent.y, bent.x) / wide, there = mat2(bent.x, bent.y, -bent.y, bent.x) / wide;   // into the picture, and from it
    float best = 1.0, age, born, u, edge, bBorn = -1e5, bU = 0.0, bEdge = 1.0, rim = 0.1;
    vec2  base = floor(p), bQ = vec2(1.0, 0.0);
    vec3  own, bOwn = vec3(0.0, 1.0, 3.0);
    // who lies on top follows from the time of birth, which never changes
    for (int j = -2; j <= 2; ++j)
        for (int i = -2; i <= 2; ++i)
            for (int e = 0; e < 2; ++e)
            {
                vec2  q = p - shellAt(base + vec2(i, j), e, t, age, born, own);
                float lip = lipAt(age);
                if (born < bBorn || length(q) > 1.05 * lip) continue;
                float d = onShell(q, own, lip, wind, u, edge);
                if (d > 0.0) { best = age; bBorn = born; bOwn = own; bQ = q; bU = u; bEdge = edge; rim = d; }
            }
    // the shadow of the shells above it
    vec2  toLamp = there * vec2(-0.075, 0.100);
    float dark = 1.0;
    for (int j = -2; j <= 2; ++j)
        for (int i = -2; i <= 2; ++i)
            for (int e = 0; e < 2; ++e)
            {
                vec2  q = p - shellAt(base + vec2(i, j), e, t, age, born, own);
                float lip = lipAt(age);
                if (born <= bBorn + 1e-3 || length(q) > 1.05 * lip + 0.35) continue;
                float strong = smoothstep(0.0, 0.5, lip), over = onShell(q + toLamp * strong, own, lip, wind, u, edge);
                dark = min(dark, 1.0 - 0.66 * strong * smoothstep(-0.075, 0.055, over));
            }
    float rho = max(length(bQ), 1e-4), inner = bEdge * exp(-wind), broad = bEdge - inner, v = clamp((rho - inner) / broad, 0.0, 1.0), last = bOwn.z;
    vec2  out0 = bQ / rho, on = vec2(-out0.y, out0.x) * bOwn.y;                                            // outward, and the way it winds
    // the whorl: a round pleated band, and along its back a smooth cord
    const float CORD = 0.88;
    float show = smoothstep(2.0, 7.0, broad / px), inBand = 1.0 - smoothstep(CORD - px / broad, CORD + px / broad, v), w = clamp(2.0 * v / CORD - 0.90, -0.95, 0.97), wc = clamp((v - 0.5 * (1.0 + CORD)) / (0.5 * (1.0 - CORD)), -0.97, 0.97);
    vec2  slope = -out0 * w / sqrt(1.0 - w * w) * 0.62, cordS = -out0 * wc / sqrt(1.0 - wc * wc) * 0.95;
    // the pleats: they rise slowly, drop at once, and sweep forward toward the back
    float many = floor(mix(26.0, 38.99, ribP)), phase = many * bU - 3.1 * pow(v, 2.2) + 1.3 * v, g = fract(phase), gap = TAU * rho / many, fine = smoothstep(4.0, 11.0, gap / px);
    vec2  across = normalize(on * many / (TAU * rho) + out0 * (1.3 - 6.82 * pow(max(v, 0.01), 1.2)) / broad), fold = vec2(-across.y, across.x);
    float drop = smoothstep(0.80, 0.86, g) * smoothstep(1.0, 0.95, g), high = (0.80 + 0.40 * clamp(audioBassSlow, 0.0, 1.0)) * smoothstep(0.0, 0.14, v);
    slope += across * high * fine * (0.62 * (g < 0.80 ? 0.55 + 0.9 * (g - 0.4) : 0.9) - 1.9 * drop);
    // two colours: one grown over the other toward the middle, the cord always in the other one
    float turn = fract(0.55 * bBorn + 0.20 * bOwn.x), body = turn < 0.46 ? 1.0 : turn < 0.88 ? 2.0 : 3.0;
    vec3  c = deeper(palOf(body)), d = deeper(palOf(body == 1.0 ? 2.0 : 1.0)), pale = palOf(4.0);
    float grown = smoothstep(0.35, 1.45, last - bU);
    vec3  silk = mix(c, d, grown), cord = mix(body == 3.0 ? d : pale, c, grown);
    silk = mix(silk, matFilm(1.1 + 0.7 * v + 0.12 * bU + bOwn.x) * (0.25 + 0.95 * luma(silk)), 0.08 + 0.16 * clamp(audioSwell, 0.0, 1.0));
    silk = mix(silk, 0.80 * pow(silk, vec3(1.45)), fine * max(smoothstep(0.55, 0.0, g), smoothstep(0.92, 0.98, g)));   // deep in the fold
    silk = mix(silk, mix(silk, pale, 0.32), fine * smoothstep(0.62, 0.80, g) * smoothstep(0.90, 0.84, g));   // the edge of the fold
    silk = matGrain(silk, 0.5 + 0.22 * bQ / max(lipAt(best), 0.05) + bOwn.x, 3.5, 0.20);
    // the lip: a rolled edge
    float ahead = (last + 0.10 * v * (1.0 - v) - bU) * TAU * rho, roll0 = clamp(0.11 * broad, 2.5 * px, 0.06), roll = clamp(ahead / roll0, 0.0, 1.0), lipHere = smoothstep(roll0 + px, roll0 - px, ahead);
    vec2  hem = on * (1.4 - 2.8 * roll);
    vec3  n = matNormal(back * mix(slope, hem + 0.3 * cordS, lipHere)), nc = matNormal(back * mix(cordS, hem, lipHere)), lit;
    lit = 0.70 * matGloss(silk, n, 0.34) + 0.44 * matSatin(silk, back * fold, n, 2.2);
    lit *= 1.0 - 0.50 * fine * max(smoothstep(0.80, 0.93, g), smoothstep(0.10, 0.0, g));
    lit *= 0.60 + 0.40 * smoothstep(0.0, 0.12, CORD - v);
    vec3  smooth0 = matGloss(cord, nc, 0.10);
    lit = mix(smooth0, lit, inBand * (1.0 - lipHere));
    lit *= mix(1.0, 0.45 + 0.55 * smoothstep(0.0, 0.6 * roll0, ahead - roll0), 1.0 - lipHere);
    // tucked under the outer whorl
    lit *= mix(1.0, 0.34 + 0.66 * smoothstep(0.0, 0.24, v), show);
    // the older whorl right in front of the lip lies in its shade
    float before = (bU + 1.0 - last) * TAU * rho;
    lit *= 1.0 - 0.60 * smoothstep(0.18, 0.0, abs(before)) * smoothstep(0.55, 1.0, v);
    lit = mix(0.6 * c, lit, smoothstep(3.0, 12.0, lipAt(best) / px));
    lit *= dark * smoothstep(0.0, 2.2 * px, rim);
    matFinish(richer(1.40 * lit));
}
