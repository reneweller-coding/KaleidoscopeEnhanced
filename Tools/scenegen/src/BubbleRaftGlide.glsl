//@doc
 * @brief BUBBLE RAFT GLIDE: a raft of equal bubbles in the closest packing, like the ones that show how metal bends.  It
 * gives way along its rows: bands of it slide past each other, not all at once but by faults that run along the border.
 * Where a fault passes, the bubbles climb over the ones below and drop into the next hollow, one place on; before and
 * behind it all lie snug.  Faults of both hands run against each other, and each pair leaves one step of slip behind.
 * The way of every bubble is a closed formula (the angle seen from a row of dislocations), so nothing is lost and nothing
 * overlaps for long.  Every band has its colour, and in it one bubble in three is a light one: the slip shows at once as a
 * shift in the pattern.  Every bubble is a lens on the photo's world.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance   -> the bands' slide and with it the faults (integrated)
 *   audioSwell     -> how strongly the bubbles bulge, as lenses
 *   audioBassSlow  -> how far a fault lifts the rows it runs through
 *
 * Knobs: sizeP (the bubbles' size), bandP (how many rows a band has), pairP (how far the colours lie apart), hueP.
//@params sizeP bandP pairP
//@audio audioSwell audioBassSlow
//@body
const float ROW = 0.8660254;                                  ///< From one row to the next, in bubbles.
const float APART = 10.0;                                     ///< From one fault to the next of its hand.

/**  How far a band has slid.
 *
 * @param k  The band. (in)
 *
 * @return
 *   The way, in bubbles.
 **/
float slidOf(float k)
{
    float h = hash11(k * 0.713 + 4.3);
    float fast = (mod(k, 2.0) < 0.5 ? 1.0 : -1.0) * (0.55 + 0.7 * h);
    return fast * (0.13 * sceneTime + 0.24 * audioAdvance) + 7.0 * h;
}

/**  What the faults of one border do to a bubble beside it.
 *
 * @param line  The border: the number of the band above it. (in)
 * @param x     The bubble's place along the border. (in)
 * @param y     Its distance from the border, above zero over it. (in)
 * @param slip  How far the band above the border has slid past the one below. (in)
 *
 * @return
 *   The shift along the border and away from it, for a bubble above it.
 **/
vec2 faultPush(float line, float x, float y, float slip)
{
    x += APART * hash11(line * 0.371 + 9.1);
    float thin = tanh(3.14159265 * (abs(y) + 0.45) / APART);
    float a = 3.14159265 * x / APART - 1.5707963 * slip, b = 3.14159265 * x / APART + 1.5707963 * slip;
    vec2  ca = vec2(cos(a), sin(a)), cb = vec2(cos(b), sin(b));
    float da = atan((1.0 - thin) * ca.x * ca.y, ca.y * ca.y + thin * ca.x * ca.x);
    float db = atan((1.0 - thin) * cb.x * cb.y, cb.y * cb.y + thin * cb.x * cb.x);
    float along = (db - da) / 6.2831853;
    // how far the rows are out of their hollows here: there they ride up on each other
    float s = sin(3.14159265 * (slip + 2.0 * along));
    return vec2(along, (0.05 + 0.05 * clamp(audioBassSlow, 0.0, 1.0)) * s * s * exp(-0.5 * abs(y)));
}

/**  Where a bubble is now.
 *
 * @param n     Its place in the packing: along the row, and the row. (in)
 * @param rows  How many rows a band has. (in)
 *
 * @return
 *   The place on the raft.
 **/
vec2 bubbleAt(vec2 n, float rows)
{
    float k = floor(n.y / rows), own = slidOf(k);
    vec2  x = vec2(n.x + 0.5 * n.y + own, n.y * ROW);
    float below = (k * rows - 0.5) * ROW, above = ((k + 1.0) * rows - 0.5) * ROW;
    float next = float(int(k) + 1);
    vec2  d = faultPush(k, x.x, x.y - below, own - slidOf(float(int(k) - 1)));
    vec2  u = faultPush(next, x.x, x.y - above, slidOf(next) - own);
    return x + d - u;
}

void main()
{
    float many = 6.6 - 2.0 * clamp(sizeP, 0.0, 1.0);          // bubbles over the screen's height
    float rows = 2.0 + floor(2.99 * clamp(bandP, 0.0, 1.0));
    float turn = 0.45 + 0.021 * sceneTime;
    vec2  q = rot2(-turn) * screenP() * many;
    float bend = 0.16 * q.x + 0.05 * sceneTime, slant = 0.8 * 0.16 * cos(bend);
    q.y += 0.8 * sin(bend) + 0.11 * sceneTime + 0.12 * audioAdvance;                                 // the rows are bent, and wander
    float px = many / resolution.y;
    // the nearest bubble, and the second nearest: where they press on each other the wall is flat
    float row = floor(q.y / ROW + 0.5), first = 1e3, second = 1e3;
    vec2  n = vec2(0.0), d = vec2(0.0), d2 = vec2(0.0);
    for (int j = -1; j < 2; ++j) {
        float y = float(int(row) + j), k = floor(y / rows);
        float home = floor(q.x - 0.5 * y - slidOf(k) + 0.5);
        float base = home + floor(q.x - bubbleAt(vec2(home, y), rows).x + 0.5);
        for (int i = -1; i < 2; ++i) {
            vec2  c = vec2(float(int(base) + i), y), v = q - bubbleAt(c, rows);
            v.y -= slant * v.x;                               // round on the screen, though the rows are bent
            float l = length(v);
            if (l < first) { second = first; d2 = d; first = l; n = c; d = v; }
            else if (l < second) { second = l; d2 = v; }
        }
    }
    const float R = 0.505;
    float wall = 0.5 * (second * second - first * first) / max(length(d - d2), 1e-3);
    float deep = min(R - first, wall);
    float r = clamp(first / R, 0.0, 1.0);
    float band = floor(n.y / rows), three = mod(band, 3.0);
    float who = hash21(n + 23.0), kind = mod(n.x - n.y, 3.0);
    float fh = famHue(), apart = 0.2 + 0.3 * clamp(pairP, 0.0, 1.0);
    // a lens: the picture is drawn together toward the rim
    float bulge = 0.35 + 0.5 * clamp(audioSwell, 0.0, 1.0);
    vec2  on = d * (1.0 + bulge * 1.6 * r * r * r * r);
    float uvScale = 0.26;
    vec3  photo = richOf(vec2(fract(who * 17.3), fract(who * 91.7)) + rot2(6.2831853 * fract(who * 41.3) + turn) * on * uvScale, clamp(log2(1024.0 * uvScale * px) + 0.4 + 1.6 * r * r * r * r, 0.4, 5.0));
    float lum = luma(photo);
    // every band has its colour; in it one bubble in three is a light one
    vec3  hue1 = three < 0.5 ? famCol(fh, 0.2) : three < 1.5 ? famCol(fract(fh + apart), 0.5) : famLight(fh, 0.6, 0.65);
    vec3  tint = kind < 0.5 ? mix(hue1, vec3(1.0, 0.94, 0.84), 0.55) : kind < 1.5 ? hue1 * 0.85 : hue1 * 0.42;
    vec3  col = mix(photo, tint * (0.22 + 1.25 * lum), 0.66);
    // glass: the lamp stands at the upper left, and its light gathers inside on the far side
    vec2  out1 = rot2(turn) * d / max(first, 1e-4);
    float lit = dot(out1, vec2(-0.6, 0.8));
    col *= 0.85 - 0.55 * lit * r * r;
    vec3  skin = mix(tint, vec3(1.0, 0.95, 0.88), 0.4);
    float crescent = smoothstep(0.55, 0.88, r) * smoothstep(1.0, 0.93, r) * max(-lit, 0.0);
    col += skin * (0.9 * crescent * crescent);
    col = mix(col, skin * (0.45 + 0.5 * max(lit, 0.0)), 0.8 * smoothstep(0.86, 0.96, r));
    col *= 0.25 + 0.75 * smoothstep(0.0, 0.035, deep);
    vec2  g = d / R - rot2(-turn) * vec2(-0.34, 0.46);
    g = rot2(-turn - 0.64) * g;
    float glint = smoothstep(0.16, 0.08, length(g * vec2(0.55, 1.3)));
    col = mix(col, vec3(1.0, 0.97, 0.92) * 1.25, 0.85 * glint);
    vec3  ground = famCol(fract(fh + 0.5 * apart), 0.5) * 0.07;
    col = mix(ground, col, smoothstep(-px, px, deep - 0.004));
    finish(col);
}
