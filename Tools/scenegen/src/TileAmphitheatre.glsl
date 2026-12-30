//@doc
 *
 * @brief Three stairs of glazed tiles, tread and riser, wind side by side down into each of three wells, one of them twice as steep as
 * the others; where the wells meet, the steps of the one become those of the other.  The steps themselves are on their way: they
 * come up as broad as the picture, part at the saddles and go down on all sides.
 *
 * Why it works: the logarithms of the distances to all wells, added, are the depth, and their angles, added, are the way round;
 * both are the halves of one analytic function, so every tile keeps its right angles, whether it lies far out, at the
 * saddle or deep down.  The two are leant against each other by so much that a step has come down by just three when it has
 * gone round a well once, and so it meets its own colour again.  Each tile is laid by hand: its tilt and its tone are its own
 * and travel with it.
 *
 * The music: the beats' energy sends the steps down (integrated); the swell makes the risers taller; the slow bass rounds the
 * edges.
 *
 * Knobs: tilesP how many tiles to a round, apartP how far apart the wells lie, stepP how deep the treads are, schemeP the palette.
//@params tilesP apartP stepP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const float TAU = 6.2831853;                                  ///< A turn.

/**  One over a complex number.
 *
 * @param a  The number. (in)
 *
 * @return
 *   Its inverse.
 **/
vec2 cinv(vec2 a) { return vec2(a.x, -a.y) / max(dot(a, a), 1e-9); }

