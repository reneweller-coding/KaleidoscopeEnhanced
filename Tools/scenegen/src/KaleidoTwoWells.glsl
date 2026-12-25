//@doc
 * @brief KALEIDO TWO WELLS: the endless field of a kaleidoscope with three mirrors, spanned between two
 * points.  The stars rise out of the one well, grow, stream over to the other in wide arcs, shrink again
 * and sink into it, all the time.  The map that spans the field so is the one of Escher's whirlpools: it
 * keeps every angle and every shape, the mirrors become circles through the wells and spirals round them,
 * and every star is a true star with the photo sharp in its petals.  The two wells circle slowly round each
 * other.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance     -> the stream from well to well (integrated)
 *   audioPhase       -> the photo turns in every star (integrated)
 *   audioHarmAdvance -> chord changes carry the stars on to another part of the photo (integrated)
 *   audioBassSlow, audioHighSlow ->
 *                        the light of the one well and of the other
 *   voiceP           -> the voices' roles behind the mirrors (mirrorVoices()), so that every star shows
 *                       them: kick, snare, hi-hat, melody, stereo, build-up and bar phase each light a part
 *                       of the chamber; 0 = none
 *
 * Knobs: tubeP (the triangle: stars of six, of eight or of twelve), armsP (how many stars stand round a
 * well), leanP (how far their lines lean into spirals), pieceP (how much of the photo a star shows), farP
 * (how far apart the wells lie), hueP.  Distinct from KaleidoMirrorWell, whose field comes out of one well
 * and fills the frame.
//@params tubeP armsP leanP pieceP farP
//@audio audioHarmAdvance audioBassSlow audioHighSlow
//@body
void main()
{
    vec2 p = screenP();
    int tube = int(min(floor(3.0 * tubeP), 2.0));
    float m = 2.0 + floor(2.99 * armsP), n = 1.0 + floor(2.99 * leanP), c = mix(0.42, 0.60, farP);
    vec2 t = tube == 1 ? vec2(2.0 * m, 2.0 * n) : vec2(2.0 * m + n, 1.7320508 * n);    // the shift a turn round a well is
    vec2 q = rot2(0.35 * sin(0.045 * sceneTime + 0.4 * sceneAdvance + 6.28 * farP)) * p;
    vec4 r = mirrorTwoWells(mirrorRay(q), c, t);
    float size = length(t) / 6.2831853;
    vec2 up = vec2(t.y, -t.x) / length(t);                                              // the way from the one to the other
    r.xy -= size * (up * (0.045 * sceneTime + 0.8 * sceneAdvance) + vec2(-up.y, up.x) * (0.012 * sceneTime + 0.03 * audioPhase));
    r = mirrorTriangle(r, tube, 1.0);
    vec2 wander = vec2(0.021, 0.017) * sceneTime + 0.35 * audioHarmAdvance + 6.28 * vec2(armsP, pieceP);
    vec3 axis = mirrorAxis(tube, 1.0);
    float big = 0.6 * c * axis.z / size, piece = mirrorWiden(mirrorPiece(big, pieceP), wander);
    vec4 u = mirrorChamber(r, axis, piece, 0.03 * sceneTime + 0.2 * audioPhase, wander);
    vec3 mean = mirrorSeen(mirrorMean(), piece, wander), col = mirrorShine(mirrorForm(u, piece, mean) * mirrorPhoto(u, mean), mean);
    float a = exp(-length(q + vec2(c, 0.0)) / 0.10), b = exp(-length(q - vec2(c, 0.0)) / 0.10);
    col *= 1.0 + 1.1 * a * (clamp(audioBassSlow, 0.0, 1.0) - 0.35) + 1.1 * b * (clamp(audioHighSlow, 0.0, 1.0) - 0.35);
    finish(mirrorVoices(col, r, axis, big));
}
