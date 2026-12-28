//@doc
 * @brief RUIN MARBLE: the stone in which one sees towns.  Warm bands of mud were laid down, turned to stone, broken along steep
 * faults and healed again; here that never ends.  Three generations of faults cut the plane into blocks and blocks within
 * blocks; every block slides along its fault at a rate of its own, steadily, so that bands which ran through stand against
 * others a moment later, like roofs and towers.  Beside a fault the bands bend the way they were dragged, and white
 * spar fills the crack.  Each generation breaks what the elder one has already moved.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance  -> the blocks slide (integrated)
 *   audioBassSlow -> the cracks open, and more spar stands in them
 *   audioSwell    -> how far the bands bend at the faults
 *
 * Knobs: blockP (how large the blocks are), steepP (how steep the faults are), bandP (how broad the bands are), hueP.
//@params blockP steepP bandP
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
    float own = 6.2831853 * fract(7.3 * blockP) + 0.35 * sin(hueP);
    float pull = interpolation * smoothstep(0.03, 0.3, satOf(a)) * sin(6.2831853 * hue_of(a) - own)
               + (1.0 - interpolation) * smoothstep(0.03, 0.3, satOf(b)) * sin(6.2831853 * hue_of(b) - own);
    return fract((own + 0.7 * pull) / 6.2831853 + 2.0);
}

/**  Where a fault crosses, in blocks.
 *
 * @param i     Which fault. (in)
 * @param salt  Which generation and block. (in)
 *
 * @return
 *   Its place.
 **/
float faultAt(int i, float salt)
{
    return float(i) + 0.6 * (hash21(vec2(float(i) + 0.5, salt)) - 0.5);
}

/**  How fast a block slides: a third at the least, either way.
 *
 * @param i     The block. (in)
 * @param salt  Which generation and block. (in)
 *
 * @return
 *   The rate, -1..1.
 **/
float slipOf(int i, float salt)
{
    float a = hash21(vec2(float(i) + 0.5, salt + 41.3));
    return ((i & 1) == 0 ? 1.0 : -1.0) * (0.3 + 0.7 * a);
}

/**  Breaks the stone once: finds the block and gives back the place in the stone as it was before.
 *
 * @param q      The place. (in)
 * @param dir    The faults' direction. (in)
 * @param step1  How far they lie apart. (in)
 * @param slide  How far a block of rate one has slid. (in)
 * @param drag   How far the bands bend at a fault. (in)
 * @param salt   Which generation, and in which block of the elder one. (in)
 * @param crack  How far the nearest fault is, signed zero upwards. (out)
 * @param block  The block's number. (out)
 *
 * @return
 *   The place in the unbroken stone.
 **/
vec2 unbroken(vec2 q, float dir, float step1, float slide, float drag, float salt, out float crack, out float block)
{
    vec2  t = vec2(cos(dir), sin(dir)), n = vec2(-t.y, t.x);
    float along = dot(q, t);
    float jag = abs(fract(2.3 * along + 0.31 * salt) - 0.5) + 0.35 * abs(fract(6.1 * along + 0.7 * salt) - 0.5);      // cracks run in straight pieces
    float x = (dot(q, n) + 0.045 * jag) / step1;
    int   i = int(floor(x));
    if (x < faultAt(i, salt)) i -= 1;
    else if (x > faultAt(i + 1, salt)) i += 1;
    float lo = (x - faultAt(i, salt)) * step1, hi = (faultAt(i + 1, salt) - x) * step1;
    float mine = slipOf(i, salt), below = slipOf(i - 1, salt), above = slipOf(i + 1, salt);
    crack = min(lo, hi);
    block = float(i);
    float bent = drag * ((below - mine) * exp(-lo / 0.055) + (above - mine) * exp(-hi / 0.055));
    return q + t * (mine * slide + bent);
}

/**  A band's colour.
 *
 * @param h  The family's hue. (in)
 * @param i  The band. (in)
 *
 * @return
 *   The colour.
 **/
vec3 bandPaint(float h, float i)
{
    float a = hash11(i * 0.37 + 0.6), k = mod(i, 5.0);
    if (k < 1.0) return hsv2rgb(vec3(fract(h + 0.05 * (a - 0.5)), 0.85, 0.85));
    if (k < 2.0) return mix(vec3(1.0, 0.94, 0.82), hsv2rgb(vec3(fract(h + 0.06), 0.6, 1.0)), 0.35 + 0.3 * a);
    if (k < 3.0) return hsv2rgb(vec3(fract(h - 0.05), 0.9, 0.36 + 0.2 * a));
    if (k < 4.0) return hsv2rgb(vec3(fract(h + 0.08), 0.75, 1.0));
    return hsv2rgb(vec3(fract(h + 0.47 + 0.08 * a), 0.8, 0.3 + 0.45 * a));
}

