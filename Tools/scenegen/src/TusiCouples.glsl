//@doc
 * @brief TUSI COUPLES: when a circle rolls inside one twice its size, every point of its rim runs to and fro on a straight
 * line.  In every large wheel of the plane two wheels of half its size roll side by side, set with broad studs, and each
 * stud keeps to its own slot of a star of straight slots, although nothing here turns but wheels in wheels.  In each of the
 * two lies a smaller plate that turns against it.  Neighbouring large wheels are half a round apart, so whenever a
 * stud comes to the place where two of them touch, a stud of the neighbour comes to it from the other side: they meet at
 * rest and part again, as if the one had been handed over for the other.  Wheels and studs are pieces of the photo's
 * world, carried round.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance, audioPhase -> the rolling of the large pairs (integrated)
 *   audioHarmAdvance         -> the plates on the small wheels turn on with the harmony (integrated)
 *   audioBassSlow            -> the size of the studs
 *   audioSwell               -> how wide the slots are
 *
 * Knobs: sizeP (how large the wheels are), studP (two or three studs on a wheel), slotP (how deep the slots' colour is), hueP.
//@params sizeP studP slotP
//@audio audioSwell audioHarmAdvance audioBassSlow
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

void main()
{
    float studs = 2.0 + floor(1.99 * clamp(studP, 0.0, 1.0));
    float one = 0.3 + 0.04 * (studs - 2.0) + 0.07 * clamp(sizeP, 0.0, 1.0);      // a large wheel's radius on the screen
    float lean = 0.35 + 0.01 * sceneTime;
    vec2  p = (rot2(lean) * screenP() + vec2(0.015, 0.012) * sceneTime) / one, lamp = rot2(lean) * LAMP;
    float run = 0.27 * sceneTime + 0.36 * audioAdvance + 0.18 * audioPhase;
    float run2 = 0.35 * sceneTime + 0.3 * audioAdvance + 0.7 * audioHarmAdvance;
    float px = 1.0 / (one * resolution.y);
    float fh = famHue();
    vec2  cell = floor(0.5 * p + 0.5), z = p - 2.0 * cell;
    float who = hash21(cell + 0.5);
    float big = (0.25 - 0.03 * (studs - 2.0)) * (0.78 + 0.34 * clamp(audioBassSlow, 0.0, 1.0));
    float slot = big * (0.45 + 0.25 * clamp(audioSwell, 0.0, 1.0));

    // the studs of the four wheels around: a stud in the outermost place lies half on the neighbour's plate
    float studD = -1.0, studKind = 0.0, studWho = 0.0, shade = 1.0;
    vec2  studAt = vec2(0.0), studOwn = vec2(0.0), base = floor(0.5 * p);
    for (int i = 0; i < 4; ++i) {
        vec2  g = base + vec2(float(i & 1), float(i >> 1)), q = p - 2.0 * g;
        float odd = mod(g.x + g.y, 2.0);
        for (int j = 0; j < 2; ++j) {
            float f = run + PI * odd + PI * float(j), part = 2.0 * PI / studs, off = float(j) * 0.5 * part;
            vec2  v = rot2(-f) * (q - 0.5 * vec2(cos(f), sin(f)));                // the wheel turns back by as much as it goes round
            float s = floor((atan(v.y, v.x) - off) / part + 0.5), at = s * part + off;
            vec2  b = v - 0.5 * vec2(cos(at), sin(at)), up = rot2(f) * b;         // the light stands still while the stud turns
            float d = big - length(b);
            if (d > studD) {
                studD = d;
                studKind = odd;
                studWho = hash21(g * 3.0 + vec2(mod(s + studs, studs), 7.0 * float(j)) + 0.3);
                studAt = up;
                studOwn = b;
            }
            shade = min(shade, 0.4 + 0.6 * smoothstep(-0.03, 0.09, length(up + 0.08 * lamp) - big));
        }
    }
    vec3 col;
    if (dot(z, z) > 0.985 * 0.985) {
        // the four-cornered room between the wheels, and the idler in it
        vec2  gc = floor(0.5 * p), g = p - 2.0 * gc - 1.0;
        float r = length(g), d = 0.385 - r, w2 = hash21(gc + 7.3);
        float a = (mod(gc.x + gc.y, 2.0) < 0.5 ? 1.0 : -1.0) * 1.3 * run;
        vec3  ground = skin(0.16 * p + vec2(0.05, 0.03) * run, 2.4, famCol(fh, 0.3) * 0.7, 0.6) * (0.4 + 0.5 * smoothstep(0.0, 0.12, length(z) - 0.985));
        ground *= 0.4 + 0.6 * smoothstep(-0.03, 0.07, length(g + 0.05 * lamp) - 0.385);
        vec3  idle = skin(vec2(fract(17.0 * w2), fract(91.0 * w2)) + 0.36 * (rot2(a) * g), 1.7, famCol(fract(fh + 0.55), 0.5), 0.55);
        idle *= 1.0 + 0.9 * dot(g / max(r, 1e-3), lamp) * exp(-pow(d / 0.05, 2.0));
        col = mix(ground, idle * (0.15 + 0.85 * smoothstep(0.0, 2.0 * px, d)), smoothstep(-px, px, d));
    } else {
        // the large wheel, and the two that roll in it
        float r = length(z), in1 = 0.985 - r, f = run + PI * mod(cell.x + cell.y, 2.0);
        vec2  dir = vec2(cos(f), sin(f));
        float j = dot(z, dir) > 0.0 ? 0.0 : 1.0;              // two of half its size lie side by side in it
        dir *= 1.0 - 2.0 * j;
        vec2  v = z - 0.5 * dir;
        float rv = length(v), dw = 0.5 - rv;
        if (dw < 0.0) {
            // the plate with its star of slots, one for each stud
            float part = 0.5 * PI / studs, an = atan(z.y, z.x), ds = slot - r * abs(sin(an - part * floor(an / part + 0.5)));
            col = skin(vec2(fract(17.3 * who), fract(91.7 * who)) + 0.36 * z, 1.8, famCol(fract(fh + 0.03), 0.4) * 0.8, 0.55);
            col *= 1.0 + 0.95 * dot(z / max(r, 1e-3), lamp) * exp(-pow(in1 / 0.045, 2.0));
            vec3 deep = skin(vec2(who, 0.3) + 0.15 * z, 2.5, famCol(fract(fh + 0.5), 0.3), 0.8) * (0.25 + 0.4 * clamp(slotP, 0.0, 1.0));
            col = mix(col, deep, smoothstep(-px, px, ds));
            col *= 1.0 - 0.6 * exp(-abs(ds) / 0.014);
            float fall = min(length(z - 0.5 * dir + 0.07 * lamp), length(z + 0.5 * dir + 0.07 * lamp)) - 0.5;
            col *= (0.45 + 0.55 * smoothstep(-0.03, 0.1, fall)) * (0.15 + 0.85 * smoothstep(0.0, 2.2 * px, in1));
        } else {
            // a wheel of half the size: it turns back by as much as it goes round; the plate on it turns the other way
            const float PLATE = 0.31;
            float w2 = fract(who * 31.7 + 0.37 * (j + 1.0)), in2 = rv - PLATE;
            vec2  up = v / max(rv, 1e-3), own = rot2(-f) * v, on = rot2(run2 + 6.28 * w2) * v;
            col = skin(vec2(fract(17.3 * w2), fract(91.7 * w2)) + 0.45 * own, 1.8, j < 0.5 ? famCol(fract(fh + 0.46), 0.4) : famLight(fh, 0.4, 0.55), 0.55);
            vec3 c = skin(vec2(fract(53.3 * w2), fract(29.9 * w2)) + 0.6 * on, 1.7, j < 0.5 ? famLight(fh, 0.4, 0.7) : famCol(fract(fh + 0.46), 0.6), 0.5);
            c *= 1.0 + 0.8 * dot(up, lamp) * exp(-pow(in2 / 0.03, 2.0));
            col *= 0.55 + 0.45 * smoothstep(-0.02, 0.08, length(v + 0.05 * lamp) - PLATE);
            col = mix(c, col, smoothstep(-px, px, in2));
            col *= 1.0 - 0.6 * exp(-abs(in2) / 0.008);
            col *= 1.0 + 0.95 * dot(up, lamp) * exp(-pow(dw / 0.035, 2.0));
            col *= 0.15 + 0.85 * smoothstep(0.0, 2.2 * px, dw);
        }
    }
    col *= shade;
    if (studD > -px) {
        float r = length(studAt), q = r / big, rim = 0.68;
        vec3  hue = studKind < 0.5 ? famLight(fh, 0.5, 0.8) : famCol(fract(fh + 0.46), 0.5);
        vec3  c = skin(vec2(studWho, fract(studWho * 17.0)) + 0.4 * studOwn, 1.6, hue, 0.6);
        vec2  up = studAt / max(r, 1e-3), light = rot2(lean) * LAMP;
        c *= 1.0 + 0.9 * dot(up, light) * exp(-pow(studD / 0.035, 2.0));
        c = mix(c, skin(vec2(fract(studWho * 5.0), studWho) + 0.5 * studOwn, 1.6, studKind < 0.5 ? famCol(fract(fh + 0.46), 0.5) : famLight(fh, 0.5, 0.8), 0.65), smoothstep(rim * big + px, rim * big - px, r));
        c *= 1.0 - 0.9 * dot(up, light) * exp(-pow((r - rim * big) / 0.02, 2.0));
        c *= 0.15 + 0.85 * smoothstep(0.0, 2.4 * px, studD);
        col = mix(col, c, smoothstep(-px, px, studD));
    }
    finish(col);
}
