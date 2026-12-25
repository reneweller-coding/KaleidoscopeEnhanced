//@doc
 * @brief NESTED MANDALA INFINITE DIVE: gate behind gate, and every gate a mandala.  Each is a pane with an opening like a flower
 * in its middle and mirrors round it, a number of its own; through the opening one sees the next one, smaller and deeper in the shade,
 * and the eye flies through all of them without end.  The way winds a little, so the gates slide behind each other.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance      -> the flight (integrated)
 *   audioPhase        -> the photo turns behind the mirrors, gate by gate the other way (integrated)
 *   audioSpectrumSlow -> the gates' light: each listens to a band of its own
 *   audioSwell        -> the light at the end
 *
 * Knobs: petalsP (the mirrors), openP (how wide the openings are), windP (how far the way winds), pieceP (how much of the photo is in a
 * gate), hueP.  Distinct from KaleidoRelief (wreaths in relief, no depth) and PapercutArchTunnel (arches).
//@params petalsP openP windP pieceP
//@audio audioSwell audioSpectrumSlow[32]
//@body
/**  Where the way runs.
 *
 * @param z  The way, in gates. (in)
 *
 * @return
 *   Its place beside the straight line, in heights of the picture at the first gate.
 **/
vec2 wayAt(float z) { return mix(0.10, 0.32, windP) * vec2(sin(0.61 * z), sin(0.43 * z + 1.3)); }

void main()
{
    vec2 p = rot2(0.010 * sceneTime) * screenP();
    float fly = 0.080 * sceneTime + 0.42 * audioAdvance, st = floor(fly), fr = fly - st, shade = 1.0, k = mirrorPiece(0.45, mix(0.3, 1.0, pieceP));
    vec3 mean = mirrorMean(), warm = mirrorShine(mirrorTap(vec2(0.5), 7.0), mean), col = vec3(0.0);
    warm = mix(vec3(1.0), warm / max(max(warm.r, max(warm.g, warm.b)), 0.05), 0.7);
    float left = 1.0;
    for (int i = 0; i < 9; ++i) {
        float id = st + float(i), deep = 0.16 + float(i) + 1.0 - fr, h = hash21(vec2(id, 4.3)), n = 4.0 + floor(4.0 * petalsP + 0.999 * 4.0 * h);
        vec2 c = p * deep - (wayAt(id) - wayAt(fly - 0.6));     // the place on the gate's plane
        float a = atan(c.y, c.x) + 6.28 * h, l = length(c), petal = 0.5 + 0.5 * cos(n * a);
        float open = mix(0.44, 0.58, openP) * (1.0 + 0.24 * (pow(petal, 0.7) - 0.5)), px = deep / resolution.y, e = l - open;
        // (the farthest gate comes out of the light behind it)
        float on = smoothstep(-px, px, e) * (1.0 - smoothstep(8.2, 9.1, deep)), band = audioSpectrumSlow[int(floor(24.0 * fract(h * 6.7)))];
        if (on > 0.0) {
            vec4 r = mirrorWedge(vec4(l * vec2(cos(a), sin(a)), deep, 0.0), n);
            vec4 u = mirrorChamber(r, vec3(0.66, 0.20, 0.74), k, (h > 0.5 ? 1.0 : -1.0) * (0.02 * sceneTime + 0.2 * audioPhase), vec2(0.0157, 0.0133) * sceneTime + 40.0 * vec2(h, fract(9.0 * h)));
            vec3 v = mirrorShine(mirrorPhoto(u, mean), mean) * (0.80 + 0.6 * band);
            float rim = 0.030, bow = clamp(e / rim, 0.0, 1.0), lamp = 0.5 + 0.5 * dot(c / max(l, 1e-4), vec2(0.6, -0.8));
            v *= 1.0 - 0.45 * exp(-max(e - rim, 0.0) / 0.035);
            v = mix(v, warm * (0.18 + 0.80 * lamp * lamp) * sqrt(max(1.0 - (2.0 * bow - 1.0) * (2.0 * bow - 1.0), 0.0)), smoothstep(rim + px, rim - px, e));
            col += left * on * v * exp(-0.26 * (deep - 0.16)) * shade;
            left *= 1.0 - on;
        }
        shade = 1.0 - 0.60 * exp(-max(-e, 0.0) / 0.10);          // the edge's shadow on the gate behind
        if (left < 0.01) break;
    }
    col += left * warm * (0.35 + 0.5 * audioSwell);
    finish(col * 1.12);
}
