//@doc
 * @brief KALEIDO GLASS BEADS: a tube with a glass bead in every corner of its mirrors.  The three beads are
 * just so large that each touches the other two, and since they lie in the corners the mirrors complete
 * them: large, middle and small whole beads in a dense field without end, like glass on black velvet.  A
 * glass ball turns the world upside down and gathers all of it, so each bead holds a wide view of the
 * photo, folded by its corner's mirrors into a star of its own number of points: as the photo wanders
 * behind the tube, the view swells through the bead's middle and slides together at its rim, where the
 * glass throws the light back and goes dark.
 *
 * Audio Reactivity (structure, not only light):
 *   audioPhase   -> the views turn in the beads, neighbours against each other (integrated)
 *   sceneAdvance -> the photo wanders behind the beads: the views roll through them (integrated)
 *   audioBassSlow, audioMidSlow, audioHighSlow ->
 *                    the light in the large, the middle and the small beads
 *   audioSwell   -> how brightly the light gathers behind the glass
 *   voiceP       -> the voices' roles behind the mirrors (mirrorVoices()), so that every star shows them:
 *                   kick, snare, hi-hat, melody, stereo, build-up and bar phase each light a part of the
 *                   chamber; 0 = none
 *
 * Knobs: tubeP (the triangle: three equal beads, two large and a small one, or three sizes), cellP (their
 * size), pieceP (how wide the view in a bead is), glassP (how strongly the glass bends the light), secondP
 * (above two thirds the middle beads show the second photo), hueP.  Distinct from Teleidoscope, whose one
 * lens bulges the whole picture, and from KaleidoLensArray, whose lenses drift in front of the mirrors.
//@params tubeP cellP pieceP glassP secondP
//@audio audioSwell audioBassSlow audioMidSlow audioHighSlow
//@body
void main()
{
    vec2 p = screenP();
    int tube = int(min(floor(3.0 * tubeP), 2.0));
    float d = mix(0.27, 0.42, cellP) * (tube == 1 ? 0.92 : 1.0);
    vec4 r = mirrorMove(mirrorRay(p), 1.0, 0.009 * sceneTime, vec2(0.0));
    r = mirrorTriangle(r, tube, d);
    vec2 q = r.xy / d;
    // the triangle's corners and the three radii that touch each other (xy the corner, z the radius)
    vec3 A = vec3(0.0, 0.0, 0.7886751), B = vec3(1.0, 0.5773503, 0.3660254), C = vec3(1.0, 0.0, 0.2113249);
    if (tube == 0) { A.z = 0.5773503; B = vec3(1.0, 0.5773503, 0.5773503); C = vec3(1.0, -0.5773503, 0.5773503); }
    if (tube == 1) { A.z = 0.7071068; B = vec3(1.0, 1.0, 0.7071068); C.z = 0.2928932; }
    vec3 mean = mirrorMean(), c = A;
    float id = 0.0;
    if (length(q - B.xy) < B.z) { c = B; id = 1.0; }
    if (length(q - C.xy) < C.z) { c = C; id = 2.0; }
    vec2 v = (q - c.xy) / c.z;
    float l = length(v), px = 0.75 / (resolution.y * d * c.z);
    // the way through the ball: bent on entering and on leaving, upside down
    float index = mix(1.38, 1.62, glassP), x = min(l, 0.9995), bend = 2.0 * (asin(x) - asin(x / index));
    float full = 2.0 * (1.5707963 - asin(1.0 / index)), z = sqrt(max(1.0 - x * x, 0.0));
    float piece = mirrorPiece(d * (0.35 + c.z), 0.3 + 0.9 * pieceP), dir = id == 1.0 ? -1.0 : 1.0;
    float turn = dir * (0.03 * sceneTime + 0.2 * audioPhase) + 2.0 * id;
    vec2 roll = vec2(0.030, 0.023) * sceneTime + 0.9 * vec2(1.0, 0.7) * sceneAdvance + 6.28 * vec2(cellP, pieceP);
    // what a step on the screen is on the photo: along the rim and across it differ, the mean of the two decides the mip
    float grow = bend / max(x, 1e-3) * 2.0 * (1.0 / max(z, 0.05) - 1.0 / sqrt(index * index - x * x));
    vec4 u = vec4(-v / max(l, 1e-4) * bend / full, sqrt(max(grow, 0.0)) / (full * d * c.z), 0.0);
    u = mirrorChamber(u, vec3(0.0, 0.0, 1.0), piece, turn, roll + vec2(1.9, 3.1) * id);
    // one light for all the beads: exposed for what the three of them show
    vec3 seen = vec3(0.0);
    for (int i = 0; i < 3; ++i) seen += mirrorGlance(mirrorPiece(d * (0.35 + (i == 0 ? A.z : i == 1 ? B.z : C.z)), 0.3 + 0.9 * pieceP), roll + vec2(1.9, 3.1) * float(i)) / 3.0;
    mean = mix(mean, seen, 0.7);
    vec3 col = id == 1.0 && secondP > 0.667 ? mirrorOther(u) : mirrorShine(mirrorPhoto(u, mean), mean);
    float voice = clamp(id == 0.0 ? audioBassSlow : id == 1.0 ? audioMidSlow : audioHighSlow, 0.0, 1.0);
    // the glass: clear in the middle, the light gathered in a ring, the rim dark; white in the photo leaves room for it
    col /= 1.0 + 0.8 * max(luma(col) - 0.5, 0.0);
    col *= (0.70 + 0.45 * voice) * smoothstep(0.0, 0.5, z) * (0.85 + 0.35 * z);
    col *= 1.0 + (0.25 + 0.45 * clamp(audioSwell, 0.0, 1.0)) * exp(-(l - 0.80) * (l - 0.80) / 0.006);
    col += mirrorShine(mean, mean) * 0.16 * pow(1.0 - z, 2.0) * smoothstep(0.02, 0.35, z);
    // between the beads: velvet with the photo's glow on it
    vec3 velvet = mirrorShade(mirrorShine(mean, mean), mean, 0.16) * exp(-max(l - 1.0, 0.0) * c.z / 0.12);
    finish(mix(mirrorVoices(col, r, d * c, d * c.z), velvet, smoothstep(1.0 - px, 1.0 + px, l)));
}
