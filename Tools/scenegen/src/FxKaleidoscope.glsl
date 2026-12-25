//@doc
 * @brief FX KALEIDOSCOPE: real mirrors in front of whatever scene is playing.  A round chamber looks at the
 * finished frame, turns slowly and wanders over it, and before it stand two mirrors whose petals are born and close
 * again, or three mirrors with their endless field.  The scene stays sharp and undistorted behind them, every
 * reflection takes a little light, and the frame's border never comes into the chamber.
 *
 * (Until 25.12.2026 the frame was wrapped round the middle out to 1.5 heights and repeated beyond its border, every
 * image as bright as the first, and a change of the count was a cross-fade of two pictures.)
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance -> two mirrors: the petals are born and close (integrated)
 *   audioPhase   -> the chamber turns (integrated)
 *
 * Knobs: tubeP (two mirrors for the lower half, then the three triangles), sizeP (how large the three mirrors' pattern
 * is), pieceP (how much of the frame the chamber sees), startP (with how many petals it begins), hueP (unused).
//@params tubeP sizeP pieceP startP
//@audio
//@target fx
//@body
/** The walk over the petals: how many there are at the beginning of each step. */
const float WalkFrom[9] = float[9](4.0, 6.0, 8.0, 12.0, 9.0, 6.0, 5.0, 10.0, 8.0);
/** How many there are at its end. */
const float WalkTo[9] = float[9](6.0, 8.0, 12.0, 9.0, 6.0, 5.0, 10.0, 8.0, 4.0);
/** The rosette's turn in each step, in degrees, that leaves every mirror where the step before put it. */
const float WalkTurn[9] = float[9](0.0, 30.0, 7.5, 22.5, 2.5, 32.5, 32.5, 14.5, 37.0);
/** The turn that a whole round of the walk leaves behind, in degrees. */
const float WalkRound = 82.0;
/** The share of its light that every reflection leaves. */
const float Kept = 0.965;

/**  Where the mirrors look for a place of the picture.
 *
 * @param p  The place, screen heights from the middle. (in)
 *
 * @return
 *   xy the place in the scene's picture, 0..1; z how much larger a pixel is there; w the reflections on the way.
 **/
vec4 mirrored(vec2 p)
{
    float wide = resolution.x / resolution.y, corner = 0.5 * length(vec2(wide, 1.0));
    int tube = int(clamp(floor(6.0 * tubeP) - 2.0, 0.0, 3.0));
    vec4 r = mirrorRay(p);
    vec3 axis = corner * vec3(0.5, 0.2, 0.57);
    if (tube == 0) {
        float walk = 9.0 * startP + 0.022 * sceneTime + 0.45 * sceneAdvance, st = floor(walk);
        int i = int(mod(st, 9.0));
        float a = WalkFrom[i], b = WalkTo[i], m = abs(b - a), open = smoothstep(0.1, 0.9, walk - st);
        r = mirrorMove(r, 1.0, 0.010 * sceneTime + radians(WalkTurn[i] + WalkRound * floor(st / 9.0)), vec2(0.0));
        r = mirrorFan(r, m, min(a, b) / m, b > a ? open : 1.0 - open);
    } else {
        float d = mix(0.50, 0.80, sizeP);
        r = mirrorMove(r, 1.0, 0.008 * sceneTime, 0.3 * d * vec2(sin(0.027 * sceneTime), cos(0.021 * sceneTime)));
        r = mirrorTriangle(r, tube - 1, d);
        axis = mirrorAxis(tube - 1, d);
    }
    // the chamber on the frame: as large as on the screen or larger, and never over the border
    float k = min(axis.z * mix(0.85, 1.25, pieceP), 0.49);
    vec2 room = 0.5 * vec2(wide, 1.0) - k, at = room * vec2(0.8, 1.0) * sin(vec2(0.0171, 0.0137) * sceneTime + 6.28 * vec2(startP, pieceP));
    vec2 q = at + rot2(0.021 * sceneTime + 0.15 * audioPhase) * (r.xy - axis.xy) * k / axis.z;
    return vec4(q / vec2(wide, 1.0) + 0.5, r.z * k / axis.z, r.w);
}

/**  The light of a place of the scene, from a mip level of about eight rows.
 *
 * @param uv  The place, 0..1. (in)
 *
 * @return
 *   Its luminance.
 **/
float coarseLight(vec2 uv)
{
    return luma(imgLod(uv, max(log2(resolution.y / 8.0), 0.0)));
}

/**  How much brighter the mirrored picture has to be to be as bright as the scene.
 *
 * @return
 *   The factor, 0.5 .. 2.
 *
 * The mirrors repeat a part of the frame all the way round: a small bright form that crossed it lit the whole
 * frame and was gone four frames later (0.31 -> 0.11 of the full light, 24.12.2026), and a dark corner in it left the
 * screen black.  Both lights come from the same 24 places, spread evenly over the picture.
 **/
float sceneLight()
{
    float scene = 0.0, folded = 0.0;
    for (int i = 0; i < 24; ++i) {
        vec2 s = vec2((float(i) + 0.5) / 24.0, fract(0.618034 * float(i) + 0.5));
        vec4 r = mirrored((s - 0.5) * vec2(resolution.x / resolution.y, 1.0));
        scene += coarseLight(s);
        folded += coarseLight(r.xy) * pow(Kept, r.w);
    }
    return clamp((scene + 0.48) / (folded + 0.48), 0.5, 2.0);
}

void main()
{
    vec4 r = mirrored(gl_FragCoord.xy / resolution.y - 0.5 * vec2(resolution.x / resolution.y, 1.0));
    fragColor = vec4(imgLod(r.xy, max(log2(r.z), 0.0)) * pow(Kept, r.w) * sceneLight(), 1.0);
}
