//@doc
 * @brief KALEIDO MIRROR TUBE: the classic tube with three mirrors, and the one with four.  Whoever looks
 * into it sees the triangle of the object chamber and its reflections, reflections of reflections and so
 * on: a field of stars without end.  Only three triangles close to such a field -- 60-60-60, 45-45-90 and
 * 30-60-90 degrees -- and a rectangle; the music's sections choose among the four, and the new tube opens
 * in the middle of the old one like a flower.  The rectangle's sides breathe against each other, the one
 * tube whose mirrors may move.  Each reflection takes a little of the light, so the middle star is the
 * brightest and the field sinks into depth, and each order of reflections glows with bands of its own of
 * the spectrum: the bass in the middle, the highs at the rim.  The photo is only turned and moved behind
 * the mirrors, never bent, in its own colours.
 *
 * Audio Reactivity (structure, not only light):
 *   audioSectionId/Age -> which tube it is; a new section opens the next one in the middle
 *   audioPhase         -> the object chamber turns (integrated)
 *   audioSpectrumSlow  -> the light of every order of reflections
 *   audioHarmAdvance   -> chord changes carry the chamber on to another part of the photo (integrated)
 *   voiceP             -> the voices' roles behind the mirrors (mirrorVoices()), so that every star shows
 *                         them: kick, snare, hi-hat, melody, stereo, build-up and bar phase each light a
 *                         part of the chamber; 0 = none
 *
 * Knobs: tubeP (which tube comes first), cellP (its width), pieceP (how much of the photo the chamber
 * shows), lossP (what a reflection takes), bandP (how strongly the orders follow the spectrum), hueP.
 * Distinct from TextureOrbifoldFlow, which bends its field, and from Teleidoscope, which has a lens in
 * front.
//@params tubeP cellP pieceP lossP bandP
//@audio audioHarmAdvance audioSpectrumSlow[32] audioSectionId audioSectionPrev audioSectionAge
//@body
/**  The picture in one tube.
 *
 * @param p     The place on the screen, turned with the tube. (in)
 * @param tube  0 60-60-60, 1 45-45-90, 2 30-60-90 degrees, 3 a rectangle. (in)
 * @param mean  The photo's mean colour. (in)
 *
 * @return
 *   The light.
 **/
vec3 tubeLight(vec2 p, int tube, vec3 mean)
{
    float d = mix(0.27, 0.46, cellP) * (tube == 1 ? 0.85 : 1.0);
    vec4 r = mirrorRay(p);
    vec3 axis;
    if (tube < 3) {
        r = mirrorTriangle(r, tube, d);
        axis = mirrorAxis(tube, d);
    } else {
        vec2 s = d * (1.0 + vec2(0.32, -0.32) * sin(0.06 * sceneTime + 0.6 * sceneAdvance));
        r = mirrorBox(r, s);
        axis = vec3(0.5 * s, 0.5 * length(s));
    }
    float n = r.w;
    vec2 wander = vec2(0.021, 0.017) * sceneTime + 0.35 * audioHarmAdvance + vec2(1.0, 4.0) + 6.28 * vec2(tubeP, cellP);
    float piece = mirrorWiden(mirrorPiece(axis.z, pieceP), wander);
    vec4 u = mirrorChamber(r, axis, piece, 0.04 * sceneTime + 0.25 * audioPhase, wander);
    mean = mirrorSeen(mean, piece, wander);
    vec3 col = mirrorShine(mirrorForm(u, piece, mean) * mirrorPhoto(u, mean), mean) * mirrorLoss(n, lossP) * mirrorOrder(n, 0.5 * bandP);
    return mirrorVoices(col, r, axis, axis.z);
}

void main()
{
    vec2 p = screenP(), q = rot2(0.010 * sceneTime) * (p - 0.05 * vec2(sin(0.031 * sceneTime), cos(0.023 * sceneTime)));
    vec3 mean = mirrorMean();
    int now = int(mod(floor(4.0 * tubeP) + max(audioSectionId, 0.0), 4.0)), old = int(mod(floor(4.0 * tubeP) + max(audioSectionPrev, 0.0), 4.0));
    float shade = 1.0, w = now == old ? 1.0 : mirrorBloom(q, now == 1 ? 8.0 : 6.0, smoothstep(0.0, 7.0, audioSectionAge), shade);
    vec3 col = vec3(0.0);
    if (w > 0.0) col += w * tubeLight(q, now, mean);
    if (w < 1.0) col += (1.0 - w) * shade * tubeLight(q, old, mean);
    finish(col);
}
