//@doc
 * @brief KALEIDO FILIGREE: a chamber full of wire.  The photo's light is a hill country, and fine threads of
 * light run along its heights, on the dark: closed rings round every bright place, long lines where the
 * country is steep, and where two hills lean against each other the threads meet, change partners and part.
 * All heights rise slowly, so new rings are born on the bottom of the valleys and close on the tops.  Three
 * mirrors (or two) make lace, stars and rosettes of it: a thread that reaches a mirror goes on in its own
 * image, and what was a loose end in the chamber is a closed figure in the picture.  The threads have the
 * photo's colours; between them enamel can lie, dark and clear, as in cloisonne.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance      -> the heights rise: the threads wander, meet and part (integrated)
 *   audioSpectrumSlow -> every thread is a band of the spectrum: the low ones glow with the bass
 *   audioPhase        -> the photo behind the mirrors turns (integrated)
 *   audioHarmAdvance  -> chord changes carry the chamber on (integrated)
 *   voiceP            -> the voices' roles behind the mirrors (mirrorVoices()): kick, snare, hi-hat, melody,
 *                        stereo, build-up and bar phase each light a part of the chamber; 0 = none
 *
 * Knobs: tubeP (which mirrors), cellP (how large the pattern is), pieceP (how much of the photo it holds),
 * linesP (how many threads), broadP (how wide and round their curves are), enamelP (the colour between
 * them), hueP.  Distinct from TextureContourNeonMap and ContourParallelEchoes (the photo's lines as a map).
//@params tubeP cellP pieceP linesP broadP enamelP
//@audio audioHarmAdvance audioSpectrumSlow[32]
//@body
void main()
{
    vec2 p = screenP();
    float corner = 0.5 * length(vec2(resolution.x / resolution.y, 1.0)), d = mix(0.38, 0.60, cellP);
    int tube = int(min(floor(6.0 * tubeP), 5.0));
    vec4 r = mirrorRay(p);
    vec3 axis;
    if (tube < 3) {
        r = mirrorMove(r, 1.0, 0.009 * sceneTime, 0.35 * d * vec2(sin(0.031 * sceneTime), cos(0.023 * sceneTime)));
        r = mirrorTriangle(r, tube, d);
        axis = mirrorAxis(tube, d);
    } else {
        r = mirrorWedge(mirrorMove(r, 1.0, 0.009 * sceneTime, vec2(0.0)), tube == 3 ? 6.0 : tube == 4 ? 8.0 : 10.0);
        axis = corner * vec3(0.5, 0.2, 0.56);
    }
    vec2 wander = vec2(0.019, 0.0157) * sceneTime + 0.30 * audioHarmAdvance + 6.28 * vec2(linesP, pieceP);
    float k = mirrorPiece(axis.z, mix(0.3, 1.0, pieceP));
    vec3 mean = mirrorMean();
    vec4 u = mirrorChamber(r, axis, k, 0.017 * sceneTime + 0.14 * audioPhase, wander);
    // the hills, as broad on the screen whatever the chamber's size, and the thread this place belongs to
    vec3 h = mirrorHill(u.xy, log2(1024.0 * k / axis.z * mix(0.024, 0.046, broadP)) + 0.6 * gMirrorFine);
    float n = mix(5.0, 9.0, linesP), v = n * h.x + 0.045 * sceneTime + 0.35 * audioAdvance, id = floor(v + 0.5);
    float off = abs(v - id), e = off / max(n * length(h.yz) * u.z, 1e-3);      // the distance to it, on the screen
    float px = 0.75 / resolution.y, band = audioSpectrumSlow[int(mod(3.0 * id, 24.0))];
    float w = mod(id, 3.0) < 0.5 ? 0.0030 : 0.0014;
    float core = 1.0 - smoothstep(max(w - px, 0.0), w + px, e);
    float glow = exp(-e / 0.0065) * smoothstep(0.5, 0.25, off);
    vec3 c = mirrorShine(mirrorPhoto(vec4(u.xy, max(u.z, 6.0 * k / axis.z), u.w), mean), mean);
    vec3 own = c / max(max(c.r, max(c.g, c.b)), 0.04);
    vec3 col = c * own * own * mix(0.12, 0.62, enamelP) * (0.55 + 0.45 * smoothstep(-1.0, 1.0, h.x)) * (0.35 + 0.65 * smoothstep(0.05, 0.4, satOf(c)));
    vec3 wire = mix(own * own, vec3(1.0), 0.25) * (0.55 + 0.75 * band) * (0.65 + 0.35 * smoothstep(-1.2, 1.2, h.x));
    // cloisonne: between two threads lies one tone of the photo's colours, so nothing stays empty where the photo is dark or pale
    vec3 cell = mirrorShine(mirrorTap(u.xy, 6.5), mean), pool = mix(cell, mirrorShine(mirrorTap(vec2(0.5), 7.0), mean), 0.5);
    float tone = floor(v), step_ = 0.5 + 0.5 * sin(2.4 * tone + 0.7), rim = smoothstep(0.0, 0.5, off);
    pool *= pool / max(max(pool.r, max(pool.g, pool.b)), 0.05);
    col += pool / max(luma(pool), 0.05) * mix(0.030, 0.115, enamelP) * (0.35 + 1.1 * step_) * (0.55 + 0.45 * band) * (1.25 - 0.6 * rim);
    col += wire * (1.15 * core + 0.35 * glow);
    finish(mirrorVoices(col, r, axis, axis.z));
}
