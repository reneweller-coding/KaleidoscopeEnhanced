//@doc
 * @brief KALEIDO CURVED WORLDS: the same kaleidoscope in a round world, in a flat one and in one that
 * curves away.  Three mirrors at a half, a third and a fourth or fifth of the half circle close to a ball;
 * with a sixth they close to the plane; with a seventh or an eighth only the hyperbolic plane has room for
 * them.  So with every petal more in the middle star the whole world bends: from a globe of stars that grow
 * towards its rim, over the even field, to a disc whose stars crowd smaller and smaller against an edge
 * they never reach.  The scene walks up and down this ladder; the next world opens in the middle of the old
 * one like a flower with its own number of petals.  A mirror of a round world is a circle on the flat
 * screen, and all of it keeps every angle and every shape, the photo sharp in every star.
 *
 * Audio Reactivity (structure, not only light):
 *   audioHarmAdvance  -> chord changes push the walk from world to world (integrated)
 *   sceneAdvance      -> the world drifts under the tube (integrated, bounded)
 *   audioPhase        -> the object chamber turns behind the mirrors (integrated)
 *   audioSpectrumSlow -> the light of every ring of tiles round the middle star
 *   voiceP            -> the voices' roles behind the mirrors (mirrorVoices()), so that every star shows
 *                        them: kick, snare, hi-hat, melody, stereo, build-up and bar phase each light a
 *                        part of the chamber; 0 = none
 *
 * Knobs: familyP (three or four petals round the other corners), startP (the first world), cellP (the
 * middle star's size), pieceP (how much of the photo the chamber shows), lossP (the light that a ring of
 * tiles takes), bandP (how strongly the rings follow the spectrum), hueP.  Distinct from
 * WallpaperGroupMorph, which stays in the plane.
//@params familyP startP cellP pieceP lossP bandP
//@audio audioHarmAdvance audioSpectrumSlow[32]
//@body
/**  The picture of one world.
 *
 * @param q     The place on the screen, turned with the pattern. (in)
 * @param w     The petals of the middle star and of the other corners' stars. (in)
 * @param mean  The photo's mean colour. (in)
 *
 * @return
 *   The light.
 **/
vec3 worldLight(vec2 q, vec2 w, vec3 mean)
{
    float bend = 4.0 - (w.x - 2.0) * (w.y - 2.0), size = mirrorWorldSize(w.x, w.y);        // > 0 a sphere, 0 the plane, < 0 hyperbolic
    float curv = abs(bend) < 0.5 ? 0.0 : sign(bend);
    float corner = 0.5 * length(vec2(resolution.x / resolution.y, 1.0));
    // the middle star's inner radius on the screen; the hyperbolic disc's edge stays outside the frame
    float cell = mix(0.19, 0.29, cellP);
    if (curv < 0.0) cell = max(cell, 1.05 * corner * size);
    float way = 0.05 * sceneTime + 0.9 * sceneAdvance + 6.28 * startP;
    vec4 r = mirrorMove(mirrorRay(q), size / cell, 0.0, vec2(0.0));
    r = mirrorCarry(r, curv, vec2(cos(0.37 * way), sin(0.37 * way)), 1.5 * size * sin(0.61 * way));
    r = mirrorWorld(mirrorMove(r, 1.0 / size, 0.0, vec2(0.0)), w.x, w.y);
    float n = r.w;
    vec3 axis = mirrorWorldAxis(w.x, w.y);
    vec2 wander = vec2(0.021, 0.017) * sceneTime + 6.28 * vec2(cellP, startP);
    float piece = mirrorWiden(mirrorPiece(cell * axis.z, pieceP), wander);
    vec4 u = mirrorChamber(r, axis, piece, 0.04 * sceneTime + 0.25 * audioPhase, wander);
    mean = mirrorSeen(mean, piece, wander);
    vec3 col = mirrorShade(mirrorShine(mirrorForm(u, piece, mean) * mirrorPhoto(u, mean), mean), mean, mirrorLoss(n, lossP)) * mirrorOrder(n, 0.5 * bandP);
    return mirrorVoices(col, r, axis, cell * axis.z);
}

/**  The world on one step of the ladder: up from the ball to the hyperbolic plane and down again.
 *
 * @param k  The step, any whole number. (in)
 *
 * @return
 *   The petals of the middle star and of the other corners' stars.
 **/
vec2 ladder(float k)
{
    float n = familyP < 0.5 ? 4.0 : 3.0;                       // the highest rung: 4 5 6 7 8 with 3, or 3 4 5 6 with 4
    float i = n - abs(mod(k, 2.0 * n) - n);
    return familyP < 0.5 ? vec2(4.0 + i, 3.0) : vec2(3.0 + i, 4.0);
}

void main()
{
    vec2 p = screenP(), q = rot2(0.012 * sceneTime) * p;
    float walk = 8.0 * startP + 0.022 * sceneTime + 0.18 * audioHarmAdvance, st = floor(walk);
    vec2 now = ladder(st), old = ladder(st - 1.0);
    vec3 mean = mirrorMean(), col = vec3(0.0);
    float shade, w = mirrorBloom(q, now.x, smoothstep(0.0, 0.30, walk - st), shade);
    if (w > 0.0) col += w * worldLight(q, now, mean);
    if (w < 1.0) col += (1.0 - w) * shade * worldLight(q, old, mean);
    finish(col);
}
