//@doc
 * @brief FLOATING PLANES: plain bodies of colour -- slabs, bars, discs, rings and crosses -- hover in six sheets over
 * each other and float slantwise past one another, the great ones slowly and almost as large as the picture, the small
 * ones quickly, each swaying about the one slant that all
 * share, or standing square to it.  Every sheet is an endless field of cells with one body in each, and
 * every body throws a soft shadow on all that lies below, the softer and the farther off the higher it hovers.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance  -> the sheets float on (integrated)
 *   audioBassSlow -> the great slabs and bars grow broader
 *   audioHighSlow -> the small ones grow longer
 *   audioSwell    -> the sheets rise from each other: the shadows move off
 *
 * Knobs: slantP (which way the sheets float), denseP (how many bodies), roundP (more slabs or more discs), hueP.
//@params slantP denseP roundP
//@audio audioSwell audioBassSlow audioHighSlow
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
    float own = 6.2831853 * fract(7.3 * slantP) + 0.35 * sin(hueP);
    float pull = interpolation * smoothstep(0.03, 0.3, satOf(a)) * sin(6.2831853 * hue_of(a) - own)
               + (1.0 - interpolation) * smoothstep(0.03, 0.3, satOf(b)) * sin(6.2831853 * hue_of(b) - own);
    return fract((own + 0.7 * pull) / 6.2831853 + 2.0);
}

/**  The distance to one body.
 *
 * @param q     The place from its middle, turned with it. (in)
 * @param kind  0 slab, 1 bar, 2 disc, 3 ring, 4 cross. (in)
 * @param s     Its half size, along and across. (in)
 *
 * @return
 *   The distance, below zero inside.
 **/
float bodyAt(vec2 q, int kind, vec2 s)
{
    if (kind == 2) return length(q) - s.x;
    if (kind == 3) return abs(length(q) - 0.78 * s.x) - 0.24 * s.x;
    vec2 a = abs(q), e = a - s;
    float d = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0);
    if (kind == 4) {
        vec2 g = a.yx - s;
        d = min(d, length(max(g, 0.0)) + min(max(g.x, g.y), 0.0));
    }
    return d;
}

/**  A body's colour.
 *
 * @param h  The family's hue. (in)
 * @param k  Which one, 0..5. (in)
 *
 * @return
 *   The colour.
 **/
vec3 bodyPaint(float h, int k)
{
    if (k == 0) return hsv2rgb(vec3(fract(h), 0.9, 0.95));
    if (k == 1) return hsv2rgb(vec3(fract(h + 0.5), 0.85, 0.55));
    if (k == 2) return hsv2rgb(vec3(fract(h + 0.09), 0.85, 1.0));
    if (k == 3) return hsv2rgb(vec3(fract(h + 0.55), 0.6, 0.13));
    if (k == 4) return mix(vec3(1.0, 0.96, 0.88), hsv2rgb(vec3(fract(h + 0.1), 0.5, 1.0)), 0.2);
    return hsv2rgb(vec3(fract(h + 0.42), 0.7, 0.8));
}

void main()
{
    vec2  p = screenP();
    float px = 1.0 / resolution.y, fh = steadyHue(), slant = 6.2831853 * clamp(slantP, 0.0, 1.0);
    vec3  photo0 = richOf(0.5 + 0.5 * p + 0.01 * sceneTime, 3.2);
    vec3  col = mix(photo0, hsv2rgb(vec3(fract(fh + 0.5), 0.5, 0.72)) * (0.7 + 0.4 * min(luma(photo0), 1.8)), 0.9);
    float way = 0.055 * sceneTime + 0.12 * audioAdvance;
    float swell = clamp(audioSwell, 0.0, 1.0), bassy = clamp(audioBassSlow, 0.0, 1.0), highy = clamp(audioHighSlow, 0.0, 1.0);
    vec2  lamp = vec2(-0.55, 0.835);
    for (int i = 0; i < 6; ++i) {
        float fi = float(i);
        float cellS = 1.35 * pow(0.83, fi);                     // the cells of this sheet, from 1.35 down to 0.53
        float dir = slant + (i % 2 == 0 ? 0.0 : 2.6) + 0.35 * sin(2.4 * fi);
        vec2  q = p + vec2(cos(dir), sin(dir)) * way * (0.7 + 0.32 * fi) + vec2(3.1, 1.7) * fi;
        q = rot2(slant) * q;
        vec2  g = q / cellS - 0.5, base = floor(g);
        float lift = (0.016 + 0.006 * fi) * (0.7 + 1.1 * swell), blur = 0.6 * lift + 0.004;
        vec2  shift = rot2(slant) * lamp * lift;
        for (int j = 0; j < 4; ++j) {
            vec2  c = base + vec2(float(j & 1), float(j / 2));
            float who = hash21(c + 13.7 * fi + 0.5), more = fract(who * 31.7), third = fract(who * 113.3);
            if (who > (i == 0 ? 1.1 : 0.86 - 0.075 * fi + 0.16 * clamp(denseP, 0.0, 1.0))) continue;
            vec2  mid = (c + 0.5 + 0.34 * (vec2(more, third) - 0.5)) * cellS;
            int   kind = more < 0.5 - 0.25 * clamp(roundP, 0.0, 1.0) ? 0 : more < 0.72 - 0.25 * clamp(roundP, 0.0, 1.0) ? 1 : more < 0.86 - 0.05 * clamp(roundP, 0.0, 1.0) ? 2 : more < 0.94 ? 3 : 4;
            float grow = i < 3 ? 1.0 + 0.25 * bassy : 1.0 + 0.35 * highy;
            vec2  s = kind == 0 ? vec2(0.5, 0.26 * grow + 0.12 * third) : kind == 1 ? vec2(0.58 * grow, 0.075 * (i < 3 ? grow : 1.0)) : kind == 4 ? vec2(0.44, 0.11 * grow) : vec2((0.3 + 0.1 * third) * mix(1.0, grow, 0.5));
            s *= cellS;
            float spin = (fract(who * 57.0) < 0.5 ? 0.0 : 1.5707963) + 0.3 * (third - 0.5) + 0.3 * sin((0.1 + 0.16 * more) * (sceneTime + 1.5 * audioAdvance) + 40.0 * third);
            mat2  m = rot2(spin);
            vec2  d = m * (q - mid), ds = m * (q + shift - mid);
            float shade = bodyAt(ds, kind, s), body = bodyAt(d, kind, s);
            col *= 1.0 - 0.62 * smoothstep(blur, -blur, shade);
            float in1 = smoothstep(px, -px, body);
            if (in1 > 0.0) {
                vec3 photo = richOf(vec2(more, third) + 0.6 * d + 0.5, 2.8);
                vec3 paint = bodyPaint(fh, int(5.99 * fract(who * 71.3 + 0.17 * fi)));
                vec3 c1 = mix(photo, paint * (0.75 + 0.42 * min(luma(photo), 2.0)), 0.88);
                c1 *= 0.9 + 0.22 * dot(d * m, lamp) / cellS + 0.3 * exp(body * 160.0);
                col = mix(col, c1, in1);
            }
        }
    }
    finish(col);
}
