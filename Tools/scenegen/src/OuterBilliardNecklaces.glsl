//@doc
 * @brief OUTER BILLIARD NECKLACES: the billiard that is played round the table instead of on it.  A ball outside a table with
 * five corners sees one of them on its far right; it jumps straight over that corner, as far again beyond it, and does the same
 * from its new place, for ever.  Some places come back to where they were: round each of them lies a whole island that travels
 * with it, and the islands of one journey stand round the table like the beads of a necklace.  The islands' borders are found by
 * following every pixel for some jumps and noting how near it came to a place where the choice of the corner changes.  The
 * table's corners wander, and with them all the islands: they grow, push each other aside, lose and win corners and close.
 * Every island carries a piece of the photo's world, the islands of one necklace the same one.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance  -> the corners' wandering (integrated)
 *   audioBassSlow -> how wide the joints between the islands are
 *   audioSwell    -> how high the islands stand
 *
 * Knobs: tableP (four or five corners), bendP (how far the corners wander), viewP (how much of the plane is seen), hueP.
//@params tableP bendP viewP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const int JUMPS = 10;                                         ///< So many jumps every place is followed at most.

void main()
{
    int   n = tableP < 0.25 ? 4 : 5, jumps = n == 4 ? 7 : JUMPS;
    float view = (n == 4 ? 3.3 : 4.0) + 1.1 * clamp(viewP, 0.0, 1.0); // table sizes over the picture's height
    float turn = 0.027 * sceneTime + 6.2831853 * startSeed.x;
    vec2  look1 = vec2(1.15 * cos(0.019 * sceneTime + 6.2831853 * startSeed.y), 0.8 * sin(0.023 * sceneTime + 0.6));
    vec2  x = rot2(turn) * (screenP() * view) + look1;
    float run = 0.07 * sceneTime + 0.17 * audioAdvance;
    float far1 = (n == 4 ? 0.2 : 0.12) + 0.16 * clamp(bendP, 0.0, 1.0);
    vec2  v[6];
    for (int k = 0; k < 6; ++k) {
        float f = float(k), an = 6.2831853 * (f + 0.5) / float(n);
        v[k] = (1.0 + far1 * sin(run * (0.8 + 0.13 * f) + 2.4 * f * f + 6.2831853 * startSeed.z)) * vec2(cos(an), sin(an))
             + 0.6 * far1 * vec2(cos(run * (0.61 + 0.09 * f) + 1.9 * f), sin(run * (0.73 - 0.07 * f) + 3.1 * f));
    }
    v[n] = v[0];
    vec2  side[5];
    for (int k = 0; k < n; ++k) side[k] = normalize(v[k + 1] - v[k]);
    float inside = 1e3, edge = 1e3, sum = 0.0, weight = 0.0;
    for (int k = 0; k < n; ++k) inside = min(inside, side[k].x * (x.y - v[k].y) - side[k].y * (x.x - v[k].x));
    vec2  y = x, lean = vec2(0.0), slope = vec2(0.0);
    float flip = 1.0;
    if (inside < 0.0) {
        for (int i = 0; i < JUMPS; ++i) {
            if (i >= jumps) break;
            // the corner on the right: the side behind it is seen from outside, the side before it is not
            float a = 0.0, b = 0.0, before = 0.0;
            int   c = 0;
            vec2  e = side[n - 1], d = y - v[n - 1];
            before = e.x * d.y - e.y * d.x;
            for (int k = 0; k < n; ++k) {
                e = side[k]; d = y - v[k];
                float s = e.x * d.y - e.y * d.x;              // above zero: on the table's side of this edge
                if (s < 0.0 && before >= 0.0) { c = k; a = -s; b = before; }
                before = s;
            }
            vec2  na = vec2(side[c].y, -side[c].x), nb = -vec2(side[(c + n - 1) % n].y, -side[(c + n - 1) % n].x);
            float s1 = min(a, b);
            vec2  n1 = flip * (a < b ? na : nb);              // the border's direction, carried back to where it began
            lean += n1 * exp(-s1 / 0.13);
            edge = min(edge, s1);
            y = 2.0 * v[c] - y;
            flip = -flip;
            float w = sin(3.14159265 * float(i + 1) / float(jumps + 1));
            w *= w;
            sum += w * length(y); weight += w;
            slope += w * flip * y / max(length(y), 1e-3);     // how the sum changes over the plane
        }
    }
    float fh = famHue(), px = view / resolution.y;
    float ring = sum / max(weight, 1e-3);                     // how far out this journey lies, on the whole
    vec3  col;
    vec2  lamp = rot2(turn) * vec2(-0.6, 0.8);
    if (inside < 0.0) {
        vec2  own = 0.5 + 0.45 * vec2(sin(3.7 * ring), cos(5.3 * ring + 1.0));
        // the picture is sheared where the journeys' lengths differ: so much finer it is, so much softer it is read
        float shear = 0.2 + length(slope) / max(weight, 1e-3) * (2.2 + 0.4 * length(x));
        float lod = clamp(log2(px * shear * 1024.0) - 0.8, 1.8, 6.0);
        vec3  photo = richOf(own + 0.2 * (rot2(2.0 * ring) * x + 0.12 * vec2(cos(0.21 * sceneTime + 3.0 * ring), sin(0.17 * sceneTime + 5.0 * ring))), lod);
        float l = luma(photo), way1 = 0.5 + 0.5 * sin(4.3 * ring + 0.6), way2 = 0.5 + 0.5 * sin(2.9 * ring + 2.0);
        vec3  tint = mix(famCol(fract(fh + 0.45), way2), famCol(fh, way2), smoothstep(0.35, 0.65, way1));
        tint = mix(tint, famLight(fh, 0.5, 0.8), smoothstep(0.7, 0.95, way2) * 0.8);
        col = mix(photo, tint * (0.2 + 1.2 * l), 0.5) * (0.75 + 0.45 * way2);
        float high = 0.55 + 0.6 * clamp(audioSwell, 0.0, 1.0);
        col *= clamp(1.0 - high * dot(lean, lamp), 0.25, 1.9);
        float joint = 0.02 + 0.022 * clamp(audioBassSlow, 0.0, 1.0);
        col *= 0.55 + 0.45 * smoothstep(joint, joint + 0.16, edge);
        col = mix(famCol(fh, 0.3) * 0.05, col, smoothstep(joint - px, joint + px, edge));
    } else {
        vec3  photo = richOf(0.5 + 0.3 * x, 1.6);
        col = mix(photo, famLight(fh, 0.4, 0.6) * (0.3 + 0.9 * luma(photo)), 0.35);
        float bevel = smoothstep(0.0, 0.2, inside);
        col *= 0.35 + 0.85 * bevel;
    }
    float jag = abs(inside);
    col = mix(famLight(fh, 0.5, 0.5) * 0.9, col, smoothstep(0.03 - px, 0.03 + px, jag));
    finish(col);
}
