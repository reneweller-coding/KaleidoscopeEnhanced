//@doc
 *
 * @brief Bismuth grows: out of the heart of every hopper crystal comes the next one, square with soft corners, winds its
 * golden stairs in a spiral down to a stone or up to it, wears the oxide's colours on its treads, turns, and pushes out
 * over its parent and its neighbours.  Giants here, small ones there, and twins sit on their corners.  No two are built
 * alike: one winds round a square stone, one is a canyon round a long cut bar that stretches as the crystal grows, one is
 * a window of four small hoppers in one frame.
 *
 * Why it works: a hopper crystal grows faster at its edges than in its faces, so it is a hollow staircase, and the
 * staircase of bismuth is a spiral.  The way from the middle is measured in squares with rounded corners; taking the
 * angle away from it, one stair a turn, joins every stair to the next one without a seam.  A stair stays where it was
 * laid, only the rim goes on.  No crystal grows as far as its neighbour's heart; so a new one always begins in the court
 * of the one it will cover, never on a stranger's treads.  Half of the crystals go down like a pit, the others rise like a
 * tower, so the light stands on them the other way round.  A bend that keeps angles makes them of unequal size.  Whatever
 * goes on inside a crystal, its rim stays the same square, so the crystals' order and their shadows know nothing of it.
 *
 * The music: the beat's energy makes the crystals grow (integrated); the slow bass makes the stairs steeper; the swell
 * thickens the film.
 *
 * Knobs: sizeP how large the crystals, stairP how broad the stairs, filmP how much oxide colour, schemeP the palette.
//@params sizeP stairP filmP schemeP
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

/**  Polished stone under one lamp: a clean light with a sharp edge and no room mirrored in it, so no face looks smoky.
 *
 * @param base  The colour. (in)
 * @param n     The normal in the picture. (in)
 * @param wet   How strongly the lamp is mirrored, 0..1. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 polished(vec3 base, vec3 n, float wet)
{
    const vec3 LAMP = vec3(-0.424, 0.566, 0.707);
    float s = max(dot(reflect(vec3(0.0, 0.0, -1.0), n), LAMP), 0.0);
    return base * (0.24 + 0.10 * n.y + 1.08 * max(dot(n, LAMP), 0.0)) + vec3(1.0, 0.97, 0.92) * wet * (0.62 * smoothstep(0.900, 0.955, s) + 0.10 * s * s * s * s);
}

/**  Keeps the muddy corners of the colour circle out of the oxide: a poison green becomes emerald, a lime and an olive mint and
 * sea-green, a brown garnet.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The colour.
 **/
vec3 cleanHue(vec3 c)
{
    float m = max(max(c.r, max(c.g, c.b)), 1e-3);
    vec3  h = c / m;
    float green = smoothstep(0.0, 0.35, h.g - 0.78 * h.r) * max(h.g - h.b, 0.0);
    h += vec3(-0.45, -0.18, 0.70) * green;
    float brown = (1.0 - smoothstep(0.25, 0.80, m)) * smoothstep(0.15, 0.60, h.r - h.b) * smoothstep(0.0, 0.25, h.r - 0.80 * h.g);
    h *= vec3(1.0, 1.0 - 0.50 * brown, 1.0 + 0.60 * brown);
    return m * max(h, 0.0);
}

/**  The colour of one tread: the crystal's two colours follow each other softly along the winding stair, under a film
 * that grows a little thicker with every turn.
 *
 * @param k     How many turns the stair has made there. (in)
 * @param y     How far across the tread, 0..1. (in)
 * @param c     The crystal's colour. (in)
 * @param c2    Its second colour. (in)
 * @param pale  The light one. (in)
 * @param who   The crystal's number. (in)
 * @param more  What else thickens the film. (in)
 *
 * @return
 *   The colour.
 **/
