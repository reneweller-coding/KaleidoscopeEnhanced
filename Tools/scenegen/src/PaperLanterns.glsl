//@doc
 *
 * @brief Paper lanterns, the kind that is folded flat and opens like a fan: a wedge of coloured tissue comes out of the
 * heart of every ball, spreads round its axis, sector by sector, and is a whole ball of hundreds of glowing cells
 * itself when the old one has vanished below it.  Large ones here, small ones there.
 *
 * Why it works: such a ball is a pile of round leaves glued together at points that alternate from leaf to leaf.  When
 * it opens, the leaves stand like meridians round the axis and part between the glue points into lens-shaped cells,
 * which fill the ball without a gap: where one row of cells is widest, the next one is closed.  Every pixel's look
 * downward is cut exactly with the ball and with the two covers of the open bundle; the cells are drawn at the place
 * that is hit, in their true perspective, and shine from within.  The younger lantern always hangs above the older one.
 * No ball is large enough to reach the heart of its neighbour, and while a ball opens it rights itself until its knot
 * stands in its midst; there the next one begins, as a knot on a knot, so nothing ever pops up on a stranger's back.
 * A bend that keeps angles makes them of unequal size.
 *
 * The music: the beat's energy opens the lanterns (integrated); the swell makes them glow; the slow bass deepens the
 * cells.
 *
 * Knobs: sizeP how large, leafP how many leaves, leanP how far the axes lean, schemeP the palette.
//@params sizeP leafP leanP schemeP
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

/**  Takes the glare out of a pale colour: it grows a little deeper and more coloured, so that it stays a colour in the light.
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

/**  How large a lantern is.
 *
 * @param age  Its age in generations, 0..2. (in)
 *
 * @return
 *   Its radius.
 **/
float ballAt(float age) { return 0.88 * pow(smoothstep(0.0, 1.0, age), 0.62); }

/**  How far a lantern has opened.
 *
 * @param age  Its age in generations, 0..2. (in)
 *
 * @return
 *   The bundle's angle, a quarter to a full turn (a little more when it is closed to a ball).
 **/
float spreadAt(float age) { return 1.60 + (TAU - 1.40) * smoothstep(0.10, 0.90, age); }

/**  A lantern of one generation.
 *
 * @param g     Its place in the lattice. (in)
 * @param e     0 the present generation, 1 the one before. (in)
 * @param t     The clock. (in)
 * @param age   Its age, 0..2. (out)
 * @param who   Its number. (out)
 * @param born  When it began, in the clock's time. (out)
 *
 * @return
 *   Its middle.
 **/
vec2 lanternAt(vec2 g, int e, float t, out float age, out float who, out float born)
{
    vec2  h = hash22(g + 37.0);
    float rate = 0.88 + 0.24 * h.x, off = 9.0 * h.y, ph = t * rate + off, num = float(int(floor(ph)) - e);
    age = ph - num;
    born = (num - off) / rate;
    who = hash21(g + 4.7 * num);
    return g + 0.5 + 0.11 * (hash22(g + 6.7) - 0.5);
}

/**  How large the knot at a lantern's pole is: all of it when it is born, then a small bead.
 *
 * @param r  The lantern's radius. (in)
 *
 * @return
 *   The knot's radius as a share of the lantern's.
 **/
float knotAt(float r) { return clamp(0.070 / max(r, 1e-3), 0.080, 0.98); }

/**  A lantern's own axes in the picture: the first two span the leaves' fan, the third is the axis it opens round.
 *
 * @param who  Its number. (in)
 * @param age  Its age in generations; it rights itself while it opens. (in)
 *
 * @return
 *   The three axes as columns.
 **/
mat3 axesOf(float who, float age)
{
    float az = TAU * fract(who * 7.0) + (who < 0.5 ? 0.05 : -0.05) * sceneTime, tilt = 0.02 + mix(0.55, 1.00, leanP) * (0.7 + 0.4 * fract(who * 13.0)) * (1.0 - smoothstep(0.25, 1.0, age));
    vec3  a = vec3(sin(tilt) * cos(az), sin(tilt) * sin(az), cos(tilt)), e1 = normalize(cross(vec3(0.0, 1.0, 0.0), a));
    return mat3(e1, cross(a, e1), a);
}

