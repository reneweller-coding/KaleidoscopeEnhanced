//@doc
 *
 * @brief Nests of thick half globes, one inside the other, tumble about slanting axes round a glowing core: a closed dome
 * turns into a crescent, the crescent into a bowl, and in the bowl the next dome turns already.  The domes are melons,
 * turbans of two colours, coffered vaults and pierced lanterns, whose windows throw their light into the bowls; between
 * the great nests one looks down on a second layer of them that lies in their shadow.
 *
 * Why it works: a half globe keeps its room when it turns about its middle, so any number of them can lie nested and
 * tumble each its own way, and the nests can be packed like balls: large ones in a square lattice, middle ones exactly
 * in the gaps.  Every pixel's look downward is cut exactly with both faces and the cut edge of every shell, and so is the
 * way from there to the lamp: that is where the round shadows in the bowls come from, and the bright windows in them.
 * Coffers and windows sit in a net that keeps angles on the globe, so they are squares everywhere and only grow smaller
 * toward the crown.  The plane is bent by a map that keeps angles as well: circles stay circles at many sizes.
 *
 * The music: the beats' energy carries the tumbling on (integrated); the swell deepens the flutes of the domes and brings up
 * the light of the cores; the slow bass widens the coffers.
 *
 * Knobs: sizeP how large; waveP how the tumbling runs over the plane; fluteP how many flutes; schemeP the palette.
//@params sizeP waveP fluteP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const vec3  LAMP = vec3(-0.4243, 0.5657, 0.7071);              ///< The way to the lamp.
const float THICK = 0.085;                                     ///< A shell's thickness, in its own radius.
const float PI2 = 6.2831853;                                   ///< A whole turn.
float gClock;                                                  ///< The tumbling's clock.

/**  The product of two complex numbers.
 *
 * @param a  One. (in)
 * @param b  The other. (in)
 *
 * @return
 *   The product.
 **/
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }

/**  The map that swells the plane here and there, and its derivative.
 *
 * @param z    The place on the screen. (in)
 * @param t    The clock. (in)
 * @param der  The derivative, a complex number. (out)
 *
 * @return
 *   The place among the nests.
 **/
vec2 swellMap(vec2 z, float t, out vec2 der)
{
    float s = mix(2.7, 3.7, sizeP);
    vec2  w = s * z, d = vec2(s, 0.0);
    for (int i = 0; i < 2; ++i)
    {
        float b = i == 0 ? 1.45 : 1.80, an = i == 0 ? 0.5 : 2.0;
        vec2  k = b * vec2(cos(an), sin(an)), u = cmul(k, z) + vec2((i == 0 ? 0.13 : -0.10) * t + 2.0 * float(i), 0.0);
        float e = exp(u.y), ch = 0.5 * (e + 1.0 / e), sh = 0.5 * (e - 1.0 / e);
        w += 0.155 * s / b * vec2(sin(u.x) * ch, cos(u.x) * sh);
        d += 0.155 * s / b * cmul(k, vec2(cos(u.x) * ch, -sin(u.x) * sh));
    }
    der = d;
    return w;
}

/**  A colour strong enough for a large shell: dark ones raised, pale ones given their own hue back.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The colour.
 **/
vec3 strong(vec3 c)
{
    float top = max(c.r, max(c.g, c.b)), l = luma(c), k = smoothstep(0.56, 0.28, (top - min(c.r, min(c.g, c.b))) / max(top, 1e-3)) * smoothstep(0.45, 0.75, l);
    c *= max(1.0, 0.60 / max(top, 1e-3));
    return max(mix(vec3(l), c, 1.0 + 2.2 * k), 0.0) * mix(1.0, 0.72, k);
}

/**  Gold that stays gold whatever the room's colour is: only the room's brightness is taken.
 *
 * @param n      The normal. (in)
 * @param rough  0 polished, 1 brushed. (in)
 *
 * @return
 *   The lit colour, amber in the shade.
 **/
vec3 ore(vec3 n, float rough)
{
    float dif = max(dot(n, LAMP), 0.0), m = 0.66 * luma(matMetal(vec3(1.0), n, rough)) + 0.06 + 0.44 * dif * dif;
    return mix(vec3(0.90, 0.50, 0.17), vec3(1.0, 0.79, 0.40), smoothstep(0.05, 0.45, m)) * m;
}

