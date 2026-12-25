//@doc
 * @brief KALEIDO GEODESIC GLIDE: a flight along a straight line of the hyperbolic plane, seen in mirrors.
 * Three mirrors at angles too small for the plane (a half, a seventh and a third of the half circle, or a
 * half, a fifth and a quarter ...) close to a field of stars in the hyperbolic plane, where there is more
 * room the farther one goes.  The plane is laid out as an endless ribbon that keeps every angle and every
 * shape: along its middle runs a straight line, and towards both edges the same stars stand smaller and
 * smaller, in ever more rows, down to a lace of light.  A flight along the line is a plain shift of the
 * ribbon, so the picture glides past evenly and never ends; the line is a mirror itself, so above and below
 * are each other's image all the time.  Each row of tiles away from the line has lost a little of the light
 * and glows with bands of its own of the spectrum.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance      -> the glide along the line (integrated)
 *   audioPhase        -> the object chamber turns behind the mirrors (integrated)
 *   audioSpectrumSlow -> the light of every row of tiles: the bass along the line, the highs in the lace
 *   audioHarmAdvance  -> chord changes carry the chamber on to another part of the photo (integrated)
 *   audioSwell        -> how far the light reaches into the lace
 *   voiceP            -> the voices' roles behind the mirrors (mirrorVoices()), so that every star shows
 *                        them: kick, snare, hi-hat, melody, stereo, build-up and bar phase each light a
 *                        part of the chamber; 0 = none
 *
 * Knobs: worldP (which of six star patterns), widthP (how much of the ribbon the frame shows), slopeP (how
 * the ribbon leans), pieceP (how much of the photo the chamber shows), lossP (the light that a row takes),
 * bandP (how strongly the rows follow the spectrum), hueP.  Distinct from HyperbolicKaleidoscope, which
 * drives through the round disc.
//@params worldP widthP slopeP pieceP lossP bandP
//@audio audioSwell audioHarmAdvance audioSpectrumSlow[32]
//@body
/** The star patterns: how many petals stand round the middle of a tile. */
const float Middle[6] = float[6](7.0, 5.0, 8.0, 6.0, 4.0, 5.0);
/** And how many round its corners. */
const float Corner[6] = float[6](3.0, 4.0, 3.0, 4.0, 5.0, 5.0);

void main()
{
    int i = int(min(floor(6.0 * worldP), 5.0));
    vec2 p = screenP(), w = vec2(Middle[i], Corner[i]);
    float wide = mix(2.25, 2.70, widthP) + 0.10 * sin(0.07 * sceneTime);                 // hyperbolic length over the frame's height
    float lean = 0.05 * (2.0 * slopeP - 1.0) + 0.015 * sin(0.05 * sceneTime);
    float period = mirrorWorldPeriod(w.x, w.y), size = mirrorWorldSize(w.x, w.y);
    vec4 r = mirrorMove(mirrorRay(p), wide, lean, vec2(0.0));
    r.x = mod(r.x + 0.045 * sceneTime + 1.0 * sceneAdvance + 0.5 * period, period) - 0.5 * period;
    r = mirrorWorld(mirrorMove(mirrorRibbon(r), 1.0 / size, 0.0, vec2(0.0)), w.x, w.y);
    float n = r.w;
    vec3 axis = mirrorWorldAxis(w.x, w.y);
    vec2 wander = vec2(0.021, 0.017) * sceneTime + 0.35 * audioHarmAdvance + 6.28 * vec2(widthP, slopeP);
    float big = 2.0 * size * axis.z / wide, piece = mirrorWiden(mirrorPiece(big, pieceP), wander);
    vec4 u = mirrorChamber(r, axis, piece, 0.04 * sceneTime + 0.25 * audioPhase, wander);
    vec3 mean = mirrorSeen(mirrorMean(), piece, wander), col = mirrorShine(mirrorForm(u, piece, mean) * mirrorPhoto(u, mean), mean);
    col = mirrorShade(col, mean, mirrorLoss(n, lossP * (0.85 - 0.3 * clamp(audioSwell, 0.0, 1.0)))) * mirrorOrder(n, 0.5 * bandP);
    finish(mirrorVoices(col, r, axis, big));
}
