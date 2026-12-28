//@doc
 * @brief PARQUET DEFORMATION: a parquet whose tiles change their outline from place to place: waved squares here,
 * whirling arms further on, then bricks, then fans that stand on each other, and every shape grows out of the one before.  The slope
 * itself wanders across the plane, so every tile goes through all the shapes in turn while its neighbours are a little
 * ahead of it or behind.  Two neighbours always share their edge exactly, because no outline is drawn at all: the plane is
 * sheared and wound by maps that take every square of the lattice to the next one, and a tile is what falls into one
 * square.  Two colours take turns as on a chessboard; each tile carries its piece of the photo's world, bent with it.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance   -> the shapes' way across the plane (integrated)
 *   audioSwell     -> how strongly all outlines are bent
 *   audioBassSlow  -> how far the whirls are wound up
 *
 * Knobs: sizeP (the tiles' size), slopeP (how fast one shape turns into the next along the way), pairP (how far the two
 * colours lie apart), hueP.
//@params sizeP slopeP pairP
//@audio audioSwell audioBassSlow
//@body
/**  A soft square wave with the period 1.
 *
 * @param x     The place. (in)
 * @param hard  How steep its flanks are. (in)
 *
 * @return
 *   -1 .. 1.
 **/
float softSquare(float x, float hard)
{
    float s = sin(6.2831853 * x);
    return s * hard / sqrt(1.0 + (hard * hard - 1.0) * s * s);
}

/**  Winds the plane round the points of a lattice, by turns to the left and to the right.
 *
 * @param q     The place. (in)
 * @param much  The angle in the middle of a whirl. (in)
 *
 * @return
 *   The place after the winding.
 **/
vec2 wound(vec2 q, float much)
{
    vec2  c = floor(q + 0.5), v = q - c;
    float r = min(2.0 * length(v), 1.0);
    float a = much * (1.0 - r * r) * (1.0 - r * r) * (mod(c.x + c.y, 2.0) < 0.5 ? 1.0 : -1.0);
    return c + rot2(a) * v;
}

/**  The map of the plane that makes the outlines: the squares of its lattice are the tiles.
 *
 * @param q     The place on the parquet. (in)
 * @param from  The parquet's way over the screen. (in)
 *
 * @return
 *   The place in the lattice of squares.
 **/
vec2 parquet(vec2 q, vec2 from)
{
    float slope = 0.38 + 0.26 * clamp(slopeP, 0.0, 1.0);
    vec2  at = q - from;
    float u = slope * dot(at, vec2(0.83, 0.55)) + 0.35 * sin(0.7 * dot(at, vec2(-0.55, 0.83)) + 0.11 * sceneTime) - 0.21 * sceneTime - 0.36 * audioAdvance;
    vec4  w = 0.5 + 0.5 * cos(u - vec4(0.0, 1.5707963, 3.1415927, 4.712389));    // waves, whirls, bricks, fans
    w *= w * w;
    float strong = 0.75 + 0.45 * clamp(audioSwell, 0.0, 1.0);
    q.x += w.z * 0.25 * softSquare(0.5 * q.y, 7.0);                               // every other row slides by half a tile
    q.x += w.x * 0.2 * strong * sin(6.2831853 * q.y);
    q.y += w.x * 0.2 * strong * sin(6.2831853 * q.x);
    q = wound(q, w.y * (1.9 + 0.9 * clamp(audioBassSlow, 0.0, 1.0)) * strong);
    float arch = cos(3.1415927 * q.x);
    q.y += w.w * strong * 0.42 * (0.64 - sqrt(arch * arch + 0.004));
    q.x += w.w * strong * 0.13 * sin(6.2831853 * q.y);
    return q;
}

void main()
{
    float many = 5.0 - 1.6 * clamp(sizeP, 0.0, 1.0);          // tiles over the screen's height
    float lean = 0.35 + 0.018 * sceneTime;
    vec2  from = vec2(0.09, 0.06) * sceneTime + vec2(0.14, -0.1) * audioAdvance;
    vec2  q = rot2(-lean) * screenP() * many + from;
    const float E = 0.012;
    vec2  w = parquet(q, from), wx = (parquet(q + vec2(E, 0.0), from) - w) / E, wy = (parquet(q + vec2(0.0, E), from) - w) / E;
    vec2  tile = floor(w), f = w - tile;
    // how far the outline is on the parquet: the distance in the lattice over the map's slope
    vec2  gx = vec2(wx.x, wy.x), gy = vec2(wx.y, wy.y);
    float sx = max(length(gx), 0.3), sy = max(length(gy), 0.3);
    float dx = min(f.x, 1.0 - f.x) / sx, dy = min(f.y, 1.0 - f.y) / sy;
    vec2  nx = gx / sx * (f.x < 0.5 ? -1.0 : 1.0), ny = gy / sy * (f.y < 0.5 ? -1.0 : 1.0);
    float soft = 0.05;
    float ex = exp(-dx / soft), ey = exp(-dy / soft);
    vec2  n = rot2(lean) * (nx * ex + ny * ey);
    float deep = min(dx, dy);
    float odd = mod(tile.x + tile.y, 2.0);
    float who = hash21(tile + 41.0);
    float fh = famHue(), px = many / resolution.y;
    float uvScale = 0.2;
    vec3  photo = richOf(vec2(fract(who * 17.3), fract(who * 91.7)) + rot2(6.2831853 * fract(who * 41.3)) * (f - 0.5) * uvScale,
                         clamp(log2(1024.0 * uvScale * px * max(sx, sy)) + 0.3, 0.4, 5.0));
    float l = luma(photo), apart = 0.25 + 0.25 * clamp(pairP, 0.0, 1.0);
    vec3  tint = odd < 0.5 ? famLight(fh, 0.4, 0.45 + 0.3 * fract(who * 5.3)) : famCol(fract(fh + apart), fract(who * 7.1)) * 0.38;
    vec3  col = mix(photo * (odd < 0.5 ? 1.0 : 0.5), tint * (0.22 + 1.25 * l), odd < 0.5 ? 0.6 : 0.68);
    col *= 1.0 + 0.7 * dot(n, vec2(-0.6, 0.8));
    float gap = 0.012;
    col = mix(famCol(fh, 0.4) * 0.04, col, smoothstep(gap - px, gap + px, deep));
    finish(col);
}
