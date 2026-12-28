//@doc
 * @brief SPIDRON SWIRL: hexagons made of six spidrons each -- arms of alternating equilateral and flat isosceles triangles
 * that wind into the middle, every triangle 1.73 times smaller than the last but one.  A hexagon twists down like a
 * whirlpool, comes up again and twists the other way, and its neighbours are always elsewhere in the same dance, so that
 * the whole sheet breathes in relief.  One ring of twelve triangles is the whole figure: what lies inside it is the same
 * ring again, turned and smaller, so a pixel peels rings off until it finds its own -- and a turn of a few degrees from
 * ring to ring adds up to a whirl.  Two arms' colours alternate, and across a shared side they always change.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance    -> the twisting to and fro (integrated)
 *   audioSwell      -> how far the arms twist
 *   audioMidSlow    -> how deep the whirlpools reach
 *
 * Knobs: sizeP (the hexagons' size), twistP (how far they twist), leanP (from how far aside one looks into them), hueP.
//@params sizeP twistP leanP
//@audio audioSwell audioMidSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const vec3  LAMP = vec3(-0.46, 0.62, 0.635);                   ///< The direction to the lamp.
const float RING = 0.57735027;                                 ///< From one ring of triangles to the next: 1 / sqrt(3).

/**  The hexagon a place belongs to: hexagons of radius 1 with corners to the left and right.
 *
 * @param p   The place. (in)
 * @param id  The hexagon's whole numbers. (out)
 *
 * @return
 *   The place seen from the hexagon's middle.
 **/
vec2 hexCell(vec2 p, out vec2 id)
{
    const vec2 S = vec2(3.0, 1.7320508);
    vec2 a = floor(p / S + 0.5), b = floor(p / S);
    vec2 da = p - a * S, db = p - (b + 0.5) * S;
    bool first = dot(da, da) < dot(db, db);
    id = first ? 2.0 * a : 2.0 * b + 1.0;
    return first ? da : db;
}

/**  The cross product's height: which side of a line a place is on.
 *
 * @param a  The line's start. (in)
 * @param b  The line's end. (in)
 * @param p  The place. (in)
 *
 * @return
 *   The place's distance to the left of the line.
 **/
float leftOf(vec2 a, vec2 b, vec2 p)
{
    vec2 d = b - a;
    return (d.x * (p.y - a.y) - d.y * (p.x - a.x)) / length(d);
}

/**  A corner of a hexagon.
 *
 * @param k  Which corner. (in)
 * @param r  The hexagon's radius. (in)
 * @param a  Its turn. (in)
 *
 * @return
 *   The corner.
 **/
vec2 corner(float k, float r, float a) { return r * vec2(cos(a + 1.0471976 * k), sin(a + 1.0471976 * k)); }

void main()
{
    vec2  p = screenP();
    float many = 1.0 / (0.31 + 0.12 * clamp(sizeP, 0.0, 1.0)); // hexagon radii over the screen's height
    vec2  x = rot2(0.17) * p * many + vec2(0.075, -0.041) * sceneTime + 9.0 * startSeed.xy;
    vec2  id;
    vec2  q = hexCell(x, id);
    float third = 0.5 * (id.x + id.y) + id.y;                  // three kinds of hexagons, no two of a kind touch
    third -= 3.0 * floor(third / 3.0);
    float run = 0.33 * sceneTime + 0.40 * audioAdvance + 2.0943951 * third + 0.55 * sin(0.8 * id.x + 0.5 * id.y);
    float way = sin(run);
    float reach = 0.34 + 0.14 * clamp(twistP, 0.0, 1.0) + 0.08 * clamp(audioSwell, 0.0, 1.0);
    float tau = reach * way;                                   // the turn from ring to ring, beyond the flat figure's
    float deep = (0.21 + 0.16 * clamp(audioMidSlow, 0.0, 1.0)) * way;   // how far a ring sinks (or rises), in its own size
    float t = 0.05 * sceneTime + 6.28 * startSeed.z;
    vec2  lean = (0.20 + 0.24 * clamp(leanP, 0.0, 1.0)) * vec2(cos(t), sin(t));
    float turn = 0.5235988 + tau, spun = 0.0, size = 1.0;
    float ring = 0.0;
    vec2  off = lean * deep;
    for (int i = 0; i < 8; ++i) {                              // peel off the rings that lie outside
        vec2  m = rot2(turn) * (q - off) / RING;
        float d = max(abs(m.y), abs(m.x) * 0.8660254 + abs(m.y) * 0.5);
        if (d > 0.8660254) break;
        q = m;
        spun += turn;
        lean = rot2(turn) * lean;
        off = lean * deep;
        size *= RING;
        ring += 1.0;
    }
    // the twelve triangles between the hexagon and the next one inside it
    float arm = 0.0, kind = 0.0, rim = -1e3;
    vec2  A = vec2(1.0, 0.0), B = A, C = A;
    for (int i = 0; i < 6; ++i) {
        float k = float(i), next = float(i + 1);
        vec2  v0 = corner(k, 1.0, 0.0), v1 = corner(next, 1.0, 0.0);
        vec2  w0 = off + corner(k, RING, turn), w1 = off + corner(next, RING, turn);
        float s = min(min(leftOf(v0, v1, q), leftOf(v1, w0, q)), leftOf(w0, v0, q));
        if (s > rim) { rim = s; arm = k; kind = 0.0; A = v0; B = v1; C = w0; }
        s = min(min(leftOf(v1, w1, q), leftOf(w1, w0, q)), leftOf(w0, v1, q));
        if (s > rim) { rim = s; arm = k; kind = 1.0; A = w0; B = v1; C = w1; }
    }
    // the place on the unfolded paper, from its share of the three corners
    vec2  e1 = B - A, e2 = C - A, g = q - A;
    float det = e1.x * e2.y - e1.y * e2.x;
    float u = (g.x * e2.y - g.y * e2.x) / det, v = (e1.x * g.y - e1.y * g.x) / det;
    vec2  sheet = kind < 0.5 ? vec2(u + 0.5 * v, 0.28867513 * v) : vec2(0.5, -0.2) + RING * vec2(0.5 * u + v, -0.8660254 * u);
    // its tilt: the inner corners lie deeper
    vec3  a3 = vec3(A, kind < 0.5 ? 0.0 : -deep), b3 = vec3(B, 0.0), c3 = vec3(C, -deep);
    vec3  n = normalize(cross(b3 - a3, c3 - a3));
    if (n.z < 0.0) n = -n;
    n.xy = rot2(-spun - 0.17) * n.xy;
    float fh = famHue();
    float odd = arm - 2.0 * floor(0.5 * arm);
    // two rolls and not fract(who * 37.1): the engine lets such factors wander, and every triangle would run through the world
    vec2  key = vec2(arm + 7.0 * third, 3.0 * kind + 2.0 * mod(ring, 5.0)) + 0.5;
    vec2  own = vec2(hash21(key), hash21(key.yx + 31.0)) + 0.013 * sceneTime * vec2(1.0, 0.6);
    float lod = clamp(log2(1024.0 * 0.46 * many / (size * resolution.y)) + 0.7, 0.5, 7.0);
    vec3  photo = richOf(own + 0.46 * sheet, lod);
    photo /= 1.0 + 0.3 * luma(photo);
    float l = luma(photo);
    vec3  tint = odd < 0.5 ? famCol(fh, 0.3 + 0.4 * kind) : mix(famCol(fract(fh + 0.45), 0.5), vec3(1.0, 0.92, 0.8), 0.40);
    vec3  col = mix(photo, tint * (0.24 + 1.1 * l), 0.80) * (odd < 0.5 ? 0.66 : 1.14) * (kind < 0.5 ? 0.88 : 1.08);
    float lit = dot(n, LAMP) / LAMP.z;
    col *= clamp(0.42 + 0.58 * lit, 0.30, 1.6);
    float fall = 1.0 - pow(RING, ring);                        // how far down (or up) the ring lies
    col *= 1.0 - 0.42 * fall * max(way, 0.0) + 0.28 * fall * max(-way, 0.0);
    float px = many / (resolution.y * size);
    col *= 0.60 + 0.40 * smoothstep(0.0, 0.014 + 1.2 * px, rim);
    col += famLight(fh, 0.5, 0.7) * 0.10 * smoothstep(0.055 + px, 0.028, rim) * smoothstep(0.012, 0.03, rim) * max(lit, 0.0);
    finish(col * 1.08);
}
