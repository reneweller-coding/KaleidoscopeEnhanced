//@doc
 * @brief BALL LATTICE SLICE: a plane that sinks through the closest packing of balls, the greengrocer's heap of oranges without
 * end.  Wherever it cuts a ball there is a disc, and as the plane sinks, discs open out of a point, grow until they touch their
 * neighbours, and close again, everywhere at once; while the plane turns, the discs fall into rows, into squares, into hexagons
 * and out of them again.  In the gaps the eye looks past the cut, down on the caps of the balls below.  Every ball is made of
 * shells round a core, so each cut shows its rings, the core only if the plane passes near the middle; the balls come in four
 * colours, no two of one colour touching.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance     -> the way down through the heap (integrated)
 *   audioHarmAdvance -> the plane leans over (integrated)
 *   audioBassSlow    -> the size of the cores
 *   audioMidSlow     -> how wide the seams between the shells are
 *
 * Knobs: sizeP (the balls' size), coreP (the cores), shellP (how many shells), hueP.
//@params sizeP coreP shellP
//@audio audioBassSlow audioMidSlow audioHarmAdvance
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
/**  The nearest ball's middle: the points with whole coordinates and an even sum are the closest packing.
 *
 * @param x  The place. (in)
 *
 * @return
 *   The middle.
 **/
vec3 ballMiddle(vec3 x)
{
    vec3 c = floor(x + 0.5), d = x - c;
    if (mod(c.x + c.y + c.z, 2.0) > 0.5) {
        vec3 a = abs(d);
        if (a.x >= a.y && a.x >= a.z) c.x += d.x < 0.0 ? -1.0 : 1.0;
        else if (a.y >= a.z) c.y += d.y < 0.0 ? -1.0 : 1.0;
        else c.z += d.z < 0.0 ? -1.0 : 1.0;
    }
    return c;
}

/**  The colour of a ball at a place on its cut or its skin.
 *
 * @param c     The ball's middle. (in)
 * @param q     The place in the plane, from the ball's middle. (in)
 * @param deep  How far from the middle, 0 to 1 at the skin. (in)
 * @param fh    The family's hue. (in)
 * @param pix   A pixel, in the same measure as deep. (in)
 *
 * @return
 *   The colour.
 **/
vec3 ballColour(vec3 c, vec2 q, float deep, float fh, float pix)
{
    vec3  even = mod(c, 2.0);
    float kind = even.x + even.y < 0.5 ? 0.0 : even.x + even.z < 0.5 ? 1.0 : even.y + even.z < 0.5 ? 2.0 : 3.0;
    float who = hash21(c.xy + 17.0 * c.z + 0.5);
    float many = 2.0 + floor(2.99 * clamp(shellP, 0.0, 1.0));
    float core = 0.22 + 0.2 * clamp(coreP, 0.0, 1.0) + 0.16 * clamp(audioBassSlow, 0.0, 1.0);
    float at = (deep - core) / (1.0 - core) * many;           // below zero: the core; then the shells one after another
    float shell = clamp(floor(at), -1.0, many - 1.0);
    float side = kind + 2.0 * mod(shell + 1.0, 2.0);
    vec3  tint = mod(side, 4.0) < 0.5 ? famCol(fh, 0.4) : mod(side, 4.0) < 1.5 ? famLight(fh, 0.2, 0.8) : mod(side, 4.0) < 2.5 ? famCol(fract(fh + 0.45), 0.5) : famCol(fract(fh + 0.12), 0.9) * 0.55;
    vec2  own = vec2(fract(who * 17.3 + 0.31 * shell), fract(who * 91.7));
    vec3  photo = richOf(own + rot2(6.2831853 * who + 0.7 * shell) * q * 0.42, 1.8);
    vec3  col = mix(photo, tint * (0.2 + 1.25 * luma(photo)), 0.55);
    // the seams between the shells, and each shell rounded a little toward them
    float scale1 = (1.0 - core) / many, seam = clamp(floor(at + 0.5), 0.0, many - 1.0);
    float off = abs(at - seam) * scale1, thick = 0.02 + 0.03 * clamp(audioMidSlow, 0.0, 1.0);
    col *= 0.55 + 0.45 * smoothstep(0.0, 3.0 * thick, off);
    return col * (0.12 + 0.88 * smoothstep(0.3 * thick, 0.3 * thick + 1.5 * pix, off));
}

void main()
{
    vec2  p = screenP();
    float many = 4.7 - 1.5 * clamp(sizeP, 0.0, 1.0);          // the lattice's steps over the picture's height
    // the plane's direction wanders between the heap's faces, edges and corners
    float t = 0.031 * sceneTime + 0.06 * audioHarmAdvance + 6.2831853 * startSeed.x;
    vec3  n = normalize(vec3(0.62 + 0.42 * sin(t), 0.55 + 0.45 * sin(0.77 * t + 2.0), 0.9));
    vec3  e1 = normalize(cross(vec3(0.0, 1.0, 0.13), n)), e2 = cross(n, e1);
    float turn = 0.4 * sin(0.53 * t + 1.0) + 0.018 * sceneTime;
    vec2  u = rot2(turn) * p * many;
    vec3  way = (0.12 * sceneTime + 0.27 * audioAdvance) * vec3(0.47, 0.35, 0.81) + 7.0 * startSeed;
    vec3  x = way + u.x * e1 + u.y * e2;
    const float BALL = 0.70710678;                            // so large they touch
    vec3  c = ballMiddle(x), d = x - c;
    float fh = famHue(), r = length(d), px = 1.2 * many / resolution.y;
    vec3  lamp = normalize(e1 * dot(rot2(turn) * vec2(-0.6, 0.8), vec2(1.0, 0.0)) + e2 * dot(rot2(turn) * vec2(-0.6, 0.8), vec2(0.0, 1.0)) + 0.9 * n);
    float high = dot(d, n), wide = sqrt(max(BALL * BALL - high * high, 1e-6));
    vec2  q = vec2(dot(d, e1), dot(d, e2));
    float in1 = wide - length(q);                             // how far inside the disc
    vec3  col = vec3(0.0);
    if (in1 < px) {
        // past the cut: down to the caps of the balls below
        float s = max(r - BALL, 0.0) + 0.002;
        vec3  y = x, cc = c;
        float hit = 1.0;
        for (int i = 0; i < 11; ++i) {
            y = x - s * n;
            cc = ballMiddle(y);
            hit = length(y - cc) - BALL;
            s += max(hit, 0.0);
            if (hit < 0.004) break;
        }
        vec3  m = (y - cc) / BALL;
        float lit = clamp(dot(m, lamp), 0.0, 1.0);
        vec3  under = ballColour(cc, vec2(dot(y - cc, e1), dot(y - cc, e2)), 0.985, fh, 0.002);
        col = under * (0.1 + 0.8 * lit * lit) * exp(-0.62 * s) * smoothstep(-0.02, 0.35, dot(m, n));
        col *= 0.45 + 0.55 * smoothstep(0.0, 0.16, -in1);     // in the shadow of the cut's edge
    }
    if (in1 > -px) {
        vec3  face = ballColour(c, q, r / BALL, fh, px / BALL * max(length(q), 0.02) / max(r, 0.02));
        float rim = smoothstep(0.05, 0.0, in1);               // the edge catches the light
        vec2  up = q / max(length(q), 1e-3);
        face *= 1.0 + 0.55 * rim * dot(lamp, up.x * e1 + up.y * e2);
        face *= 0.92 - 0.25 * dot(q, vec2(dot(lamp, e1), dot(lamp, e2))) / BALL;
        col = mix(col, face * 1.08, smoothstep(-px, px, in1) * smoothstep(0.0, 0.12, wide));
    }
    finish(col);
}
