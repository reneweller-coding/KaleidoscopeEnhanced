//@doc
 * @brief HERMAN RING: a map of the plane, z -> u z^2 (z - 4) / (1 - 4z) with |u| = 1, that has a ring in which nothing ever
 * arrives anywhere: every point runs round for ever on a closed curve of its own, always by the same angle, the golden section of
 * a turn.  Inside the ring everything falls to the middle, outside everything flies away, and the borders between are frayed
 * without end; and since other places are thrown into the ring too, copies of it lie in all sizes in the fringes.  Along those
 * closed curves the ring is laid with stones that carry the photo's world, in tracks that run against each other like the rings
 * of a bearing, and every copy shows the same procession; in the two basins wide bands run in and out.
 * The curves are found by the average of the orbit, each point of it turned back by the golden angle as often as it was thrown:
 * the sum is the coordinate in which the map is a plain turn.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance     -> the procession in the tracks and the bands in the basins (integrated)
 *   audioBassSlow    -> the joints between the stones
 *   audioMidSlow     -> the tracks change their widths
 *   audioSwell       -> how high the stones stand
 *
 * Knobs: tracksP (how many tracks), stonesP (how many stones in each), seeP (how much of the plane is seen), hueP.
//@params tracksP stonesP seeP
//@audio audioSwell audioBassSlow audioMidSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
/**  The product of two complex numbers.
 *
 * @param a  The first. (in)
 * @param b  The second. (in)
 *
 * @return
 *   a times b.
 **/
vec2 cxMul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
/**  The quotient of two complex numbers.
 *
 * @param a  The first. (in)
 * @param b  The second. (in)
 *
 * @return
 *   a divided by b.
 **/
