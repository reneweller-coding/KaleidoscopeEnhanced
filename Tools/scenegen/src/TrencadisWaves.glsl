//@doc
 * @brief TRENCADIS WAVES: long bending benches, one behind the other, clad with broken tiles.  Waves run along the
 * benches, and the shards ride with them: large ones in the belly of a bench, small ones along its edges, every row at
 * its own length.  Each shard is a piece of a plate with a pattern of its own and lies a little askew in its bed, so it
 * takes the light at another moment than its neighbours while the wave lifts and turns it.  From bench to bench the glaze
 * changes its colours.  The joints are deep: shards are cells about jittered points, their sides true bisectors.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance  -> the waves run, the shards travel (integrated)
 *   audioSwell    -> how high the waves go
 *   audioBassSlow -> the joints open
 *
 * Knobs: benchP (how broad a bench is), waveP (short or long waves), breakP (how irregular the breaks are), hueP.
//@params benchP waveP breakP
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
    float own = 6.2831853 * fract(7.3 * benchP) + 0.35 * sin(hueP);
    float pull = interpolation * smoothstep(0.03, 0.3, satOf(a)) * sin(6.2831853 * hue_of(a) - own)
               + (1.0 - interpolation) * smoothstep(0.03, 0.3, satOf(b)) * sin(6.2831853 * hue_of(b) - own);
    return fract((own + 0.7 * pull) / 6.2831853 + 2.0);
}

const float ROW_AT[5] = float[5](0.075, 0.24, 0.5, 0.76, 0.925);        ///< Where the rows of shards lie across a bench, 0..1 ...
const float ROW_LONG[5] = float[5](0.2, 0.31, 0.47, 0.31, 0.2);       ///< ... and how long their shards are, in benches.

/**  The middle of a shard.
 *
 * @param i      Which shard of the row. (in)
 * @param r      The row, 0..4. (in)
 * @param bench  The bench. (in)
 * @param rough  How far it is out of line, 0..1. (in)
 *
 * @return
 *   Its place along and across, in benches.
 **/
vec2 shardAt(int i, int r, float bench, float rough)
{
    vec2 j = hash22(vec2(float(i) + 0.5, float(r) + 5.0 * bench + 0.5)) - 0.5;
    return vec2((float(i) + 0.5 + 0.8 * rough * j.x) * ROW_LONG[r], ROW_AT[r] + 0.42 * rough * j.y * ROW_LONG[r]);
}

/**  A glaze's colour.
 *
 * @param h      The family's hue. (in)
 * @param bench  The bench. (in)
 * @param who    The shard's random number. (in)
 *
 * @return
 *   The colour.
 **/
vec3 glazeOf(float h, float bench, float who)
{
    float k = mod(bench, 4.0), a = fract(who * 13.1), b = fract(who * 47.0);
    float base = k < 1.0 ? 0.0 : k < 2.0 ? 0.5 : k < 3.0 ? 0.1 : 0.42;
    if (a > 0.84) return mix(vec3(1.0, 0.96, 0.88), hsv2rgb(vec3(fract(h + base), 0.5, 1.0)), 0.3);
    if (a > 0.72) return hsv2rgb(vec3(fract(h + base + 0.47), 0.8, 0.75));
    return hsv2rgb(vec3(fract(h + base + 0.07 * (b - 0.5)), (0.9 - 0.25 * b), 0.55 + 0.45 * fract(who * 91.0)));
}

