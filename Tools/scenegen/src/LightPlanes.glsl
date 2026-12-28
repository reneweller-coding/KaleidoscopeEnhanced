//@doc
 * @brief LIGHT PLANES: a plane broken by beams of light and shade.  Each of thirteen straight edges cuts right through the
 * picture: sharp on its one side, fading on the other, it lifts or lowers the tone of all it covers, turns its colour and
 * shoves the world behind it a little, as a pane of glass does.  Where edges cross, large facets stand, and every edge
 * goes on through all of them.  Shade is cool, light is warm, so the tone alone paints the whole.  The edges glide and
 * turn, each at its own rate; one that has crossed the picture has faded, and comes back as another.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance  -> the edges glide on (integrated)
 *   audioSwell    -> how far a beam reaches before it fades: small facets when quiet, long planes when loud
 *   audioBassSlow -> how far the panes shove the world behind them
 *
 * Knobs: archP (the edges' directions: a town, a crystal, a fan), reachP (the beams' reach), glassP (the panes' shove), hueP.
//@params archP reachP glassP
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
    float own = 6.2831853 * fract(7.3 * archP) + 0.35 * sin(hueP);
    float pull = interpolation * smoothstep(0.03, 0.3, satOf(a)) * sin(6.2831853 * hue_of(a) - own)
               + (1.0 - interpolation) * smoothstep(0.03, 0.3, satOf(b)) * sin(6.2831853 * hue_of(b) - own);
    return fract((own + 0.7 * pull) / 6.2831853 + 2.0);
}

/**  The colour of a tone: cool deep shade, over a middle ground, to warm light.
 *
 * @param h  The family's hue. (in)
 * @param t  The tone, 0 dark .. 1 light. (in)
 *
 * @return
 *   The colour.
 **/
vec3 toneOf(float h, float t)
{
    vec3 night = hsv2rgb(vec3(fract(h + 0.52), 0.85, 0.16)), shade = hsv2rgb(vec3(fract(h + 0.46), 0.75, 0.55));
    vec3 warm = hsv2rgb(vec3(fract(h), 0.78, 0.92)), light = mix(vec3(1.0, 0.95, 0.85), warm, 0.22);
    vec3 c = mix(night, shade, smoothstep(0.0, 0.36, t));
    c = mix(c, warm, smoothstep(0.34, 0.66, t));
    return mix(c, light, smoothstep(0.62, 1.0, t));
}

void main()
{
    vec2  p = screenP();
    float px = 1.0 / resolution.y, fh = steadyHue();
    float way = 0.32 * sceneTime + 0.75 * audioAdvance;
    float reach = 0.2 + 0.25 * clamp(reachP, 0.0, 1.0) + 0.28 * clamp(audioSwell, 0.0, 1.0);
    float shove = 0.05 + 0.08 * clamp(glassP, 0.0, 1.0) + 0.09 * clamp(audioBassSlow, 0.0, 1.0);
    float wide = 0.55 + 0.85 * clamp(archP, 0.0, 1.0);            // how far the three directions stand apart
    float tone = 0.0, hue = 0.0, rim = 0.0;
    vec2  off = vec2(0.0);
    for (int i = 0; i < 13; ++i) {
        float fi = float(i);
        float c = way * (0.055 + 0.05 * hash11(fi + 0.7)) + hash11(fi * 1.9 + 3.3) + 0.0769 * fi;
        float k = floor(c), g = c - k;
        float who = hash21(vec2(k, fi) + 0.5), more = hash21(vec2(fi, k) + 31.5);
        float dir = 0.35 + 4.3 * reachP + wide * (float(i % 3) - 1.0) + 0.34 * (who - 0.5) + 0.5 * (more - 0.5) * g + (i % 2 == 0 ? 0.0 : 3.1415927);
        vec2  n = vec2(cos(dir), sin(dir));
        float d = dot(p, n) - 2.5 * (g - 0.5);
        float life = smoothstep(0.0, 0.16, g) * smoothstep(1.0, 0.84, g);
        float fall = exp(-max(d, 0.0) / (reach * (0.6 + 1.0 * more))) * life;
        float cover = smoothstep(-px, px, d) * fall, pane = step(0.0, d) * fall;
        float sign1 = i % 3 == 1 ? -1.0 : 1.0;
        tone += sign1 * (0.38 + 0.34 * who) * cover;
        hue += (more - 0.5) * 0.2 * cover;
        off += pane * shove * vec2(-n.y, n.x) * (who > 0.5 ? 1.0 : -1.0) + pane * 0.6 * shove * n;
        rim += life * exp(-abs(d) / (1.5 * px)) * (0.5 + 0.5 * who);
    }
    vec2  uv = 0.5 + 0.62 * p + off + 0.12 * vec2(sin(0.017 * sceneTime), cos(0.013 * sceneTime));
    vec3  photo = min(richOf(uv, 2.8), vec3(1.8));
    float l = min(luma(photo), 2.0);
    float t = clamp(0.42 + 0.66 * tone + 0.05 * (l - 0.8), 0.0, 1.0);
    vec3  tint = toneOf(fract(fh + hue), t);
    vec3  col = mix(photo * (0.2 + 1.2 * t), tint * (0.82 + 0.26 * l), 0.9);
    col = mix(col, toneOf(fh, min(t + 0.4, 1.0)), 0.75 * clamp(rim, 0.0, 1.0));      // the panes' edges catch the light
    finish(col);
}
