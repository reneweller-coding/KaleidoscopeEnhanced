//@doc
 * @brief KALEIDO THREE COLOURS: a kaleidoscope that has another number of mirrors for every colour.  Red light sees a star
 * of a few petals, green light one of twice as many, blue light one of three times as many.  Between the mirrors that all
 * three share the photo stands in its own colours; behind the first mirror that only one light knows they part and shine
 * over each other like three slide projectors.  The whole is still an exact star.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance     -> the star turns (integrated)
 *   audioPhase       -> the photo turns behind the mirrors (integrated)
 *   audioHarmAdvance -> chord changes carry the chamber on to another part of the photo (integrated)
 *   audioBassSlow/MidSlow/HighSlow -> the light of the red, the green and the blue star
 *
 * Knobs: petalP (the fewest petals, three to six), ringP (how large the round mirror is), pieceP (how much of
 * the photo a petal shows), hueP.
//@params petalP ringP pieceP
//@audio audioBassSlow audioMidSlow audioHighSlow audioHarmAdvance
//@body
void main()
{
    vec2 p = screenP();
    float n = 3.0 + floor(3.99 * petalP), ring = mix(0.44, 0.62, ringP), go = 0.021 * sceneTime + 0.32 * sceneAdvance;
    vec2 wander = vec2(0.0171, 0.0143) * sceneTime + 0.3 * audioHarmAdvance + 6.28 * vec2(ringP, pieceP);
    vec3 axis = vec3(0.5 * ring, 0.12 * ring, 0.56 * ring), mean = mirrorMean();
    float piece = mirrorWiden(mirrorPiece(axis.z, pieceP), wander);
    mean = mirrorSeen(mean, piece, wander);
    const float Wide = 0.55;                                                                    // from one round mirror to the next, as a logarithm
    vec3 col = vec3(0.0), lit = vec3(0.85) + 0.45 * vec3(audioBassSlow, audioMidSlow, audioHighSlow);
    for (int i = 0; i < 3; ++i) {
        float c = float(i), m = n * (c + 1.0);
        vec4 r = mirrorWedge(mirrorMove(mirrorRay(p), 1.0, 0.4 * go, vec2(0.0)), m);
        // round mirrors: outside the great one the star stands turned inside out, and once more outside the next
        float l = max(length(r.xy), 1e-5), out1 = max(log(l / ring), 0.0), in1 = abs(mod(out1 + Wide, 2.0 * Wide) - Wide);
        r.xyz *= exp(-in1 - out1);
        r.w += ceil(out1 / Wide);
        vec4 u = mirrorChamber(r, axis, piece, 0.022 * sceneTime + 0.15 * audioPhase, wander);
        col[i] = lit[i] * mirrorShine(mirrorPhoto(u, mean), mean)[i];
    }
    finish(col);
}