void main()
{
    float broad = 0.46 + 0.2 * clamp(benchP, 0.0, 1.0), fh = steadyHue();
    float turn = -0.35 + 3.1 * benchP + 0.013 * sceneTime;
    vec2  q = rot2(turn) * screenP();
    float run = 0.34 * sceneTime + 0.6 * audioAdvance;
    float k1 = 3.1 + 2.2 * clamp(waveP, 0.0, 1.0), k2 = 1.7 * k1, high = 0.07 + 0.075 * clamp(audioSwell, 0.0, 1.0);
    // the benches' edges follow two waves; what is measured across them starts from there
    float a1 = k1 * q.x - run, a2 = k2 * q.x + 0.6 * run + 1.3;
    float lift = high * (sin(a1) + 0.45 * sin(a2));
    float slope = high * (k1 * cos(a1) + 0.45 * k2 * cos(a2));
    float y = (q.y + lift) / broad + 0.045 * sceneTime + 9.0, bench = floor(y), v = y - bench;
    float way = (mod(bench, 2.0) < 0.5 ? 1.0 : -1.0) * (0.06 * sceneTime + 0.12 * audioAdvance) + 3.7 * bench;
    vec2  s = vec2(q.x / broad + way, v);
    float rough = 0.75 + 0.3 * clamp(breakP, 0.0, 1.0);
    float best = 1e3, who = 0.0;
    vec2  mid = vec2(0.0);
    for (int r = 0; r < 5; ++r) {
        int i0 = int(floor(s.x / ROW_LONG[r]));
        for (int i = -1; i <= 1; ++i) {
            vec2  c = shardAt(i0 + i, r, bench, rough), d = c - s;
            float l = dot(d, d);
            if (l < best) { best = l; mid = c; who = hash21(vec2(float(i0 + i) + 0.5, float(r) + 5.0 * bench + 9.5)); }
        }
    }
    float side = 1e3;
    vec2  toward = vec2(0.0, 1.0);
    for (int r = 0; r < 5; ++r) {
        int i0 = int(floor(s.x / ROW_LONG[r]));
        for (int i = -2; i <= 2; ++i) {
            vec2  c = shardAt(i0 + i, r, bench, rough), d = c - mid;
            float l = dot(d, d);
            if (l > 1e-6) {
                float h = dot(0.5 * (c + mid) - s, d / sqrt(l));
                if (h < side) { side = h; toward = d / sqrt(l); }
            }
        }
    }
    float ends = min(v, 1.0 - v);
    if (ends < side) { side = ends; toward = vec2(0.0, v < 0.5 ? -1.0 : 1.0); }
    float px = 1.0 / (resolution.y * broad), joint = 0.006 + 0.012 * clamp(audioBassSlow, 0.0, 1.0);
    // the bed: the bench is round, the wave tilts it, and every shard lies a little askew
    float round1 = 2.0 * v - 1.0;
    vec2  tilt = 0.75 * (vec2(fract(who * 31.0), fract(who * 77.0)) - 0.5);
    vec3  n = normalize(vec3(-0.55 * slope + tilt.x, 0.95 * round1 + tilt.y, 1.0));
    float bevel = smoothstep(joint + 0.02, joint, side);
    n = normalize(n + vec3(1.1 * toward * bevel, 0.0));
    vec3  lamp = normalize(vec3(rot2(turn) * vec2(-0.55, 0.75), 0.75));
    float lit = max(dot(n, lamp), 0.0), gloss = pow(max(dot(n, normalize(lamp + vec3(0.0, 0.0, 1.0))), 0.0), 38.0);
    vec2  own = vec2(fract(who * 17.0), fract(who * 53.0));
    vec3  photo = richOf(own + rot2(6.2831853 * fract(who * 5.3)) * (s - mid) * 0.7 * broad / 0.5, 2.1);
    vec3  glaze = glazeOf(fh, bench, who);
    vec3  col = mix(photo, glaze * (0.68 + 0.5 * min(luma(photo), 2.0)), 0.8) * (0.34 + 1.08 * lit);
    col += famLight(fh, 0.5, 0.85) * 0.5 * gloss;
    vec3  bed = mix(famCol(fh, 0.4), vec3(0.8, 0.75, 0.7), 0.75) * 0.42 * (0.25 + lit) * (0.45 + 0.55 * smoothstep(joint, 0.0, side));
    col = mix(bed, col, smoothstep(joint - px, joint + px, side));
    col *= 0.4 + 0.6 * smoothstep(0.0, 0.08, ends);
    finish(col);
}
