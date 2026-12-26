//@doc
 * @brief KALEIDO TURNING STARS: a tube of three mirrors in whose field every star turns in itself.  Round each corner of the
 * triangle the pattern is wound up like a spring, most in the middle and not at all where it meets its neighbours, so
 * all stars stay joined without a seam while their hearts turn: one kind to the left while its neighbours turn to the right,
 * like a clockwork of flowers that breathes.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance     -> the hearts turn to and fro (integrated)
 *   audioPhase       -> the photo turns behind the mirrors (integrated)
 *   audioHarmAdvance -> chord changes carry the chamber on to another part of the photo (integrated)
 *   voiceP           -> the voices' roles behind the mirrors (mirrorVoices())
 *
 * Knobs: tubeP (the triangle: stars of six, of eight or of twelve), sizeP (how large the stars are), windP (how far the
 * hearts turn), pieceP (how much of the photo a star shows), hueP.
//@params tubeP sizeP windP pieceP
//@audio audioHarmAdvance
//@body
/**  Winds up the field of a triangle round every corner where its stars stand.
 *
 * @param r     The ray in the field, before mirrorTriangle(). (in)
 * @param kind  The triangle, 0..2. (in)
 * @param d     Its size, as for mirrorTriangle(). (in)
 * @param turn  How far the middle of each kind of star is turned. (in)
 *
 * @return
 *   The ray: turned inside a star, the same as before on its border.
 **/
vec4 mirrorSpring(vec4 r, int kind, float d, vec3 turn)
{
    const vec2 C = vec2(2.0, 3.4641016);
    for (int i = 0; i < 4; ++i) {
        vec2 o = kind == 1 ? vec2(i & 1, (i + 1) / 2 & 1) : i == 0 ? vec2(0.0) : vec2(1.0, i == 1 ? 0.5773503 : -0.5773503);
        float s = kind == 1 ? (i == 0 || i == 1 ? 0.7071068 : 0.2928932) : kind == 0 ? 0.5773503 : i == 0 ? 0.76 : 0.39;
        if (kind == 1) o = i == 0 ? vec2(0.0) : i == 1 ? vec2(1.0) : i == 2 ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
        else if (i == 3) break;
        vec2 p = r.xy / d - o, v;
        if (kind == 1) v = mod(p + 1.0, 2.0) - 1.0;
        else {
            vec2 a = mod(p + 0.5 * C, C) - 0.5 * C, b = mod(p, C) - 0.5 * C;
            v = dot(a, a) < dot(b, b) ? a : b;
        }
        float t = 1.0 - dot(v, v) / (s * s);
        if (t <= 0.0) continue;
        float w = turn[min(i, 2)], shear = 4.0 * w * t * (1.0 - t);
        return vec4(r.xy + d * (rot2(w * t * t) * v - v), r.z * (1.0 + 0.35 * abs(shear)), r.w);
    }
    return r;
}

void main()
{
    vec2 p = screenP();
    int tube = int(min(floor(3.0 * tubeP), 2.0));
    float d = mix(0.26, 0.42, sizeP) * (tube == 2 ? 0.9 : 1.0), go = 0.11 * sceneTime + 1.4 * sceneAdvance;
    vec4 r = mirrorMove(mirrorRay(p), 1.0, 0.009 * sceneTime, 0.012 * sceneTime * vec2(0.8, 0.6));
    r = mirrorSpring(r, tube, d, mix(0.7, 1.5, windP) * sin(go + vec3(0.0, 2.0943951, 4.1887902)));
    r = mirrorTriangle(r, tube, d);
    vec3 axis = mirrorAxis(tube, d), mean = mirrorMean();
    vec2 wander = vec2(0.0171, 0.0143) * sceneTime + 0.3 * audioHarmAdvance + 6.28 * vec2(sizeP, pieceP);
    float piece = mirrorWiden(mirrorPiece(axis.z, pieceP), wander);
    mean = mirrorSeen(mean, piece, wander);
    vec4 u = mirrorChamber(r, axis, piece, 0.022 * sceneTime + 0.15 * audioPhase, wander);
    vec3 col = mirrorShine(mirrorForm(u, piece, mean) * mirrorPhoto(u, mean), mean);
    finish(mirrorVoices(col, r, axis, axis.z));
}