/**  A clean glaze: the colour in the lamp's light, its shade in the colour of the neighbours, a broad sheen and one crisp glint.
 *
 * @param base   The colour. (in)
 * @param n      The normal. (in)
 * @param amb    What the neighbours throw back into the shade. (in)
 * @param shine  How much of the glint. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 glazeOf(vec3 base, vec3 n, vec3 amb, float shine)
{
    const vec3 L = vec3(-0.4240, 0.5653, 0.7067), HALF = vec3(-0.2295, 0.3060, 0.9240);
    float dif = max(dot(n, L), 0.0), h = max(dot(n, HALF), 0.0), rim = 1.0 - clamp(n.z, 0.0, 1.0);
    return base * mix(0.46 * amb, vec3(1.30), dif) + shine * vec3(1.0, 0.98, 0.94) * (0.62 * smoothstep(0.9930, 0.9975, h) + 0.13 * pow(h, 14.0)) + 0.16 * amb * rim * rim;
}

void main()
{
    float px = 1.0 / resolution.y, t = 0.17 * sceneTime + 0.32 * audioAdvance;
    float seat = TAU * startSeed.x + 0.033 * sceneTime, apart = mix(0.32, 0.46, apartP) * (1.0 + 0.12 * sin(0.047 * sceneTime + TAU * startSeed.y));
    vec2  P = screenP() - 0.07 * vec2(sin(0.039 * sceneTime), cos(0.031 * sceneTime)), arm = vec2(1.35, 0.78) * apart;
    vec2  a = P - 0.86 * arm * vec2(cos(seat), sin(seat)), b = P - 1.10 * arm * vec2(cos(seat + 2.35), sin(seat + 2.35)), c = P - 1.42 * arm * vec2(cos(seat + 4.15), sin(seat + 4.15));
    vec2  g = 2.0 * cinv(a) + cinv(b) + cinv(c);
    float la = max(length(a), 1e-4), lb = max(length(b), 1e-4), lc = max(length(c), 1e-4), rate = max(length(g), 1e-3);
    vec2  gu = vec2(g.x, -g.y) / rate, gv = vec2(g.y, g.x) / rate;                          // outward and round, length 1
    float many = floor(mix(5.0, 8.99, tilesP)) * 2.0, per = many / TAU, deep = per * mix(0.55, 0.85, stepP);
    // half a round's tiles go round a simple well, all of them round the steep one; once round a simple well a step has come
    // down by three, so three stairs wind into it (closed rings look like eyes)
    float lean = (startSeed.z < 0.5 ? 3.0 : -3.0) / (TAU * deep), long1 = sqrt(1.0 + lean * lean);
    float L = 2.0 * log(la) + log(lb) + log(lc), O = 2.0 * atan(a.y, a.x) + atan(b.y, b.x) + atan(c.y, c.x);
    float U = (L + lean * O) * deep + t + 200.0, V = (O - lean * L) * per * 0.5 + 400.0 * many;
    vec2  gw = (gu + lean * gv) / long1;
    gv = (gv - lean * gu) / long1;
    gu = gw;
    float lu = deep * rate * long1, lv = per * 0.5 * rate * long1, n = floor(U), f = U - n;
    float rise = mix(0.34, 0.46, clamp(audioSwell, 0.0, 1.0)), nose = mix(0.10, 0.16, clamp(audioBassSlow, 0.0, 1.0));
    bool  wall = f < rise;
    float shift = wall ? 0.0 : 0.5, w = V + shift, iv = floor(w), x = w - iv - 0.5, own1 = n - (lean > 0.0 ? 3.0 : -3.0) * floor(iv / (many * 0.5)), who = hash21(vec2(mod(iv, many * 0.5), mod(own1, 210.0) + (wall ? 300.0 : 0.0)));
    float y = wall ? f / rise - 0.5 : (f - rise) / (1.0 - rise) - 0.5, ly = lu / (wall ? rise : 1.0 - rise);
    float dx = (0.5 - abs(x)) / lv, dy = (0.5 - abs(y)) / ly, side = min(1.0 / lv, 1.0 / ly), seen = smoothstep(6.0 * px, 18.0 * px, side);
    float row = mod(n, 3.0);
    vec3  T1 = palOf(1.0), T2 = palOf(2.0), T3 = palOf(3.0), T4 = mix(palOf(4.0), palOf(3.0), 0.16) * 0.90, T0 = palOf(0.0);
    vec3  amb = T1 + T2 + 0.4 * T3 + 0.08;              // the dusk is never grey: the glazes light one another
    amb /= max(amb.r, max(amb.g, amb.b));
    vec3  tread = row < 0.5 ? T1 : row < 1.5 ? T2 : mix(T1, T0, 0.45), riser = row < 0.5 ? T4 : row < 1.5 ? mix(T1, T0, 0.25) : mix(T2, T0, 0.20);
    vec3  base = wall ? riser : tread;
    // laid by hand: every tile leans a little and has its own tone; its face is not quite even
    vec2  own = (vec2(who, fract(who * 57.31)) - 0.5) * 0.16 * seen, wave = 0.018 * seen * vec2(sin(5.0 * x + 6.0 * who + 3.0 * y), cos(4.3 * y + 9.0 * who - 2.0 * x));
    float tone = mix(1.0, 0.80 + 0.42 * fract(who * 91.7), seen);
    float edge = min(0.10 * side, 0.030);
    vec2  s = own.x * gv + own.y * gu + wave.x * gv + wave.y * gu;
    s -= sign(x) * gv * matRound(dx, edge) * 0.7 + sign(y) * gu * matRound(dy, edge) * 0.7 * (wall && y > 0.0 ? 0.0 : 1.0);
    if (wall)
    {
        // a raised lozenge with a hollow round it
        float q = 0.36 - abs(x) * 0.80 - abs(y) * 0.62, u1 = min(1.0 / lv, 1.0 / ly);
        vec2  o = normalize(vec2(sign(x) * 0.80 * lv, sign(y) * 0.62 * ly) + 1e-5);
        float in1 = smoothstep(-px / u1, px / u1, q) * seen;
        vec2  lift = -(gv * o.x + gu * o.y) * (0.9 - 0.8 * smoothstep(0.10, 0.13, q)) * in1;
        s = mix(s, own.x * gv + own.y * gu, in1) + lift;
        base = mix(base, row < 0.5 ? T2 : row < 1.5 ? T3 : T4, in1);
        base *= mix(1.0, 0.45 + 0.55 * smoothstep(0.0, 0.05, abs(q)), seen);
        s += gu * 1.25;                                         // the wall falls toward the well
    }
    else
    {
        // the nose bends down into the riser
        float q = clamp(1.0 - (y + 0.5) / nose, 0.0, 1.0);
        s += gu * (1.5 * q * q - 0.85 * y);                      // the tread is arched
        float line = abs(abs(y - 0.06) - 0.26) - 0.022, pl = px * ly;
        base = mix(base, T4, smoothstep(pl, -pl, line) * seen * (row < 1.5 ? 1.0 : smoothstep(0.16, 0.34, side)));  // the plain stair only where a tile is large
    }
    // where four stairs meet the ground is level
    float level = 1.0 - smoothstep(0.0, 4.5, 1.0 / side);     // grows evenly with the nearness of the still point, so that no dimple stands there
    s *= 1.0 - level;
    // pale tiles take their shade from the main colour alone: two hues at once would make it grey
    float light1 = smoothstep(0.45, 0.80, min(base.r, min(base.g, base.b)) / max(base.r, max(base.g, base.b)));
    amb = mix(amb, 1.15 * mix(T1 / max(T1.r, max(T1.g, T1.b)), vec3(1.0), 0.32), light1);
    vec3  col = glazeOf(base * tone, matNormal(s), amb, pow(1.0 - level, 3.0));
    // joints, the shade under the next step and the lamp's side
    col *= mix(1.0, 0.25 + 0.75 * smoothstep(0.0, 1.0, min(dx, dy) / max(0.020 * side, 1.3 * px)), seen);
    float away = clamp(dot(gu, vec2(-0.6, 0.8)), 0.0, 1.0);       // here the wall outside keeps the light off
    float lit = wall ? mix(0.50, 1.0, smoothstep(-0.5, 0.0, y)) * (1.0 - 0.30 * away) : mix(1.0 - 0.72 * away, 1.0, smoothstep(0.0, 0.25 + 0.55 * away, 0.5 - y)) * mix(0.55, 1.0, smoothstep(0.0, 0.16, 0.5 - y));
    lit = mix(lit, 1.0, 0.45 * level);
    col *= mix(amb * lit * 1.15, vec3(lit), lit);
    // the wells lose themselves in their own colour, not in black
    float m = min(la, min(lb, lc));
    vec3  mean = 0.24 * (T1 + T2) + 0.06 * T3;
    col = mix(col, mean, smoothstep(6.0 * px, 2.2 * px, side));
    col *= mix(0.55 * amb * 0.6, vec3(1.0), smoothstep(-0.01, 0.13, m));
    matFinish(1.10 * col);
}
