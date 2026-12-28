//@doc
 * @brief STRATA AND BYWAYS: the plane as a country of fields.  Upright ways of ever changing width stand side by side, each
 * laid with cross strips, and each field is halved, quartered, cut in eighths -- some of them first in three.  A cut
 * comes as a hair and opens, and the two halves take on their own colours while it does; so the counts change everywhere
 * without a jump.  The ways lean to and fro in turn like the leaves of a folding screen, and run past each other, the one
 * fast, the next one slowly the other way.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance  -> the ways run (integrated)
 *   audioSwell    -> how finely the fields are cut
 *   audioBassSlow -> how deep the screen is folded
 *
 * Knobs: waysP (how broad the ways are), fieldP (how large the fields are), foldP (how far the leaves lean), hueP.
//@params waysP fieldP foldP
//@audio audioSwell audioBassSlow
//@body
/**  The hue the scene's flat colours are built on: one rolled for each appearance, pulled toward the hue of the picture's
 * mean by no more than a ninth of the circle.  The pull goes by the sine of the way between the two hues: nothing when
 * they are the same or opposite, so it never flips.  famHue() beside a mirror world works the same way about the hue knob;
 * here the hue is the appearance's own and the harmony moves it only a little, since every colour of the frame hangs on it.
 *
 * @return
 *   The hue in turns, 0..1.
 **/
float steadyHue()
{
    vec3  a = textureLod(tex0, vec2(0.5), 9.0).rgb, b = textureLod(tex1, vec2(0.5), 9.0).rgb;
    float own = 6.2831853 * fract(7.3 * waysP) + 0.35 * sin(hueP);
    float pull = interpolation * smoothstep(0.03, 0.3, satOf(a)) * sin(6.2831853 * hue_of(a) - own)
               + (1.0 - interpolation) * smoothstep(0.03, 0.3, satOf(b)) * sin(6.2831853 * hue_of(b) - own);
    return fract((own + 0.7 * pull) / 6.2831853 + 2.0);
}

/**  The side between two ways: wandering, never past its neighbours.
 *
 * @param i  Which side. (in)
 *
 * @return
 *   Its place, in ways.
 **/
float sideAt(int i)
{
    float f = float(i), a = hash11(f * 0.77 + 0.3);
    return f + 0.33 * sin((0.13 + 0.12 * a) * sceneTime + 6.2831853 * fract(a * 9.7) + 0.11 * audioAdvance);
}

/**  A field's colour.
 *
 * @param h      The family's hue. (in)
 * @param who    The field's random number, 0..1. (in)
 * @param level  How often it has been cut. (in)
 *
 * @return
 *   The colour.
 **/
vec3 fieldPaint(float h, float who, float level)
{
    float a = fract(who * 17.31), b = fract(who * 53.7);
    float turn = a < 0.5 ? 0.13 * (b - 0.5) : 0.48 + 0.16 * (b - 0.5);
    turn += 0.04 * level;
    float value = 0.45 + 0.55 * fract(who * 91.3), sat = 0.88 - 0.13 * level - 0.25 * step(0.8, b);
    return hsv2rgb(vec3(fract(h + turn), sat, value));
}

void main()
{
    float broad = 0.2 + 0.13 * clamp(waysP, 0.0, 1.0), tall = 0.44 + 0.2 * clamp(fieldP, 0.0, 1.0);
    float turn = -0.22 + 0.16 * sin(0.03 * sceneTime + 6.0 * fieldP) + 1.5707963 * floor(1.99 * waysP);
    vec2  q = rot2(turn) * screenP();
    float u = q.x / broad + 0.05 * sceneTime + 20.0;
    int   c = int(floor(u));
    if (u < sideAt(c)) c -= 1;
    else if (u > sideAt(c + 1)) c += 1;
    float lo = sideAt(c), hi = sideAt(c + 1), wide = hi - lo, x = (u - lo) / wide;            // 0..1 across the way
    float fc = float(c), who1 = hash11(fc * 1.31 + 0.7), leafUp = (c & 1) == 0 ? 1.0 : -1.0;
    float pace = leafUp * (0.035 + 0.075 * who1);
    float lean = leafUp * (0.12 + 0.3 * clamp(foldP, 0.0, 1.0) + 0.14 * clamp(audioSwell, 0.0, 1.0));
    float v = (q.y + lean * (x - 0.5) * wide * broad) / tall + pace * (0.9 * sceneTime + 1.7 * audioAdvance) / tall + 7.7 * who1;
    float cell = floor(v), f = v - cell;
    float who = hash21(vec2(fc, cell) + 0.5), px = 1.0 / resolution.y, fh = steadyHue();
    float level = 1.75 + 1.35 * sin(0.17 * sceneTime + 6.2831853 * who) + 0.9 * (clamp(audioSwell, 0.0, 1.0) - 0.4);
    float size = tall, id = who;
    vec3  paint = fieldPaint(fh, id, 0.0);
    float near1 = min(f, 1.0 - f) * size;
    for (int n = 0; n < 3; ++n) {
        float w = smoothstep(0.0, 1.0, clamp(level - float(n), 0.0, 1.0));
        if (w <= 0.0) break;
        float parts = n == 0 && fract(who * 7.9) < 0.35 ? 3.0 : 2.0;
        f *= parts;
        float j = floor(f);
        f -= j;
        size /= parts;
        id = hash11(id * 31.7 + j * 1.93 + 0.11 * float(n) + 0.37);
        paint = mix(paint, fieldPaint(fh, id, float(n + 1)), w);
        near1 = min(near1, min(f, 1.0 - f) * size + (1.0 - w) * 0.03);     // the new cut, first no more than a hair
    }
    float across = min(x, 1.0 - x) * wide * broad;
    vec2  own = vec2(fract(who * 37.1), fract(who * 71.9));
    vec3  photo = richOf(own + vec2(0.7 * (x - 0.5) * wide * broad, 0.8 * (v - cell) * tall), 2.9);
    vec3  col = mix(photo, paint * (0.68 + 0.5 * min(luma(photo), 2.0)), 0.87);
    float deep = 0.34 + 0.3 * clamp(audioBassSlow, 0.0, 1.0);
    col *= 1.0 + leafUp * deep * (1.0 - 1.1 * x * (leafUp > 0.0 ? 1.0 : 0.5));                 // the leaves turn to the light and from it
    col *= 1.0 - 0.6 * exp(-across * 26.0);
    float d = min(near1, across);
    col *= 0.7 + 0.42 * smoothstep(0.0, 0.03, d);
    col = mix(vec3(0.02) + 0.05 * famCol(fh, 0.5), col, smoothstep(0.0022, 0.0022 + 1.6 * px, d));
    finish(col);
}
