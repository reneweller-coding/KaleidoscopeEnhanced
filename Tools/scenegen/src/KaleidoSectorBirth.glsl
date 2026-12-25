//@doc
 * @brief KALEIDO SECTOR BIRTH: two mirrors with the photo between them, a rosette over the whole frame
 * whose petals are born and fold away again.  Two mirrors close to a rosette only at a whole fraction of
 * the circle, so a plain kaleidoscope can go from six petals to eight only by a cut.  Here new petals open
 * out of a mirror like a fan: a pair of sectors grows from nothing between its neighbours, every border
 * stays a mirror with the same edge of the picture on both sides, and while the new ones widen all the
 * others close up.  So the rosette walks through 4, 6, 8, 12, 9, 6, 5, 10 and 8 petals without a seam and
 * without a cut.  Behind the mirrors the photo turns round the tube's axis, which lies between the mirrors
 * and not in their corner, as in a real tube: things come out of one mirror, cross the sector and are
 * swallowed by the other one.  The photo is only turned and moved, never bent, in its own colours.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance     -> the walk over the petals: the music opens and closes them (integrated)
 *   audioPhase       -> the photo turns behind the mirrors (integrated)
 *   audioHarmAdvance -> chord changes carry the tube on to another part of the photo (integrated)
 *   audioSwell       -> the light in the rosette's heart
 *   voiceP           -> the voices' roles behind the mirrors (mirrorVoices()), so that every star shows
 *                       them: kick, snare, hi-hat, melody, stereo, build-up and bar phase each light a part
 *                       of the chamber; 0 = none
 *
 * Knobs: startP (where the walk over the petals begins), paceP (its own pace), pieceP (how much of the
 * photo lies between the mirrors), axisP (how far the tube's axis lies from the rosette's middle), heartP
 * (the light in the heart), hueP.  Distinct from Kaleidoscope, whose mirror count changes by a cross-fade.
//@params startP paceP pieceP axisP heartP
//@audio audioSwell audioHarmAdvance
//@body
/** The walk over the petals: how many there are at the beginning of each step. */
const float WalkFrom[9] = float[9](4.0, 6.0, 8.0, 12.0, 9.0, 6.0, 5.0, 10.0, 8.0);
/** How many there are at its end. */
const float WalkTo[9] = float[9](6.0, 8.0, 12.0, 9.0, 6.0, 5.0, 10.0, 8.0, 4.0);
/** The rosette's turn in each step, in degrees, that leaves every mirror where the step before put it. */
const float WalkTurn[9] = float[9](0.0, 30.0, 7.5, 22.5, 2.5, 32.5, 32.5, 14.5, 37.0);
/** The turn that a whole round of the walk leaves behind, in degrees. */
const float WalkRound = 82.0;

void main()
{
    vec2 p = screenP();
    float corner = 0.5 * length(vec2(resolution.x / resolution.y, 1.0));
    float walk = 9.0 * startP + mix(0.020, 0.040, paceP) * sceneTime + 0.55 * sceneAdvance, st = floor(walk);
    int i = int(mod(st, 9.0));
    float a = WalkFrom[i], b = WalkTo[i], m = abs(b - a), g = min(a, b) / m;   // new petals open at m places, g full ones apart
    float open = smoothstep(0.1, 0.9, walk - st);
    vec4 r = mirrorMove(mirrorRay(p), 1.0, 0.012 * sceneTime + 0.04 * audioPhase + radians(WalkTurn[i] + WalkRound * floor(st / 9.0)), vec2(0.0));
    r = mirrorFan(r, m, g, b > a ? open : 1.0 - open);
    // the wedge up to the frame's corner lies in this circle, for four petals as for twelve
    vec3 axis = corner * vec3(mix(0.46, 0.54, axisP), 0.2, 0.59);
    vec2 wander = vec2(0.021, 0.017) * sceneTime + 0.35 * audioHarmAdvance + 6.28 * vec2(startP, axisP);
    float piece = clamp(mix(0.34, 0.50, pieceP) * mirrorGrain(), 0.28, 0.485);
    vec4 u = mirrorChamber(r, axis, piece, 0.03 * sceneTime + 0.22 * audioPhase, wander);
    vec3 mean = mirrorMean(), col = mirrorShine(mirrorForm(u, piece, mean) * mirrorPhoto(u, mean), mean);
    col *= 1.0 + heartP * clamp(audioSwell, 0.0, 1.0) * 0.7 * exp(-dot(p, p) / 0.035);
    finish(mirrorVoices(col, r, axis, axis.z));
}