vec3 treadOf(float k, float y, vec3 c, vec3 c2, vec3 pale, float who, float more)
{
    float way = 0.5 + 0.5 * sin(0.80 * k + 0.25 * y + TAU * who), high = 0.5 + 0.5 * sin(1.9 * k + 11.0 * who);
    vec3  col = mix(c, c2, smoothstep(0.30, 0.75, way));
    col = mix(col, pale, 0.60 * smoothstep(0.88, 1.0, high));
    col = mix(col, 0.90 * pow(col, vec3(1.25)), smoothstep(0.24, 0.05, high));
    vec3  film = matFilm(0.95 + 0.075 * k + 0.22 * y + 0.45 * who + more);
    film = max(mix(vec3(luma(film)), film, 1.45), 0.0);       // never the white of a film that is too thin
    // what has no colour of its own shows the oxide's most
    float plain = 1.0 - (max(col.r, max(col.g, col.b)) - min(col.r, min(col.g, col.b))) / max(max(col.r, max(col.g, col.b)), 0.05);
    col = cleanHue(mix(col, film * (0.22 + 1.00 * luma(col)) * 1.4, clamp(0.10 + 0.30 * filmP + 0.45 * smoothstep(0.35, 0.95, plain), 0.0, 0.85)));
    // where the film's hue is the opposite of the crystal's they would put each other out: such a grey gets its colour back, and
    // what is very dark a little light
    float l = luma(col), top = max(col.r, max(col.g, col.b)), full = (top - min(col.r, min(col.g, col.b))) / max(top, 0.02);
    col = max(mix(vec3(l), col, 1.0 + 1.3 * (1.0 - smoothstep(0.20, 0.65, full))), 0.0);
    return col * (1.0 + 0.55 * (1.0 - smoothstep(0.03, 0.20, l)));
}

/**  How far a crystal has grown.
 *
 * @param age  Its age in generations, 0..2. (in)
 *
 * @return
 *   Half its side.
 **/
float grownTo(float age) { return 0.80 * (1.0 - exp(-2.6 * max(age, 0.0))); }

/**  A crystal of one generation.
 *
 * @param g     Its place in the lattice. (in)
 * @param e     0 the present generation, 1 the one before. (in)
 * @param t     The clock. (in)
 * @param age   Its age, 0..2. (out)
 * @param who   Its number. (out)
 * @param born  When it began, in the clock's time. (out)
 * @param dir   Where its first axis points. (out)
 *
 * @return
 *   Its middle.
 **/
vec2 crystalAt(vec2 g, int e, float t, out float age, out float who, out float born, out vec2 dir)
{
    vec2  h = hash22(g + 97.0);
    float rate = 0.88 + 0.24 * h.x, off = 9.0 * h.y, ph = t * rate + off, num = float(int(floor(ph)) - e);
    age = ph - num;
    born = (num - off) / rate;
    who = hash21(g + 6.1 * num);
    float a = 0.80 * (fract(who * 11.0) - 0.5) + (fract(who * 3.0) < 0.5 ? 0.45 : -0.45) * (age - 1.0);
    dir = vec2(cos(a), sin(a));
    return g + 0.5 + 0.07 * (hash22(g + 7.9) - 0.5);
}

/**  The way from a crystal's heart, measured in squares with soft corners.
 *
 * @param o     The place in the crystal's own frame. (in)
 * @param grad  How the way grows there. (out)
 *
 * @return
 *   The way.
 **/
float squareAt(vec2 o, out vec2 grad)
{
    vec2  a = abs(o) + 1e-5, a2 = a * a, a5 = a2 * a2 * a;
    float f = pow(a5.x + a5.y, 0.2), f4 = f * f * f * f;
    grad = a2 * a2 / f4 * sign(o);
    return f;
}

/**  The small crystals that sit on a large one: two at most, on opposite corners.
 *
 * @param o     The place in the large crystal's frame. (in)
 * @param r     Half the large one's side. (in)
 * @param who   Its number. (in)
 * @param size  Half the small one's side. (out)
 *
 * @return
 *   The place from the small one's middle, in the same frame.
 **/