/**  What a look straight down meets of a lantern.
 *
 * @param q       The place from its middle, its radius 1. (in)
 * @param M       Its axes. (in)
 * @param spread  How far it has opened. (in)
 * @param knot    How large its knot is. (in)
 * @param P       The place that is met, in the picture's axes. (out)
 *
 * @return
 *   0 nothing, 1 the ball's leaves, 2 the first cover, 3 the second cover.
 **/
int meets(vec2 q, mat3 M, float spread, float knot, out vec3 P)
{
    float rr = dot(q, q);
    P = vec3(q, 0.0);
    if (rr >= 1.0) return 0;
    float zo = sqrt(1.0 - rr), best = -2.0;
    P.z = zo;
    if (spread >= TAU || length(q - M[2].xy) < knot) return 1;
    vec3  o = P * M;                                          // in the lantern's axes
    float a = atan(o.y, o.x);
    a = a < 0.0 ? a + TAU : a;
    if (a < spread) return 1;
    int   what = 0;
    for (int k = 0; k < 2; ++k)
    {
        // the cover is the half disc in the direction b, bounded by the axis
        float b = k == 0 ? 0.0 : spread;
        vec3  d = M[0] * cos(b) + M[1] * sin(b), n = M[1] * cos(b) - M[0] * sin(b);
        if (abs(n.z) < 1e-3) continue;
        vec3  w = vec3(q, -dot(q, n.xy) / n.z);
        if (dot(w, w) < 1.0 && dot(w, d) > 0.0 && w.z > best) { best = w.z; P = w; what = 2 + k; }
    }
    return what;
}

/**  How far a place lies outside a lantern's outline, roughly: the disc, or the sector of it that is open.
 *
 * @param q       The place from its middle, its radius 1. (in)
 * @param M       Its axes. (in)
 * @param spread  How far it has opened. (in)
 *
 * @return
 *   The distance, negative inside.
 **/
float outsideOf(vec2 q, mat3 M, float spread)
{
    float d = length(q) - 1.0;
    if (spread >= TAU) return d;
    // the bundle seen along its axis is a sector; the axis' own lean is taken from the plane through the middle
    vec3  o = vec3(q, -dot(q, M[2].xy) / max(M[2].z, 0.2)) * M;
    float h = 0.5 * spread, a = atan(o.y, o.x) - h, r = length(o.xy);
    a = abs(a - TAU * floor(a / TAU + 0.5)) - h;
    float side = a > 1.5707963 ? r : r * sin(max(a, -1.5));
    return max(d, side);
}

