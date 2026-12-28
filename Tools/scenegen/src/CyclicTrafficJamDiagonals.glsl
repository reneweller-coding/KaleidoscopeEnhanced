//@doc
 * @brief CYCLIC TRAFFIC JAM DIAGONALS: the Biham-Middleton-Levin model: red cars drive to the right, blue ones upwards, and jams become diagonal bands or a total blockade; the photo colours the cars and sets the density.  The cars carry the place of the photo they started at, so the picture is the photo
 * at first and then smears into the diagonal bands of the traffic.  Red cars move in the even steps, blue ones in the odd.
 *
 * Audio Reactivity (structure, not only light):
 *   audioSwell   -> the pace: in quiet music fewer cars move in each step
 *   audioAdvance -> the colours of the cars drift through the photo (integrated)
 *
 * Knobs: scaleP (cell size), hueP.
//@params scaleP
//@audio audioSwell audioAdvance
//@state 320 180 12 32
//@body
/**  The photo at a field cell (the photo fitted to the field's height, 0.8 of it).
 *
 * @param c  The colour. (in)
 * @param lod  The lod. (in)
 *
 * @return
 *   The photo's colour.
 **/
vec3 phAt(vec2 c, float lod) { return richOf((c - 0.5 * stateRes) / stateRes.y * 0.8 + 0.5, lod); }
/**  Whether the car at a cell may move this step: a number 0..1 per cell and step, the same wherever it is asked
 * (the car's own cell and the cell it would move into ask for the same car).
 *
 * @param cell  The car's cell, anywhere (wrapped into the field). (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float carGo(ivec2 cell)
{
    uvec2 c = uvec2(stWrap(cell));
    return float(stHashU(c.x + stHashU(c.y + stHashU(uint(stateFrame) * 8u + 5u))) >> 8u) / 16777216.0;
}
/**  The state pass: the next state of this cell from the last one (the rule of the scene).
 *
 *
 * @return
 *   The cell's new state.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    if (stateFrame < 0.5) {
        float l = luma(phAt(vec2(ip) + 0.5, 1.2));
        float rho = 0.22 + 0.22 * l;
        float r = stRand(0);
        float t = r < rho ? (stRand(1) < 0.5 ? 1.0 : 2.0) : 0.0;
        return vec4(t, float(ip.x), float(ip.y), 1.0);
    }
    // Each car moves with a chance that the swell sets; the step itself always runs.  Until 03.12.2026 quiet music
    // skipped whole steps: the whole field stood for a twelfth of a second and drove on, at random, a stop-and-go of
    // all the cars at once (56 jumps in 21 s on the recheck of the catalogue bench).
    float go = 0.5 + 0.5 * clamp(audioSwell, 0.0, 1.0);
    vec4 c = stAt(ip);
    bool redPhase = (int(stateFrame) & 1) == 0;
    if (redPhase) {
        vec4 left = stAt(ip - ivec2(1, 0));
        vec4 right = stAt(ip + ivec2(1, 0));
        if (abs(c.r - 1.0) < 0.5 && right.r < 0.5 && carGo(ip) < go) return vec4(0.0, c.gb, 1.0);
        if (c.r < 0.5 && abs(left.r - 1.0) < 0.5 && carGo(ip - ivec2(1, 0)) < go) return left;
        return c;
    }
    vec4 below = stAt(ip - ivec2(0, 1));
    vec4 above = stAt(ip + ivec2(0, 1));
    if (abs(c.r - 2.0) < 0.5 && above.r < 0.5 && carGo(ip) < go) return vec4(0.0, c.gb, 1.0);
    if (c.r < 0.5 && abs(below.r - 2.0) < 0.5 && carGo(ip - ivec2(0, 1)) < go) return below;
    return c;
}
void main()
{
    if (statePass == 1) { fragColor = stateStep(); return; }
    vec2 p = screenP();
    float zoom = 0.5 - 0.2 * clamp(scaleP, 0.0, 1.0);
    vec2 cc = stView(p, zoom);
    // the cell as the step before and as now, blended by the step under way: the cars hop a cell 30 times a second,
    // and the newest step alone made the picture step (the jump screening of 02.12.2026)
    ivec2 ic = stWrap(ivec2(floor(cc)));
    vec3 ph = phAt(cc, 1.0);
    vec3 col = vec3(0.0);
    for (int k = 0; k < 2; ++k) {
        vec4 s = k == 0 ? texelFetch(texStatePrev, ic, 0) : texelFetch(texState, ic, 0);
        vec3 car = phAt(s.gb + 6.0 * vec2(sin(0.02 * audioAdvance), cos(0.017 * audioAdvance)), 3.0);
        car = mix(vec3(luma(car)), car, 1.3);
        vec3 c = ph * 0.6;   // the picture under the traffic (almost black until 28.12.2026: the cars alone were noise)
        if (abs(s.r - 1.0) < 0.5) c = mix(ph, car, 0.6) * vec3(1.5, 0.85, 0.6);
        else if (abs(s.r - 2.0) < 0.5) c = mix(ph, car, 0.6) * vec3(0.6, 0.95, 1.5);
        col += c * (k == 0 ? 1.0 - clamp(stateFrac, 0.0, 1.0) : clamp(stateFrac, 0.0, 1.0));
    }
    finish(col * 1.1);
}
