//@doc
 * @brief CAIRO PENTAGON DRIFT: the pentagons that pave Cairo's streets, not as one tiling but as a whole family that
 * flows through itself.  Every square of a hidden lattice holds a short bar, by turns lying and standing, whose ends are
 * tied to the square's corners; the four fields round the bar join with those of the next squares into pentagons.  Only
 * the bars' lengths change, as waves that cross the plane: where they are short the floor is a lattice of slanted squares,
 * where they are middling it is Cairo, where they are long it is a weave of bricks; and where a bar shrinks to a point it
 * opens again at a right angle, and the four tiles round it change their neighbours.  There is no gap at any moment,
 * whatever the lengths.  Four directions, four tones; no two of one tone touch along an edge.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance   -> the waves that change the bars (integrated)
 *   audioSwell     -> how far the bars open: from almost square tiles to long bricks
 *   audioBassSlow  -> how deep the joints are cut
 *
 * Knobs: sizeP (the tiles' size), waveP (how long the waves are), toneP (how far the tones lie apart), hueP.
//@params sizeP waveP toneP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
/**  The bar of a square: its half length, above zero where it lies, below zero where it stands.
 *
 * @param cell   The square. (in)
 * @param drift  The floor's way over the screen, in squares. (in)
 *
 * @return
 *   The signed half length, -0.5 .. 0.5.
 **/
float barOf(vec2 cell, vec2 drift)
{
    vec2  at = cell + 0.5 - drift;                            // where it is on the screen: the waves are laid out there
    float wide = 0.36 - 0.17 * clamp(waveP, 0.0, 1.0);
    float t = 0.24 * sceneTime + 0.42 * audioAdvance;
    float s = sin(wide * dot(at, vec2(0.86, 0.5)) - t) + 0.45 * sin(1.3 * wide * dot(at, vec2(-0.45, 0.89)) - 0.71 * t + 6.2831853 * startSeed.x);
    float full = 0.43 + 0.06 * clamp(audioSwell, 0.0, 1.0);
    float even = mod(cell.x + cell.y, 2.0) < 0.5 ? 1.0 : -1.0;
    return even * full * s / sqrt(0.3 + s * s);
}

/**  The nearest joint of one square.
 *
 * @param f  The place, from the square's middle. (in)
 * @param b  The square's bar (barOf()). (in)
 *
 * @return
 *   xy the way from the nearest joint to the place, z its length.
 **/
vec3 jointOf(vec2 f, float b)
{
    vec2  g = b < 0.0 ? f.yx : f;
    float h = abs(b);
    vec2  q = abs(g);                                         // a quarter is enough: the bar and one tie
    vec2  onBar = vec2(max(q.x - h, 0.0), q.y);
    vec2  tie = vec2(0.5 - h, 0.5), from = q - vec2(h, 0.0);
    vec2  onTie = from - tie * clamp(dot(from, tie) / dot(tie, tie), 0.0, 1.0);
    vec2  v = dot(onBar, onBar) < dot(onTie, onTie) ? onBar : onTie;
    v *= vec2(g.x < 0.0 ? -1.0 : 1.0, g.y < 0.0 ? -1.0 : 1.0);
    v = b < 0.0 ? v.yx : v;
    return vec3(v, length(v));
}

void main()
{
    float many = 4.4 - 1.3 * clamp(sizeP, 0.0, 1.0);          // squares over the screen's height
    float lean = 0.4 + 0.017 * sceneTime;
    vec2  drift = vec2(0.13, 0.05) * sceneTime + vec2(0.16, -0.1) * audioAdvance;
    vec2  q = rot2(-lean) * screenP() * many + drift;
    vec2  cell = floor(q), f = q - cell - 0.5;
    float b = barOf(cell, drift);
    vec2  g = b < 0.0 ? f.yx : f;
    float h = abs(b);
    float roof = (abs(g.x) - h) * 0.5 / max(0.5 - h, 1e-3);   // the tie's height here
    bool  over = abs(g.y) > max(roof, 0.0);                   // above or below the bar, or beside it
    vec2  to = over ? vec2(0.0, g.y < 0.0 ? -1.0 : 1.0) : vec2(g.x < 0.0 ? -1.0 : 1.0, 0.0);
    if (b < 0.0) to = to.yx;                                  // the tile lies across this edge of the square
    vec2  mid = cell + 0.5 + 0.5 * to;                        // the edge's middle: the tile's place and its name
    float bn = barOf(cell + to, drift);
    vec3  j1 = jointOf(f, b), j2 = jointOf(f - to, bn);
    vec3  j = j1.z < j2.z ? j1 : j2;
    bool  up = abs(to.x) < 0.5;                               // it lies across a level edge
    vec2  low = up ? vec2(cell.x, mid.y - 0.5) : vec2(mid.x - 0.5, cell.y);
    float par = mod(low.x + low.y, 2.0);
    float who = hash21(2.0 * mid + 31.0);
    vec2  d = q - mid;
    // the picture turns with the tile, as its long side changes
    float swing = (b - bn) * (up ? 1.0 : -1.0) * 1.6;
    float fh = famHue(), px = many / resolution.y;
    float uvScale = 0.27;
    vec3  photo = richOf(vec2(fract(who * 17.3), fract(who * 91.7)) + rot2(swing + 6.2831853 * fract(who * 41.3)) * d * uvScale, clamp(log2(1024.0 * uvScale * px) + 0.4, 0.4, 5.0));
    float l = luma(photo), apart = 0.3 + 0.2 * clamp(toneP, 0.0, 1.0);
    // one family for the tiles across the level edges, the other for those across the upright ones: two streams that cross
    vec3  warm = famCol(fh, 0.2), cold = famCol(fract(fh + apart), up ? 0.5 : par < 0.5 ? 0.5 : 0.9);
    warm *= sqrt(warm); cold *= sqrt(cold);                   // deeper than the family's light tones: a bright photo bleaches them
    vec3  tint = up ? (par < 0.5 ? warm : famLight(fh, 0.7, 0.45) * 0.9) : cold * (par < 0.5 ? 0.85 : 0.4);
    vec3  col = mix(photo * (up ? 0.85 : 0.6), tint * (0.22 + 1.1 * l), 0.76);
    // an inlay runs round inside every tile, in the other family's colour
    float inlay = smoothstep(0.115 - px, 0.115 + px, j.z) * smoothstep(0.165 + px, 0.165 - px, j.z);
    vec3  other = up ? cold * 0.6 : famLight(fh, 0.4, 0.3) * 0.85;
    col = mix(col, other * (0.45 + 0.7 * l), 0.85 * inlay);
    // a plate with a broad slanted edge, lit from the upper left
    float cutDeep = 0.75 + 0.5 * clamp(audioBassSlow, 0.0, 1.0);
    float bev = 0.075;
    vec2  nw = rot2(lean) * (-j.xy / max(j.z, 1e-4));         // the edge falls away toward the joint
    float edge = 1.0 - smoothstep(0.7 * bev, 1.15 * bev, j.z);
    col *= 1.0 + 0.62 * cutDeep * edge * dot(nw, vec2(-0.6, 0.8));
    col *= 1.0 + 0.3 * dot(rot2(lean) * d, vec2(-0.6, 0.8));
    float gap = 0.016 + 0.018 * clamp(audioBassSlow, 0.0, 1.0);
    col = mix(famCol(fh, 0.4) * 0.05, col, smoothstep(gap - px, gap + px, j.z));
    finish(col);
}
