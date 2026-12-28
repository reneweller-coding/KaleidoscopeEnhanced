//@doc
 * @brief SCROLL POCKETS: the inside of a scroll compressor, over the whole picture.  Two spiral walls stand in each other;
 * one stands still, the other goes round in a small circle without ever turning, and where the two touch they shut
 * crescent-shaped pockets between them.  With every round each pocket slides one turn further inwards, narrower and
 * narrower, and new ones close outside: a whirl in which nothing rotates.  Every pocket holds a piece of the photo's world
 * of its own and takes it along, pressed together on the way.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance, audioPhase -> the round of the moving spiral (integrated)
 *   audioSwell               -> the walls grow thinner: wider pockets
 *   audioBassSlow            -> how far the pockets bulge
 *
 * Knobs: armsP (one to three spirals side by side), pitchP (how wide the channels are), wallP (how thick the walls are), hueP.
//@params armsP pitchP wallP
//@audio audioSwell audioPhase audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
void main()
{
    vec2  p = screenP() - 0.09 * vec2(cos(0.021 * sceneTime + 6.2831853 * startSeed.x), sin(0.017 * sceneTime));
    float arms = 1.0 + floor(2.99 * clamp(armsP, 0.0, 1.0));
    float pitch = 0.23 + 0.11 * clamp(pitchP, 0.0, 1.0);
    float slope = arms * pitch / 6.2831853;                   // how far a wall climbs per radian
    float wall = pitch * (0.075 + 0.05 * clamp(wallP, 0.0, 1.0) - 0.03 * clamp(audioSwell, 0.0, 1.0));
    float orbit = 0.5 * pitch - wall;                         // so far the moving spiral goes until it touches
    float run = 0.32 * sceneTime + 0.52 * audioAdvance + 0.2 * audioPhase + 6.2831853 * startSeed.y;
    vec2  e = orbit * vec2(cos(run), -sin(run));
    float th = atan(p.y, p.x), r = length(p);
    vec2  m = p - e;
    float tm = atan(m.y, m.x), rm = length(m);
    tm += 6.2831853 * floor((th - tm) / 6.2831853 + 0.5);     // on the same turn as the standing one
    float f = (r - slope * th) / pitch, g = (rm - slope * tm) / pitch + 0.5;
    float steep = 1.0 / sqrt(1.0 + pow(slope / max(r, 0.02), 2.0)), steepM = 1.0 / sqrt(1.0 + pow(slope / max(rm, 0.02), 2.0));
    float dF = abs(fract(f + 0.5) - 0.5) * pitch * steep, dG = abs(fract(g + 0.5) - 0.5) * pitch * steepM;
    float lane = floor(f), side = floor(g) - lane;            // 0: below the moving wall, 1: above it
    float strand = lane - arms * floor((lane + 0.5) / arms);
    float along = th + 6.2831853 * floor((lane + 0.5) / arms); // the angle, counted on along the channel
    float shut = side < 0.5 ? 0.5 : 0.0;                      // where the pocket's two ends are
    float w = (along + run) / 6.2831853 - shut;
    float id = floor(w), s = fract(w);                        // the pocket, and the place along it
    float who = id * 3.0 + strand + 17.0 * side;
    // across the pocket: 0 at the standing wall, 1 at the moving one
    float a = dF / max(dF + dG, 1e-4);
    float room = dF + dG - 2.0 * wall;
    float px = 1.0 / resolution.y;
    float fh = famHue();
    vec2  own = vec2(hash11(who * 0.37 + 1.3), hash11(who * 0.71 + 5.1));
    // the pocket's picture goes along with the pocket's middle and turns with it, unstretched: laid along the channel it was
    // drawn out five times, and every small jerk of the running world with it
    float midR = slope * (6.2831853 * (id + 0.5 + shut) - run) + (strand + 0.5) * pitch;
    vec2  turned = vec2(cos(run) * p.x - sin(run) * p.y, sin(run) * p.x + cos(run) * p.y);
    float dense = 0.55 + 0.6 * exp(-3.0 * max(midR, 0.0));    // smaller, the nearer the middle
    vec2  uv = own + dense * (turned - midR * vec2(shut > 0.25 ? 1.0 : -1.0, 0.0));
    vec3  photo = richOf(uv, clamp(log2(1024.0 * dense / resolution.y) + 0.9, 0.8, 4.0));
    vec3  tint = side < 0.5 ? famCol(fh, 0.1 + 0.8 * hash11(who + 0.7)) : famCol(fract(fh + 0.45), 0.1 + 0.8 * hash11(who + 0.2));
    vec3  col = mix(photo, tint * (0.3 + 1.0 * luma(photo)), 0.62);
    float press = smoothstep(0.75, 0.05, r);                  // nearer the middle the pockets are tighter, and glow
    col *= 0.66 + 0.6 * press;
    float bulge = 4.0 * a * (1.0 - a);                        // the filling stands up between the walls
    col *= 0.42 + (0.62 + 0.3 * clamp(audioBassSlow, 0.0, 1.0)) * sqrt(max(bulge, 0.0));
    col *= smoothstep(0.0, 0.05, s) * smoothstep(1.0, 0.95, s) * 0.4 + 0.6;
    col *= 0.45 + 0.55 * smoothstep(0.0, 0.035, room);
    // the walls: a standing one of dark metal, a moving one that catches the light
    vec2  nF = r > 1e-3 ? p / r : vec2(1.0, 0.0), nG = rm > 1e-3 ? m / rm : vec2(1.0, 0.0);
    vec2  lamp = vec2(-0.55, 0.835);
    float upF = (fract(f + 0.5) - 0.5) * pitch / wall, upG = (fract(g + 0.5) - 0.5) * pitch / wall;
    vec3  mF = mix(famLight(fh, 0.5, 0.25), photo, 0.25) * (0.36 + 0.34 * dot(nF, lamp) * clamp(upF, -1.0, 1.0));
    vec3  mG = famLight(fract(fh + 0.08), 0.5, 0.6) * (0.78 + 0.42 * dot(nG, lamp) * clamp(upG, -1.0, 1.0));
    col = mix(col, mF, smoothstep(wall + px, wall - px, dF));
    col = mix(col, mG, smoothstep(wall + px, wall - px, dG));
    col = mix(col, mG * 1.1, smoothstep(1.3 * wall, 0.9 * wall, min(r, rm)));
    finish(col);
}
