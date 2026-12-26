//@doc
 * @brief KALEIDO LATE MIRRORS: mirrors that take their time.  The star in the middle shows what happens now; its
 * reflection shows what happened a moment ago, the reflection's reflection what happened before that.  So nothing moves in
 * the whole picture at once: a movement begins in the middle and runs outwards from star to star like a ring on water.
 * Behind the mirrors runs another scene of the show, whose last seven seconds are kept; with a photo it is the
 * turning and wandering of the photo that comes later and later.
 *
 * Audio Reactivity (structure, not only light):
 *   audioPhase        -> the picture turns behind the mirrors (integrated)
 *   audioHarmAdvance  -> chord changes carry the chamber on to another part of the picture (integrated)
 *   audioSpectrumSlow -> every ring of stars glows with bands of its own
 *   voiceP            -> the voices' roles behind the mirrors (mirrorVoices())
 *
 * Knobs: tubeP (the triangle: stars of six, of eight or of twelve), sizeP (how large the stars are), lateP (how late every
 * mirror is), pieceP (how much of the picture a star shows), hueP.
//@params tubeP sizeP lateP pieceP
//@audio audioHarmAdvance audioSpectrumSlow[32]
//@body
void main()
{
    vec2 p = screenP();
    int tube = int(min(floor(3.0 * tubeP), 2.0));
    float d = mix(0.18, 0.30, sizeP) * (tube == 0 ? 0.9 : 1.0);
    vec4 r = mirrorTriangle(mirrorMove(mirrorRay(p), 1.0, 0.010 * sceneTime, vec2(0.0)), tube, d);
    vec3 axis = mirrorAxis(tube, d);
    float ago = r.w * mix(0.5, 1.1, lateP) * (tube == 2 ? 0.8 : 1.0), then1 = sceneTime - ago;
    // to and fro, not round and round: the wave has to be seen as a wave
    float swing = 0.55 * sin(0.42 * then1) + 0.35 * sin(0.27 * then1 + 1.0);
    vec2 wander = vec2(0.0171, 0.0143) * sceneTime + 0.3 * audioHarmAdvance + 6.28 * vec2(sizeP, pieceP);
    float piece = mirrorWiden(mirrorPiece(axis.z, pieceP), wander);
    vec4 u = mirrorChamber(r, axis, piece, swing + 0.15 * audioPhase, wander);
    vec3 mean = mirrorSeen(mirrorMean(), piece, wander);
    vec3 col = mirrorShine(mirrorForm(u, piece, mean) * (mirrorWhite(mirrorPast(u.xy, mirrorField(u), ago), mean) * mirrorPast(u.xy, max(log2(u.z * 1024.0 / resolution.y) - 0.4, 0.0), ago)), mean);
    col = mirrorShade(col, mean, mirrorLoss(r.w, 0.35));
    finish(mirrorVoices(col * mirrorOrder(0.8 * r.w, 0.45), r, axis, axis.z));
}