vec2 cxDiv(vec2 a, vec2 b) { return vec2(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / max(dot(b, b), 1e-14); }

/**  A piece of the photo's world, as fine as the place asks for: where the map magnifies it, finer copies take over.
 *
 * @param own   Where the piece lies in the photo. (in)
 * @param q     The place in the piece. (in)
 * @param unit  A pixel in the measure of q. (in)
 *
 * @return
 *   The colour.
 **/
vec3 sharpOf(vec2 own, vec2 q, float unit)
{
    float broad = unit * resolution.y / 720.0 * 1024.0;       // texels to a pixel of a picture 720 high
    float oct = max(0.6 - log2(max(broad, 1e-5)), 0.0), k = floor(oct), f = smoothstep(0.0, 1.0, oct - k);
    float lod = clamp(log2(max(unit * 1024.0, 1e-5)) + k, 1.0, 7.5);
    vec3  c = richOf(own + exp2(k) * q, lod);
    return f > 0.0 ? mix(c, richOf(own + 2.0 * exp2(k) * q, lod + 1.0), f) : c;
}

void main()
{
    const vec2  UNIT = vec2(-0.7493910, -0.6621278);          // exp(2 pi i 0.6151732): the turn by the golden section
    const vec2  BACK = vec2(-0.7373689, 0.6754903);           // exp(-2 pi i 0.6180340)
    const int   FIRST = 11, LAST = 38;
    const float ZERO = 4.0;                                   // the zero of the map, and one over its pole
    float tour = 0.05 * sceneTime + 6.2831853 * startSeed.x;
    float see = 1.95 + 0.7 * clamp(seeP, 0.0, 1.0) + 0.35 * sin(0.7 * tour + 1.0);
    vec2  middle = vec2(1.55 + 1.65 * cos(tour), 0.75 * sin(1.31 * tour));
    vec2  z = rot2(0.021 * sceneTime + 6.2831853 * startSeed.y) * screenP() * see + middle;
    vec2  dz = vec2(1.0, 0.0), sum = vec2(0.0), dsum = vec2(0.0), back = vec2(1.0, 0.0);
    float weight = 0.0, fate = 0.0, level = 0.0, steep = 1.0;
    for (int n = 1; n <= LAST; ++n) {
        vec2 a = z - vec2(ZERO, 0.0), b = vec2(1.0, 0.0) - ZERO * z;
        vec2 slope = cxDiv(vec2(2.0, 0.0), z) + cxDiv(vec2(1.0, 0.0), a) + cxDiv(vec2(ZERO, 0.0), b);
        z = cxMul(UNIT, cxDiv(cxMul(cxMul(z, z), a), b));
        dz = cxMul(cxMul(slope, z), dz);
        float r2 = dot(z, z);
        if (r2 > 3600.0 || r2 < 2.7778e-4) {
            float l = 0.5 * log(r2);
            fate = l > 0.0 ? 1.0 : -1.0;
            level = float(n) - log2(abs(l));
            steep = length(dz) / sqrt(r2);
            break;
        }
        back = cxMul(back, BACK);
        if (n > FIRST) {
            float w = sin(3.14159265 * float(n - FIRST) / float(LAST - FIRST + 1));
            w *= w;
            sum += w * cxMul(back, z);
            dsum += w * cxMul(back, dz);
            weight += w;
        }
    }
    float fh = famHue(), run = 0.075 * sceneTime + 0.2 * audioAdvance;
    float pix = see / resolution.y;                           // a pixel in the plane
    vec3  col;
    if (fate == 0.0) {
        // the ring and its copies: at home in the coordinate of the closed curves
        vec2  s = sum / max(weight, 1e-4);
        float rad = max(length(s), 1e-5), lg = log(rad), an = atan(s.y, s.x);
        float fold = length(dsum) / max(weight * rad, 1e-6);  // so many times the picture is pressed together here
        float tracks = 3.0 + floor(2.99 * clamp(tracksP, 0.0, 1.0));
        float across = clamp((lg + 0.47) / 0.94, 0.0, 0.9999);
        float sway = 0.04 + 0.05 * clamp(audioMidSlow, 0.0, 1.0), even = 1.0 + 6.2831853 * sway * cos(6.2831853 * across);
        across += sway * sin(6.2831853 * across);
        float x = across * tracks, k = floor(x), fx = x - k;
        float dir = mod(k, 2.0) < 0.5 ? 1.0 : -1.0;
        float stones = 7.0 + floor(4.99 * clamp(stonesP, 0.0, 1.0)) + mod(k * 3.0, 5.0);
        float y = an / 6.2831853 * stones + dir * run * (0.8 + 0.3 * mod(k * 2.0, 3.0));
        float j = floor(y), fy = y - j;
        j = mod(j, stones);
        // distances in the coordinate, then on the screen
        float ux = 0.94 / tracks, uy = 6.2831853 / stones;
        float dx = min(fx, 1.0 - fx) * ux / even, dy = min(fy, 1.0 - fy) * uy;
        float unit = fold * pix;                              // one pixel in that coordinate
        float calm = smoothstep(0.35, 0.08, unit);            // finer than the pixels: only the mean is left
        float joint = min(0.012 + 0.014 * clamp(audioBassSlow, 0.0, 1.0), fold * see * (0.005 + 0.004 * clamp(audioBassSlow, 0.0, 1.0)));
        float who = hash21(vec2(j * 3.0 + 0.5, k * 7.0 + 0.5));
        vec2  q = vec2((fx - 0.5) * ux, (fy - 0.5) * uy);
        vec3  photo = sharpOf(vec2(who, fract(who * 71.3)), 0.62 * rot2(1.5 * floor(who * 4.0)) * q, 0.62 * unit);
        float tone = mod(j + k, 3.0);
        vec3  tint = tone < 0.5 ? famCol(fh, 0.3) : tone < 1.5 ? famLight(fh, 0.7, 0.75) : famCol(fract(fh + 0.13), 0.9) * 0.7;
        col = mix(photo, tint * (0.2 + 1.2 * luma(photo)), 0.55);
        float high = 0.5 + 0.5 * clamp(audioSwell, 0.0, 1.0), soft = 0.05;
        float lean = exp(-fx * ux / soft) - exp(-(1.0 - fx) * ux / soft) + 0.8 * (exp(-fy * uy / soft) - exp(-(1.0 - fy) * uy / soft));
        col *= 1.0 + high * lean * calm;
        float line1 = smoothstep(joint - 0.7 * unit, joint + 0.7 * unit, min(dx, dy));
        col = mix(famCol(fh, 0.3) * 0.05, col, mix(0.8, line1, calm));
        col *= 0.5 + 0.5 * smoothstep(0.0, 0.05, min(lg + 0.5, 0.5 - lg) + 0.06);
    } else {
        // the basins: bands that run out to the far (or in to the middle), each twice as wide in angle as the next
        float unit = steep * pix / max(0.35 * exp2(-fract(level)), 0.1);
        float calm = smoothstep(0.5, 0.1, unit);
        float x = 0.8 * level + run * 1.1, k = floor(x), fx = x - k;
        float who = hash21(vec2(k + 0.5, fate * 3.0 + 9.5));
        vec2  screen = screenP();
        vec3  photo = richOf(vec2(who, fract(who * 37.7)) + rot2(6.2831853 * who) * screen * 0.75 + 0.06 * vec2(fx, 0.0), 2.4);
        float dark = mod(k, 2.0);
        vec3  tint = fate > 0.0 ? famCol(fract(fh + 0.46), 0.2 + 0.6 * who) : famCol(fract(fh + 0.6), 0.2 + 0.6 * who);
        col = mix(photo, tint * (0.25 + 1.2 * luma(photo)), 0.62) * (dark < 0.5 ? 0.95 : 0.38);
        float body = 0.62 + 0.62 * smoothstep(0.0, 0.85, fx) * smoothstep(1.0, 0.9, fx);
        col *= mix(0.9, body, calm);
    }
    finish(col);
}
