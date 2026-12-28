//@doc
 * @brief BREATHING PINWHEELS: four oblongs round a small square, all over the plane.  Every square of a chessboard grows
 * long, by turns lying and standing, at the cost of its neighbours, and where four of them meet a small square opens
 * between them; it grows, the four oblongs run thinner and thinner, and when they are gone the small squares are the
 * chessboard, and grow long in their turn.  So every tile is born as a point, becomes a square, an oblong, a blade, and
 * is gone, for ever, and at every moment the plane is covered exactly.  The breath crosses the plane as a wave: here the
 * squares are just opening while they close over there; the tiles' edges bend a little on that slope.  Every tile is a
 * stepped frame round a piece of the photo's world.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance   -> the breath (integrated)
 *   audioSwell     -> how far the wave reaches: all of one age, or old and young side by side
 *   audioBassSlow  -> how deep the frames are stepped
 *
 * Knobs: sizeP (the chessboard's squares), stepsP (how broad the frames are), pairP (how far the colours lie apart), hueP.
//@params sizeP stepsP pairP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
void main()
{
    float many = 3.9 - 1.3 * clamp(sizeP, 0.0, 1.0);          // squares over the screen's height
    vec2  p = screenP();
    float lean = 0.3 + 0.02 * sceneTime;
    vec2  q = rot2(-lean) * p * many + vec2(0.05, -0.07) * sceneTime + vec2(0.1, 0.06) * audioAdvance;
    // the breath: which half of a life it is here, and how far it has come
    float wave = sin(2.3 * dot(p, vec2(0.8, 0.6)) + 0.13 * sceneTime + 6.2831853 * startSeed.x) + sin(1.9 * dot(p, vec2(-0.5, 0.86)) - 0.17 * sceneTime);
    float age = 0.11 * sceneTime + 0.2 * audioAdvance + (0.13 + 0.12 * clamp(audioSwell, 0.0, 1.0)) * wave + 8.0;
    float gen = floor(age), e = 0.5 * (age - gen);
    int   lap = int(gen);
    vec2  shift = (lap & 1) == 1 ? vec2(0.5) : vec2(0.0);     // the two chessboards that take turns
    vec2  g = q + shift;
    vec2  node = floor(g + 0.5), d = g - node;
    vec2  mid = node, size = vec2(e);
    float born = gen;
    if (max(abs(d.x), abs(d.y)) > e) {                        // not in a small square: in which oblong?
        vec2 base = floor(g);
        born = float(lap - 1);
        for (int i = 0; i < 5; ++i) {
            vec2 c = base + (i == 0 ? vec2(0.0) : i == 1 ? vec2(1.0, 0.0) : i == 2 ? vec2(-1.0, 0.0) : i == 3 ? vec2(0.0, 1.0) : vec2(0.0, -1.0));
            bool lies = mod(c.x + c.y + float(lap / 2), 2.0) < 0.5;
            vec2 s = lies ? vec2(0.5 + e, 0.5 - e) : vec2(0.5 - e, 0.5 + e);
            vec2 v = abs(g - c - 0.5);
            if (v.x <= s.x + 1e-5 && v.y <= s.y + 1e-5) { mid = c + 0.5; size = s; break; }
        }
    }
    d = g - mid;
    vec2  site = floor(2.0 * (mid - shift) + 0.5);            // its place and its birth: its name for life
    float who = hash21(site + vec2(37.0, 11.0) * (born - 5.0 * floor(born / 5.0)) + 3.0);
    float four = mod(site.x, 2.0) + 2.0 * mod(floor(0.5 * (site.x + site.y)), 2.0);
    vec2  in1 = size - abs(d);                                // how far the edges are, across and up
    float deep = min(in1.x, in1.y);
    vec2  n = in1.x < in1.y ? vec2(d.x < 0.0 ? -1.0 : 1.0, 0.0) : vec2(0.0, d.y < 0.0 ? -1.0 : 1.0);
    float fh = famHue(), px = many / resolution.y;
    float apart = 0.2 + 0.3 * clamp(pairP, 0.0, 1.0);
    float uvScale = 0.3;
    float turn = 1.5707963 * floor(4.0 * fract(who * 41.3)) + 1.1 * (size.x - size.y);
    vec3  photo = richOf(vec2(fract(who * 17.3), fract(who * 91.7)) + rot2(turn) * d * uvScale, clamp(log2(1024.0 * uvScale * px) + 0.3, 0.4, 5.0));
    float l = luma(photo);
    vec3  tint = four < 0.5 ? famCol(fh, 0.2) : four < 1.5 ? famLight(fh, 0.6, 0.7) : four < 2.5 ? famCol(fract(fh + apart), 0.5) : famCol(fract(fh + 0.5 * apart), 0.7) * 0.4;
    vec3  col = mix(photo, tint * (0.2 + 1.3 * l), 0.6);
    // the steps of the frame go down to a plate in the middle
    float step1 = 0.075 + 0.05 * clamp(stepsP, 0.0, 1.0);
    float t = deep / step1, k = min(floor(t), 2.0), part = t - k;
    vec3  frame = k < 0.5 ? tint * 0.85 : fract(who * 7.7) < 0.5 ? famCol(fract(fh + apart), 0.4) * 0.6 : famLight(fh, 0.4, 0.5) * 0.7;
    col = mix(mix(frame, col, 0.4) * 0.95, col, smoothstep(2.0 * step1 - px, 2.0 * step1 + px, deep));
    float high = 0.45 + 0.5 * clamp(audioBassSlow, 0.0, 1.0);
    vec2  nw = rot2(lean) * n;
    float lit = dot(nw, vec2(-0.6, 0.8));
    float slope = (1.0 - smoothstep(0.12, 0.3, part)) * (k > 0.5 ? -1.0 : 1.0);
    col *= 1.0 + high * lit * slope;
    if (k > 1.5) col *= 1.0 - 0.45 * exp(-(deep - 2.0 * step1) / 0.05) * smoothstep(-0.2, 0.9, lit);
    float gap = 0.012;
    col = mix(famCol(fh, 0.4) * 0.05, col, smoothstep(gap - px, gap + px, deep));
    finish(col);
}
