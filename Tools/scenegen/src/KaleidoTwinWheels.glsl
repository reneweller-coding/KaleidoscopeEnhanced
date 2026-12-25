//@doc
 * @brief KALEIDO TWIN WHEELS: a wheel kaleidoscope.  Instead of a closed chamber two wheels turn before the
 * mirrors, the one against the other.  The far one is the photo; the near one carries rings of round
 * glasses, and what is seen through a glass is another part of the photo, larger or smaller, lit up and
 * with a rim of light.  A glass that wanders across a mirror meets its own image: the two circles melt to a
 * lens, to a trefoil or a rosette where more mirrors meet, open to a whole circle again and part, and the
 * photo runs through them against the wheel's turn.  It is only turned, moved and made larger or smaller,
 * never bent, in its own colours.
 *
 * Audio Reactivity (structure, not only light):
 *   audioPhase       -> the wheels turn, one against the other (integrated)
 *   audioBassSlow, audioMidSlow, audioHighSlow ->
 *                        how large and how bright the glasses are: the rings take turns, a ring for each
 *   audioHarmAdvance -> chord changes carry the far wheel on to another part of the photo (integrated)
 *   voiceP           -> the voices' roles behind the mirrors (mirrorVoices()), so that every star shows
 *                       them: kick, snare, hi-hat, melody, stereo, build-up and bar phase each light a part
 *                       of the chamber; 0 = none
 *
 * Knobs: tubeP (which of the three triangles the mirrors make), cellP (its size), pieceP (how much of the
 * photo the far wheel shows), glassP (the glasses' size), powerP (how much smaller they make the photo;
 * above three quarters larger), secondP (above one half the glasses show the second photo), hueP.  Distinct
 * from KaleidoGlassBeads, whose circles stand still in the mirrors' corners and bend what they show, and
 * from KaleidoLensArray, whose lenses lie in front of the mirrors.
//@params tubeP cellP pieceP glassP powerP secondP
//@audio audioHarmAdvance audioBassSlow audioMidSlow audioHighSlow
//@body
/** How many glasses each ring of the near wheel has, from its axle outwards. */
const float Glasses[4] = float[4](3.0, 8.0, 14.0, 20.0);
/** The distance of two rings, in units of the chamber's radius. */
const float Ring = 0.88;
/** The smallest and the largest glass's radius: two of them never touch, however loud their voice. */
const vec2 Glass = vec2(0.325, 0.385);

void main()
{
    vec2 p = screenP();
    int tube = int(min(floor(3.0 * tubeP), 2.0));
    float d = mix(0.33, 0.50, cellP) * (tube == 1 ? 0.88 : 1.0);
    vec4 r = mirrorMove(mirrorRay(p), 1.0, 0.009 * sceneTime, vec2(0.0));
    r = mirrorTriangle(r, tube, d);
    vec3 axis = mirrorAxis(tube, d), mean = mirrorMean();
    float turn = 0.045 * sceneTime + 0.26 * audioPhase, px = 0.75 / (resolution.y * axis.z);
    vec2 hub = vec2(1.05, 0.62), q = rot2(turn) * ((r.xy - axis.xy) / axis.z - hub);
    // the nearest glass: the distance to its rim, negative beside it
    float l = length(q), a = atan(q.y, q.x), e = -9.0, voice = 0.0, ring = floor(l / Ring);
    vec2 mid = vec2(0.0);
    for (int j = -1; j <= 1; ++j) {
        float k = ring + float(j);
        if (k < 0.0 || k > 3.0) continue;
        int i = int(k);
        float s = 6.2831853 / Glasses[i], c = s * floor(a / s + 0.5), R = Ring * (k + 0.5);
        float band = clamp(i % 3 == 0 ? audioBassSlow : i % 3 == 1 ? audioMidSlow : audioHighSlow, 0.0, 1.0);
        vec2 z = R * vec2(cos(c), sin(c));
        float f = mix(Glass.x, Glass.y, glassP) * (0.86 + 0.24 * band) - length(q - z);
        if (f > e) { e = f; mid = z; voice = band; }
    }
    vec2 wander = vec2(0.021, 0.017) * sceneTime + 0.35 * audioHarmAdvance + 6.28 * vec2(cellP, glassP);
    // the far wheel reaches farther than the chamber: a glass at its rim looks beyond it
    vec3 wheel = axis * vec3(1.0, 1.0, 1.5);
    float piece = mirrorWiden(mirrorPiece(wheel.z, 0.6 * pieceP), wander), against = -0.8 * turn;
    vec4 u = mirrorChamber(r, wheel, piece, against, wander);
    vec3 seen = mirrorSeen(mean, piece, wander);
    // the ground lies in the shade, a dark one less than a bright one
    vec3 col = mirrorShade(mirrorShine(mirrorPhoto(u, seen), seen), seen, mix(0.95, 0.50, smoothstep(0.02, 0.36, luma(seen))));
    col *= 1.0 - 0.62 * smoothstep(-0.11, 0.0, e);                                         // the glass's shadow
    float on = smoothstep(-px, px, e);
    if (on > 0.0) {
        // the same place of the far wheel, seen larger or smaller round the glass's middle
        vec2 m = transpose(rot2(turn)) * mid + hub;
        float power = powerP < 0.75 ? mix(2.5, 1.7, powerP / 0.75) : 0.62;
        vec4 s = vec4(axis.xy + axis.z * (m + power * ((r.xy - axis.xy) / axis.z - m)), r.z * power, r.w);
        wander += vec2(2.1, 3.4);
        s = mirrorChamber(s, wheel, piece, against, wander);
        vec3 near = mirrorSeen(mean, piece, wander);
        vec3 glass = secondP > 0.5 ? mirrorOther(s) : mirrorShine(mirrorPhoto(s, near), near);
        glass *= (0.88 + 0.36 * voice) * (1.0 + 0.75 * exp(-e / 0.022) - 0.70 * exp(-e / 0.007));
        col = mix(col, glass, on);
    }
    finish(mirrorVoices(col, r, axis, axis.z));
}
