//@doc
 * @brief KALEIDO NEVER TWICE: a kaleidoscope whose field of stars never repeats.  The mirrors of a real tube can only stand
 * so that the pattern comes back after a few stars; these belong to a crystal of four dimensions, of which the picture shows
 * a slanting cut.  Stars of ten, of eight or of twelve lie everywhere, all of them exact and the photo sharp in their
 * petals, every border between them a mirror of both, but the field has no period: however far the picture glides, it
 * never comes back to where it was.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance      -> the glide over the field (integrated)
 *   audioPhase        -> the photo turns in every star (integrated)
 *   audioHarmAdvance  -> chord changes carry the stars on to another part of the photo (integrated)
 *   audioSpectrumSlow -> stars that lie deeper in the crystal glow with other bands
 *   voiceP            -> the voices' roles behind the mirrors (mirrorVoices())
 *
 * Knobs: crystalP (stars of ten, of eight, of twelve), sizeP (how large the stars are), pieceP (how much of the photo a star
 * shows), hueP.
//@params crystalP sizeP pieceP
//@audio audioHarmAdvance audioSpectrumSlow[32]
//@body
/**  The star a place belongs to in a field without a period: the points of a four-dimensional crystal that lie near the cut,
 * seen in the cut.  The windows are chosen so that every border between two stars is a mirror of both: whichever two are
 * neighbours, the line from the one to the other runs along a mirror of their petals.
 *
 * @param r     The ray in the field. (in)
 * @param n     The crystal: stars of 10, 8 or 12. (in)
 * @param deep  Returns how deep in the crystal the star lies, 0..1. (out)
 *
 * @return
 *   The ray seen from the star's middle.
 **/
vec4 mirrorQuasi(vec4 r, int n, out float deep)
{
    const vec2 Cut = vec2(0.13, 0.21);                                                          // where the cut lies in the crystal
    float turn = n == 10 ? 1.2566371 : n == 8 ? 0.7853982 : 0.5235988, back = n == 10 ? 2.0 : n == 8 ? 3.0 : 5.0;
    float width = n == 12 ? 0.85 : 0.75;
    vec2 e[4], f[4];
    for (int i = 0; i < 4; ++i) {
        e[i] = vec2(cos(turn * float(i)), sin(turn * float(i)));
        f[i] = vec2(cos(back * turn * float(i)), sin(back * turn * float(i)));
    }
    mat4 m = mat4(e[0], f[0], e[1], f[1], e[2], f[2], e[3], f[3]);
    vec4 at = floor(inverse(m) * vec4(r.xy, Cut) + 0.5);
    vec3 one = vec3(0.0, 0.0, 9.0);                                                             // the nearest point, how far
    deep = 0.0;
    for (int i = 0; i < 81; ++i) {
        vec4 y = m * (at + vec4(i % 3, (i / 3) % 3, (i / 9) % 3, i / 27) - 1.0);
        vec2 d = r.xy - y.xy, q = y.zw - Cut;
        float l = dot(d, d), far = dot(q, q);
        if (l < one.z && far < width * width) { one = vec3(y.xy, l); deep = sqrt(far) / width; }
    }
    return vec4(r.xy - one.xy, r.zw);
}

void main()
{
    vec2 p = screenP();
    int n = crystalP < 0.3333333 ? 10 : crystalP < 0.6666667 ? 8 : 12;
    float size = mix(0.20, 0.34, sizeP) * (n == 10 ? 1.3 : n == 8 ? 1.0 : 1.0), go = 0.10 * sceneTime + 1.6 * sceneAdvance;
    vec4 r = mirrorMove(mirrorRay(p), 1.0 / size, 0.011 * sceneTime, 0.35 * go * vec2(0.83, 0.56) + 7.0);
    float deep;
    r = mirrorQuasi(r, n, deep);
    r = mirrorWedge(r, float(n));
    vec2 wander = vec2(0.0171, 0.0143) * sceneTime + 0.3 * audioHarmAdvance + 6.28 * vec2(sizeP, pieceP);
    vec3 axis = vec3(0.48, 0.10, 0.62), mean = mirrorMean();
    float big = axis.z * size, piece = mirrorWiden(mirrorPiece(big, pieceP), wander);
    vec4 u = mirrorChamber(r, axis, piece, 0.022 * sceneTime + 0.15 * audioPhase, wander);
    mean = mirrorSeen(mean, piece, wander);
    vec3 col = mirrorShine(mirrorForm(u, piece, mean) * mirrorPhoto(u, mean), mean);
    int band = int(clamp(30.0 * deep, 0.0, 30.0));
    col *= mix(1.08, 0.80, deep) * (1.0 + 0.4 * (audioSpectrumSlow[band] - 0.4));
    finish(mirrorVoices(col, r, axis, big));
}
