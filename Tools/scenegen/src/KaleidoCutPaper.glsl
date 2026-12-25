//@doc
 * @brief KALEIDO CUT PAPER: a mandala of coloured paper, seven sheets one behind the other, each cut through
 * with rings of petals, drops and windows.  The first sheet lies nearest to the eye; through its holes one
 * sees the second, through the holes of that the third, down to a lit ground.  Every sheet throws a soft
 * shadow on the one below it, away from a lamp over the middle, and shows its cut edge as a fine bright rim.
 * The cuts breathe: windows widen, touch, join and part again, and close to nothing, each sheet at a pace
 * and in a direction of its own.  The outlines come half from the rings of the mandala and half from the
 * light and shade of the photo; the papers have the photo's colours and a little of its drawing.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance      -> the rings of the cuts wander outwards and inwards (integrated)
 *   audioSpectrumSlow -> the bass opens the windows of the lowest sheets, the highs those of the first ones
 *   audioPhase        -> the photo behind the mirrors turns (integrated)
 *   audioKick         -> the lamp behind the lowest sheet
 *   voiceP            -> the voices' roles behind the mirrors (mirrorVoices()): kick, snare, hi-hat, melody,
 *                        stereo, build-up and bar phase each light a part of the chamber; 0 = none
 *
 * Knobs: petalsP (five to twelve petals), ringsP (how close the rings stand), shapeP (round windows or long
 * petals), photoP (how much the photo cuts along), lampP (lit from the front or through the holes), hueP.
 * Distinct from PapercutShadowBox and PapercutArchTunnel (scenes of paper) and MatisseCutouts.
//@params petalsP ringsP shapeP photoP lampP
//@audio audioKick audioSpectrumSlow[32]
//@body
/** How many sheets lie over the ground. */
const int Sheets = 6;

void main()
{
    vec2 p = screenP();
    float n = floor(mix(5.0, 12.99, petalsP)), a = 3.14159265 / n, px = 0.75 / resolution.y;
    float corner = 0.5 * length(vec2(resolution.x / resolution.y, 1.0));
    vec4 r = mirrorWedge(mirrorMove(mirrorRay(p), 1.0, 0.012 * sceneTime + 0.1 * audioPhase, vec2(0.0)), n);
    vec3 axis = corner * vec3(0.5, 0.2, 0.56), mean = mirrorMean();
    float rho = max(length(r.xy), 1e-4), th = atan(r.y, r.x) / a * 3.14159265, c = cos(th), dc = -sin(th) / a * 3.14159265;
    vec2 er = r.xy / rho, et = vec2(-er.y, er.x);
    float k = mirrorPiece(axis.z, 0.5), lod = log2(1024.0 * k / axis.z * 0.05) + 0.5 * gMirrorFine;
    // the papers' colours: what is dark, what is bright and what is most colourful in the photo
    vec3 dark = vec3(0.0), bright = dark, full = dark;
    for (int i = 0; i < 12; ++i) {
        vec3 t = mirrorTap(fract(0.5 + float(i) * vec2(0.7548777, 0.5698403)), 6.0);
        float l = luma(t), w = satOf(t);
        dark += t * pow(1.0 - l, 6.0);
        bright += t * l * l * l;
        full += t * w * w * w * w;
    }
    dark /= max(max(dark.r, max(dark.g, dark.b)), 1e-4);
    bright /= max(max(bright.r, max(bright.g, bright.b)), 1e-4);
    full /= max(max(full.r, max(full.g, full.b)), 1e-4);
    float lamp = lampP < 0.5 ? 0.25 * lampP : 1.0 - 0.25 * (1.0 - lampP), w = mix(10.5, 17.0, ringsP), bend = mix(0.5, 2.2, shapeP), amp = mix(0.12, 0.70, photoP);
    vec3 col = vec3(0.0), h = col;
    for (int i = Sheets; i >= 0; --i) {
        float f = float(i), x = f / float(Sheets), s = i % 2 == 0 ? 1.0 : -1.0;
        vec2 wander = vec2(0.017, 0.013) * sceneTime + 2.4 * f + 6.28 * vec2(shapeP, ringsP);
        vec4 u = mirrorChamber(r, axis, k, 1.1 * f + s * 0.015 * sceneTime, wander);
        // every other paper is printed with the photo, the others are plain
        float y = lampP < 0.5 ? x : 1.0 - x;                      // the bright papers lie where the lamp is
        vec3 t = y < 0.5 ? mix(bright, full, 2.0 * y) : mix(full, dark, 2.0 * y - 1.0);
        t = mix(t * t, mirrorShine(mirrorPhoto(u, mean), mean) * 1.25, i % 2 == 0 ? 0.10 : 0.80);
        vec3 paper = t * mix(mix(1.0, 0.32, x), mix(0.09, 1.75, x * sqrt(x)), lamp);
        float on = 1.0, d = 1.0;
        if (i < Sheets) {
            // the cut: rings of petals on the one and on the other mirror, a little further on every sheet, and the photo's hills
            float q = w * rho - 0.16 * sceneTime - 0.9 * audioAdvance + 0.55 * f + 0.5 * sin(0.07 * sceneTime + 1.9 * f);
            float g1 = cos(q + bend * c), g2 = cos(0.5 * q + 0.8 * f), v = 0.62 * g1 + 0.50 * c * g2;
            float vq = -0.62 * sin(q + bend * c) - 0.25 * c * sin(0.5 * q + 0.8 * f), vc = -0.62 * bend * sin(q + bend * c) + 0.50 * g2;
            if (i % 2 == 1) h = mirrorHill(u.xy, lod);              // a printed sheet and the plain one over it are cut along the same hills
            float open = 0.35 * (audioSpectrumSlow[int(20.0 * (1.0 - x)) + 2] - 0.4);
            vec2 gs = w * vq * er + vc * dc / rho * et;
            float slope = sqrt(dot(gs, gs) + amp * amp * dot(h.yz, h.yz) * u.z * u.z) + 0.5;
            float e = v + amp * clamp(h.x, -1.5, 1.5) + mix(-0.42, 0.50, x) - open;
            d = e / slope;
            on = smoothstep(-px, px, d);
            // its shadow on what lies below: thrown outwards from the lamp over the middle, and all round the edge
            float gone = e - (w * vq) * 0.045 * (0.35 + rho);
            col *= 1.0 - mix(0.62, 0.20, lamp) * smoothstep(-0.50, 0.30, gone);
            col *= 1.0 - mix(0.50, 0.25, lamp) * exp(-max(-d, 0.0) / 0.014);
        } else paper *= 1.0 + 0.5 * clamp(audioKick, 0.0, 1.0) * lamp;
        paper *= 1.0 + 0.60 * exp(-max(d, 0.0) / 0.0022) - 0.22 * exp(-max(d, 0.0) / 0.02);
        if (i % 2 == 0 && i < Sheets) {                          // the plain papers: two lines pressed into them along the cut
            vec2 l = (vec2(d) - vec2(0.012, 0.021)) / 0.0016;
            paper *= 1.0 - 0.30 * dot(exp(-l * l), vec2(1.0, 0.6)) + 0.22 * dot(exp(-(l - 1.3) * (l - 1.3)), vec2(1.0, 0.6));
        }
        col = mix(col, paper, on);
    }
    finish(mirrorVoices(col, r, axis, axis.z));
}