/**  Lacquer in a clean room: a bright sky, one tall window and a low one, nothing of the photo, for that lay on the
 * shells in clouds.
 *
 * @param base  The colour. (in)
 * @param n     The normal. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 lacquer(vec3 base, vec3 n)
{
    vec3  r = reflect(vec3(0.0, 0.0, -1.0), n);
    vec2  q = rot2(0.42) * r.xy;
    float dif = max(dot(n, LAMP), 0.0), rim = pow(1.0 - clamp(n.z, 0.0, 1.0), 3.0);
    float tall = smoothstep(0.17, 0.11, abs(q.x + 0.42)) * smoothstep(0.62, 0.52, abs(q.y - 0.22)), low = smoothstep(0.09, 0.04, abs(q.x - 0.66)) * smoothstep(0.50, 0.40, abs(q.y + 0.1));
    return base * (0.30 + 1.10 * dif) + (0.24 * tall + 0.12 * low) * vec3(1.0, 0.97, 0.92) + base * 0.55 * rim * (0.5 + 0.5 * dot(r.xy, vec2(-0.5, 0.86)));
}

/**  The net on a globe that keeps angles: how far round, and how far from the rim toward the crown.
 *
 * @param P     The place, from the middle. (in)
 * @param c     The way to the crown. (in)
 * @param side  A direction in the cut. (in)
 *
 * @return
 *   Both in whole turns; the second grows without an end toward the crown.
 **/
vec2 netOf(vec3 P, vec3 c, vec3 side)
{
    vec3  u = normalize(P);
    float up = clamp(dot(u, c), 0.0, 0.9998);
    return vec2(atan(dot(u, cross(c, side)), dot(u, side)), 0.5 * log((1.0 + up) / (1.0 - up))) / PI2;
}

/**  Which make a shell is of.
 *
 * @param who  The nest's number. (in)
 * @param k    Which shell. (in)
 *
 * @return
 *   0 a melon, 1 a turban, 2 a coffered vault, 3 a pierced lantern.
 **/
int makeOf(float who, int k) { return int(4.0 * fract(who * 7.31 + 0.77 * float(k))); }

/**  The windows of a pierced shell.
 *
 * @param net  The place in the shell's net. (in)
 *
 * @return
 *   How far inside a window, in windows' breadths, negative outside.
 **/
float windowAt(vec2 net)
{
    const float M = 8.0;
    float x = abs(fract(net.x * M) - 0.5), y = (net.y - 0.030) * M - 0.10, t = clamp(y / 1.35, 0.0, 1.0), over = max(t - 0.45, 0.0) / 0.55;
    return min(min(0.34 * (1.0 - pow(over, 1.7)) - x, y), 1.35 - y);
}

/**  How a shell stands.
 *
 * @param who   The nest's number. (in)
 * @param lag   The nest's delay, an angle. (in)
 * @param k     Which shell, 0 the outermost. (in)
 * @param side  A direction in the shell's cut. (out)
 *
 * @return
 *   The way from its middle to its crown.
 **/
vec3 crownOf(float who, float lag, int k, out vec3 side)
{
    float f = float(k), way = k == 1 ? -1.0 : 1.0;
    float u = way * (1.0 + 0.23 * f) * gClock + lag + 2.1 * f;
    u += 0.40 * sin(u);                                        // it lies open longer than it lies closed
    float az = 6.2831853 * who + 1.9 * f + 0.10 * gClock * way;
    vec2  e = vec2(cos(az), sin(az));
    side = vec3(-e.y, e.x, 0.0);
    return vec3(sin(u) * e, cos(u));
}

/**  How much light a shell lets through on the way from a place to the lamp.
 *
 * @param P      The place, seen from the shell's middle. (in)
 * @param R      The shell's outer radius. (in)
 * @param crown  The way to its crown. (in)
 * @param side   A direction in its cut. (in)
 * @param open1  Whether it is a pierced one. (in)
 *
 * @return
 *   1 all, 0 nothing.
 **/
