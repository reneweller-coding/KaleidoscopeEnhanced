//@doc
 * @brief KALEIDO TOUCHING CIRCLES: a kaleidoscope of round mirrors that touch each other.  A ring of three
 * to seven mirror balls, one inside the ring and one round it: each shows all the others turned inside out,
 * and itself in them, and so on without end.  What is left between them are two small gaps with three
 * corners; all the picture is made of these two pieces of the photo.  Every circle in the picture holds the
 * whole picture again, so wherever two of them touch, a chain of ever smaller images runs into the point.
 * A reflection in a circle keeps every angle and every shape, so the photo is as sharp in the smallest as
 * in the largest.  The whole lies on a sphere, which turns slowly: circles swell, become straight for a
 * moment, turn over and shrink again, and all of them keep touching.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance     -> the sphere turns (integrated)
 *   audioPhase       -> the photo turns in the gaps, the two of them against each other (integrated)
 *   audioHarmAdvance -> chord changes carry the gaps on to other parts of the photo (integrated)
 *   audioBassSlow, audioHighSlow ->
 *                        the light of the inner gap and of the outer one
 *   voiceP           -> the voices' roles behind the mirrors (mirrorVoices()), so that every star shows
 *                       them: kick, snare, hi-hat, melody, stereo, build-up and bar phase each light a part
 *                       of the chamber; 0 = none
 *
 * Knobs: ringP (how many mirrors the ring has), sizeP (its size), axisP (the axis the sphere turns about),
 * pieceP (how much of the photo a gap shows), lossP (the light that a reflection takes), secondP (above two
 * thirds the outer gap shows the second photo), hueP.  Distinct from ApollonianGlowWeb, which draws the
 * circles as lines.
//@params ringP sizeP axisP pieceP lossP secondP
//@audio audioHarmAdvance audioBassSlow audioHighSlow
//@body
void main()
{
    vec2 p = screenP();
    float n = 3.0 + floor(4.99 * ringP), a = 3.14159265 / n, ca = cos(a), sa = sin(a);
    float way = 0.040 * sceneTime + 0.7 * sceneAdvance, dir = 6.2831853 * axisP + 0.3 * way, size = mix(0.46, 0.68, sizeP);
    // on the unit sphere the ring lies along the equator, the inner and the outer mirror round the poles
    vec4 r = mirrorMove(mirrorRay(p), 1.0 / size, 0.010 * sceneTime, vec2(0.0));
    r = mirrorCarry(r, 1.0, vec2(cos(dir), sin(dir)), way + 6.2831853 * sizeP);
    r = mirrorRing(mirrorMove(r, ca, 0.0, vec2(0.0)), n);
    float k = r.w;
    bool inner = step(dot(r.xy, r.xy), ca * ca) > 0.5;
    // the gap's three corners: where the ring's mirror touches the middle one, where it touches its neighbour, and the edge
    float e = inner ? 1.0 - sa : 1.0 + sa;
    vec2 A = vec2(e, 0.0), B = ca * vec2(ca, sa), C = e * vec2(ca, sa), m = 0.5 * (A + B);
    vec3 axis = vec3(m, max(length(A - m), length(C - m)));
    vec2 wander = vec2(0.021, 0.017) * sceneTime + 0.35 * audioHarmAdvance + 6.28 * vec2(sizeP, axisP) + (inner ? vec2(0.0) : vec2(2.0, 3.6));
    float big = size * axis.z / ca, piece = mirrorWiden(mirrorPiece(big, 0.6 + 0.8 * pieceP), wander);
    vec4 u = mirrorChamber(r, axis, piece, (inner ? 1.0 : -1.0) * (0.035 * sceneTime + 0.2 * audioPhase), wander);
    vec3 mean = mirrorSeen(mirrorMean(), piece, wander);
    bool second = !inner && secondP > 0.667;
    vec3 col = second ? mirrorOther(u) : mirrorShine(mirrorForm(u, piece, mean) * mirrorPhoto(u, mean), mean);
    col = mirrorShade(col, second ? imgB(vec2(0.5), 10.0) : mean, pow(mix(0.84, 0.70, lossP), k));
    col *= 0.86 + 0.4 * clamp(inner ? audioBassSlow : audioHighSlow, 0.0, 1.0);
    finish(mirrorVoices(col, r, axis, big));
}
