//@doc
 *
 * @brief Thick lacquered spirals wind out of many middles and press against each other until each has taken the shape its
 * neighbours leave it; a thin gold wire holds them apart as in cloisonne.  Gadroons, reeds and inlaid lozenges run along the
 * broad coils.  They
 * stream through a great lens: a small coil comes in at one side, swells to a giant, winding more and more of itself on,
 * and is squeezed small again at the other side.
 *
 * Why it works: the places are the cells of a power diagram, whose straight seams move as those of pressed balloons do.
 * No cell may press so hard that a neighbour's middle falls out of its own cell, so every spiral stays whole.  Inside a
 * cell a place is measured by how far it is on its way from the middle to the wall; the spiral is wound on that measure,
 * so its first turns are round and its last ones follow the wall, round at the corners too.
 * How many turns there are goes with the cell's size, continuously: a coil always keeps its thickness, and a swelling cell
 * winds more of it on.  What runs along a coil is counted by the square of the turn, for so the length of a winding grows;
 * a gadroon is as broad on the last turn as on the first.  The lens is a bend that keeps angles, so nothing is squashed in
 * it.  The cell that presses harder bulges higher and shades its neighbours.
 *
 * The music: the beat's energy winds the spirals (integrated); the swell makes the cells unequal; the slow bass makes
 * the coils rounder.
 *
 * Knobs: sizeP how many spirals, coilP how thick the coils, ropeP how many of them have a gadrooned coil, schemeP the
 * palette.
//@params sizeP coilP ropeP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const float TAU = 6.2831853;                                  ///< A full turn.

/**  Lays a place in shade, but not in blackness: the light that is left comes from the colour itself.
 *
 * @param lit   The lit colour. (in)
 * @param col   The lacquer's colour. (in)
 * @param k     1 in the open, 0 in the deepest shade. (in)
 * @param rest  How much light is left there. (in)
 *
 * @return
 *   The shaded colour.
 **/
vec3 sink(vec3 lit, vec3 col, float k, float rest)
{
    return lit * mix(rest * (0.25 + 0.75 * col / max(max(col.r, col.g), max(col.b, 1e-3))), vec3(1.0), k);
}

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
    return max(mix(vec3(l), c, 1.12), 0.0) * (0.56 + 0.52 * smoothstep(0.05, 0.95, m));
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

/**  How broad a coil is drawn where the wall cuts it.
 *
 * @param w  What the wall leaves of it, 1 a whole coil. (in)
 *
 * @return
 *   The breadth: all of it where much is left, nothing where little is.
 **/
float coilLeft(float w) { return w * smoothstep(0.20, 0.80, w); }

/**  One spiral: where it lies and how strongly it presses.
 *
 * @param g    Its place in the lattice. (in)
 * @param t    The clock. (in)
 * @param w    How strongly it presses. (out)
 *
 * @return
 *   Its middle.
 **/
vec2 spiralAt(vec2 g, float t, out float w)
{
    vec2  h = hash22(g + 41.0);
    float wave = sin(0.23 * t + 1.9 * g.x + 2.7 * g.y + 3.0 * h.x) + 0.35 * sin(t * (0.31 + 0.2 * h.y) + TAU * h.x);
    w = 0.092 * (0.80 + 0.20 * clamp(audioSwell, 0.0, 1.0)) * wave;
    return g + 0.5 + 0.205 * vec2(cos(t * (0.36 + 0.3 * h.y) + TAU * h.x), sin(t * (0.31 + 0.3 * h.x) + TAU * h.y));
}