float past(vec3 P, float R, vec3 crown, vec3 side, bool open1)
{
    float b = dot(P, LAMP), c = dot(P, P) - R * R, h = b * b - c;
    if (h <= 0.0) return 1.0;
    float s = sqrt(h), deep2 = -b + s, near1 = -b - s;
    if (deep2 < 0.0) return 1.0;
    float w = 0.10 * R, dark = smoothstep(-w, w, dot(P + LAMP * deep2, crown));
    if (open1) dark *= smoothstep(0.07, -0.05, windowAt(netOf(P + LAMP * deep2, crown, side)));
    if (near1 > 0.0) dark = max(dark, smoothstep(-w, w, dot(P + LAMP * near1, crown)));
    return 1.0 - dark * smoothstep(0.0, 0.10 * R * R, h);
}

/**  Whether a pixel sees a shell above everything seen so far.
 *
 * @param q      The place from the shell's middle, in the picture. (in)
 * @param rr     Its distance from there, squared. (in)
 * @param k      Which shell, 0 the outermost. (in)
 * @param c      The way to its crown. (in)
 * @param side   A direction in its cut. (in)
 * @param open1  Whether it is a pierced one. (in)
 * @param best   How high the highest place lies. (in/out)
 * @param part   What is seen there: 1 the crown side, 2 the cut, 3 the inside. (in/out)
 * @param which  Which shell it is. (in/out)
 * @param R      The radius there. (in/out)
 * @param bestC  The way to that shell's crown. (in/out)
 * @param bestS  The direction in that shell's cut. (in/out)
 *
 * The last six are changed when this shell lies higher.  (Kept as plain values: an array written here and read
 * at a running index cost 4 ms a frame.)
 **/
void shellSeen(vec2 q, float rr, int k, vec3 c, vec3 side, bool open1, inout float best, inout int part, inout int which, inout float R, inout vec3 bestC, inout vec3 bestS)
{
    float Ro = 1.0 - 0.215 * float(k), Ri = Ro - THICK;
    if (rr > Ro * Ro) return;
    float zo = sqrt(Ro * Ro - rr), z = -1e3;
    int   what = 0;
    bool  crown = dot(vec3(q, zo), c) >= 0.0;
    if (crown && !(open1 && windowAt(netOf(vec3(q, zo), c, side)) > 0.0)) { z = zo; what = 1; }
    else if (crown)
    {
        // through a window the look falls on the far side of the same shell, or out of its cut
        if (rr < Ri * Ri && dot(vec3(q, -sqrt(Ri * Ri - rr)), c) >= 0.0) { z = -sqrt(Ri * Ri - rr); what = 3; }
    }
    else if (c.z < -1e-4)
    {
        float zc = -dot(q, c.xy) / c.z, e = rr + zc * zc;
        if (e < Ri * Ri) { z = -sqrt(Ri * Ri - rr); what = 3; }
        else if (e < Ro * Ro) { z = zc; what = 2; }
    }
    if (what == 3 && open1 && windowAt(netOf(vec3(q, z), c, side)) > 0.0) what = 0;
    if (what > 0 && z > best) { best = z; part = what; which = k; R = what == 3 ? Ri : Ro; bestC = c; bestS = side; }
}

/**  How much light one shell of the nest leaves to the place that is seen.
 *
 * @param P      The place, seen from the nest's middle. (in)
 * @param R      The radius there. (in)
 * @param part   What is seen there. (in)
 * @param which  Which shell it is. (in)
 * @param k      The shell that may stand in the light. (in)
 * @param c      The way to its crown. (in)
 * @param side   A direction in its cut. (in)
 * @param open1  Whether it is a pierced one. (in)
 *
 * @return
 *   1 all, 0 nothing.
 **/
float leftBy(vec3 P, float R, int part, int which, int k, vec3 c, vec3 side, bool open1)
{
    if (part == 3) return past(k == which ? P * 0.995 : P, k == which ? R : 1.0 - 0.215 * float(k), c, side, open1);
    return part == 4 || k < which ? past(P, 1.0 - 0.215 * float(k), c, side, open1) : 1.0;
}

/**  A sunk square with a rounded border, for the coffers.
 *
 * @param f   The place from its middle, in its own breadth. (in)
 * @param hb  Half its breadth. (in)
 * @param g   The way out of it. (out)
 *
 * @return
 *   The distance from its border, positive inside.
 **/
float cofferAt(vec2 f, float hb, out vec2 g)
{
    vec2  m = abs(f) - hb + 0.10, o = max(m, 0.0);
    g = (m.x > 0.0 && m.y > 0.0 ? o / max(length(o), 1e-4) : m.x > m.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0)) * sign(f);
    return 0.10 - length(o) - min(max(m.x, m.y), 0.0);
}