vec2 twinAt(vec2 o, float r, float who, out float size)
{
    vec2 to = fract(who * 41.0) < 0.5 ? vec2(1.0, 1.0) : vec2(1.0, -1.0);
    float s = dot(o, to) > 0.0 ? 1.0 : -1.0, big = s > 0.0 ? 0.30 : fract(who * 17.0) < 0.55 ? 0.19 : 0.0;
    size = r * big * smoothstep(0.22, 0.62, r);
    return o - s * to * r * (s > 0.0 ? 0.80 : 0.86);
}

void main()
{
    float scale = mix(1.52, 1.95, sizeP), t = 0.068 * sceneTime + 0.085 * audioAdvance, turnAll = 0.40 + 0.010 * sceneTime;
    // a bend that keeps angles: giants here, small ones there
    const float KB = 1.6, AB = 0.36;
    vec2  p = rot2(turnAll) * screenP(), s = vec2(KB * p.x + 0.042 * sceneTime + TAU * startSeed.x, KB * p.y);
    float e1 = exp(s.y), ch = 0.5 * (e1 + 1.0 / e1), sh = 0.5 * (e1 - 1.0 / e1);
    vec2  bent = vec2(1.0 + AB * cos(s.x) * ch, -AB * sin(s.x) * sh);
    p = scale * (p + AB / KB * vec2(sin(s.x) * ch, cos(s.x) * sh)) + vec2(0.021, 0.015) * sceneTime;
    float wideAll = length(bent), lean = turnAll - atan(bent.y, bent.x);
    mat2  back = rot2(-lean);                                 // into the picture
    float px = scale * wideAll / resolution.y, age, who, born, bAge = 1.0, bWho = 0.0, bBorn = -1e5, bF = 0.0;
    vec2  base = floor(p), dir, bDir = vec2(1.0, 0.0), bO = vec2(1.0, 0.0), bG = bO, bQ = bO, grad;
    float bR = 0.5, bTwin = 0.0, bSmall = 0.0;
    for (int j = -2; j <= 2; ++j)
        for (int i = -2; i <= 2; ++i)
            for (int e = 0; e < 2; ++e)
            {
                vec2  q = p - crystalAt(base + vec2(i, j), e, t, age, who, born, dir);
                float r = grownTo(age);
                if (born < bBorn || dot(q, q) > 2.6 * r * r) continue;
                vec2  o = vec2(dot(q, dir), dir.x * q.y - dir.y * q.x);
                float f = squareAt(o, grad), small0;
                vec2  o2 = twinAt(o, r, who, small0), grad2;
                float f2 = squareAt(o2, grad2);
                if (f2 < small0) { bAge = age; bF = f2; bG = grad2; bO = o2; bWho = who; bBorn = born; bDir = dir; bR = small0; bTwin = 1.0; }
                else if (f < r) { bAge = age; bF = f; bG = grad; bO = o; bWho = who; bBorn = born; bDir = dir; bR = r; bTwin = 0.0; bQ = o2; bSmall = small0; }
            }
    // the crystals that stand higher throw their shadow
    vec2  toLamp = rot2(lean) * vec2(-0.060, 0.080);
    float dark = 1.0;
    for (int j = -2; j <= 2; ++j)
        for (int i = -2; i <= 2; ++i)
            for (int e = 0; e < 2; ++e)
            {
                vec2  q = p - crystalAt(base + vec2(i, j), e, t, age, who, born, dir), w = q + toLamp;
                float r = grownTo(age);
                if (born <= bBorn + 1e-3 || dot(q, q) > 2.6 * (r + 0.20) * (r + 0.20)) continue;
                float strong = smoothstep(0.0, 0.12, r), small0;
                vec2  ow = vec2(dot(w, dir), dir.x * w.y - dir.y * w.x), oq = vec2(dot(q, dir), dir.x * q.y - dir.y * q.x), o2 = twinAt(ow, r, who, small0);
                float over = min(squareAt(ow, grad) - r, squareAt(o2, grad) - small0 + (small0 > 0.0 ? 0.0 : 9.0)), d = squareAt(oq, grad) - r;
                o2 = twinAt(oq, r, who, small0);
                d = min(d, squareAt(o2, grad) - small0 + (small0 > 0.0 ? 0.0 : 9.0));
                dark = min(dark, 1.0 - 0.66 * strong * smoothstep(0.10, -0.06, over));
                dark *= mix(1.0, 0.60 + 0.40 * smoothstep(0.0, 0.05, d), strong);
            }
    // a twin throws its shadow on the crystal that bears it
    if (bTwin < 0.5 && bSmall > 0.0)
    {
        vec2 light0 = rot2(lean) * vec2(-0.045, 0.060);
        light0 = vec2(dot(light0, bDir), bDir.x * light0.y - bDir.y * light0.x);
        dark *= 1.0 - 0.62 * smoothstep(0.0, 0.10, bSmall) * smoothstep(0.07, -0.04, squareAt(bQ + light0, grad) - bSmall);
        dark *= 0.62 + 0.38 * smoothstep(0.0, 0.04, squareAt(bQ, grad) - bSmall);
    }
    if (bTwin > 0.5) bWho = fract(bWho * 7.7 + 0.31);
    // how it is built inside: round a square stone, as a canyon round a long bar, or as a window of four.  The rim knows nothing of
    // it: rimF and rimG are the crystal's own square, bF, bG and bO what the stairs wind round.  quick is how much faster the
    // angle runs along each axis, mirror what turns a direction in a folded quarter back.
    const float BAR = 0.30;                                   // the bar's half length, half the crystal's side being 1
    float r = bR, build = bTwin > 0.5 ? 0.0 : fract(bWho * 23.0), rimF = bF, room = r, swap = 0.0;
    vec2  rimG = bG, quick = vec2(1.0), mirror = vec2(1.0);
    if (build > 0.68)
    {
        mirror = vec2(bO.x < 0.0 ? -1.0 : 1.0, bO.y < 0.0 ? -1.0 : 1.0);
        room = 0.5 * r;
        bO = abs(bO) - room;
        bF = squareAt(bO, bG);
        swap = mirror.x * mirror.y < 0.0 ? 1.0 : 0.0;
        bWho = fract(bWho + 0.37 * swap);
    }
    else if (build > 0.30)
    {
        // near the bar the squares are drawn out along one axis, at the rim they are square again
        bool  lying = fract(bWho * 47.0) < 0.5;
        vec2  o = lying ? bO : bO.yx;
        float over = abs(o.x) - BAR * r, ease0 = 0.17 * r, into = clamp((over + ease0) / (2.0 * ease0), 0.0, 1.0);          // the turn begins softly
        quick.x = into / (1.0 - BAR);
        o.x = (o.x < 0.0 ? -1.0 : 1.0) * (over > ease0 ? over : ease0 * into * into) / (1.0 - BAR);
        bF = squareAt(o, bG);
        bG.x *= quick.x;
        bO = o;
        if (!lying) { bO = bO.yx; bG = bG.yx; quick = quick.yx; }
    }
    float whole = room < 0.75 * r ? 0.0 : 1.0, rimL = max(length(rimG), 0.3), rim = (r - rimF) / rimL, gl = max(length(bG), 0.3);
    float hand = fract(bWho * 5.0) < 0.5 ? 1.0 : -1.0, rise = fract(bWho * 19.0) < 0.62 ? 1.0 : -1.0;
    // the spiral stairs
    float stair = mix(0.132, 0.185, stairP) * (bTwin > 0.5 ? 0.60 : mix(0.64, 1.0, whole)), winds = hand * atan(bO.y, bO.x) / TAU, x = bF / stair - winds, k = floor(x), y = x - k;
    vec2  round0 = hand * vec2(-bO.y, bO.x) * quick / max(dot(bO, bO), 1e-4) / TAU, dx = bG / stair - round0;
    float steepX = max(length(dx), 1e-3), wide = 1.0 / steepX, at = y * wide;          // the tread's breadth, and how far across it
    vec2  outO = mirror * dx / steepX, outw = vec2(bDir.x * outO.x - bDir.y * outO.y, bDir.y * outO.x + bDir.x * outO.y);
    outw = back * outw;
    vec2  along = vec2(-outw.y, outw.x);
    // colours; the window's quarters take turns
    float turn = fract(0.57 * bBorn + 0.27 * bWho + 0.42 * swap), body = turn < 0.46 ? 1.0 : turn < 0.82 ? 2.0 : 3.0, more = 0.25 * clamp(audioSwell, 0.0, 1.0);
    vec3  c = cleanHue(deeper(palOf(body))), c2 = body == 1.0 ? cleanHue(deeper(palOf(2.0))) : palOf(1.0), pale = palOf(4.0);
    vec3  tread = matGrain(treadOf(k + winds, y, c, c2, pale, bWho, more), 0.5 + 0.3 * bO + bWho, 3.0, 0.08);
    // the risers are gold; in a palette that has gold already they are silver, or the picture were brown
    vec3  warm = palOf(2.0), metal0 = mix(vec3(1.0, 0.72, 0.34), vec3(0.80, 0.87, 0.97), smoothstep(0.17, 0.25, min(warm.r, warm.g) - warm.b));
    // from the stair's foot outward: the riser, its rounded nose, the tread; a pit's riser looks inward, a tower's outward
    float riser = min(0.30 * wide, 0.044), nose = min(0.014, 0.4 * riser), high = 1.05 + 0.6 * clamp(audioBassSlow, 0.0, 1.0);
    float z = rise > 0.0 ? at : wide - at;                    // counted from the lower side of the step
    float fall = 1.0 - smoothstep(riser - nose, riser + nose, z);
    float gloss0 = 0.06 + 0.16 * smoothstep(0.55, 1.0, z / wide);
    vec2  slope = outw * rise * (gloss0 + fall * high) - outw * rise * 0.30 * smoothstep(wide * 0.45, riser, z) * (1.0 - fall);
    // a tread is brushed along the stair on one crystal, across it on the next
    vec3  n = matNormal(slope), nFlat = matNormal(outw * rise * gloss0), nSteep = matNormal(outw * rise * high);
    vec2  brush = fract(bWho * 31.0) < 0.5 ? along : outw;
    vec3  top = 0.54 * matGloss(tread, n, 0.12) + 0.44 * matSatin(tread, brush, nFlat, 2.2 + 0.25 * sin(0.17 * sceneTime + 9.0 * bWho));
    // one engraved line near the outer edge of the tread
    float cut = abs(wide - z - 0.020) - max(0.0030, 0.8 * px);
    top *= 1.0 - 0.45 * smoothstep(px, -px, cut) * smoothstep(8.0 * px, 16.0 * px, wide);
    vec3  front = (matMetal(metal0, mix(nSteep, n, 0.5), 0.34) + 0.10 * metal0) * (0.80 + 0.60 * smoothstep(0.0, riser, z));
    vec3  lit = mix(top, front, smoothstep(px, -px, z - riser));
    // a step higher up shades the tread at its foot; the pit is darker toward its bottom, the tower lighter
    float toward = dot(outw * rise, vec2(-0.6, 0.8)), reach = 0.035 + 0.06 * max(toward, 0.0);
    lit *= mix(1.0 - 0.60 * clamp(0.35 + toward, 0.0, 1.0), 1.0, smoothstep(0.0, reach, wide - z));
    lit *= 0.80 + 0.20 * smoothstep(0.0, 2.5 * px, abs(z - riser));
    // a fine crease at the foot of every riser, or the edge would be stepped
    lit *= 0.35 + 0.65 * smoothstep(0.0, 2.2 * px, min(at, wide - at));
    float deep = smoothstep(0.0, 0.75, bF * r / room);
    lit *= rise > 0.0 ? 0.78 + 0.22 * deep : 1.10 - 0.14 * deep;
    // the window's cross: the four small rims meet, and where their round corners leave a place there is enamel
    vec2  g0 = mirror * bG / gl;
    g0 = back * vec2(bDir.x * g0.x - bDir.y * g0.y, bDir.y * g0.x + bDir.x * g0.y);
    if (whole < 0.5)
    {
        float bar = 0.020 * smoothstep(0.0, 0.30, r), in0 = (room - bF) / gl, bend = clamp((in0 - 0.4 * bar) / max(0.6 * bar, 1e-4), -1.0, 1.0) * smoothstep(-0.8 * bar, 0.0, in0);
        lit *= 0.45 + 0.55 * smoothstep(0.0, 0.030, in0 - bar);
        lit = mix(lit, matMetal(metal0, matNormal(g0 * bend * 1.1 * smoothstep(6.0 * px, 18.0 * px, bar)), 0.30), smoothstep(px, -px, in0 - bar));
        float well = -in0 - 0.8 * bar;                       // how far out in the little star between the four
        lit = mix(lit, polished(deeper(palOf(3.0)), matNormal(g0 * 0.6 * matRound(well, 0.03)), 0.5) * (0.40 + 0.60 * smoothstep(0.0, 0.03, well)), smoothstep(-px, px, well));
    }
    // the outermost rim: a rounded golden bead
    float brim = 0.030 * smoothstep(0.0, 0.30, r), crown = clamp((rim - 0.5 * brim) / max(0.5 * brim, 1e-4), -1.0, 1.0);
    vec2  edge = back * vec2(bDir.x * rimG.x - bDir.y * rimG.y, bDir.y * rimG.x + bDir.x * rimG.y) / rimL;
    float thick = smoothstep(6.0 * px, 18.0 * px, brim);
    lit *= 0.45 + 0.55 * smoothstep(0.0, 0.035, rim - brim);
    lit = mix(lit, matMetal(metal0, matNormal(edge * crown * mix(0.3, 1.3, thick)), mix(0.8, 0.28, thick)), smoothstep(px, -px, rim - brim));
    // the heart: a clear stone in gold, cut in steps like the crystal itself: a table and two rows of facets
    float R = min((whole < 0.5 ? 0.066 : build > 0.30 ? 0.074 : 0.092) * (1.0 - exp(-7.0 * r)), 0.36 * room), wire = 0.26 * R, d = (bF - R) / gl;
    lit *= mix(1.0, 0.30 + 0.70 * smoothstep(0.0, 0.05, d - wire), smoothstep(0.0, 0.04, R));
    vec2  cutTo = mirror * (abs(bG.x) > abs(bG.y) ? vec2(bG.x < 0.0 ? -1.0 : 1.0, 0.0) : vec2(0.0, bG.y < 0.0 ? -1.0 : 1.0));
    cutTo = back * vec2(bDir.x * cutTo.x - bDir.y * cutTo.y, bDir.y * cutTo.x + bDir.x * cutTo.y);
    float a = bF / max(R, 1e-4), soft = clamp(px / max(R, 1e-4), 0.01, 0.3), row1 = smoothstep(0.46 - soft, 0.46 + soft, a), row2 = smoothstep(0.78 - soft, 0.78 + soft, a);
    vec3  stone = palOf(body == 3.0 ? 1.0 : 3.0);
    stone = hueTurn(stone, -0.10 * sin(hueP));
    stone = hueTurn(pow(stone / max(max(stone.r, max(stone.g, stone.b)), 0.05), vec3(1.9)), 0.10 * sin(hueP));
    // the light that enters on the lamp's side comes out on the other one
    vec3  gem = polished(stone, matNormal(-cutTo * (0.42 * row1 + 0.62 * row2)), 1.0) * mix(0.80 + 0.36 * dot(cutTo, vec2(0.6, -0.8)), 1.0, row1);
    gem += 0.22 * (0.3 + stone) * (smoothstep(0.05 + soft, 0.02, abs(a - 0.46)) + smoothstep(0.05 + soft, 0.02, abs(a - 0.78)));
    vec3  hoop = matMetal(metal0, matNormal(-g0 * clamp((d - 0.5 * wire) / max(0.5 * wire, 1e-4), -1.0, 1.0) * 1.2 * smoothstep(5.0 * px, 16.0 * px, wire)), 0.3);
    lit = mix(lit, mix(hoop, gem, smoothstep(px, -px, d)), smoothstep(px, -px, d - wire) * smoothstep(0.002, 0.010, R));
    lit *= dark * smoothstep(0.0, min(1.8 * px, 0.3 * r), rim);
    matFinish(richer(1.48 * lit));
}
