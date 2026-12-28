//@doc
 * @brief VICINAL STEPS: a crystal that grows, seen from above.  Its face is a little tilted against the lattice, so it is
 * a stair of terraces, each one block high; the blocks join at the edges of the steps, and so the edges flow across the
 * whole plane, bunch up, part, run round hollows, and here and there an island opens on a terrace, spreads and meets the
 * edge.  Nothing is laid on: every column's height is the whole part of a gliding, waved surface, and a column that is due
 * rises by one block in its own time.  Seen along the space diagonal the picture is a tiling by rhombi in three
 * directions.  Every terrace is one large piece of the photo's world.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance   -> the growth (integrated)
 *   audioSwell     -> how high the hollows and islands of the surface reach: more steps, deeper pits
 *   audioBassSlow  -> how long a block takes to rise: a soft ramp of blocks before every edge
 *
 * Knobs: sizeP (the blocks' size), tiltP (how many steps), wildP (how broad the waves are), hueP.
//@params sizeP tiltP wildP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
/**  The gliding surface that the columns count.
 *
 * @param c  The column. (in)
 *
 * @return
 *   The surface's height over the column, in blocks.
 **/
float surfaceAt(vec2 c)
{
    float tilt = 0.24 + 0.2 * clamp(tiltP, 0.0, 1.0);
    float wide = 0.72 - 0.26 * clamp(wildP, 0.0, 1.0);
    float t = 0.045 * sceneTime + 0.09 * audioAdvance;
    float high = 1.0 + 0.7 * clamp(audioSwell, 0.0, 1.0);
    float w = sin(wide * dot(c, vec2(1.0, 0.31)) + 1.1 * t + 6.2831853 * startSeed.x) + sin(wide * dot(c, vec2(-0.42, 0.93)) - 0.9 * t + 6.2831853 * startSeed.y)
            + 0.7 * sin(wide * dot(c, vec2(0.74, -0.83)) * 0.77 + 0.7 * t + 1.0);
    return 0.62 * high * w - tilt * (1.5 * c.x + 0.5 * c.y) + 0.16 * sceneTime + 0.42 * audioAdvance;
}

/**  A column: how high it stands now.
 *
 * @param c  The column. (in)
 *
 * @return
 *   x the height of its top, y the level it left or stands on, z how far it is on the way to the next, 0..1.
 **/
vec3 columnAt(vec2 c)
{
    float h = surfaceAt(c), k = floor(h);
    float slow = 0.3 + 0.35 * clamp(audioBassSlow, 0.0, 1.0);
    float up = smoothstep(1.0 - slow, 1.0, h - k);
    return vec3(k + up, k, up);
}

/**  The picture and the colour of a level.
 *
 * @param uv   The place on the level. (in)
 * @param k    The level. (in)
 * @param lod  The level of detail. (in)
 * @param fh   The colour family's hue. (in)
 *
 * @return
 *   The colour.
 **/
vec3 levelLook(vec2 uv, float k, float lod, float fh)
{
    float m = k - 4.0 * floor(k / 4.0);
    vec3  photo = richOf(vec2(hash11(k * 0.37 + 0.2), hash11(k * 0.71 + 3.1)) + uv, lod);
    vec3  tint = m < 0.5 ? famLight(fh, 0.4, 0.7) : m < 1.5 ? famCol(fh, 0.1) : m < 2.5 ? famCol(fract(fh + 0.45), 0.6) * 0.9 : famCol(fract(fh + 0.12), 0.9);
    return mix(photo, tint * (0.2 + 1.2 * luma(photo)), 0.55);
}

void main()
{
    float many = 8.6 - 2.8 * clamp(sizeP, 0.0, 1.0);         // block edges over the screen's height
    vec2  p = screenP() * many + vec2(0.05 * sceneTime, -0.13 * sceneTime - 0.2 * audioAdvance);
    // the ray of this pixel: the points base + s (1, 1, 1)
    float a = p.x / 0.8660254, b = -2.0 * p.y;
    vec2  base = 0.5 * vec2(b + a, b - a);
    // it starts above the highest that the surface can reach there
    float tilt = 0.24 + 0.2 * clamp(tiltP, 0.0, 1.0);
    float top = 0.62 * (1.0 + 0.7 * clamp(audioSwell, 0.0, 1.0)) * 2.7 + 0.16 * sceneTime + 0.42 * audioAdvance + 1.0;
    float s = (top - tilt * dot(base, vec2(1.5, 0.5))) / (1.0 + 2.0 * tilt) + 0.6;
    vec2  c = floor(base + s);
    int   face = 0;                                           // 0 the top, 1 the side toward x, 2 the side toward y
    vec3  h = vec3(0.0);
    for (int i = 0; i < 22; ++i) {
        h = columnAt(c);
        if (h.x >= s) break;                                  // the ray came in through its side
        vec2  out1 = c - base;
        float next = max(out1.x, out1.y);
        if (h.x >= next) { face = 0; s = h.x; break; }
        s = next;
        if (out1.x > out1.y) { c.x -= 1.0; face = 1; } else { c.y -= 1.0; face = 2; }
    }
    vec2  g = base + s;                                       // the place on the lattice
    vec2  f = g - c;
    float fh = famHue(), px = many / resolution.y;
    float uvScale = 0.105;
    float lod = clamp(log2(1024.0 * uvScale * px) + 0.6, 0.4, 5.0);
    vec3  col;
    vec2  e;                                                  // the place on the face, 0..1 both ways
    if (face == 0) {
        vec3 low = levelLook(uvScale * g, h.y, lod, fh), up = levelLook(uvScale * g, float(int(h.y) + 1), lod, fh);
        col = mix(low, up, h.z) * 1.12;
        e = f;
        // the walls behind throw their shade on the terrace
        float bx = columnAt(c - vec2(1.0, 0.0)).x - h.x, by = columnAt(c - vec2(0.0, 1.0)).x - h.x, bd = columnAt(c - vec2(1.0, 1.0)).x - h.x;
        float shade = clamp(bx, 0.0, 1.5) * exp(-2.6 * f.x) + clamp(by, 0.0, 1.5) * exp(-2.6 * f.y) + 0.6 * clamp(bd, 0.0, 1.5) * exp(-2.6 * length(f));
        col *= 1.0 / (1.0 + 1.3 * shade);
    } else {
        float k = ceil(s - 1e-3);                             // the block of the wall
        e = vec2(face == 1 ? f.y : f.x, s - k + 1.0);
        vec3 look1 = levelLook(uvScale * vec2(face == 1 ? c.y + f.y : c.x + f.x, 1.3 * s), k, lod, fh);
        col = look1 * (face == 1 ? 0.3 : 0.62);
        col *= 0.55 + 0.45 * smoothstep(0.0, 0.9, h.x - s < 0.0 ? 0.0 : 1.0 - 0.6 * smoothstep(0.0, 2.0, h.x - s));
    }
    // the blocks' softly broken edges
    vec2  d = min(e, 1.0 - e);
    float rim = min(d.x, d.y);
    vec2  toward = d.x < d.y ? vec2(e.x < 0.5 ? -1.0 : 1.0, 0.0) : vec2(0.0, e.y < 0.5 ? -1.0 : 1.0);
    float edge = 1.0 - smoothstep(0.02, 0.11, rim);
    col *= 1.0 + 0.4 * edge * (face == 0 ? dot(toward, vec2(-0.75, -0.65)) : toward.y);
    col *= 0.45 + 0.55 * smoothstep(0.0, 0.02 + 1.3 * px, rim);
    finish(col);
}
