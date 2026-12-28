//@doc
 * @brief TURNTABLE NEST: turntables on turntables on turntables.  The plane is cut along circles and every disc turns with
 * all that lies on it: large tables stand packed like honeycomb, small ones fill the gaps between them; on each table a
 * ring of smaller tables turns the other way about one in the middle, and on each of those another ring.  One picture of
 * broad stripes lay over the whole plane before the cuts were made; every piece of it still is where the turns of its
 * tables have carried it (the point is turned back, table by table, and the picture read there).  All the tables turn at
 * whole multiples of one slow pace, so again and again, for a moment, every stripe runs through from edge to edge and the
 * plane is whole, before it breaks up once more.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance, audioPhase -> the tables' turning (integrated)
 *   audioSpectrumSlow        -> how wide the tables of each size open: the bass the large ones, the highs the smallest
 *   audioSwell               -> how high the tables stand
 *
 * Knobs: ringP (three to six tables in the first ring), nestP (three to five in the next), sizeP (how large the largest are), stripeP (how broad
 * the stripes are), hueP.
//@params ringP nestP sizeP stripeP
//@audio audioSwell audioSpectrumSlow[32]
//@body
const vec2 LAMP = vec2(-0.55, 0.835);                         ///< Where the light comes from.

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

/**  The nearest point of a triangular lattice with the distance 2.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The lattice point.
 **/
vec2 hexNearest(vec2 p)
{
    vec2 s = vec2(2.0, 3.4641016), a = s * floor(p / s + 0.5), b = s * (floor(p / s) + 0.5);
    return dot(p - a, p - a) < dot(p - b, p - b) ? a : b;
}

void main()
{
    float reach = 0.44 + 0.16 * clamp(sizeP, 0.0, 1.0);        // a large table's radius on the screen
    float lean = 0.4 + 0.011 * sceneTime;
    vec2  p = (rot2(lean) * screenP() + vec2(0.021, 0.013) * sceneTime) / reach;
    float run = 0.11 * sceneTime + 0.16 * audioAdvance + 0.08 * audioPhase;
    float px = 1.0 / (reach * resolution.y);
    float fh = famHue();
    vec2  lamp = rot2(lean) * LAMP;
    float high = 0.6 + 0.4 * clamp(audioSwell, 0.0, 1.0);

    // the table it lies on: a large one, or one of the small ones in the gaps
    vec2  mid = hexNearest(p);
    float size = 0.985, kind = 0.0;
    if (length(p - mid) > size) {
        vec2 up = hexNearest(p - vec2(0.0, 1.1547005)) + vec2(0.0, 1.1547005), dn = hexNearest(p + vec2(0.0, 1.1547005)) - vec2(0.0, 1.1547005);
        mid = dot(p - up, p - up) < dot(p - dn, p - dn) ? up : dn;
        size = 0.145;
        kind = 1.0;
    }
    float who = hash21(floor(mid * 7.0 + 0.5) + 0.5);
    float light = 1.0, edge = 1.0, level = -1.0;
    vec2  z = p - mid, from = mid;                            // the place on the table, and where the table's middle was in the picture
    float r = length(z);
    if (r > size) {                                           // the ground between them stands still
        edge = r - size;
        light = 0.4 + 0.5 * smoothstep(0.0, 0.05, edge);
        from = mid;
    } else {
        float sgn = who < 0.5 ? 1.0 : -1.0;
        for (int k = 0; k < 3; ++k) {
            float fk = float(k);
            // on this table: its edge catches the light, then the point is turned back
            float in1 = size - r, bev = 0.034 * sqrt(size);
            light *= 1.0 + 1.1 * high * dot(z / max(r, 1e-4), lamp) * exp(-pow(in1 / bev, 2.0));
            edge = min(edge, in1);
            float a = sgn * (1.0 + fk + floor(1.99 * fract(who * (17.0 + 6.0 * fk)))) * run;
            z = rot2(a) * z;
            lamp = rot2(a) * lamp;
            level = fk;
            if (k == 2 || kind > 0.5) break;
            // the ring of smaller tables on it, and the one in the middle
            float n = 3.0 + floor(k == 0 ? 3.99 * clamp(ringP, 0.0, 1.0) : 2.99 * clamp(nestP, 0.0, 1.0));
            float s = sin(3.1415927 / n), at = 0.96 * size / (1.0 + s), q = at * s;
            float wide = q * (0.78 + 0.2 * clamp(1.4 * audioSpectrumSlow[2 + 9 * k], 0.0, 1.0));
            float hubR = (at - q) * (0.7 + 0.27 * clamp(1.4 * audioSpectrumSlow[5 + 9 * k], 0.0, 1.0));
            float part = 6.2831853 / n, j = floor(atan(z.y, z.x) / part + 0.5);
            vec2  c = at * vec2(cos(j * part), sin(j * part));
            float now = wide, dr = length(z - c);
            if (r < hubR) { c = vec2(0.0); now = hubR; dr = r; j = -1.0; }
            if (dr > now) {                                   // between the smaller tables: their shadow falls on this one
                edge = min(edge, min(dr - now, abs(r - hubR)));
                float fall = min(length(z - c + 0.18 * now * lamp) - now, length(z + 0.12 * hubR * lamp) - hubR);
                light *= 0.5 + 0.5 * smoothstep(-0.03 * size, 0.09 * size, fall);
                break;
            }
            who = fract(who * 31.7 + 0.173 * (j + 2.0));
            from += c;
            z -= c;
            r = dr;
            size = now;
            sgn = -sgn;
        }
    }
    // the picture that was cut: broad stripes, each a strip of the world of its own
    vec2  whole = reach * (from + z);
    float broad = 0.11 + 0.06 * clamp(stripeP, 0.0, 1.0), lie = whole.x / broad, no = floor(lie), in2 = abs(lie - no - 0.5);
    float turnNo = mod(no, 4.0);
    vec3  tint = turnNo < 0.5 ? famCol(fract(fh + 0.02), 0.4) * 0.6 : turnNo < 1.5 ? famLight(fh, 0.5, 0.75) : turnNo < 2.5 ? famCol(fract(fh + 0.46), 0.4) : famLight(fract(fh + 0.03), 0.6, 0.3) * 0.95;
    vec3  col = skin(vec2(0.9 * whole.x + 0.31 * turnNo, 0.9 * whole.y), 2.4, tint, 0.8);
    col *= 1.0 - 0.35 * smoothstep(0.5 - 0.004 / broad - px * reach / broad, 0.5, in2);
    if (level > -0.5) col *= 0.88 + 0.1 * level;
    col *= clamp(light, 0.2, 2.0);
    col *= 0.15 + 0.85 * smoothstep(0.0, 2.2 * px, edge);
    finish(col);
}
