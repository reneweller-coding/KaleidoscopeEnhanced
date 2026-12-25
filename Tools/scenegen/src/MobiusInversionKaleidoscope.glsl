//@doc
 * @brief MOBIUS INVERSION KALEIDOSCOPE: Steiner's chain.  Between two circles that do not share their middle runs a
 * chain of round panes, each touching the next, and the chain always closes, however it is turned: a Moebius map
 * carries it to a ring of equal panes round one middle.  Every pane is a kaleidoscope with mirrors of its own; as the chain
 * turns the panes swell and shrink, and inside it and round it runs the next chain, the other way round, without end.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance      -> the chains turn against each other (integrated)
 *   audioHarmAdvance  -> the common middle wanders with the chord changes
 *   audioPhase        -> the photo turns behind the mirrors (integrated)
 *   audioSpectrumSlow -> the panes' light: each chain listens to a band of its own
 *
 * Knobs: circlesP (five to nine panes in a chain), ringP (how far the middle is off), pieceP (how much of the photo is in a
 * pane), wireP (the settings' width), hueP.
//@params circlesP ringP pieceP wireP
//@audio audioHarmAdvance audioSpectrumSlow[32]
//@body
void main()
{
    const float Wide = 0.98;                                     // the radius of the circle that the Moebius map keeps
    vec2 p = screenP(), z = p / Wide;
    float way = 0.021 * sceneTime + 0.35 * audioHarmAdvance + 6.28 * ringP, off = mix(0.22, 0.46, ringP);
    vec2 c = off * vec2(cos(way), sin(way)), a = z - c, b = vec2(1.0 - dot(c, z), c.y * z.x - c.x * z.y);
    float bb = max(dot(b, b), 1e-5), n = 5.0 + floor(min(circlesP, 0.999) * 5.0), s = sin(3.14159265 / n);
    vec2 w = vec2(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / bb;            // (z - c) / (1 - conj(c) z)
    float grow = (1.0 - dot(c, c)) / (bb * Wide), l = max(length(w), 1e-5), rho = (1.0 + s) / (1.0 - s);
    // which chain, and the place in it: the chain's own ring has radius 1
    float j = floor(log(l / 0.62) / log(rho) + 0.5), k = 0.62 * pow(rho, j) / sqrt(1.0 - s * s), sector = 6.2831853 / n;
    float turn = (mod(j, 2.0) < 0.5 ? 1.0 : -1.0) * (0.022 * sceneTime + 0.12 * audioAdvance), an = atan(w.y, w.x) + turn;
    float pane = floor(an / sector + 0.5), e = an - pane * sector;
    vec2 q = l / k * vec2(cos(e), sin(e)) - vec2(1.0, 0.0);
    float scale = grow / k, far = length(q), h = hash21(vec2(j, 7.7)), band = audioSpectrumSlow[int(mod(5.0 * j + 60.0, 24.0))];
    vec3 mean = mirrorMean(), warm = mirrorShine(mirrorTap(vec2(0.5), 7.0), mean);
    warm = mix(vec3(1.0), warm / max(max(warm.r, max(warm.g, warm.b)), 0.05), 0.7);
    vec2 wander = vec2(0.0167, 0.0143) * sceneTime + 40.0 * vec2(h, fract(9.0 * h));
    float m = 4.0 + mod(j + 40.0, 3.0), edge = (s - far) / scale, lead = mix(0.0035, 0.0075, wireP), pxl = 0.75 / resolution.y;
    vec3 axis = s * vec3(0.52, 0.18, 0.55);
    vec4 r = mirrorWedge(vec4(rot2(-0.03 * sceneTime * (h + 0.4)) * q, scale, 0.0), m);
    vec4 u = mirrorChamber(r, axis, mirrorPiece(0.17, mix(0.3, 1.0, pieceP)), 0.02 * sceneTime + 0.2 * audioPhase, wander);
    vec3 col = mirrorShine(mirrorPhoto(u, mean), mean) * (0.85 + 0.6 * band) * (1.0 - 0.55 * exp(-max(edge - lead, 0.0) / (0.10 * s / scale)));
    // between the panes: the photo behind n mirrors, deep in the shade, and a bead where three circles leave room
    vec4 g = mirrorWedge(vec4(l / k * vec2(cos(an), sin(an)), scale, 0.0), n);
    vec3 dark = mirrorShade(mirrorShine(mirrorPhoto(mirrorChamber(g, vec3(1.0, 0.0, 1.05 * s + 0.12), 0.30, 0.0, wander + 3.0), mean), mean), mean, 0.22);
    col = mix(dark, col, smoothstep(-pxl, pxl, edge));
    float ring = 1.0 - smoothstep(lead - pxl, lead + pxl, abs(edge));
    col = mix(col, warm * (0.30 + 0.50 * band) * (0.35 + 0.65 * sqrt(max(1.0 - edge * edge / (lead * lead), 0.0))), ring);
    finish(col * pow(0.93, abs(j)) * 1.1);
}