void main()
{
    vec2  p = screenP();
    float fh = steadyHue(), px = 1.0 / resolution.y, large = 1.15 + 0.45 * clamp(blockP, 0.0, 1.0);
    vec2  q = rot2(0.12 * sin(0.02 * sceneTime + 5.0 * bandP)) * p + vec2(0.017, 0.006) * sceneTime + 3.0;
    float slide = 0.055 * sceneTime + 0.12 * audioAdvance, drag = 0.03 + 0.05 * clamp(audioSwell, 0.0, 1.0);
    float steep = 0.25 + 0.5 * clamp(steepP, 0.0, 1.0);        // how far the faults lean from upright
    float c1, c2, c3, b1, b2, b3;
    q = unbroken(q, 1.5707963 - steep, 0.46 * large, slide, drag, 1.0, c1, b1);
    q = unbroken(q, 1.5707963 + 0.9 * steep + 0.25, 0.33 * large, 0.7 * slide, 0.7 * drag, 7.0 + 3.0 * b1, c2, b2);
    float third = hash21(vec2(b1, b2) + 0.5);
    float s3 = 3.0 + 5.0 * b1 + 11.0 * b2;
    if (third < 0.45) q = unbroken(q, 1.5707963 - 0.4 * steep + 0.5 * (third - 0.2), 0.2 * large, 0.45 * slide, 0.5 * drag, s3, c3, b3);
    else { c3 = 1.0; b3 = 0.0; }
    // the bands, still soft when they were laid down
    float w = q.y + 0.04 * sin(3.1 * q.x + 1.3 * q.y) + 0.018 * sin(7.3 * q.x - 2.1 * q.y + 1.0) + 0.05 * (valueNoise2(2.7 * q) - 0.5);
    float broad = 0.085 + 0.055 * clamp(bandP, 0.0, 1.0);
    float u = w / broad;
    int   i = int(floor(u));
    if (u < faultAt(i, 99.0)) i -= 1;
    else if (u > faultAt(i + 1, 99.0)) i += 1;
    float lo = u - faultAt(i, 99.0), hi = faultAt(i + 1, 99.0) - u, f = lo / (lo + hi);
    vec3  paint = bandPaint(fh, float(i));
    float fine = 0.5 + 0.5 * sin(6.2831853 * (3.0 + floor(3.0 * hash11(float(i) + 0.9))) * f);                    // the finer layers in it
    paint *= 0.82 + 0.26 * fine * smoothstep(0.0, 0.2, min(lo, hi));
    paint = mix(paint, bandPaint(fh, float(i + 1)), 0.5 * smoothstep(0.09, 0.0, hi));
    paint = mix(paint, bandPaint(fh, float(i - 1)), 0.5 * smoothstep(0.09, 0.0, lo));
    vec3  photo = richOf(vec2(0.35 * q.x, 0.8 * q.y) + 0.13 * vec2(b1, b2), 2.3);
    vec3  col = mix(photo, paint * (0.7 + 0.45 * min(luma(photo), 2.0)), 0.89);
    float own = hash21(vec2(b1 + 0.5, b2 + 3.0 * b3));
    col *= 0.78 + 0.42 * own;                                 // every block is cut at another angle, and shines another way
    // the healed cracks: white spar, a dark seam at one side
    float open = 0.0018 + 0.0065 * clamp(audioBassSlow, 0.0, 1.0);
    vec3  spar = famLight(fh, 0.6, 0.85) * (0.6 + 0.4 * luma(richOf(1.7 * p + 0.3 * q, 1.0)));
    float crack = min(c1 - 1.6 * open, min(c2 - 0.8 * open, c3 - 0.25 * open));
    col *= 0.62 + 0.38 * smoothstep(0.0, 0.028, crack);
    col = mix(col, spar, smoothstep(px, -px, crack) * 0.9);
    float shine = dot(p, vec2(0.45, 0.89)) + 0.35 * sin(0.05 * sceneTime);
    col *= 1.0 + 0.18 * exp(-shine * shine * 9.0);
    finish(col);
}
