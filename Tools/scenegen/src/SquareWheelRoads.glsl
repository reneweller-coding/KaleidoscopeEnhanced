//@doc
 * @brief SQUARE WHEEL ROADS: wheels with four, five and six corners that roll as smoothly as round ones, because their roads
 * are chains of upturned catenaries, just as long from dip to dip as one side of the wheel.  Road lies over road over the
 * whole plane, and every wheel runs between two of them: it rolls on the lower one and carries the upper one, which slides
 * on twice as fast as the axle (that also rolls without slipping: opposite sides of the wheel touch it, or, with five
 * corners, a corner in a dip).  So every second slab stands and the others are carried to the right and to the left in
 * turn, and all the axles stay perfectly level.  A wheel's turn is gd(x / a) within one bump of the road and one side more
 * from bump to bump.  Wheels and slabs carry pieces of the photo's world.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance, audioPhase -> the way of the wheels (integrated)
 *   audioSpectrumSlow        -> how wide the wheels' windows open, each road with its own part of the sound
 *   audioSwell               -> how deep the slabs are cut
 *
 * Knobs: sizeP (the wheels' size), leanP (how the roads lie), rowP (which wheels run where), hueP.
//@params sizeP leanP rowP
//@audio audioSwell audioSpectrumSlow[32]
//@body
const vec2  LAMP = vec2(-0.55, 0.835);                        ///< Where the light comes from.
const float PI = 3.1415927;                                   ///< Half a turn.

/**  A piece of the photo's world as a material: its lights held below white, mixed with a colour of the scene.
 *
 * @param uv    Where in the world. (in)
 * @param lod   The mip level. (in)
 * @param tint  The colour of the scene. (in)
 * @param k     How much of that colour, 0..1. (in)
 *
 * @return
 *   The material's colour.
 **/
vec3 skin(vec2 uv, float lod, vec3 tint, float k)
{
    vec3  c = richOf(uv, lod);
    float l = luma(c), m = 1.4 * l / (0.45 + l);
    c = max(mix(vec3(m), c * (m / max(l, 0.004)), 1.3), 0.0);
    return mix(c, tint * (0.06 + 1.25 * m), k);
}

/**  How deep a point lies in a road of upturned catenaries, seen from the axle's line.
 *
 * @param x     The place along the road, 0 on the top of a bump. (in)
 * @param y     How far below the axle's line. (in)
 * @param a     The wheel's inner radius. (in)
 * @param bump  The road's length from dip to dip. (in)
 * @param n     The road's outward direction, y away from the slab. (out)
 *
 * @return
 *   The depth in the slab, negative above the road.
 **/
float roadDeep(float x, float y, float a, float bump, out vec2 n)
{
    float f = x - bump * floor(x / bump + 0.5), e = exp(f / a), c = 0.5 * (e + 1.0 / e), s = 0.5 * (e - 1.0 / e);
    n = vec2(s, 1.0) / c;
    return (y - a * c) / c;
}

/**  How far a slab has gone.
 *
 * @param k     The slab's number. (in)
 * @param run   The wheels' way. (in)
 *
 * @return
 *   Its way along the road: every second one stands, the others go to the right and to the left in turn.
 **/
float slabWay(float k, float run)
{
    float m = k - 4.0 * floor(k / 4.0);
    return m == 1.0 ? 2.0 * run : m == 3.0 ? -2.0 * run : 0.0;
}

void main()
{
    float outer = 0.15 + 0.045 * clamp(sizeP, 0.0, 1.0), high = 2.0 * outer + 0.085;
    float lean = (clamp(leanP, 0.0, 1.0) - 0.5) * 2.4 + 0.009 * sceneTime;
    vec2  p = rot2(lean) * screenP() + vec2(-0.02, 0.015) * sceneTime, lamp = rot2(lean) * LAMP;
    float run = 0.065 * sceneTime + 0.11 * audioAdvance + 0.045 * audioPhase;
    float px = 1.0 / resolution.y;
    float fh = famHue();
    float row = floor(p.y / high), y = p.y - high * (row + 0.5);
    float n = 4.0 + mod(row + floor(2.99 * clamp(rowP, 0.0, 1.0)) + 2.0 * floor(row / 3.0), 3.0);
    float a = outer * cos(PI / n), t = tan(PI / n), bump = 2.0 * a * log(t + sqrt(1.0 + t * t));
    float space = bump * (n > 5.5 ? 3.0 : 2.0);               // from wheel to wheel: whole bumps, more than a wheel's width
    float lower = slabWay(row, run), upper = slabWay(row + 1.0, run);
    vec2  nl, nu;
    float dl = roadDeep(p.x - lower, -y, a, bump, nl);
    float du = roadDeep(p.x - upper + (n == 5.0 ? 0.5 * bump : 0.0), y, a, bump, nu);
    nl.y = nl.y;
    nu.y = -nu.y;
    vec3  col;
    float cut = 0.016 + 0.016 * clamp(audioSwell, 0.0, 1.0);
    if (max(dl, du) > 0.0) {
        bool  low = dl > du;
        float d = low ? dl : du, k = low ? row : row + 1.0;
        vec2  way = low ? nl : nu, own = vec2(p.x - (low ? lower : upper), p.y);
        float m = k - 2.0 * floor(k / 2.0);
        vec3  tint = m < 0.5 ? famCol(fract(fh + 0.03), 0.4) * 0.75 : famCol(fract(fh + 0.45), 0.5) * 0.9;
        col = skin(0.9 * own + vec2(0.37 * k, 0.1), 1.7, tint, 0.5);
        col *= 1.0 + 1.1 * dot(way, lamp) * exp(-pow(d / 0.011, 2.0));
        // a second layer lies on the slab, set back from the road
        col = mix(col, skin(1.2 * own + vec2(0.61 * k, 0.7), 1.7, m < 0.5 ? famLight(fract(fh + 0.45), 0.4, 0.4) : famLight(fh, 0.5, 0.6), 0.5), smoothstep(-px, px, d - cut));
        col *= 1.0 - 0.6 * exp(-abs(d - cut) / 0.0028);
        col *= 0.1 + 0.9 * smoothstep(0.0, 2.2 * px, d);
    } else {
        // the room between the roads, and the wheels in it
        float home = 0.5 * (lower + upper), i = floor((p.x - home) / space + 0.5);
        vec2  q = vec2(p.x - home - space * i, y);
        float s = home - lower + space * i, m = floor(s / bump + 0.5);
        float gd = atan(sinh((s - bump * m) / a));
        float ang = -(m * 2.0 * PI / n + gd);
        vec2  own = rot2(ang) * q;
        float part = 2.0 * PI / n, th = atan(own.y, own.x) + 0.5 * PI, j = floor(th / part + 0.5);
        float r = length(own), d = a - r * cos(th - part * j);
        float who = hash21(vec2(i, row) + 0.5);
        float band = clamp(1.5 * audioSpectrumSlow[int(2.0 + 5.0 * mod(row, 5.0))], 0.0, 1.0);
        float win = a * (0.5 + 0.28 * band);                  // the window has the wheel's own corners, set half a side on
        float th2 = th - 0.5 * part, j2 = floor(th2 / part + 0.5), dw = win - r * cos(th2 - part * j2);
        // the shadows of the wheel and of the roads on the ground
        vec2  qs = rot2(ang) * (q + 0.022 * lamp);
        float ts = atan(qs.y, qs.x) + 0.5 * PI, ds = a - length(qs) * cos(ts - part * floor(ts / part + 0.5));
        vec2  no;
        vec2  ps = p + 0.022 * lamp;
        float ys = y + 0.022 * lamp.y;
        float dr = max(roadDeep(ps.x - lower, -ys, a, bump, no), roadDeep(ps.x - upper + (n == 5.0 ? 0.5 * bump : 0.0), ys, a, bump, no));
        vec3  ground = skin(1.1 * vec2(p.x - 0.4 * home, p.y) + vec2(0.21, 0.43 * row), 3.4, famCol(fract(fh + 0.24), 0.4), 0.85) * 0.72;
        ground *= 0.6 + 0.35 * smoothstep(0.0, 0.05, -max(dl, du));
        ground *= 0.4 + 0.6 * smoothstep(0.012, -0.006, max(ds, dr));
        vec2  side = rot2(-ang) * vec2(cos(part * j - 0.5 * PI), sin(part * j - 0.5 * PI));
        vec3  tint = mod(i + row, 2.0) < 0.5 ? famLight(fh, 0.5, 0.75) : famLight(fract(fh + 0.45), 0.4, 0.35);
        vec3  wheel = skin(vec2(fract(17.3 * who), fract(91.7 * who)) + 1.1 * own, 1.6, tint, 0.5) * 1.2;
        wheel *= 1.0 + 1.0 * dot(side, lamp) * exp(-pow(d / 0.011, 2.0));
        vec2  side2 = rot2(-ang) * vec2(cos(part * (j2 + 0.5) - 0.5 * PI), sin(part * (j2 + 0.5) - 0.5 * PI));
        wheel *= 1.0 - 0.9 * dot(side2, lamp) * exp(-pow(dw / 0.009, 2.0));
        vec3  core = skin(vec2(fract(37.7 * who), fract(53.9 * who)) + 1.6 * own, 1.6, famCol(fract(fh + 0.45 * mod(i + row, 2.0)), 0.6), 0.6);
        core *= 0.35 + 0.65 * smoothstep(0.0, 0.035, dw) + 0.25 * dot(side2, lamp);
        float axle = 0.17 * a - r;
        core = mix(core, famLight(fh, 0.5, 0.8) * (0.75 + 0.5 * dot(q / max(r, 1e-3), lamp) * smoothstep(0.0, 0.17 * a, r)), smoothstep(-px, px, axle));
        core *= 1.0 - 0.7 * exp(-abs(axle) / 0.003);
        wheel = mix(wheel, core, smoothstep(-px, px, dw));
        wheel *= 0.12 + 0.88 * smoothstep(0.0, 2.2 * px, d);
        col = mix(ground, wheel, smoothstep(-px, px, d));
        col *= 0.15 + 0.85 * smoothstep(0.0, 2.0 * px, -max(dl, du));
    }
    finish(col);
}
