//@doc
 * @brief KALEIDO WITHIN KALEIDO: a kaleidoscope pointed at the picture of another one.  The far tube has
 * three mirrors and shows a field of small stars; the near one has two mirrors at an angle that no field
 * can have -- a fifth, seventh, eighth, ninth, tenth or twelfth of the half circle -- and folds the field
 * into a rosette.  As the near tube wanders over the field, its stars come out of the one mirror and go
 * into the other: they meet their own reflections, melt into larger flowers of a new number of petals and
 * part again, a pattern that seems to have a symmetry of five or seven everywhere and never repeats itself.
 * Both times the mirrors are exact and the photo behind them is only turned and moved, in its own colours.
 * The light sinks with every reflection in the far tube, so its middle star shows as a wreath of lamps.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance       -> the near tube wanders on over the field of stars (integrated)
 *   audioPhase         -> the far tube's object chamber turns, and the far tube slowly with it (integrated)
 *   audioSectionId/Age -> which triangle the far tube has; a new section opens the next one in the middle
 *   audioSwell         -> how far the light reaches from the far tube's middle
 *   voiceP             -> the voices' roles behind the mirrors (mirrorVoices()), so that every star shows
 *                         them: kick, snare, hi-hat, melody, stereo, build-up and bar phase each light a
 *                         part of the chamber; 0 = none
 *
 * Knobs: petalsP (the near tube's petals), tubeP (the far tube's triangle), cellP (the size of its stars),
 * pieceP (how much of the photo its chamber shows), lampP (how much the light gathers in its middle), hueP.
 * Distinct from RecursiveKaleidoCells, whose cells hold kaleidoscopes one in the other.
//@params petalsP tubeP cellP pieceP lampP
//@audio audioSwell audioSectionId audioSectionPrev audioSectionAge
//@body
/** The petals the near tube can have. */
const float Petals[6] = float[6](5.0, 7.0, 8.0, 9.0, 10.0, 12.0);

/**  The light of the far tube's field.
 *
 * @param r     The ray after the near tube's mirrors. (in)
 * @param tube  The far tube's triangle (mirrorTriangle()). (in)
 * @param mean  The photo's mean colour. (in)
 *
 * @return
 *   The light.
 **/
vec3 farLight(vec4 r, int tube, vec3 mean)
{
    float d = mix(0.13, 0.25, cellP) * (tube == 1 ? 0.85 : 1.0), way = 0.05 * sceneTime + 0.9 * sceneAdvance;
    r = mirrorMove(r, 1.0, 0.020 * sceneTime + 0.05 * audioPhase, vec2(0.0));
    r.xy += vec2(0.30, 0.24) * sin(vec2(0.62, 0.47) * way + 6.28 * vec2(petalsP, cellP)) - vec2(0.2, 0.0);
    r = mirrorTriangle(r, tube, d);
    float n = r.w;
    vec2 wander = vec2(0.021, 0.017) * sceneTime + 6.28 * vec2(tubeP, pieceP);
    vec3 axis = mirrorAxis(tube, d);
    float piece = mirrorWiden(mirrorPiece(axis.z, pieceP), wander);
    vec4 u = mirrorChamber(r, axis, piece, 0.035 * sceneTime + 0.2 * audioPhase, wander);
    mean = mirrorSeen(mean, piece, wander);
    float lamp = pow(mix(0.99, mix(0.90, 0.96, clamp(audioSwell, 0.0, 1.0)), lampP), n);
    return mirrorVoices(mirrorShade(mirrorShine(mirrorForm(u, piece, mean) * mirrorPhoto(u, mean), mean), mean, lamp), r, axis, axis.z);
}

void main()
{
    vec2 p = screenP();
    float n = Petals[int(min(floor(6.0 * petalsP), 5.0))];
    vec3 mean = mirrorMean();
    vec2 q = rot2(0.010 * sceneTime) * p;
    vec4 r = mirrorWedge(mirrorRay(q), n);
    int now = int(mod(floor(3.0 * tubeP) + max(audioSectionId, 0.0), 3.0)), old = int(mod(floor(3.0 * tubeP) + max(audioSectionPrev, 0.0), 3.0));
    float shade = 1.0, w = now == old ? 1.0 : mirrorBloom(q, n, smoothstep(0.0, 7.0, audioSectionAge), shade);
    vec3 col = vec3(0.0);
    if (w > 0.0) col += w * farLight(r, now, mean);
    if (w < 1.0) col += (1.0 - w) * shade * farLight(r, old, mean);
    finish(col);
}
