//@doc
 * @brief ENDLESS STRETCH: a lattice of soft bodies is pulled in one direction and pressed in the other, without an end and
 * without ever tearing.  That works at one slant only, the golden one: there the stretched lattice is after a while the
 * same lattice again (the cat map takes whole numbers to whole numbers), and in between no two points ever come close.
 * So the bodies draw out, let go of one neighbour, take hold of another and round off again, in waves that cross the
 * plane, while each of them really does run on, in from two sides and out at the other two, faster the farther away.  How
 * far they are drawn out is free: a cell is what lies nearest to its point, and nearness may be measured long or round.  Four colours, by whether a
 * body's two numbers are odd or even; the map mixes three of them only among themselves, so two bodies of one colour never
 * touch, and each keeps its colour and its picture of the photo's world.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance   -> the pull (integrated)
 *   audioSwell     -> how long the bodies are drawn before they round off
 *   audioBassSlow  -> how high they bulge
 *
 * Knobs: sizeP (the bodies' size), softP (how round they are), pairP (how far the colours lie apart), hueP.
//@params sizeP softP pairP
//@audio audioSwell audioBassSlow
//@body
const vec2 PULL = vec2(0.8506508, 0.5257311);                 ///< The golden slant: along it the lattice is pulled ...
const vec2 PRESS = vec2(-0.5257311, 0.8506508);               ///< ... and along this pressed together.

/**  Where the pull has taken a point of the lattice.
 *
 * @param n      Its two whole numbers. (in)
 * @param grown  How much longer everything has become along the pull. (in)
 *
 * @return
 *   The place.
 **/
vec2 pulled(vec2 n, float grown) { return dot(n, PULL) * grown * PULL + dot(n, PRESS) / grown * PRESS; }

void main()
{
    float many = 4.9 - 1.5 * clamp(sizeP, 0.0, 1.0);          // bodies over the screen's height
    float turn = 0.7 + 0.013 * sceneTime;
    vec2  s = screenP();
    vec2  still = vec2(0.36 * cos(0.041 * sceneTime + 1.0), 0.2 * sin(0.053 * sceneTime));   // the one place that stands
    vec2  p = rot2(-turn) * (s - still) * many;
    float way = 0.085 * sceneTime + 0.16 * audioAdvance + 0.3;
    // how far the bodies here are drawn out: they are the cells of the lattice as it was that much earlier, stretched
    float wave = sin(2.6 * dot(s, vec2(0.8, 0.6)) - 0.31 * sceneTime - 0.35 * audioAdvance) + 0.6 * sin(3.4 * dot(s, vec2(-0.55, 0.83)) + 0.23 * sceneTime);
    float drawn = 0.3 + (0.17 + 0.13 * clamp(audioSwell, 0.0, 1.0)) * wave;
    float then = way - drawn;
    float lap = floor(then + 0.5), t = then - lap;            // -0.5 .. 0.5: the lattice is never far from square
    float grown = exp(0.9624237 * t);                         // the logarithm of the golden section's square
    float longer = exp(0.9624237 * drawn);
    p = pulled(p, 1.0 / longer);
    vec2  n0 = floor(pulled(p, 1.0 / grown) + 0.5), n = n0, d = vec2(0.0);
    float best = 1e3;
    for (int i = 0; i < 9; ++i) {                             // the body it belongs to: the nearest point
        vec2 c = n0 + vec2(float(i - i / 3 * 3), float(i / 3)) - 1.0, v = p - pulled(c, grown);
        if (dot(v, v) < best) { best = dot(v, v); n = c; d = v; }
    }
    // its outline: all the walls toward the neighbours, smoothly joined
    float soft = 0.035 + 0.06 * clamp(softP, 0.0, 1.0), sum = 0.0;
    vec2  lean = vec2(0.0);
    for (int i = 0; i < 25; ++i) {
        if (i == 12) continue;
        vec2  c = pulled(vec2(float(i - i / 5 * 5), float(i / 5)) - 2.0, grown);
        float l = length(c);
        vec2  g = pulled(c / l, 1.0 / longer);                // the wall's direction on the screen
        float k = length(g), h = (0.5 * l - dot(d, c) / l) / k, w = exp(-h / soft);
        sum += w;
        lean += w * g / k;
    }
    float deep = -soft * log(max(sum, 1e-9));
    lean /= max(sum, 1e-9);
    // its name for ever: the numbers it had before all the laps, by twos and by fives
    ivec2 two = ivec2(n - 2.0 * floor(n / 2.0)), five = ivec2(n - 5.0 * floor(n / 5.0));
    int   l3 = int(lap) + 30, l10 = l3;
    l3 -= l3 / 3 * 3;
    l10 -= l10 / 10 * 10;
    for (int i = 0; i < 2; ++i) if (i < l3) { two = ivec2(two.x + two.y, two.x); two -= two / 2 * 2; }
    for (int i = 0; i < 9; ++i) if (i < l10) { five = ivec2(five.x + 4 * five.y, 4 * five.x + 2 * five.y); five -= five / 5 * 5; }
    float kind = float(two.x + 2 * two.y);
    float who = hash21(vec2(float(five.x) + 5.0 * kind, float(five.y)) + 13.0);
    float fh = famHue(), px = many / resolution.y, apart = 0.2 + 0.3 * clamp(pairP, 0.0, 1.0);
    float uvScale = 0.3, high = 0.55 + 0.55 * clamp(audioBassSlow, 0.0, 1.0);
    // the picture lies on the bulge, drawn out with the body
    vec2  on = pulled(d, sqrt(longer));
    float dome = clamp(deep / 0.42, 0.0, 1.0);
    vec3  photo = richOf(vec2(fract(who * 17.3), fract(who * 91.7)) + rot2(6.2831853 * fract(who * 41.3)) * on * uvScale * (1.0 + 0.5 * (1.0 - dome)), clamp(log2(1024.0 * uvScale * px) + 0.4, 0.4, 5.0));
    float lum = luma(photo);
    vec3  tint = kind < 0.5 ? famLight(fh, 0.5, 0.75) : kind < 1.5 ? famCol(fh, 0.2) : kind < 2.5 ? famCol(fract(fh + apart), 0.5) : famCol(fract(fh + 0.5 * apart), 0.7) * 0.42;
    vec3  col = mix(photo, tint * (0.22 + 1.25 * lum), 0.6);
    vec2  nw = rot2(turn) * lean;
    float flank = 1.0 - smoothstep(0.0, 0.34, deep);
    col *= clamp(1.0 + high * dot(nw, vec2(-0.6, 0.8)) * flank * 1.15, 0.2, 2.0);
    col *= 0.6 + 0.4 * smoothstep(0.0, 0.12, deep);
    float gap = 0.012;
    vec3  ground = famCol(fh, 0.4) * 0.05;
    col = mix(ground, col, smoothstep(gap - px, gap + px, deep));
    finish(col);
}
