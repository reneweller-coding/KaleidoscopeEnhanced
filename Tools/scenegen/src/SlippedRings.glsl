//@doc
 * @brief SLIPPED RINGS: a disc of rings, cut in two through its middle; the halves glide along the cut.  When they have
 * slipped by exactly one row, every ring meets the next one across the cut, and all the closed rings are one pair of
 * spirals; one row further there are more arms, and back again.  The rows are belts of tiles that never stop running.  The
 * trick is the tiles' length: a quarter of a turn of the innermost ring, pi / 2 times the row's breadth.  Then every half
 * ring holds a whole, odd number of them, they arrive at the cut all at the same moment, and in every slip by whole rows
 * the belts run on across it without a fault: what circled a moment ago now winds its way out of the middle.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance   -> the belts and the slip (integrated)
 *   audioSwell     -> how sharply the tiles point forward
 *   audioBassSlow  -> how far each row bulges
 *
 * Knobs: rowsP (how broad the rows are), arrowP (straight, slanted or pointed tiles), pairP (how far the two colours lie
 * apart), hueP.
//@params rowsP arrowP pairP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
void main()
{
    float w = 0.105 + 0.06 * clamp(rowsP, 0.0, 1.0);          // a row's breadth
    float clock = 0.085 * sceneTime + 0.13 * audioAdvance;
    float x = 0.5 + 2.5 * sin(clock + 6.2831853 * startSeed.x);                  // the slip in rows: two one way .. three the other
    float slip = x - 0.8 * sin(6.2831853 * x) / 6.2831853;    // it lingers a little where the rings close
    float lean = 0.5 + 0.03 * sceneTime + 0.02 * audioPhase;
    vec2  p = screenP() - 0.12 * vec2(cos(0.031 * sceneTime + 2.0), 0.6 * sin(0.027 * sceneTime));
    vec2  q = rot2(-lean) * p;                                // the cut is the axis x = 0
    float side = q.x < 0.0 ? -1.0 : 1.0;
    vec2  c = q + vec2(0.0, 0.5 * side * slip * w);           // from this half's own middle
    float r = length(c) / w, row = floor(r), fy = r - row;
    // the way round, counted from the cut: half a turn is 2 row + 1 tiles
    float half1 = 2.0 * row + 1.0;
    float turn = atan(abs(c.x), -side * c.y) / 3.14159265;
    float run = 0.2 * sceneTime + 0.62 * audioAdvance;
    float kind = clamp(arrowP, 0.0, 1.0) * 3.0;
    float sharp = 0.35 + 0.6 * clamp(audioSwell, 0.0, 1.0);
    float y = fy - 0.5;
    float bent = kind < 1.0 ? sharp * 1.3 * (0.25 - y * y) * 2.0 : kind < 2.0 ? sharp * (0.5 - abs(y)) * 1.5 : sharp * 1.2 * y;
    float bentSlope = kind < 1.0 ? -sharp * 5.2 * y : kind < 2.0 ? -1.5 * sharp * sign(y) : 1.2 * sharp;
    float u = turn * half1 + (side > 0.0 ? 1.0 : 0.0) - run - bent;
    float tile = floor(u), fx = u - tile;
    float odd = tile - 2.0 * floor(0.5 * tile);
    float len = 3.14159265 * max(r, 0.12) / half1;            // a tile's length here, in rows
    // how far the tile's edges are, in rows
    float dx = min(fx, 1.0 - fx) * len / sqrt(1.0 + bentSlope * bentSlope * len * len);
    float dy = min(fy, 1.0 - fy);
    float open = sin(3.14159265 * slip);                      // the halves do not meet: the cut shows
    float cut = abs(q.x) / w;
    float px = 1.0 / (resolution.y * w);
    // every tile is a loupe over the world at its place: so its picture runs on across the cut
    vec2  dir = max(length(c), 1e-4) > 0.0 ? c / max(length(c), 1e-4) : vec2(1.0, 0.0);
    float back = (fx - 0.5) * len * w;
    vec2  mid = q - dir * y * w + vec2(dir.y, -dir.x) * back * 1.0;
    vec2  loc = vec2(back, y * w);
    float fh = famHue();
    float swell = 1.0 - (0.25 + 0.35 * clamp(audioBassSlow, 0.0, 1.0)) * (1.0 - 4.0 * y * y);
    vec2  uv = 0.45 * mid + (odd < 0.5 ? vec2(0.1, 0.3) : vec2(0.62, 0.77)) + rot2(odd * 1.5707963) * loc * 1.15 * swell;
    vec3  photo = richOf(uv, clamp(log2(1024.0 * 1.2 / resolution.y) + 0.4, 0.4, 5.0));
    float l = luma(photo);
    float apart = 0.25 + 0.25 * clamp(pairP, 0.0, 1.0);
    vec3  tint = odd < 0.5 ? famLight(fh, 0.5, 0.55) : famCol(fract(fh + apart), 0.5) * 0.34;
    vec3  col = mix(photo * (odd < 0.5 ? 1.15 : 0.45), tint * (0.3 + 1.2 * l), 0.55);
    // each row is a rounded belt; the tiles have broken edges
    vec2  lamp = rot2(-lean) * vec2(-0.6, 0.8);
    float bulge = 0.55 + 0.7 * clamp(audioBassSlow, 0.0, 1.0);
    col *= 1.0 + 1.5 * bulge * y * dot(dir, lamp);
    vec2  ahead = vec2(-dir.y, dir.x);
    float lipX = 1.0 - smoothstep(0.02, 0.12, dx);
    col *= 1.0 + 0.45 * lipX * (fx < 0.5 ? -1.0 : 1.0) * dot(ahead, lamp);
    col *= 0.4 + 0.6 * smoothstep(0.0, 0.16, dy);
    float seam = min(dx, dy);
    float gap = 0.028;
    col *= 0.1 + 0.9 * smoothstep(gap - px, gap + px, seam);
    float cutWide = 0.05 * open * open;
    col *= 1.0 - 0.85 * open * open * exp(-cut / 0.09);
    col *= mix(1.0, smoothstep(cutWide - px, cutWide + px, cut), smoothstep(0.0, 0.2, open * open));
    finish(col);
}
