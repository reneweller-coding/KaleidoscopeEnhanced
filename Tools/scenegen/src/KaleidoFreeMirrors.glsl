//@doc
 * @brief KALEIDO FREE MIRRORS: mirrors of any shape.  A bent mirror of glass pulls the picture out of shape; these do not:
 * the reflection in an ellipse, in a hyperbola, in a wandering wave is taken as the one map that keeps every angle, so the
 * stars between the bent mirrors stay true stars and only their size changes along the way.  One form is the family of
 * ellipses and hyperbolas round two points, out of which stars well up; the other is an endless field of stars whose mirrors
 * bend, swell and stretch slowly like a cloth in water.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance     -> the stars stream out of the ellipses' middle, the mirrors bend on (integrated)
 *   audioPhase       -> the photo turns behind the mirrors (integrated)
 *   audioHarmAdvance -> chord changes carry the chamber on to another part of the photo (integrated)
 *   voiceP           -> the voices' roles behind the mirrors (mirrorVoices())
 *
 * Knobs: formP (below 0.5 ellipses, above it the bending field), manyP (how many stars), bendP (how far the mirrors bend, or
 * how far the two points stand apart), pieceP (how much of the photo a star shows), hueP.
//@params formP manyP bendP pieceP
//@audio audioHarmAdvance
//@body
/**  The product of two complex numbers.
 *
 * @param a  The one. (in)
 * @param b  The other. (in)
 *
 * @return
 *   a times b.
 **/
vec2 mirrorMul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }

/**  The field whose straight mirrors become the ellipses and hyperbolas round two points: the inverse of z = c cosh(w).
 *
 * @param r  The ray. (in)
 * @param c  How far each of the two points stands from the middle. (in)
 *
 * @return
 *   The ray: x across the ellipses (0 on the line between the points), y round them.
 **/
vec4 mirrorEllipse(vec4 r, float c)
{
    float a = length(r.xy + vec2(c, 0.0)), b = length(r.xy - vec2(c, 0.0));
    float ch = max(0.5 * (a + b) / c, 1.0), co = clamp(0.5 * (a - b) / c, -1.0, 1.0);
    return vec4(log(ch + sqrt(ch * ch - 1.0)), (r.y < 0.0 ? -1.0 : 1.0) * acos(co), r.z / max(sqrt(a * b), 1e-3), r.w);
}

/**  A field whose straight mirrors stand bent on the screen: the inverse of z = w + a w^2 + b w^3 + c w^4, found by steps that
 * close in on it as long as the bend is not too strong on the screen.
 *
 * @param r  The ray. (in)
 * @param a  The first bend, a complex number, |2 a w| + |3 b w^2| + |4 c w^3| below 1 on the screen. (in)
 * @param b  The second. (in)
 * @param c  The third. (in)
 *
 * @return
 *   The ray in the field of straight mirrors.
 **/
vec4 mirrorBent(vec4 r, vec2 a, vec2 b, vec2 c)
{
    vec2 w = r.xy, g = vec2(1.0, 0.0);
    for (int i = 0; i < 8; ++i) {
        vec2 f = w + mirrorMul(mirrorMul(w, w), a + mirrorMul(w, b + mirrorMul(w, c))) - r.xy;
        g = vec2(1.0, 0.0) + mirrorMul(w, 2.0 * a + mirrorMul(w, 3.0 * b + 4.0 * mirrorMul(w, c)));
        w -= mirrorMul(f, vec2(g.x, -g.y)) / max(dot(g, g), 0.02);
    }
    return vec4(w, r.z / max(length(g), 0.1), r.w);
}

void main()
{
    vec2 p = screenP();
    bool oval = formP < 0.5;
    float go = sceneTime + 14.0 * sceneAdvance, many = 3.0 + floor(3.99 * manyP), d;
    vec4 r = mirrorMove(mirrorRay(p), 1.0, 0.008 * sceneTime, vec2(0.0));
    if (oval) {
        d = 3.14159265 / many;
        r = mirrorEllipse(r, mix(0.22, 0.5, bendP) * (1.0 + 0.15 * sin(0.031 * sceneTime)));
        r.x -= 0.022 * go;
    } else {
        d = 0.62 / many;
        float k = mix(0.45, 0.85, bendP), t = 0.021 * go;
        vec2 a = vec2(cos(t), sin(t)), b = vec2(cos(1.3 * t + 2.0), sin(1.3 * t + 2.0)), c = vec2(cos(0.77 * t + 4.0), -sin(0.77 * t + 4.0));
        r = mirrorBent(r, k * 0.17 * a, k * 0.10 * b, k * 0.06 * c);
        r.xy += 0.009 * go * vec2(0.6, 0.8);
    }
    r = mirrorTriangle(r, 1, d);
    vec3 axis = mirrorAxis(1, d), mean = mirrorMean();
    vec2 wander = vec2(0.0171, 0.0143) * sceneTime + 0.3 * audioHarmAdvance + 6.28 * vec2(manyP, pieceP);
    float big = oval ? 0.22 : axis.z, piece = mirrorWiden(mirrorPiece(big, pieceP), wander);
    vec4 u = mirrorChamber(r, axis, piece, 0.022 * sceneTime + 0.15 * audioPhase, wander);
    mean = mirrorSeen(mean, piece, wander);
    vec3 col = mirrorShine(mirrorForm(u, piece, mean) * mirrorPhoto(u, mean), mean);
    finish(mirrorVoices(col, r, axis, big));
}
