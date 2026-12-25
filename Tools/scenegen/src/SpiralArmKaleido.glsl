//@doc
 * @brief SPIRAL ARM KALEIDO: stars on the arms of spirals.  In the logarithm of the plane a square field of mirrors lies aslant,
 * so that it closes after one turn; seen in the plane its rows are spiral arms, some to the left and more to the right, as in a sunflower's
 * head.  The logarithm keeps angles, so every star is an exact one, small in the middle and large outside, and the
 * whole figure grows outwards and turns into itself without end.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance      -> the figure grows and turns into itself (integrated)
 *   audioPhase        -> the photo turns behind the mirrors (integrated)
 *   audioSpectrumSlow -> the arms' light: each distance from the middle listens to a band of its own
 *
 * Knobs: armP (how many arms), sinkP (how fast it grows), pieceP (how much of the photo is in a star), hueP.
//@params armP sinkP pieceP
//@audio audioSpectrumSlow[32]
//@body
void main()
{
    vec2 p = screenP();
    float l = max(length(p), 1e-4);
    int arms = int(min(floor(5.0 * armP), 4.0));
    vec2 m = arms == 0 ? vec2(1.0, 3.0) : arms == 1 ? vec2(2.0, 3.0) : arms == 2 ? vec2(2.0, 5.0) : arms == 3 ? vec2(3.0, 5.0) : vec2(3.0, 4.0);
    // m arms one way and the other; the field's square has the side s, its half is the mirrors' distance
    float s = 6.2831853 / length(m), a = atan(m.x, m.y), d = 0.5 * s;
    vec2 w = vec2(log(l), atan(p.y, p.x)), flow = vec2(-1.0, 0.35) * (mix(0.020, 0.045, sinkP) * sceneTime + 0.22 * audioAdvance);
    vec4 r = mirrorTriangle(vec4(rot2(a) * (w + flow), 1.0 / l, 0.0), 1, d);
    vec3 axis = mirrorAxis(1, d), mean = mirrorMean();
    vec2 wander = vec2(0.0169, 0.0141) * sceneTime + 6.28 * vec2(armP, pieceP);
    vec4 u = mirrorChamber(r, axis, mirrorPiece(0.24, mix(0.3, 1.0, pieceP)), 0.02 * sceneTime + 0.16 * audioPhase, wander);
    float band = audioSpectrumSlow[int(clamp(30.0 + 7.0 * log(l), 0.0, 30.0))];
    vec3 col = mirrorShine(mirrorPhoto(u, mean), mean) * (0.75 + 0.6 * band) * smoothstep(0.0, 0.10, l);
    vec3 warm = mirrorShine(mirrorTap(vec2(0.5), 7.0), mean);
    col += warm * 0.8 * exp(-l / 0.022);
    finish(mirrorVoices(col * 1.08, vec4(r.xyz, max(-log(l), 0.0) / d), axis, 0.24));
}