/**  The nest a place belongs to.
 *
 * @param p     The place. (in)
 * @param mid   Its middle. (out)
 * @param size  Its radius: large or middle. (out)
 *
 * @return
 *   Its number.
 **/
float nestAt(vec2 p, out vec2 mid, out float size)
{
    mid = 2.0 * floor(0.5 * p + 0.5);
    size = 0.985;
    vec2 c = 2.0 * floor(0.5 * p) + 1.0;
    if (dot(p - c, p - c) < 0.1722) { mid = c; size = 0.402; }
    return hash21(floor(mid * 4.0 + 0.5) + 5.0);
}

/**  The nest's delay: the tumbling runs over the plane as a wave.
 *
 * @param mid  The nest's middle. (in)
 * @param who  Its number. (in)
 *
 * @return
 *   An angle.
 **/
float lagOf(vec2 mid, float who)
{
    float w = 6.2831853 * waveP;
    return 0.62 * dot(mid, vec2(cos(w), sin(w))) + 0.7 * sin(0.6 * mid.x - 0.8 * mid.y) + 0.8 * who;
}

void main()
{
    gClock = 0.25 * sceneTime + 0.27 * audioAdvance + 6.28 * startSeed.x;
    float slant = 0.32 + 0.010 * sceneTime + 6.28 * startSeed.y;
    vec2  z = rot2(slant) * screenP(), der, w0 = swellMap(z, sceneTime, der) + 20.0 * startSeed.yz + vec2(0.055, -0.041) * sceneTime;
    float mag = length(der), step1 = mag / resolution.y;
    vec2  dn = der / mag;
    mat2  toPlane = mat2(dn.x, dn.y, -dn.y, dn.x) * rot2(slant), under = rot2(0.70);
    vec3  c1 = strong(palOf(1.0)), c2 = strong(palOf(2.0)), c3 = strong(palOf(3.0)), c4 = palOf(4.0), night = mix(palOf(0.0), palOf(1.0), 0.42);
    vec3  sum = vec3(0.0), n0 = vec3(0.0), n1 = n0, n2 = n0, s0 = n0, s1 = n0, s2 = n0, seen = n0, had = vec3(1e6);
    int   seenPart = -1, seenWhich = -1;
    for (int turnAt = 0; turnAt < 4; ++turnAt)
    {
        int   i = turnAt == 1 ? 2 : turnAt == 2 ? 1 : turnAt;  // the two that lie farthest apart first
        vec2  jit = vec2(i == 0 || i == 3 ? 0.25 : -0.25, i < 2 ? 0.125 : -0.375) + vec2(0.0, i == 1 || i == 3 ? 0.25 : 0.0);
        vec2  w = w0 + toPlane * jit * step1;
        float shade = 1.0;                                     // what the upper nests leave to the lower ones
        vec3  col = 0.75 * night;
        int   part = 0, which = -1;                            // 1 the crown side, 2 the cut, 3 the inside, 4 the core
        for (int lay = 0; lay < 2; ++lay)
        {
            // the lower layer lies aslant under the upper one, smaller, and passes by more slowly
            vec2  p = lay == 0 ? w : under * (1.32 * (w - vec2(0.030, -0.022) * sceneTime)) + 0.7, mid;
            float px = lay == 0 ? step1 : 1.32 * step1, size, who = nestAt(p, mid, size), lag = lagOf(mid, who);
            // from here on in the picture's own directions, the nest's radius 1
            vec2  q = transpose(toPlane) * (lay == 0 ? p - mid : transpose(under) * (p - mid)) / size;
            float rr = dot(q, q), pw = 1.5 * px / size, best = -1e3, R = 1.0;
            int   shells = size > 0.9 && lay == 0 ? 3 : 2;
            bvec3 open1 = bvec3(makeOf(who, 0) == 3, makeOf(who, 1) == 3, makeOf(who, 2) == 3);
            vec3  bestC = vec3(0.0, 0.0, 1.0), bestS = vec3(1.0, 0.0, 0.0), key = vec3(mid, size + 10.0 * float(lay));
            if (key != had)
            {
                n0 = crownOf(who, lag, 0, s0);
                n1 = crownOf(who, lag, 1, s1);
                if (shells > 2) n2 = crownOf(who, lag, 2, s2);
            }
            had = key;
            part = 0;
            if (rr < 1.0)
            {
                shellSeen(q, rr, 0, n0, s0, open1.x, best, part, which, R, bestC, bestS);
                shellSeen(q, rr, 1, n1, s1, open1.y, best, part, which, R, bestC, bestS);
                if (shells > 2) shellSeen(q, rr, 2, n2, s2, open1.z, best, part, which, R, bestC, bestS);
            }
            float core = shells == 3 ? 0.40 : 0.54;
            if (rr < core * core && sqrt(core * core - rr) > best) { best = sqrt(core * core - rr); part = 4; R = core; }
            if (part == 0)
            {
                // between the nests, and through a shell that stands on edge, one looks down: their shadow lies there
                if (lay == 0)
                {
                    float e = 1e3;
                    vec2  off = toPlane * vec2(-0.24, 0.32);
                    for (int k = 0; k < 4; ++k)
                    {
                        vec2 g = 2.0 * floor(0.5 * (p + off)) + 2.0 * vec2(float(k % 2), float(k / 2));
                        e = min(e, length(p + off - g) - 0.985);
                    }
                    e = min(e, length(p + off - 2.0 * floor(0.5 * (p + off)) - 1.0) - 0.402);
                    shade = 0.42 + 0.48 * smoothstep(-0.10, 0.16, e);
                }
                continue;
            }
            vec3  P = vec3(q, best), n;
            float light = leftBy(P, R, part, which, 0, n0, s0, open1.x) * leftBy(P, R, part, which, 1, n1, s1, open1.y);
            if (shells > 2) light *= leftBy(P, R, part, which, 2, n2, s2, open1.z);
            float deep = mix(0.58, 1.0, smoothstep(-1.0, 0.25, best)), odd = mod(floor(0.5 * mid.x + 0.25) + floor(0.5 * mid.y + 0.25), 2.0), swell = clamp(audioSwell, 0.0, 1.0);
            // the core shines: warm, or in the accent's colour
            vec3  lamp = fract(who * 9.0) < 0.35 ? mix(c3, vec3(1.0, 0.72, 0.30), 0.30) : vec3(1.0, 0.74, 0.34);
            if (part == 4)
            {
                n = P / R;
                // twisted gores that turn, brighter in the grooves, where one sees deeper into it
                float spin = 0.35 * gClock + PI2 * who;
                vec3  ax = normalize(vec3(0.45 * cos(spin), 0.45 * sin(spin), 1.0)), sd = normalize(cross(ax, vec3(0.3, 1.0, 0.1)));
                vec2  net = netOf(n * sign(dot(n, ax) + 1e-5), ax, sd);
                float x = fract(10.0 * (net.x + 0.9 * net.y) + 0.4 * spin) - 0.5, on = smoothstep(0.30, 0.10, 10.0 * pw / (PI2 * R * max(sqrt(1.0 - dot(n, ax) * dot(n, ax)), 0.05)));
                float edge = 1.0 - n.z;
                col = lamp * (0.98 - 0.50 * edge + 0.20 * swell) * mix(1.0, 0.62 + 0.62 * smoothstep(0.12, 0.46, abs(x)), on);
                col += vec3(1.0, 0.86, 0.60) * (0.26 * smoothstep(0.965, 0.985, dot(n, normalize(LAMP + vec3(0.0, 0.0, 1.0)))) + 0.16 * pow(1.0 - edge, 3.0));
                col *= 0.66 + 0.34 * light;
            }
            else
            {
                vec3  c = bestC, u = P / length(P), round1 = normalize(cross(c, P) + 1e-5), upw = normalize(c - u * dot(u, c) + 1e-5);
                float up = clamp(dot(u, c), 0.0, 1.0), wide = sqrt(max(1.0 - up * up, 1e-4));
                int   role = (which + int(odd)) % 2, make = makeOf(who, which);
                vec3  own = which == 1 ? c3 : role == 0 ? c1 : c2, other = which == 1 ? (role == 0 ? c2 : c1) : role == 0 ? c2 : c1;
                vec2  net = netOf(P, c, bestS);
                if (part == 1)
                {
                    n = P / R;
                    float run = smoothstep(0.949, 0.943, up), m = make == 2 ? 10.0 + 2.0 * floor(2.99 * fluteP) : 10.0 + 4.0 * floor(2.99 * fluteP);
                    float cell = m * pw / (PI2 * R * wide), fine = smoothstep(0.34, 0.12, cell) * run;
                    own = matGrain(own, 0.5 + who + 0.4 * vec2(dot(u, bestS), dot(u, cross(c, bestS))), 4.0, 0.05);
                    if (make < 2)
                    {
                        // a melon, a slender lancet of the other colour let into every gore; or a turban of two colours
                        float x = m * (net.x + (make == 0 ? 0.0 : 1.05) * net.y), k = floor(x), f = x - k - 0.5, body = smoothstep(0.10, 0.17, up);
                        vec3  way = make == 0 ? round1 : normalize(round1 + 1.05 * upw);
                        n = normalize(n + way * 2.0 * f * (0.42 + 1.1 * abs(f) + 0.20 * swell) * fine * body);
                        float t = (up - 0.27) / 0.56, lance = make == 0 ? 0.17 * sqrt(max(4.0 * t * (1.0 - t), 0.0)) * (1.15 - 0.6 * t) - abs(f) : k - 2.0 * floor(0.5 * k) < 0.5 ? 1.0 : -1.0;
                        if (make == 1) lance *= min(0.5 - abs(f), 0.5);
                        own = mix(own, other, smoothstep(-0.7 * cell, 0.7 * cell, lance) * (make == 0 ? fine : 1.0) * body * run);
                        own *= mix(1.0, 0.40 + 0.60 * smoothstep(0.5, 0.38, abs(f)), fine * body);
                        if (make == 0) own *= 1.0 - 0.45 * fine * smoothstep(1.2 * cell + 0.012, 0.0, abs(lance)) * step(0.0, t) * step(t, 1.0);
                    }
                    else if (make == 2)
                    {
                        // a vault of coffers, sunk in two steps
                        vec2  f = vec2(m * net.x, m * (net.y - 0.030)), g;
                        float on = fine * step(0.0, f.y);
                        f = fract(f) - 0.5;
                        float d = cofferAt(f, 0.37 + 0.04 * clamp(audioBassSlow, 0.0, 1.0), g), wall = smoothstep(-0.02, 0.02, d) * smoothstep(0.10, 0.06, d) + smoothstep(0.15, 0.17, d) * smoothstep(0.24, 0.21, d);
                        n = normalize(n - (round1 * g.x + upw * g.y) * 1.15 * wall * on + (round1 * f.x + upw * f.y) * 0.9 * smoothstep(0.23, 0.26, d) * on);
                        own = mix(own, other, smoothstep(0.20 - cell, 0.20 + cell, d) * on);
                        own *= mix(1.0, 0.66 + 0.34 * smoothstep(0.0, 0.05, abs(d - 0.015)), on);
                    }
                    else
                    {
                        // a lantern: every window has a golden lip, and a seam runs up between two of them
                        float d = windowAt(net), x = abs(fract(net.x * 8.0 + 0.5) - 0.5), seam = 0.020 - x;
                        own *= 1.0 - 0.45 * fine * smoothstep(0.030, 0.0, x) * smoothstep(0.10, 0.17, up);
                        n = normalize(n + round1 * sign(fract(net.x * 8.0 + 0.5) - 0.5) * 0.7 * smoothstep(0.06, 0.02, x) * fine);
                        own *= 0.62 + 0.38 * smoothstep(-0.085, -0.17, d);
                        float lip = smoothstep(-0.080 - cell, -0.080 + cell, d) * run;
                        vec3  out1 = normalize(round1 * sign(fract(net.x * 8.0) - 0.5) + 0.35 * upw * sign(net.y * 8.0 - 0.9));
                        col = mix(lacquer(own, n), ore(normalize(n - 1.1 * clamp((d + 0.040) / 0.040, -1.0, 1.0) * out1), 0.25), lip);
                    }
                    if (make != 3) col = lacquer(own, n);
                    // the band over the rim, and the finial: a golden ring with a stone of the accent in it
                    float band = abs(up - 0.115) - 0.026, ring = abs(up - 0.957) - 0.013;
                    col = mix(col, ore(normalize(n + upw * 1.2 * clamp((up - 0.115) / 0.026, -1.0, 1.0)), 0.3), smoothstep(pw, -pw, band));
                    col = mix(col, lacquer(make == 0 || which == 1 ? other : c3, normalize(n - upw * 1.6 * sqrt(max(1.0 - up, 0.0)) / 0.24)), smoothstep(-0.4 * pw, 0.4 * pw, up - 0.957));
                    col = mix(col, ore(normalize(n + upw * 1.3 * clamp((up - 0.957) / 0.013, -1.0, 1.0)), 0.3), smoothstep(0.4 * pw, -0.4 * pw, ring));
                }
                else if (part == 2)
                {
                    float e = length(P), Ro = 1.0 - 0.215 * float(which), d = min(e - (Ro - THICK), Ro - e);
                    n = normalize(-c + P / e * (e > Ro - 0.5 * THICK ? 1.0 : -1.0) * 0.9 * smoothstep(0.03, 0.0, d));
                    col = ore(n, 0.25);
                    // a fine band of the shell's own colour is let in all round
                    col = mix(col, lacquer(own, -c), smoothstep(0.7 * pw, -0.7 * pw, abs(e - Ro + 0.5 * THICK) - 0.013) * smoothstep(0.02, 0.008, pw));
                }
                else
                {
                    // the bowl: coffers again, seen from within, or a lantern's windows
                    n = -P / R;
                    vec3  bowl = which == 1 ? other : mix(palOf(0.0), other, 0.80);
                    const float M = 12.0;
                    float cell = M * pw / (PI2 * R * wide), on = smoothstep(0.34, 0.12, cell) * smoothstep(0.949, 0.943, up);
                    if (make == 3)
                    {
                        float d = windowAt(net);
                        bowl *= 1.0 - 0.35 * smoothstep(-0.17, -0.09, d);
                        col = mix(lacquer(bowl, n), ore(normalize(n + 0.8 * upw), 0.35), smoothstep(-0.080 - 0.7 * cell, -0.080 + 0.7 * cell, d) * smoothstep(0.949, 0.943, up));
                    }
                    else
                    {
                        vec2  f = vec2(M * net.x, M * (net.y - 0.030)), g;
                        on *= step(0.0, f.y);
                        f = fract(f) - 0.5;
                        float d = cofferAt(f, 0.36 + 0.05 * clamp(audioBassSlow, 0.0, 1.0), g), wall = smoothstep(-0.02, 0.02, d) * smoothstep(0.12, 0.07, d);
                        n = normalize(n - (round1 * g.x + upw * g.y) * 1.2 * wall * on);
                        bowl = mix(bowl, 0.85 * own, smoothstep(0.13 - cell, 0.13 + cell, d) * on);
                        bowl *= mix(1.0, 0.60 + 0.40 * smoothstep(0.0, 0.06, abs(d - 0.02)), on);
                        col = lacquer(bowl, n);
                        // where all rows end lies a round eye
                        col = mix(col, ore(normalize(n + 0.9 * upw), 0.3), smoothstep(pw, -pw, abs(up - 0.957) - 0.012));
                    }
                    col = mix(col, ore(n, 0.3), smoothstep(pw, -pw, abs(up - 0.115) - 0.020));
                }
                col *= (part == 3 ? 0.40 + 0.62 * light : 0.30 + 0.72 * light) * deep;
                // the core's light falls out through what stands open before it
                if (part != 1)
                {
                    float free = which < 1 ? smoothstep(0.25, -0.15, dot(u, n1)) : 1.0;
                    if (shells > 2 && which < 2) free *= smoothstep(0.25, -0.15, dot(u, n2));
                    col += (part == 2 ? 0.30 : 1.0) * (0.24 + 0.14 * swell) * lamp * free * mix(vec3(0.35), other, 0.75) * (0.55 + 0.45 * dot(n, -u));
                }
                col *= mix(0.55, 1.0, smoothstep(0.0, 0.20, abs(R - sqrt(rr)) + (part == 1 ? 0.10 : 0.2)));
            }
            if (lay == 1) col = mix(0.55 * night, col, 0.86) * shade;
            break;
        }
        if (part == 0) col *= shade;
        col = min(col, 1.3);
        sum += col;
        // inside a face two looks say the same as four
        if (turnAt == 0) { seen = col; seenPart = part; seenWhich = which; }
        else if (turnAt == 1 && part == seenPart && which == seenWhich && dot(abs(col - seen), vec3(1.0)) < 0.045) { sum *= 2.0; break; }
    }
    matFinish(0.25 * sum);
}
