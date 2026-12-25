//@doc
 * @brief KALEIDO MIRROR WELL: a kaleidoscope without a size.  Its mirrors are rays and circles round the
 * middle, or two families of spirals: the endless field of a tube with three mirrors, laid round a point so
 * that the way inwards goes on for ever.  Stars and flowers open out of the middle, all alike and each
 * larger than the last, and drift past.  The map that rolls the field up keeps every angle and every shape,
 * so a star is a true star with the photo sharp in its petals wherever it stands; it is only small in the
 * depth and large in front.  The field closes round the well only for whole numbers: so many stars side by
 * side round the middle, so many turned aside -- none aside gives rings, some give spirals that lean like
 * the seeds of a sunflower.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance     -> the way out of the well (integrated)
 *   audioPhase       -> the photo turns in every star (integrated)
 *   audioHarmAdvance -> chord changes carry the stars on to another part of the photo (integrated)
 *   audioSwell       -> light out of the depth
 *   voiceP           -> the voices' roles behind the mirrors (mirrorVoices()), so that every star shows
 *                       them: kick, snare, hi-hat, melody, stereo, build-up and bar phase each light a part
 *                       of the chamber; 0 = none
 *
 * Knobs: tubeP (the triangle: stars of six, of eight or of twelve), armsP (how many stars stand round the
 * well), leanP (how far they lean into spirals), pieceP (how much of the photo a star shows), depthP (from
 * a dark well to one with light at its end), hueP.  Distinct from TextureInfiniteRosettes, which nests
 * separate rosettes with borders.
//@params tubeP armsP leanP pieceP depthP
//@audio audioSwell audioHarmAdvance
//@body
void main()
{
    vec2 p = screenP();
    int tube = int(min(floor(3.0 * tubeP), 2.0));
    float m = 3.0 + floor(2.99 * armsP), n = floor(3.99 * leanP);
    vec2 t = tube == 1 ? vec2(2.0 * m, 2.0 * n) : vec2(2.0 * m + n, 1.7320508 * n);    // the shift a turn round the well is
    vec4 r = mirrorWell(mirrorRay(p), t);
    float size = length(t) / 6.2831853;
    vec2 up = vec2(t.y, -t.x) / length(t);                                              // the way out
    r.xy -= size * (up * (0.045 * sceneTime + 0.9 * sceneAdvance) + vec2(-up.y, up.x) * (0.012 * sceneTime + 0.03 * audioPhase));
    r = mirrorTriangle(r, tube, 1.0);
    vec2 wander = vec2(0.021, 0.017) * sceneTime + 0.35 * audioHarmAdvance + 6.28 * vec2(armsP, pieceP);
    vec3 axis = mirrorAxis(tube, 1.0);
    float big = 0.42 * axis.z / size, piece = mirrorWiden(mirrorPiece(big, pieceP), wander);
    vec4 u = mirrorChamber(r, axis, piece, 0.03 * sceneTime + 0.2 * audioPhase, wander);
    vec3 mean = mirrorSeen(mirrorMean(), piece, wander), col = mirrorShine(mirrorForm(u, piece, mean) * mirrorPhoto(u, mean), mean);
    float l = length(p), depth = exp(-l / 0.09);
    col = mix(col, mirrorShade(col, mean, 0.15), depth * (1.0 - smoothstep(0.2, 0.6, depthP)));
    col *= 1.0 + depth * smoothstep(0.4, 0.9, depthP) * (0.5 + 1.3 * clamp(audioSwell, 0.0, 1.0));
    finish(mirrorVoices(col, r, axis, big));
}
