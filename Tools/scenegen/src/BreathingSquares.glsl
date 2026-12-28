//@doc
 * @brief BREATHING SQUARES: big squares turn quite evenly, and yet they seem to swell and shrink.  The cause are the
 * covers before them, which hide the squares' corners: in the cross-shaped gap between four covers one sees only how far
 * a square reaches there -- little while one of its sides stands across the gap, much while a corner passes.  A slow
 * wave runs over the plane in which the covers draw together: there the squares stand free and are plainly seen to turn,
 * and as the covers close again the same squares begin to breathe.  Three things lie over each other and no more: a dark
 * ground, the turning squares in one pair of colours, the covers in another.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance  -> the squares turn, the wave of the covers travels (integrated)
 *   audioBassSlow -> the squares grow in their cells
 *   audioSwell    -> the covers draw together, the gaps open
 *
 * Knobs: sizeP (the cells' size), innerP (how large the inner square is), coverP (square covers or round ones), hueP.
//@params sizeP innerP coverP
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
    float own = 6.2831853 * fract(7.3 * sizeP) + 0.35 * sin(hueP);
    float pull = interpolation * smoothstep(0.03, 0.3, satOf(a)) * sin(6.2831853 * hue_of(a) - own)
               + (1.0 - interpolation) * smoothstep(0.03, 0.3, satOf(b)) * sin(6.2831853 * hue_of(b) - own);
    return fract((own + 0.7 * pull) / 6.2831853 + 2.0);
}

/**  A piece of flat material: plain colour with a little of the world in it.
 *
 * @param paint Its colour. (in)
 * @param uv    Its piece of the world. (in)
 *
 * @return
 *   The colour.
 **/
vec3 boardAt(vec3 paint, vec2 uv)
{
    return paint * (0.88 + 0.19 * min(luma(richOf(uv, 2.8)), 1.8));
}

/**  How far a place is from a square with rounded corners.
 *
 * @param d     The place from its middle. (in)
 * @param half1 Half its side. (in)
 * @param bend  Its corners' radius. (in)
 *
 * @return
 *   The distance, negative inside.
 **/
float squareAt(vec2 d, float half1, float bend)
{
    vec2 a = abs(d) - half1 + bend;
    return length(max(a, 0.0)) + min(max(a.x, a.y), 0.0) - bend;
}

/**  How large the cover on a cell's corner is just now: a slow wave over the plane draws them together.
 *
 * @param cc The cover's cell. (in)
 *
 * @return
 *   Half its side, in cells.
 **/
float coverSize(vec2 cc)
{
    float open = 0.5 + 0.5 * sin(dot(cc, vec2(0.9, 0.55)) - 0.17 * sceneTime - 0.22 * audioAdvance);
    return 0.4 - 0.17 * smoothstep(0.35, 1.0, open) - 0.05 * clamp(audioSwell, 0.0, 1.0);
}

/**  How a cell's square stands: neighbours turn against each other.
 *
 * @param c    The cell. (in)
 * @param spin How far the squares have turned. (in)
 *
 * @return
 *   The turn.
 **/
mat2 squareTurn(vec2 c, float spin)
{
    float odd = mod(c.x + c.y, 2.0);
    return rot2((odd > 0.5 ? spin : -spin) + 0.7853982 * odd);
}

void main()
{
    float size = 0.5 + 0.16 * clamp(sizeP, 0.0, 1.0), px = 1.0 / (resolution.y * size), fh = steadyHue();
    float turn = 0.4 + 4.0 * sizeP + 0.012 * sceneTime;
    vec2  q = rot2(turn) * screenP() / size + vec2(0.05, 0.07) * sceneTime, lamp = rot2(turn) * vec2(-0.55, 0.835);
    float spin = 0.5 * sceneTime + 0.95 * audioAdvance, half1 = 0.315 + 0.035 * clamp(audioBassSlow, 0.0, 1.0);
    float round1 = smoothstep(0.45, 0.8, coverP);
    // the soft shadows reach into the next cells: the nearest one of four throws it
    vec2  at = q + 0.045 * lamp, a0 = floor(at - 0.5), over = q + 0.5 + 0.075 * lamp, o0 = floor(over - 0.5);
    float low = 9.0, shade = 9.0;
    for (int i = 0; i < 4; ++i) {
        vec2  n = vec2(float(i & 1), float(i >> 1)), ca = a0 + n, co = o0 + n;
        float size1 = coverSize(co);
        low = min(low, squareAt(squareTurn(ca, spin) * (at - ca - 0.5), half1, 0.012));
        shade = min(shade, squareAt(over - co - 0.5, size1, mix(0.03, size1, round1)));
    }
    // the ground
    vec3  col = boardAt(hsv2rgb(vec3(fract(fh + 0.56), 0.85, 0.2)), 0.5 + 0.2 * q);
    // the turning squares: one to a cell, neighbours against each other
    vec2  c = floor(q), d = q - c - 0.5;
    float odd = mod(c.x + c.y, 2.0);
    vec2  e = squareTurn(c, spin) * d;
    float s = squareAt(e, half1, 0.012), in1 = squareAt(e, half1 * (0.42 + 0.22 * clamp(innerP, 0.0, 1.0)), 0.008);
    col *= 1.0 - 0.7 * smoothstep(0.1, -0.1, low);
    vec3  warm = hsv2rgb(vec3(fract(fh), 0.9, 1.0)), pale = mix(vec3(1.0, 0.95, 0.86), hsv2rgb(vec3(fract(fh + 0.07), 0.6, 1.0)), 0.3);
    vec2  uv = vec2(hash21(c + 0.5), hash21(c + 7.5)) + 0.35 * e;
    vec3  mine = mix(boardAt(odd > 0.5 ? pale : warm, uv), boardAt(odd > 0.5 ? warm : pale, uv + 0.3), smoothstep(px, -px, in1));
    mine *= 1.0 + 0.3 * dot(normalize(d + 1e-4), lamp) * smoothstep(-0.03, 0.0, s);
    col = mix(col, mine, smoothstep(px, -px, s));
    // the covers: on the cells' corners, each as large as the wave just lets it be
    vec2  g = q + 0.5, cc = floor(g), f = g - cc - 0.5;
    float whoC = mod(cc.x + cc.y, 2.0);
    float rad = coverSize(cc), cover = squareAt(f, rad, mix(0.03, rad, round1));
    col *= 1.0 - 0.72 * smoothstep(0.13, -0.09, shade);
    vec3  cool = hsv2rgb(vec3(fract(fh + 0.5), 0.78, 0.8)), deep = hsv2rgb(vec3(fract(fh + 0.44), 0.8, 0.5));
    vec3  top = boardAt(whoC > 0.5 ? cool : deep, vec2(hash21(cc + 3.5), hash21(cc + 11.5)) + 0.35 * f);
    top *= 0.94 + 0.3 * dot(f, lamp) / rad * (0.35 + 0.65 * smoothstep(-0.05, 0.0, cover));
    col = mix(col, top, smoothstep(px, -px, cover));
    finish(col);
}
