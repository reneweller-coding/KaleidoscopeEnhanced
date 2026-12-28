//@doc
 * @brief FLASHER FOLD: origami flashers.  A square hub turns and winds the whole sheet round itself in a spiral of pleats;
 * turning back it lets the sheet out again to wide, almost radial blades.  Here hubs stand in a square lattice, neighbours
 * wind opposite ways, and what one takes up the next gives away: the borders between them swing to and fro, squares
 * become octagons and octagons squares, and the plane stays covered.  That comes from the power diagram -- a place belongs to
 * the hub whose squared distance minus its weight is least -- and the pleats are straight because every one is a tangent
 * to the coil on its hub.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance  -> the winding to and fro (integrated)
 *   audioSwell    -> how steeply the pleats stand up
 *   audioBassSlow -> how much paper goes from hub to hub
 *
 * Knobs: sizeP (the hubs' distance), pleatP (how many pleats), hubP (the hubs' size), hueP.
//@params sizeP pleatP hubP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const vec2  LAMP2 = vec2(-0.59, 0.807);                        ///< The direction to the lamp, in the plane.
const float PI = 3.14159265;
float gRun;                                                    ///< The winding's clock.
float gGive;                                                   ///< How much paper changes hands.

/**  How a hub stands: let out or wound up.
 *
 * @param i  The hub's whole numbers. (in)
 *
 * @return
 *   -1 wound up .. 1 let out.
 **/
float letOut(vec2 i)
{
    float odd = i.x + i.y;
    odd -= 2.0 * floor(0.5 * odd);
    return (odd < 0.5 ? 1.0 : -1.0) * sin(gRun + 0.45 * sin(1.1 * i.x + 0.6 * i.y) + 0.35 * i.x);
}

/**  The colour of a pleat: the two kinds of hubs have sheets of their own, each with a dark and a light side.
 *
 * @param fh    The family's hue. (in)
 * @param odd   1 or -1: which kind of hub. (in)
 * @param kind  0 or 1: which side of the paper. (in)
 *
 * @return
 *   The colour.
 **/
vec3 sheetTint(float fh, float odd, float kind)
{
    if (odd > 0.0) return kind < 0.5 ? famCol(fh, 0.4) : famLight(fract(fh + 0.06), 0.5, 0.62);
    return kind < 0.5 ? famCol(fract(fh + 0.46), 0.5) : mix(famCol(fract(fh + 0.42), 0.5), vec3(1.0, 0.90, 0.72), 0.55);
}

