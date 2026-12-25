//@doc
 * @brief KALEIDO POLARISED: crystals between two crossed polarisers, and mirrors before them.  Needles
 * have grown from a few seeds until they met; in polarised light each such round shows a black cross that
 * turns with the analyser, and rings where the crystal is a little thicker or thinner.  From ring to ring the
 * photo's colour changes places with its complement, and while the analyser turns the two swap everywhere:
 * the forms stand still, the colours go round.  Seeds that come to a mirror join their image.
 *
 * Audio Reactivity (structure, not only light):
 *   audioPhase        -> the analyser turns, and the crosses with it (integrated)
 *   audioAdvance      -> the rings grow outwards (integrated)
 *   audioSpectrumSlow -> the light of the crystals: each listens to a band of its own
 *   voiceP            -> the voices' roles behind the mirrors (mirrorVoices()): kick, snare, hi-hat, melody,
 *                        stereo, build-up and bar phase each light a part of the chamber; 0 = none
 *
 * Knobs: tubeP (which mirrors), cellP (how large the pattern is), pieceP (how much of the photo is in a
 * crystal), ringsP (few rings or many), needleP (smooth fans or needles), hueP.  Distinct from CellophanePolarized and
 * ThinSectionPolarized (foils and grains without mirrors).
//@params tubeP cellP pieceP ringsP needleP
//@audio audioSpectrumSlow[32]
//@body
/** How many crystals grow between the mirrors. */
const int Seeds = 9;

/**  Between the mirrors: where a place on the screen lies there.
 *
 * @param r     The ray. (in)
 * @param tube  Which mirrors: 0..2 the three triangles, 3..5 two mirrors. (in)
 * @param d     The triangle's size. (in)
 *
 * @return
 *   The ray between the mirrors.
 **/
vec4 mirrorsAt(vec4 r, int tube, float d)
{
    return tube < 3 ? mirrorTriangle(r, tube, d) : mirrorWedge(r, tube == 3 ? 5.0 : tube == 4 ? 6.0 : 8.0);
}

void main()
{
    vec2 p = rot2(0.007 * sceneTime) * screenP();
    float corner = 0.5 * length(vec2(resolution.x / resolution.y, 1.0)), d = mix(0.48, 0.78, cellP), px = 1.0 / resolution.y;
    int tube = int(min(floor(6.0 * tubeP), 5.0));
    vec3 axis = tube < 3 ? mirrorAxis(tube, d) : corner * vec3(0.5, 0.2, 0.56), mean = mirrorMean();
    vec4 r = mirrorsAt(mirrorRay(p), tube, d);
    float near = 1e9, next = 1e9, who = 0.0;
    vec2 q = vec2(0.0), other = vec2(0.0);
    for (int i = 0; i < Seeds; ++i) {
        float f = float(i), a = 2.399963 * f + (0.016 - 0.0021 * f) * sceneTime;
        vec2 s = axis.xy + axis.z * 0.95 * sqrt((f + 0.4) / float(Seeds)) * vec2(cos(a), sin(a + 0.35 * sin(0.03 * sceneTime + f)));
        s = mirrorsAt(mirrorRay(s), tube, d).xy;
        vec2 g = r.xy - s;
        float l = dot(g, g);
        if (l < near) { next = near; other = q; near = l; q = g; who = f; }
        else if (l < next) { next = l; other = g; }
    }
    float seam = (next - near) / (2.0 * max(length(other - q), 1e-4)), far = sqrt(near), band = audioSpectrumSlow[int(who) * 3 + 1];
    vec2 way = q / max(far, 1e-4), h = vec2(hash21(vec2(who, 2.3)), hash21(vec2(who, 6.9)));
    // needles: noise that changes fast round the seed and slowly outwards, finer the farther out it is
    float fine = mix(9.0, 26.0, needleP), out_ = 3.0 * far / axis.z;
    float needle = valueNoise2(way * fine + 30.0 * h + 0.35 * out_), hair = valueNoise2(way * fine * 3.1 + 11.0 * h.yx - 0.5 * out_);
    float ray = mix(needle, hair, 0.40 * smoothstep(0.02, 0.14, far));
    float k = mirrorPiece(0.55 * axis.z, mix(0.25, 1.0, pieceP)), analyser = 0.085 * sceneTime + 0.30 * audioPhase;
    vec4 u = mirrorChamber(vec4(q, r.z, r.w), vec3(0.0, 0.0, 0.6 * axis.z), k, 6.2831853 * h.x + 0.015 * sceneTime, 40.0 * h + vec2(0.013, 0.011) * sceneTime);
    vec3 c = mirrorShine(mirrorPhoto(u, mean), mean);
    float top = max(c.r, max(c.g, c.b)), low = min(c.r, min(c.g, c.b));
    c = mix(vec3(luma(c)), c, 1.25);
    vec3 turned = vec3(top + low) - c;                                              // the complement, as bright
    float thick = mix(26.0, 62.0, ringsP) * far / axis.z * 0.5 + 1.3 * (ray - 0.5) - 1.2 * audioAdvance - 0.05 * sceneTime + 6.2831853 * h.y;
    float swap = 0.5 + 0.5 * sin(thick), over = 0.5 + 0.5 * sin(0.045 * sceneTime + 0.2 * audioPhase);
    vec3 col = mix(c, turned, smoothstep(0.15, 0.85, mix(swap, 1.0 - swap, smoothstep(0.2, 0.8, over))) * 0.85);
    // the dark cross: no light where the needles lie along one of the polarisers
    float turn = 2.0 * (atan(q.y, q.x) - analyser), cross_ = sin(turn) * sin(turn);
    cross_ = mix(0.5, cross_, smoothstep(0.0, 0.012, far));
    col = max(col, 0.0) * (0.10 + 1.30 * pow(cross_, 0.8)) * mix(0.78, 1.0 + 1.1 * (ray - 0.5), mix(0.45, 1.0, needleP)) * (0.65 + 0.75 * band);
    col *= 0.90 + 0.18 * sin(2.0 * thick);
    col *= smoothstep(0.0, 0.0035 + px, seam);
    col /= 1.0 + 0.30 * max(luma(col) - 0.6, 0.0);
    finish(mirrorVoices(col, r, axis, axis.z));
}