void main()
{
    float scale = mix(1.75, 2.35, sizeP), t = 0.50 * sceneTime + 0.90 * audioAdvance, turnAll = -0.25 + 0.016 * sceneTime;
    // the lens: a bend that keeps angles
    const float KB = 1.6, AB = 0.40;
    vec2  p = rot2(turnAll) * screenP(), s = vec2(KB * p.x + 0.050 * sceneTime + TAU * startSeed.z, KB * p.y);
    float e1 = exp(s.y), ch = 0.5 * (e1 + 1.0 / e1), sh = 0.5 * (e1 - 1.0 / e1);
    vec2  bent = vec2(1.0 + AB * cos(s.x) * ch, -AB * sin(s.x) * sh);
    p = scale * (p + AB / KB * vec2(sin(s.x) * ch, cos(s.x) * sh)) + vec2(0.052, -0.030) * sceneTime + 20.0 * startSeed.xy;
    float lean = turnAll - atan(bent.y, bent.x), px = scale * length(bent) / resolution.y, w, best = 1e3, bw = 0.0;
    mat2  back = rot2(-lean);                                 // into the picture
    vec2  toLamp = rot2(lean) * vec2(-0.6, 0.8);
    vec2  base = floor(p), c, bc = vec2(0.0), bg = base;
    for (int j = -2; j <= 2; ++j)
        for (int i = -2; i <= 2; ++i)
        {
            c = spiralAt(base + vec2(i, j), t, w);
            float d = dot(p - c, p - c) - w;
            if (d < best) { best = d; bc = c; bw = w; bg = base + vec2(i, j); }
        }
    // the way to the wall, 0 in the middle and 1 at the wall: round inside, the cell's own shape with round corners outside; the
    // neighbours are counted from the spiral's own place, not from the pixel's, or the measure would crack at the lattice's lines
    const float WIRE = 0.0085;                                // half the wire's breadth
    vec2  q = p - bc, soft = vec2(0.0), hard = vec2(0.0);
    float s4 = 0.0, s16 = 0.0, room = 0.0, dark = 1.0;
    for (int j = -2; j <= 2; ++j)
        for (int i = -2; i <= 2; ++i)
        {
            if (i == 0 && j == 0) continue;
            c = spiralAt(bg + vec2(i, j), t, w);
            vec2  to = c - bc;
            float l = length(to);
            to /= l;
            float wall = max((l * l - w + bw) / (2.0 * l) - WIRE, 0.05), g = max(dot(q, to) / wall, 0.0), g3 = g * g * g, g15 = g3 * g3 * g3 * g3 * g3;
            s4 += g3 * g;
            s16 += g15 * g;
            soft += g3 * to / wall;
            hard += g15 * to / wall;
            float inv = 1.0 / wall, inv4 = inv * inv * inv * inv;
            room += inv4;
            // a neighbour that presses harder bulges higher and shades this one
            dark *= 1.0 - 0.50 * smoothstep(0.02, 0.26, w - bw) * smoothstep(0.16 + 0.10 * dot(to, toLamp), 0.0, wall - dot(q, to));
        }
    float a4 = pow(max(s4, 1e-12), 0.25), a16 = pow(max(s16, 1e-30), 0.0625), mixIn = smoothstep(0.25, 0.95, a16), rho = mix(0.86 * a4, a16, mixIn);
    vec2  dRho = mix(0.86 * soft / max(a4 * a4 * a4, 1e-6), hard / max(pow(a16, 15.0), 1e-25), mixIn);
    float swell = max(length(dRho), 0.2), inside = (1.0 - rho) / swell;                  // how far inside the spiral's own wall
    vec2  outw = dRho / swell;
    float reach = pow(max(room, 1e-6), -0.25) * 1.45, who = hash21(bg + 3.0);            // the cell's own size, its number
    // the spiral
    float thick = mix(0.120, 0.165, coilP), pick = fract(who * 7.3), arms = pick < 0.62 ? 2.0 : pick < 0.82 ? 3.0 : 4.0, hand = fract(who * 3.1) < 0.5 ? 1.0 : -1.0;
    float r = max(length(q), 1e-4), an = atan(q.y, q.x), turns = reach / thick, gone = (0.15 + 0.09 * fract(who * 13.7)) * t;
    float u = turns * rho - hand * arms * an / TAU - gone;
    vec2  dU = turns * dRho - hand * arms / TAU * vec2(-q.y, q.x) / (r * r);
    float steep = max(length(dU), 1e-3), k = floor(u), v = u - k;
    // where a coil runs out against the wall it does not thin to an endless sliver: its inner edge swings out to the
    // wall, and the coil inside of it takes its place
    // (all of it counted in coils, along the way from the middle; on the wall the measure is 1)
    float eIn, eOut, toWall = max(turns * (1.0 - rho), 0.0), left = coilLeft(v + toWall);
    if (toWall < left)
    {
        float after = toWall - 1.0 + v;                       // what the next coil would have there
        eIn = (left - toWall) / steep;
        eOut = (after < 1.0 ? toWall - coilLeft(max(after, 0.0)) : 1.0 - v) / steep;
    }
    else
    {
        k -= 1.0;
        v += 1.0;
        eIn = v / steep;
        eOut = (toWall - left) / steep;
    }
    float edge = min(eIn, eOut), broad = max(eIn + eOut, 1e-4), across = clamp((eIn - eOut) / broad, -1.0, 1.0);             // -1 its inner edge, 1 its outer one
    vec2  out0 = dU / steep, side = hand * vec2(-out0.y, out0.x);
    float arm = mod(k + 1200.0, arms), kind = fract(who * 5.7);
    // how far along the coil: the square of the turn it is in grows as the length of a winding does, so every ornament keeps its
    // size from the first turn to the last; it belongs to the coil and turns with it
    float turn = max(k + 0.5 + hand * arms * an / TAU + gone, 0.0), way = 6.2 / arms * turn * turn;
    vec2  toward = 12.4 * turn / (TAU * r * r) * hand * vec2(-q.y, q.x);                   // where that count grows, and how fast
    // what a coil shows of its ornament goes with its breadth in the picture
    float tall = broad / (px * resolution.y), shown = smoothstep(0.040, 0.075, tall) * smoothstep(12.0, 26.0, broad / px);
    // the colours: every spiral has its pair - both main colours, or one of them beside dark lacquer; ivory only where it is ribbed
    vec3  c1 = deeper(palOf(1.0)), c2 = deeper(palOf(2.0)), hot = palOf(3.0), c3 = deeper(hot);
    vec3  one = kind < 0.46 ? c1 : kind < 0.90 ? c2 : c3, night = mix(palOf(0.0), 0.80 * one, 0.72), ivory = mix(c3, palOf(4.0), 0.28);
    vec3  two = kind < 0.32 ? c2 : kind < 0.46 ? night : kind < 0.72 ? c1 : kind < 0.80 ? night : kind < 0.90 ? c3 : c1;
    float dress = fract(who * 23.0);
    bool  rope = arm > 0.5 && arm < 1.5 && dress < 0.40 + 0.45 * ropeP, inlay = !rope && (arm < 0.5 ? fract(who * 37.0) < 0.62 : arm > 1.5 && arm < 2.5);
    vec3  col = arm < 0.5 ? one : arm < 1.5 ? (rope && fract(who * 51.0) < 0.26 ? ivory : two) : arm < 2.5 ? (arms < 3.5 ? night : one) : two;
    col = matGrain(col, 0.5 + 0.3 * q + who, 3.0, 0.05);
    float fat = 0.85 + 0.45 * clamp(audioBassSlow, 0.0, 1.0), bow = min(0.5 * broad, 0.62 * thick);
    bool  reed = !rope && !inlay && fract(who * 61.0 + 0.37 * arm) < 0.62;
    vec2  slope = -outw * 0.75 * matRound(inside, 0.15) + out0 * (matRound(eIn, bow) - matRound(eOut, bow)) * fat * (reed ? 1.0 - 0.55 * shown : 1.0);
    vec3  lit;
    if (rope)
    {
        // gadroons: they run aslant over the coil, all of one breadth, each round in itself
        float s = fract(way - 0.45 * across) - 0.5, seen = smoothstep(0.05, 0.12, r) * smoothstep(7.0 * px, 16.0 * px, 0.5 * thick);
        vec2  run = toward - out0 * 0.90 / broad;
        run = normalize(run + 1e-5);
        vec3  n = matNormal(back * (slope - run * 1.25 * seen * 2.0 * s * (0.55 + 1.8 * s * s)));
        lit = 0.70 * polished(col, n, 0.26) + 0.50 * matSatin(col, back * vec2(-run.y, run.x), n, 2.2);
        lit = sink(lit, col, mix(1.0, smoothstep(0.5, 0.36, abs(s)), seen), 0.60);
    }
    else
    {
        // lacquer; a broad coil has a step in its profile, or is a bundle of three reeds, the middle one in the partner's colour, or
        // an inlaid band lies between two rails: lozenges on dark
        float x = abs(across), sg = across < 0.0 ? -1.0 : 1.0, fine = 2.0 * px / broad, rail = inlay ? 0.46 : 0.62, valley = 0.0;
        if (!reed) slope += out0 * sg * shown * (inlay ? 0.9 : 0.8) * (smoothstep(rail - 0.10, rail - 0.05, x) - smoothstep(rail + 0.01, rail + 0.06, x)) * (inlay ? 1.0 : -1.0);
        if (reed)
        {
            float s = fract(1.5 * across + 0.5) - 0.5;
            slope -= out0 * shown * 2.6 * s * (0.55 + 1.8 * s * s);
            col = mix(col, arm < 0.5 ? two : one, shown * smoothstep(0.333 + fine, 0.333 - fine, x));
            valley = smoothstep(0.38, 0.49, abs(s));
        }
        else if (inlay)
        {
            float s = fract(0.5 * way) - 0.5;
            vec2  toRim = toward * 0.5 * (s < 0.0 ? -1.0 : 1.0) / 0.40 + out0 * sg * 2.0 / (0.36 * broad);
            float full = max(length(toRim), 1e-3), d = (abs(s) / 0.40 + x / 0.36 - 1.0) / full;                    // the lozenge's edge
            vec3  bed = mix(col, night * 0.8, shown * smoothstep(rail - 0.03 + fine, rail - 0.03 - fine, x)), pad = hot;
            float on = shown * smoothstep(px, -px, d) * smoothstep(0.05, 0.14, r) * smoothstep(0.9, 1.7, turn);
            col = mix(bed, pad, on);
            slope -= toRim / full * on * 0.85 * matRound(-d, 0.075 * broad);
        }
        vec3  n = matNormal(back * slope);
        lit = 0.66 * polished(col, n, 0.36) + 0.52 * matSatin(col, back * side, n, 2.2);
        if (!reed) valley = smoothstep(0.045 + fine, 0.015, abs(x - rail + (inlay ? 0.09 : -0.07)));
        lit = sink(lit, col, 1.0 - shown * valley, 0.55);
    }
    lit = sink(lit, col, smoothstep(0.0, 0.12 * thick, edge), 0.46);
    // where the coils come up there is a small dish of the accent's enamel in a ring of the wire's metal
    const vec3 GOLD = vec3(0.90, 0.66, 0.36);
    float hub = 0.50 * thick, dh = r - hub;
    vec2  o0 = back * q / r;
    lit = sink(lit, col, smoothstep(0.0, 0.05, dh), 0.40);
    float part = r / hub, pr = px / hub;
    vec3  dish = polished(kind < 0.90 ? mix(c3, hot, 0.5) : c1, matNormal(o0 * 1.1 * part), 0.30) * (0.45 + 0.55 * smoothstep(0.70, 0.40, part));
    vec3  ring = matMetal(GOLD, matNormal(-o0 * 1.2 * clamp((part - 0.85) / 0.15, -1.0, 1.0)), 0.42);
    lit = mix(lit, mix(dish, ring, smoothstep(0.70 - pr, 0.70 + pr, part)), smoothstep(px, -px, dh));
    // the wire that holds them, as in cloisonne: where two spirals press flat against each other they share one, where three meet
    // each has its own, and deep enamel fills the little place between
    lit = sink(sink(lit, col, dark, 0.45), col, smoothstep(0.0, 0.026, inside), 0.50);
    float away = -inside;
    vec3  tube = matNormal(back * outw * 0.8 * smoothstep(2.0, 5.0, WIRE / px) * (away < WIRE ? matRound(away, WIRE) : -matRound(2.0 * WIRE - away, WIRE)));
    vec3  wire = matMetal(GOLD, tube, 0.42);
    vec3  ground = polished(mix(palOf(0.0), c2, 0.40), matNormal(back * outw * 0.5 * matRound(away - 2.0 * WIRE, 0.030)), 0.35);
    ground *= 0.45 + 0.55 * smoothstep(0.0, 0.020, away - 2.0 * WIRE);
    lit = mix(lit, mix(ground, wire, smoothstep(px, -px, away - 2.0 * WIRE)), smoothstep(px, -px, inside));
    matFinish(richer(1.50 * lit));
}
