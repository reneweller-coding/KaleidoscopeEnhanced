//@doc
 * @brief HYPER CELL DRIFT: a plane that sinks through four-dimensional space.  That space is packed without a gap with
 * 24-cells (the cells of the lattice D4, every one with twenty-four neighbours); where the plane cuts one there is a
 * polygon, and as the plane sinks and turns, polygons open out of a point, grow, change their number of corners, shove
 * each other aside and close again, everywhere at once and never twice the same.  The cells come in four colours, and no
 * two of one colour ever touch.  Every cell is a cushion with a piece of the photo's world.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance    -> the way through the fourth dimension (integrated)
 *   audioHarmAdvance -> the plane turns in four-dimensional space (integrated)
 *   audioSwell      -> how high the cushions stand
 *   audioBass       -> how wide the joints between them open
 *
 * Knobs: sizeP (the cells' size), jointP (the joints), softP (how round the cushions are), hueP.
//@params sizeP jointP softP
//@audio audioSwell audioBass audioHarmAdvance
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
/**  Turns two coordinates of a four-dimensional vector against each other.
 *
 * @param v  The vector. (in)
 * @param i  The first coordinate. (in)
 * @param j  The second coordinate. (in)
 * @param a  The angle. (in)
 *
 * @return
 *   The turned vector.
 **/
vec4 turn4(vec4 v, int i, int j, float a)
{
    float c = cos(a), s = sin(a), x = v[i], y = v[j];
    v[i] = c * x - s * y;
    v[j] = s * x + c * y;
    return v;
}

/**  A direction of the plane in four-dimensional space.
 *
 * @param v  The direction before the turns. (in)
 *
 * @return
 *   The direction now.
 **/
vec4 leaned(vec4 v)
{
    float t = 0.021 * sceneTime + 0.05 * audioHarmAdvance + 6.2831853 * startSeed.x;
    v = turn4(v, 0, 2, 0.62 + 0.35 * sin(t));
    v = turn4(v, 1, 3, 0.81 + 0.35 * sin(0.83 * t + 1.0));
    v = turn4(v, 0, 3, 0.4 + 0.3 * sin(0.71 * t + 2.0));
    return turn4(v, 1, 2, 0.5 + 0.3 * sin(0.59 * t + 4.0));
}

void main()
{
    vec2  p = screenP();
    float many = 3.7 - 1.3 * clamp(sizeP, 0.0, 1.0);          // lattice steps over the screen's height
    vec4  e1 = leaned(vec4(1.0, 0.0, 0.0, 0.0)), e2 = leaned(vec4(0.0, 1.0, 0.0, 0.0));
    float way = 0.11 * sceneTime + 0.24 * audioAdvance;
    vec4  x = many * (p.x * e1 + p.y * e2) + way * vec4(0.47, 0.31, 0.71, -0.55) + vec4(6.28 * startSeed.y, 10.7 * startSeed.z, 3.1, 0.4);
    // the lattice point it belongs to: whole numbers with an even sum
    vec4  c = floor(x + 0.5), d = x - c;
    if (mod(c.x + c.y + c.z + c.w, 2.0) > 0.5) {
        vec4  a = abs(d);
        float m = max(max(a.x, a.y), max(a.z, a.w));
        vec4  s = vec4(d.x < 0.0 ? -1.0 : 1.0, d.y < 0.0 ? -1.0 : 1.0, d.z < 0.0 ? -1.0 : 1.0, d.w < 0.0 ? -1.0 : 1.0);
        c += a.x == m ? vec4(s.x, 0.0, 0.0, 0.0) : a.y == m ? vec4(0.0, s.y, 0.0, 0.0) : a.z == m ? vec4(0.0, 0.0, s.z, 0.0) : vec4(0.0, 0.0, 0.0, s.w);
        d = x - c;
    }
    // how far the nearest walls are, in the plane; the slope toward them lights the cushion
    float near1 = 1e3;
    vec2  lean = vec2(0.0);
    float soft = 0.1 + 0.12 * clamp(softP, 0.0, 1.0);
    for (int i = 0; i < 3; ++i) {
        for (int j = i + 1; j < 4; ++j) {
            for (int k = 0; k < 4; ++k) {
                float si = (k & 1) == 0 ? 1.0 : -1.0, sj = (k & 2) == 0 ? 1.0 : -1.0;
                vec2  n = vec2(si * e1[i] + sj * e1[j], si * e2[i] + sj * e2[j]);
                float l = max(length(n), 1e-3), h = (1.0 - si * d[i] - sj * d[j]) / l;
                near1 = min(near1, h);
                lean += n / l * exp(-h / soft);
            }
        }
    }
    vec4  even = mod(c, 2.0);
    float kind = even.x == even.y && even.y == even.z && even.z == even.w ? 0.0 : even.x == even.y ? 1.0 : even.x == even.z ? 2.0 : 3.0;
    vec2  q = vec2(dot(d, e1), dot(d, e2));                   // the place from the cell's middle
    float who = hash21(c.xy + 13.0 * c.zw + 0.5);
    vec2  own = vec2(fract(who * 17.3), fract(who * 91.7));
    float fh = famHue(), l = 0.0;
    vec3  photo = richOf(own + rot2(6.2831853 * fract(who * 41.3)) * q * 0.3, 1.8);
    l = luma(photo);
    vec3  tint = kind < 0.5 ? famCol(fh, 0.5) : kind < 1.5 ? famCol(fract(fh + 0.16), 0.5) : kind < 2.5 ? famCol(fract(fh + 0.5), 0.5) : famLight(fh, 0.6, 0.75);
    vec3  col = mix(photo, tint * (0.18 + 1.3 * l), 0.5) * (kind < 0.5 ? 0.7 : kind < 2.5 ? 1.0 : 1.12);
    float high = 0.5 + 0.6 * clamp(audioSwell, 0.0, 1.0);
    col *= clamp(0.95 + high * dot(-lean, vec2(-0.55, 0.835)), 0.25, 1.9);
    float px = 1.4 * many / resolution.y;
    float joint = 0.02 + 0.045 * clamp(jointP, 0.0, 1.0) + 0.05 * clamp(audioBass, 0.0, 1.0);
    col *= 0.6 + 0.4 * smoothstep(joint, joint + 0.13, near1);
    col = mix(famCol(fh, 0.3) * 0.06, col, smoothstep(joint - px, joint + px, near1));
    finish(col);
}
