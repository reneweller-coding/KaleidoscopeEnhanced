//@doc
 * @brief HYPAR PLEATS: the famous paper folded along concentric squares, which throws itself into a saddle -- a whole
 * field of them, joined at their rims.  The pleats travel without end: they are born in the middle of one square, run
 * outwards, cross the rim and close in on the middle of the next.  That goes without a seam because the distance to one
 * middle and to the next make one number that simply counts on across the rim.  Meanwhile each saddle swings through flat
 * into its opposite.  Seen aslant: every pixel's ray is followed to the paper, so the ridges really hide the valleys.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance  -> the pleats' way and the swing of the saddles (integrated)
 *   audioSwell    -> how far the saddles bend
 *   audioBassSlow -> how deep the pleats are folded
 *
 * Knobs: sizeP (the squares' size), pleatP (how many pleats a square has), leanP (how flat one looks across), hueP.
//@params sizeP pleatP leanP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const vec3 LAMP = vec3(-0.52, 0.60, 0.608);                    ///< The direction to the lamp.
float gCell;                                                   ///< A square's size.
float gPleats;                                                 ///< Pleats from the middle to the rim.
float gRun;                                                    ///< The pleats' way.
float gBend;                                                   ///< The saddles' height.
float gFold;                                                   ///< The pleats' depth.
float gSwing;                                                  ///< The saddles' clock.

/**  The number that counts the pleats: from one square's middle over the rim to the next one's.
 *
 * @param x  The place on the plane. (in)
 * @param u  The place in its square, -1..1. (out)
 * @param s  1: pleats are born here, -1: they end here. (out)
 *
 * @return
 *   The count, with the pleats' way in it.
 **/
float countAt(vec2 x, out vec2 u, out float s)
{
    vec2  c = x / gCell, i = floor(c);
    u = 2.0 * (c - i) - 1.0;
    float odd = i.x + i.y;
    odd -= 2.0 * floor(0.5 * odd);
    s = odd < 0.5 ? 1.0 : -1.0;
    float d = max(abs(u.x), abs(u.y));
    return gPleats * (odd < 0.5 ? d : 2.0 - d) - gRun;
}

/**  The paper's height over a place.
 *
 * @param x  The place. (in)
 *
 * @return
 *   The height in screen heights.
 **/
float paperHigh(vec2 x)
{
    vec2  u;
    float s, n = countAt(x, u, s);
    float swing = sin(gSwing + 2.1 * x.x - 1.3 * x.y);
    return gBend * swing * s * u.x * u.y + gFold * (abs(fract(n) - 0.5) * 4.0 - 1.0);
}

void main()
{
    vec2  p = screenP();
    gCell = 0.56 + 0.26 * clamp(sizeP, 0.0, 1.0);
    gPleats = 3.0 + floor(2.99 * clamp(pleatP, 0.0, 1.0));
    gRun = 0.20 * sceneTime + 0.32 * audioAdvance;
    gSwing = 0.24 * sceneTime + 0.30 * audioAdvance + 6.28 * startSeed.z;
    gBend = gCell * (0.24 + 0.12 * clamp(audioSwell, 0.0, 1.0));
    gFold = gCell / gPleats * (0.085 + 0.06 * clamp(audioBassSlow, 0.0, 1.0));
    float turn = 0.55 + 0.022 * sceneTime + 6.28 * startSeed.x;
    vec2  look = vec2(sin(turn), cos(turn));                   // what stands up leans this way
    float lean = 0.55 + 0.5 * clamp(leanP, 0.0, 1.0);
    vec2  x = p + vec2(0.021, 0.013) * sceneTime + 5.0 * startSeed.yz;
    float top = gBend + gFold + 0.002;
    // down along the ray until it is under the paper
    const int STEPS = 34;
    float dz = 2.0 * top / float(STEPS), z = top, before = 1.0, now = 1.0;
    for (int i = 0; i < STEPS; ++i) {
        now = z - paperHigh(x - look * lean * z);
        if (now < 0.0) break;
        before = now;
        z -= dz;
    }
    z += dz * clamp(-now / max(before - now, 1e-5), 0.0, 1.0);
    vec2  f = x - look * lean * z;
    for (int i = 0; i < 2; ++i) {                              // and closer
        z = mix(z, paperHigh(f), 0.6);
        f = x - look * lean * z;
    }
    vec2  u;
    float s, n = countAt(f, u, s);
    float half2 = floor(2.0 * n), part = 2.0 * n - half2;      // one side of a pleat, and the place across it
    float side = half2 - 2.0 * floor(0.5 * half2);
    // the paper's slope: the pleat's own, exact, and the saddle's
    vec2  a = abs(u), way = a.x > a.y ? vec2(u.x < 0.0 ? -1.0 : 1.0, 0.0) : vec2(0.0, u.y < 0.0 ? -1.0 : 1.0);
    float swing = sin(gSwing + 2.1 * f.x - 1.3 * f.y);
    vec2  grad = gBend * swing * s * 2.0 * u.yx / gCell + (side < 0.5 ? -4.0 : 4.0) * gFold * gPleats * 2.0 * s * way / gCell;
    vec3  nrm = normalize(vec3(-grad, 1.0));
    float along = (a.x > a.y ? u.y : u.x) * 0.5 * gCell, sector = a.x > a.y ? (u.x < 0.0 ? 0.0 : 1.0) : (u.y < 0.0 ? 2.0 : 3.0);
    float wide = 0.5 * gCell / gPleats;
    vec2  own = vec2(hash11(half2 * 0.37 + 0.13), hash11(half2 * 0.71 + 5.3));
    float lod = clamp(log2(1024.0 * 1.15 / resolution.y) + 0.3, 0.5, 5.0);
    vec3  photo = richOf(own + 1.15 * vec2(along, wide * part), lod);
    photo /= 1.0 + 0.3 * luma(photo);
    float fh = famHue(), l = luma(photo);
    vec3  tint = side < 0.5 ? famCol(fh, 0.2 + 0.6 * own.x) : mix(famCol(fract(fh + 0.44 + 0.08 * own.y), 0.5), vec3(1.0, 0.92, 0.8), 0.35);
    vec3  col = mix(photo, tint * (0.18 + 1.2 * l), 0.62) * (side < 0.5 ? 0.85 : 1.1);
    float lit = max(dot(nrm, LAMP), 0.0) / LAMP.z;
    // what lies between the place and the lamp
    float shade = 1.0;
    for (int i = 1; i <= 9; ++i) {
        float h = 0.022 * float(i) * gCell;
        float over = paperHigh(f + LAMP.xy / LAMP.z * h) - z - h;
        shade = min(shade, 1.0 - clamp(over / (0.012 + 0.16 * h), 0.0, 1.0));
    }
    col *= 0.27 + 0.88 * lit * (0.25 + 0.75 * shade);
    float deep = side < 0.5 ? part : 1.0 - part;               // 1 in the valley's fold
    col *= 1.0 - 0.45 * deep * deep;
    float px = 1.3 / (resolution.y * wide);
    col += famLight(fh, 0.5, 0.75) * 0.16 * smoothstep(0.10 + px, 0.02, side < 0.5 ? part : 1.0 - part) * lit;
    col *= 0.86 + 0.5 * z / top;
    finish(col * 1.2);
}