void main()
{
    vec2  p = screenP();
    float many = 1.0 / (0.52 + 0.16 * clamp(sizeP, 0.0, 1.0)); // hubs over the screen's height
    float folds = 12.0 + 4.0 * floor(1.99 * clamp(pleatP, 0.0, 1.0));
    gRun = 0.40 * sceneTime + 0.40 * audioAdvance + 6.28 * startSeed.x;
    gGive = 0.15 + 0.055 * clamp(audioBassSlow, 0.0, 1.0);
    float slant = 0.29;
    vec2  x = rot2(slant) * p * many + vec2(0.041, 0.027) * sceneTime + 9.0 * startSeed.yz;
    // the hub this place belongs to, and how far the border is
    vec2  c0 = floor(x + 0.5), hub = c0;
    float best = 1e3, out1 = 0.0;
    for (int k = 0; k < 9; ++k) {
        vec2  i = c0 + vec2(float(k % 3) - 1.0, float(k / 3) - 1.0), d = x - i;
        float o = letOut(i), w = dot(d, d) - gGive * o;
        if (w < best) { best = w; hub = i; out1 = o; }
    }
    float rim = 1e3;
    vec2  toRim = vec2(0.0);
    for (int k = 0; k < 9; ++k) {
        vec2  i = hub + vec2(float(k % 3) - 1.0, float(k / 3) - 1.0), d = x - i, e = i - hub;
        if (k == 4) continue;
        float b = (dot(d, d) - gGive * letOut(i) - best) / (2.0 * length(e));
        if (b < rim) { rim = b; toRim = e / length(e); }
    }
    float odd = hub.x + hub.y;
    odd = odd - 2.0 * floor(0.5 * odd) < 0.5 ? 1.0 : -1.0;     // which way it winds
    vec2  q = x - hub;
    float r = length(q), ang = odd * atan(q.y, q.x), px = many / resolution.y;
    float up = 0.5 - 0.5 * out1;                               // 0 let out, 1 wound up
    float a0 = 0.088 + 0.035 * clamp(hubP, 0.0, 1.0);          // half the hub's side
    float a = 1.32 * a0 + 0.105 * up;                          // the coil's radius
    float reach = 0.5 + gGive * out1;                          // where the sheet passes to the neighbours
    float atRim = acos(clamp(a / reach, 0.0, 1.0)), spun = atRim + 2.6 * up;
    float fh = famHue();
    float lod = clamp(log2(1024.0 * 0.55 * many / resolution.y) + 0.3, 0.5, 5.0);
    vec2  lamp = rot2(slant) * LAMP2;
    float steep = 0.55 + 0.45 * clamp(audioSwell, 0.0, 1.0);
    vec3  col;
    vec2  h = rot2(odd * spun) * q;                            // the hub's own plate, turned with what it has wound up
    float dHub = max(abs(h.x), abs(h.y)) - a0;
    if (r > a) {
        // a blade: straight, a tangent to the coil
        float len = sqrt(r * r - a * a), turn = ang - (acos(a / r) - atRim);
        float g = folds * turn / (2.0 * PI), blade = floor(g), f = g - blade;
        blade -= folds * floor(blade / folds);
        float wide = 2.0 * PI / folds * (len + 0.35 * a);      // a blade's width here
        float kind = blade - 2.0 * floor(0.5 * blade), who = hash21(hub + vec2(3.7 * blade, 1.3 * blade) + 0.5);
        float slid = len + 0.42 * up;                          // the paper is drawn in along the blade
        vec3  photo = richOf(vec2(hash21(vec2(who, 29.0)), hash21(vec2(who, 71.0))) + 0.55 * vec2(slid, wide * (f - 0.5)), lod);
        photo /= 1.0 + 0.3 * luma(photo);
        vec3  tint = sheetTint(fh, odd, kind);
        col = mix(photo, tint * (0.18 + 1.2 * luma(photo)), 0.66) * (kind < 0.5 ? 0.82 : 1.10);
        // the direction across the blade, toward its high edge
        float at = odd * (ang - acos(a / r));
        vec2  across = vec2(cos(at), sin(at));
        float flat1 = smoothstep(0.0, 0.10, rim);              // toward the border the pleats lie down
        float tall = steep * (0.35 + 0.9 * smoothstep(0.5, 0.0, len)) * (0.45 + 0.75 * up) * (0.35 + 0.65 * flat1);
        vec2  slope = odd * across * tall;
        float side = dot(slope, lamp);
        col *= clamp(0.95 - 0.95 * side * odd, 0.25, 1.9) * (0.62 + 0.55 * f);
        // the higher neighbour's edge throws its shadow on it, and catches the light
        float edge = f * wide;
        col *= 1.0 - (0.55 + 0.25 * flat1) * exp(-edge / (0.030 + 0.030 * up)) * (0.35 + 0.65 * flat1);
        col += tint * 0.24 * smoothstep(0.016 + px, 0.004, wide - edge) * flat1;
        // the fold between two hubs' sheets
        float ridge = dot(toRim, lamp);
        col *= 1.0 + 0.30 * ridge * exp(-rim / 0.035);
        col *= 0.62 + 0.38 * smoothstep(0.0, 0.012 + px, rim);
        col *= 0.60 + 0.40 * smoothstep(0.0, 0.05, r - a);     // and the coil's own shade
    } else {
        // the coil: the pleats' upper edges, layer on layer
        float layer = 0.030, g = folds * (ang + spun) / (2.0 * PI) * 0.5 + (a - r) / layer;
        float n = floor(g), f = g - n;
        n -= folds * floor(n / folds);
        float who = hash21(hub + vec2(5.1 * n, 0.7 * n) + 0.5), kind = n - 2.0 * floor(0.5 * n);
        vec3  photo = richOf(vec2(who, hash21(vec2(who, 31.0))) + 0.3 * vec2(ang, r), lod + 1.0);
        photo /= 1.0 + 0.3 * luma(photo);
        vec3  tint = sheetTint(fh, odd, kind);
        col = mix(photo, tint * (0.3 + 1.0 * luma(photo)), 0.7) * (0.45 + 0.75 * sin(PI * f));
        col *= 1.0 + 0.45 * dot(q / max(r, 1e-3), lamp);
    }
    // the hub on top
    col *= 0.45 + 0.55 * smoothstep(-0.01, 0.035, dHub + 0.02 * dot(q / max(r, 1e-3), lamp));
    float who = hash21(hub + 17.5);
    vec3  photo = richOf(vec2(hash21(vec2(who, 37.0)), hash21(vec2(who, 87.0))) + 0.9 * h, lod);
    photo /= 1.0 + 0.3 * luma(photo);
    vec3  plate = mix(photo, famLight(fract(fh + (odd > 0.0 ? 0.46 : 0.0)), 0.5, 0.35) * (0.2 + 1.2 * luma(photo)), 0.60);
    vec2  nh = abs(h.x) > abs(h.y) ? vec2(sign(h.x), 0.0) : vec2(0.0, sign(h.y));
    nh = rot2(-odd * spun) * nh;
    plate *= 1.0 + 0.75 * dot(nh, lamp) * smoothstep(-0.020, -0.012, dHub);
    col = mix(col, plate, smoothstep(px, -px, dHub));
    finish(col * 1.1);
}
