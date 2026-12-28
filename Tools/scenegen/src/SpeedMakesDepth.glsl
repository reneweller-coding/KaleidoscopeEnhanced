//@doc
 * @brief SPEED MAKES DEPTH: a flat pattern on which nothing is drawn but itself -- and yet pillars and balls stand there,
 * turning.  Every place of the pattern moves as fast as the surface of the body that would be there: quickly where it
 * bulges toward the eye, not at all where it turns away; and the eye builds the bodies from the speeds alone.  Freeze the
 * picture and they are all but gone.  So that nothing is stretched for ever, two copies of the pattern flow half a round
 * out of step and hand over to each other; they are mixed as heights, before the flat colours are cut out, so the
 * shapes melt into each other and no ghost is seen.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance  -> the bodies turn (integrated)
 *   audioBassSlow -> the balls grow
 *   audioSwell    -> the bodies bulge: what is near runs faster
 *   audioMidSlow  -> where the heights are cut: which colours spread and which shrink
 *
 * Knobs: bodyP (how thick the pillars are), grainP (how coarse the pattern is), foldP (a pattern of five, six, seven directions), hueP.
//@params bodyP grainP foldP
//@audio audioSwell audioBassSlow audioMidSlow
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
    float own = 6.2831853 * fract(7.3 * bodyP) + 0.35 * sin(hueP);
    float pull = interpolation * smoothstep(0.03, 0.3, satOf(a)) * sin(6.2831853 * hue_of(a) - own)
               + (1.0 - interpolation) * smoothstep(0.03, 0.3, satOf(b)) * sin(6.2831853 * hue_of(b) - own);
    return fract((own + 0.7 * pull) / 6.2831853 + 2.0);
}

/**  The pattern's height: waves from several directions, an ornament that never repeats.
 *
 * @param q     The place in the pattern, in its waves. (in)
 * @param folds How many directions. (in)
 *
 * @return
 *   The height, about -1..1.
 **/
float heightAt(vec2 q, float folds)
{
    float s = 0.0;
    for (int i = 0; i < 7; ++i) {
        if (float(i) >= folds) break;
        float a = 3.1415927 * float(i) / folds;
        s += cos(6.2831853 * dot(q, vec2(cos(a), sin(a))) + 1.7 * float(i * i));
    }
    return s / sqrt(folds);
}

/**  The pattern's four flat colours, by two heights that know nothing of each other: patches, never rings.
 *
 * @param h  The family's hue. (in)
 * @param a  Whether the first height is above its cut, 0..1. (in)
 * @param b  Whether the second one is, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 patchPaint(float h, float a, float b)
{
    vec3 deep = hsv2rgb(vec3(fract(h + 0.54), 0.85, 0.2)), cool = hsv2rgb(vec3(fract(h + 0.46), 0.78, 0.78));
    vec3 warm = hsv2rgb(vec3(fract(h), 0.88, 0.95)), pale = mix(vec3(1.0, 0.95, 0.86), hsv2rgb(vec3(fract(h + 0.08), 0.6, 1.0)), 0.3);
    return mix(mix(deep, cool, a), mix(warm, pale, a), b);
}

void main()
{
    vec2  p = screenP();
    float turn = 0.25 + 5.0 * bodyP + 0.017 * sceneTime, fh = steadyHue();
    vec2  q = rot2(turn) * p + vec2(0.021, 0.013) * sceneTime;
    float thick = 0.34 + 0.16 * clamp(bodyP, 0.0, 1.0), clock = 0.26 * sceneTime + 0.42 * audioAdvance;
    float bulge = 0.8 + 0.55 * clamp(audioSwell, 0.0, 1.0);
    // the pillars, side by side: neighbours turn against each other
    float c = floor(q.x / thick), x = 2.0 * (q.x / thick - c) - 1.0;
    float high = sqrt(max(1.0 - x * x, 0.0));
    vec2  flow = vec2(mod(c, 2.0) < 0.5 ? 1.0 : -1.0, 0.0) * high * thick;
    vec2  face = vec2(x, 0.0);
    float who = hash11(c + 0.7), rim = thick * 0.5 * (1.0 - abs(x));
    // the balls float over them, each turning its own way
    vec2  b = rot2(0.6) * q / 0.74 + vec2(0.05, -0.031) * sceneTime, cb = floor(b), db = b - cb - 0.5;
    float whoB = hash21(cb + 0.5);
    db += 0.16 * (vec2(whoB, fract(whoB * 17.0)) - 0.5);
    float rad = 0.29 + 0.05 * fract(whoB * 7.1) + 0.06 * clamp(audioBassSlow, 0.0, 1.0), r = length(db) / rad;
    float px = 1.0 / resolution.y;
    if (r < 1.0) {
        high = sqrt(1.0 - r * r);
        float dir = 6.2831853 * fract(whoB * 29.0);
        flow = 1.25 * vec2(cos(dir), sin(dir)) * high * rad * 0.74 * 1.6;
        face = transpose(rot2(0.6)) * db / rad;
        who = whoB;
        rim = (1.0 - r) * rad * 0.74;
    } else rim = min(rim * 3.0, (r - 1.0) * rad * 0.74);
    // two copies, half a round out of step
    float one = fract(clock + who), two = fract(clock + who + 0.5);
    float w1 = 1.0 - abs(2.0 * one - 1.0), w2 = 1.0 - w1;
    float grain = 2.6 - 0.9 * clamp(grainP, 0.0, 1.0), folds = 5.0 + floor(2.99 * clamp(foldP, 0.0, 1.0));
    vec2  q1 = q - flow * bulge * (one - 0.5), q2 = q - flow * bulge * (two - 0.5);
    vec2  skip = vec2(3.7, 1.9) * who;
    float even = 1.0 / sqrt(w1 * w1 + w2 * w2);
    float highA = (w1 * heightAt(q1 * grain + skip, folds) + w2 * heightAt(q2 * grain + skip + 0.31, folds)) * even;
    float highB = (w1 * heightAt(q1.yx * 0.83 * grain + 5.3 - skip, folds) + w2 * heightAt(q2.yx * 0.83 * grain + 7.7 - skip, folds)) * even;
    float cut = 0.5 * clamp(audioMidSlow, 0.0, 1.0) - 0.25, soft = 5.0 * grain * px;
    vec3  photo = w1 * richOf(0.5 + 0.7 * q1 + skip, 2.6) + w2 * richOf(0.5 + 0.7 * q2 + skip + 0.31, 2.6);
    vec3  paint = patchPaint(fh, smoothstep(cut - soft, cut + soft, highA), smoothstep(-cut - soft, soft - cut, highB));
    vec3  col = mix(photo, paint * (0.8 + 0.32 * min(luma(photo), 2.0)), 0.9);
    // the little help: a breath of light and shade
    col *= 0.8 + 0.22 * high + 0.24 * dot(face, rot2(turn) * vec2(-0.55, 0.835));
    col *= 0.72 + 0.28 * smoothstep(0.0, 0.03, rim);
    finish(col);
}