void main()
{
    float scale = mix(1.60, 2.10, sizeP), t = 0.070 * sceneTime + 0.095 * audioAdvance;
    // a bend that keeps angles: large lanterns here, small ones there
    const float KB = 1.6, AB = 0.34;
    vec2  p = screenP(), s = vec2(KB * p.x + 0.040 * sceneTime + TAU * startSeed.x, KB * p.y);
    float e1 = exp(s.y), ch = 0.5 * (e1 + 1.0 / e1), sh = 0.5 * (e1 - 1.0 / e1);
    vec2  bent = vec2(1.0 + AB * cos(s.x) * ch, -AB * sin(s.x) * sh);
    p = scale * (p + AB / KB * vec2(sin(s.x) * ch, cos(s.x) * sh)) + vec2(0.020, -0.017) * sceneTime;
    float wide = length(bent);
    mat2  back = mat2(bent.x, -bent.y, bent.y, bent.x) / wide, there = mat2(bent.x, bent.y, -bent.y, bent.x) / wide;   // into the picture, and from it
    float px = scale * wide / resolution.y, age, who, born, bAge = 1.0, bWho = 0.0, bBorn = -1e5, R = 1.0;
    vec2  base = floor(p);
    vec3  P, bP = vec3(0.0, 0.0, 1.0);
    int   part = 0;
    for (int j = -2; j <= 2; ++j)
        for (int i = -2; i <= 2; ++i)
            for (int e = 0; e < 2; ++e)
            {
                vec2  q = p - lanternAt(base + vec2(i, j), e, t, age, who, born);
                float r = ballAt(age);
                if (born < bBorn || dot(q, q) >= 4.0 * r * r) continue;
                mat3  A = axesOf(who, age);
                q += r * A[2].xy;                             // the knot sits on the site, the ball hangs from it
                if (dot(q, q) >= r * r) continue;
                int   what = meets(q / r, A, spreadAt(age), knotAt(r), P);
                if (what > 0) { part = what; bP = P; bAge = age; bWho = who; bBorn = born; R = r; }
            }
    // the lanterns above throw their shadow
    float dark = 1.0;
    vec2  toLamp = there * vec2(-0.075, 0.100);
    for (int j = -2; j <= 2; ++j)
        for (int i = -2; i <= 2; ++i)
            for (int e = 0; e < 2; ++e)
            {
                vec2  q = p - lanternAt(base + vec2(i, j), e, t, age, who, born);
                float r = ballAt(age);
                if (born <= bBorn + 1e-3 || length(q) > 2.0 * r + 0.32) continue;
                mat3  A = axesOf(who, age);
                float strong = smoothstep(0.0, 0.10, age), over = outsideOf((q + toLamp) / r + A[2].xy, A, spreadAt(age)) * r;
                dark = min(dark, 1.0 - 0.68 * strong * smoothstep(0.13, -0.10, over));
            }
    mat3  M = axesOf(bWho, bAge);
    float spread = spreadAt(bAge), pw = px / R;
    // colours
    float turn = fract(0.57 * bBorn + 0.27 * bWho), body = turn < 0.43 ? 1.0 : turn < 0.79 ? 2.0 : turn < 0.88 ? 4.0 : 3.0;
    vec3  c = body == 4.0 ? mix(deeper(palOf(4.0)), deeper(palOf(2.0)), 0.38) : deeper(palOf(body)), c2 = mix(c, deeper(palOf(4.0)), 0.50), lit = vec3(0.0);
    vec3  o = bP * M;                                          // in the lantern's axes
    vec3  LAMP = vec3(there * vec2(-0.48, 0.62), 0.62);
    if (part == 1)
    {
        // which cell: the leaf's angle, and the height along the axis
        float fine = 0.70 + 0.55 * fract(bWho * 31.0), many = 2.0 * floor(mix(14.0, 22.0, leafP) * fine + 0.5), rows = floor(mix(9.0, 13.0, leafP) * fine), low = acos(clamp(o.z, -1.0, 1.0));
        float a = atan(o.y, o.x);
        a = a < 0.0 ? a + TAU : a;
        // the leaves stand evenly in the open bundle, however far it is open
        float x = a / min(spread, TAU) * many, y = low / 3.14159265 * rows, row = floor(y), fy = y - row;
        // rows of cells overlap: a row is closed where the next is widest
        float w1 = 0.5 + 0.5 * cos(3.14159265 * fy), w2 = 1.0 - w1;      // half widths of the cells of this row and of the next one
        float off = mod(row, 2.0), x1 = mod(x + off + 1.0, 2.0) - 1.0, x2 = mod(x + off, 2.0) - 1.0;
        float u, w, dy, id;
        if (abs(x1) < w1) { u = x1; w = w1; dy = fy; id = floor(0.5 * (x + off + 1.0)); }
        else              { u = x2; w = w2; dy = fy - 1.0; id = floor(0.5 * (x + off)) + 40.0; }
        float leaf = min(spread, TAU) / many * max(sin(low), 0.02), show = smoothstep(1.6 * pw, 4.5 * pw, leaf);   // a unit of x, in radii
        float wall = (w - abs(u)) * leaf, dw = 1.5707963 * sin(3.14159265 * abs(dy)) * leaf / (3.14159265 / rows);
        wall /= sqrt(1.0 + dw * dw);                          // to the nearest leaf
        vec3  round0 = normalize(cross(M[2], bP)), south = cross(round0, bP);
        // the cell: the leaves lean inward, one side of them catches the lamp, deep inside it glows
        float deep = smoothstep(0.0, 0.75 * leaf, wall), sideL = clamp(u / max(w, 0.05), -1.0, 1.0);
        vec3  n = normalize(bP - round0 * sideL * (0.85 + 0.35 * clamp(audioBassSlow, 0.0, 1.0)) * (1.0 - 0.55 * deep) * show);
        float dif = max(dot(n, LAMP), 0.0), body0 = max(dot(bP, LAMP), 0.0);
        vec3  paper = mix(c, c2, smoothstep(0.35, 0.05, abs(low / 3.14159265 - 0.27)) * step(0.5, fract(bWho * 23.0)));
        paper = matGrain(paper, 0.5 + 0.3 * o.xy + bWho, 3.0, 0.15);
        vec3  glow = paper * mix(vec3(1.0), deeper(palOf(4.0)) / max(luma(palOf(4.0)), 0.2), 0.35);
        float inside = 0.35 + 0.65 * pow(max(bP.z, 0.0), 1.5);
        lit = paper * (0.25 + 1.00 * dif);
        lit = mix(lit, glow * (0.16 + (0.85 + 0.45 * clamp(audioSwell, 0.0, 1.0)) * inside * (0.45 + 0.75 * body0)), deep * show * 0.68);
        // the leaf's edge: a fine light line, whitest where the leaves are glued
        float line = smoothstep(0.0065 + pw, 0.0065 - pw, wall);
        lit = mix(lit, mix(paper, deeper(palOf(4.0)), 0.55) * (0.30 + 0.95 * body0), line * (0.35 + 0.65 * show) * 0.85);
        lit += matRoom(vec3(back * bP.xy, bP.z), 0.5) * 0.10 * (1.0 - bP.z);
        lit *= 0.58 + 0.42 * smoothstep(0.0, 0.45, bP.z);
        // beside the covers of an open bundle the leaves lie in shade
        if (spread < TAU) lit *= 1.0 - 0.32 * smoothstep(0.0, 0.5, TAU - spread) * smoothstep(0.35, 0.0, min(a, spread - a));
    }
    else if (part > 1)
    {
        // the last leaf of the open bundle: a half disc of the same tissue, pressed where it is glued to the next one
        float r = length(o), b = part == 2 ? 0.0 : spread, along = dot(o.xy, vec2(cos(b), sin(b))), rows = floor(mix(9.0, 13.0, leafP) * (0.70 + 0.55 * fract(bWho * 31.0)));
        // while the bundle closes, what is still seen of its last leaves takes the ball's own light: nothing vanishes at the end
        float open = smoothstep(0.0, 0.55, TAU - spread);
        vec3  n = (M[1] * cos(b) - M[0] * sin(b)) * (part == 2 ? -1.0 : 1.0), leafC = matGrain(c, 0.5 + 0.3 * o.xz + bWho, 3.5, 0.15);
        n *= n.z < 0.0 ? -1.0 : 1.0;
        float y = acos(clamp(o.z / max(r, 1e-3), -1.0, 1.0)) / 3.14159265 * rows, fy = abs(fract(y) - 0.5), fold = smoothstep(0.10, 0.02, 0.5 - fy) * smoothstep(0.15, 0.5, r);
        n.xy = back * n.xy;
        lit = leafC * (0.42 + 0.55 * max(dot(normalize(n + vec3(0.0, 0.0, 0.5)), normalize(vec3(-0.45, 0.6, 0.75))), 0.0));
        lit = mix(lit, mix(leafC, deeper(palOf(4.0)), 0.55) * 0.95, (0.5 * fold + 0.85 * smoothstep(0.968 - pw, 0.968 + pw, r)) * open);
        lit *= 0.50 + 0.50 * smoothstep(0.0, 0.38, along);
        lit = mix(leafC * (0.22 + 0.62 * max(dot(bP / max(r, 1e-3), LAMP), 0.0)), lit, open);
    }
    // the knot that holds the leaves at the pole
    vec2  k = bP.xy - M[2].xy;
    float K = knotAt(R), kr = length(k) / K;
    if (part > 0)
    {
        lit *= 0.35 + 0.65 * smoothstep(0.9, 1.9, kr);
        vec2  way = back * k / max(length(k), 1e-4);
        lit = mix(lit, matMetal(vec3(1.0, 0.76, 0.36), matNormal(-way * 1.6 * pow(min(kr, 1.0), 2.0)), 0.22), smoothstep(1.0, 1.0 - 2.0 * pw / K, kr));
    }
    float rim = 1.0 - length(bP.xy);
    lit *= dark * (part == 1 ? 0.75 + 0.25 * smoothstep(0.0, 0.03, rim) : 1.0);
    matFinish(richer(1.48 * lit));
}
