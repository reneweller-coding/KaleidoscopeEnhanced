//@doc
 * @brief KALEIDO TAPERED BALL: a tube whose three mirrors run together towards its far end.  The images of
 * such a tube do not lie in a plane: they close to a ball of facets that floats in the dark, one facet for
 * every way the light can take between the mirrors, 120 with the symmetry of the icosahedron.  How the end
 * of the tube is cut decides the ball's shape, and the cut wanders: the facets join to the kites, pentagons
 * and triangles of the dodecahedron and the icosahedron and part again.  Every facet shows the same chamber
 * with the photo turning in it, its neighbours mirror it, and so the facets carry stars of ten, six and
 * four points across their edges.  The ball turns slowly, and one facet after another catches the light.
 * Behind it, far away and dim, the same mirrors as they are seen from inside: a dome of large stars.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance     -> the ball turns (integrated)
 *   audioHarmAdvance -> chord changes move the cut: the ball's facets join and part (integrated)
 *   audioPhase       -> the photo turns in the chamber (integrated)
 *   audioSwell       -> the glow round the ball, and how brightly a facet flashes
 *   voiceP           -> the voices' roles behind the mirrors (mirrorVoices()), so that every star shows
 *                       them: kick, snare, hi-hat, melody, stereo, build-up and bar phase each light a part
 *                       of the chamber; 0 = none
 *
 * Knobs: cutP (where the cut begins to wander), sizeP (the ball's size), pieceP (how much of the photo a
 * facet shows), domeP (how large the stars of the dome are), lampP (where the lamp stands), hueP.  Distinct
 * from TaperedMirrorSphere and KaleidoSphereInterior, which see such a sphere from inside.
//@params cutP sizeP pieceP domeP lampP
//@audio audioSwell audioHarmAdvance
//@body
/**  Turns a direction or a place with the ball.
 *
 * @param v  The vector. (in)
 * @param a  The turn. (in)
 *
 * @return
 *   The turned vector.
 **/
vec3 turnBall(vec3 v, float a)
{
    v.xz = rot2(a) * v.xz;
    v.yz = rot2(0.37 * a + 0.5) * v.yz;
    return v;
}

void main()
{
    const float Eye = 3.4;                                      // the eye's distance; the facets stand at distance 1
    vec2 p = screenP();
    const float g = 5.0;                                        // five mirrors meet in the sharpest corner: the icosahedron
    float f = mix(1.12, 1.40, sizeP);
    float turn = 0.040 * sceneTime + 0.6 * sceneAdvance + 6.28 * domeP, swell = clamp(audioSwell, 0.0, 1.0);
    vec3 c2 = mirrorCorner(g, 0), c3 = mirrorCorner(g, 1), cp = mirrorCorner(g, 2);
    // the facet's normal wanders between the mirrors; the facet's plane has the axes u and v
    vec3 b = 0.5 + 0.34 * sin(0.040 * sceneTime + 0.5 * audioHarmAdvance + 6.28 * cutP + vec3(0.0, 2.1, 4.2));
    vec3 m = normalize(b.x * c2 + b.y * c3 + b.z * cp), u = normalize(cross(m, vec3(0.1, 0.2, 1.0))), v = cross(m, u);
    vec3 e2 = c2 / dot(c2, m) - m, e3 = c3 / dot(c3, m) - m, ep = cp / dot(cp, m) - m;
    vec3 axis = vec3(0.0, 0.0, sqrt(max(dot(e2, e2), max(dot(e3, e3), dot(ep, ep)))));
    vec3 o = turnBall(vec3(0.0, 0.0, Eye), turn), d = normalize(turnBall(vec3(p, -f), turn));
    vec3 l = turnBall(vec3(0.75 * cos(6.28 * lampP), 0.75 * sin(6.28 * lampP), 0.66), turn), mean = mirrorMean(), col;
    float way = mirrorBall(o, d, l, g, m), spin = 0.035 * sceneTime + 0.22 * audioPhase;
    vec2 wander = vec2(0.021, 0.017) * sceneTime + 6.28 * vec2(cutP, sizeP);
    float big = f * axis.z / (Eye - 1.0), piece = mirrorWiden(mirrorPiece(big, 0.15 + 0.85 * pieceP), wander);
    if (way > 0.0) {
        float to = max(-dot(d, m), 0.0);                        // 1: the facet looks at the eye
        vec4 r = vec4(dot(o, u), dot(o, v), way / (f * sqrt(max(to, 0.1))), 0.0);
        float flash = pow(max(dot(reflect(d, m), l), 0.0), 24.0);
        mean = mirrorSeen(mean, piece, wander);
        col = mirrorShine(mirrorPhoto(mirrorChamber(r, axis, piece, spin, wander), mean), mean);
        col = mirrorVoices(col, r, axis, big);
        col = mirrorShade(col, mean, 0.15 + 0.85 * pow(to, 1.3)) * (1.05 + (0.5 + 0.5 * swell) * flash);
    } else {
        // the dome: the same mirrors round the eye, their stars about a third of the frame wide
        float n;
        vec3 w = mirrorSolid(normalize(turnBall(vec3(p, -mix(0.62, 0.85, domeP)), 0.4 * turn)), g, n);
        vec4 r = vec4(vec2(dot(w, u), dot(w, v)) / dot(w, m), 1.3, 0.0);
        col = mirrorShine(mirrorPhoto(mirrorChamber(r, axis, max(piece, 0.3), -spin, wander + 2.0), mean), mean);
        col = mirrorShade(mirrorVoices(col, r, axis, axis.z / 1.3), mean, 0.36);
        col *= 0.8 + (0.6 + 0.8 * swell) * exp(-max(length(p) - 0.36 * f, 0.0) / 0.09);
    }
    finish(col);
}
