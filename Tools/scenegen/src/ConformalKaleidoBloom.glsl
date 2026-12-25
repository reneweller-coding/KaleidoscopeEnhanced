//@doc
 * @brief CONFORMAL KALEIDO BLOOM: stars well up out of a wreath of springs, run over the picture and drain away into
 * the sinks between them.  The map f = (z^n - a^n) / (z^n + a^n) has its zeros and its poles in turn on one circle; in
 * log f the stream between them is a straight shift, and there stand the mirrors of a 45-45-90 triangle.  The map
 * keeps angles, so every star of the pattern stays an exact star, from a speck at a spring to the great flower in the middle.
 * There, where the map stands nearly still and would blow one speck of the photo up to a patch that changes at a stroke, a
 * boss is set in: a small star of its own between twice as many mirrors.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance -> the stream from the springs to the sinks (integrated)
 *   audioPhase   -> the photo turns behind the mirrors (integrated)
 *   audioSwell   -> the light in the middle
 *
 * Knobs: petalP (two to five springs), ringP (how fine the pattern is), pieceP (how much of the photo is in a star), hueP.
 * Distinct from KaleidoTwoWells (one spring, one sink).
//@params petalP ringP pieceP
//@audio audioSwell
//@body
void main()
{
    vec2 p = rot2(0.011 * sceneTime) * screenP();
    float n = 2.0 + floor(min(petalP, 0.999) * 4.0), a = n < 2.5 ? 0.60 : 0.52, an = pow(a, n);
    float l = max(length(p), 1e-4), zn = pow(l, n), th = n * atan(p.y, p.x);
    vec2 z = zn * vec2(cos(th), sin(th)), num = z - vec2(an, 0.0), den = z + vec2(an, 0.0);
    float ln = max(length(num), 1e-9), ld = max(length(den), 1e-9);
    vec2 w = vec2(log(ln / ld), atan(num.y * den.x - num.x * den.y, dot(num, den)));
    float d = 3.14159265 / (3.0 + floor(min(ringP, 0.999) * 3.0)), grow = 2.0 * n * an * zn / l / (ln * ld);
    float deep = abs(w.x) / d;                                  // how many rings toward a spring or a sink
    vec4 r = mirrorTriangle(vec4(w.x - 0.035 * sceneTime - 0.30 * audioAdvance, w.y, max(grow, 0.02), 0.0), 1, d);
    vec3 axis = mirrorAxis(1, d), mean = mirrorMean();
    float k = mirrorPiece(0.22, mix(0.35, 1.0, pieceP));
    vec4 u = mirrorChamber(r, axis, k, 0.018 * sceneTime + 0.15 * audioPhase, vec2(0.0171, 0.0143) * sceneTime + 6.28 * vec2(ringP, pieceP));
    vec3 col = mirrorPhoto(u, mean);
    float rim = smoothstep(0.10, 0.75, grow);                   // 0 on the boss .. 1 where the wreath's own pattern carries
    if (rim < 1.0) {
        vec3 heart = vec3(0.13, 0.04, 0.15);
        vec4 g = mirrorChamber(mirrorWedge(mirrorRay(p), 2.0 * n), heart, mirrorPiece(0.15, mix(0.35, 1.0, pieceP)), -0.021 * sceneTime - 0.15 * audioPhase,
                               vec2(0.0143, 0.0171) * sceneTime + 6.28 * vec2(pieceP, ringP) + 2.0);
        col = mix(mirrorPhoto(g, mean), col, rim) * (1.0 - 0.45 * exp(-pow((rim - 0.5) / 0.22, 2.0)));
    }
    col = mirrorShine(col, mean);
    col *= pow(0.90, deep) * (0.92 + 0.35 * audioSwell * exp(-l * l / 0.05));
    finish(mirrorVoices(col, vec4(r.xyz, deep), axis, 0.22));
}
