//@doc
 * @brief PARALLAX KALEIDO STACK: round panes hang in space, four layers of them one behind the other, and every pane is a
 * kaleidoscope of its own: its own number of mirrors, its own piece of the photo, its own sense of turning.  The eye glides past
 * them; the near ones pass fast, the far ones hardly move, and through the gaps shine the ones behind.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance      -> the glide (integrated): the parallax runs
 *   audioPhase        -> the panes turn (integrated)
 *   audioSpectrumSlow -> the panes' light: each listens to a band of its own
 *   audioSwell        -> the gleam on the settings
 *
 * Knobs: depthP (how far apart the layers hang), sidesP (the panes' mirrors), sizeP (the panes' size), pieceP (how much of the photo is
 * in one), hueP.
//@params depthP sidesP sizeP pieceP
//@audio audioSwell audioSpectrumSlow[32]
//@body
void main()
{
    vec2 p = rot2(0.12 * sin(0.031 * sceneTime)) * screenP(), glide = vec2(0.030, 0.011) * sceneTime + vec2(0.16, 0.05) * audioAdvance;
    vec3 mean = mirrorMean(), warm = mirrorShine(mirrorTap(vec2(0.5), 7.0), mean), col = vec3(0.0);
    warm = mix(vec3(1.0), warm / max(max(warm.r, max(warm.g, warm.b)), 0.05), 0.7);
    float left = 1.0, k = mirrorPiece(0.20, mix(0.3, 1.0, pieceP));
    for (int i = 0; i < 4; ++i) {
        float f = float(i), deep = 1.0 + mix(0.55, 0.95, depthP) * f, cell = mix(0.62, 0.86, sizeP), rad = 0.46 * cell, px = deep / resolution.y;
        vec2 q = p * deep * mix(1.0, 0.8, f / 3.0) + glide + vec2(7.3, 3.1) * f;
        // the nearest place of a lattice of equal triangles
        vec2 g = q / cell, s = vec2(1.0, 1.7320508), a = mod(g, s) - 0.5 * s, b = mod(g + 0.5 * s, s) - 0.5 * s, c = dot(a, a) < dot(b, b) ? a : b, id = floor((g - c) * 2.0 + 0.5);
        vec2 h = hash22(id + 17.0 * f);
        float there = step(h.x, i == 0 ? 0.30 : i == 1 ? 0.50 : i == 2 ? 0.75 : 1.0), own = rad * mix(0.72, 1.0, h.y), e = own - length(c) * cell;
        if (there < 0.5) continue;
        float on = smoothstep(-px, px, e), band = audioSpectrumSlow[int(floor(24.0 * fract(h.y * 7.1)))], shine = pow(0.66, f);
        // the shade it throws on what hangs behind
        float shade = 0.45 * exp(-max(-e, 0.0) / (0.10 * rad)) * (1.0 - on);
        if (on > 0.0) {
            float m = 3.0 + floor(3.0 * sidesP + 3.0 * h.x * 3.33 * (i == 0 ? 1.0 : 0.6)), way = (h.y > 0.5 ? 1.0 : -1.0) * (0.03 * sceneTime + 0.25 * audioPhase);
            vec4 r = mirrorWedge(vec4(rot2(way + 6.28 * h.x) * c * cell, px * resolution.y, 0.0), clamp(m, 3.0, 9.0));
            vec4 u = mirrorChamber(r, rad * vec3(0.5, 0.18, 0.56), k, 0.4 * way, vec2(0.0171, 0.0143) * sceneTime + 40.0 * h);
            vec3 v = mirrorShine(mirrorPhoto(u, mean), mean) * (0.85 + 0.55 * band);
            float rim = 0.055 * rad, bow = clamp(e / rim, 0.0, 1.0), lamp = 0.5 + 0.5 * dot(normalize(c + 1e-5), vec2(-0.6, 0.8));
            v *= 1.0 - 0.5 * exp(-max(e - rim, 0.0) / (0.10 * rad));
            v = mix(v, warm * (0.12 + 0.75 * lamp * lamp + (0.2 + 0.5 * audioSwell) * pow(lamp, 12.0)) * sqrt(max(1.0 - (2.0 * bow - 1.0) * (2.0 * bow - 1.0), 0.0)), smoothstep(rim + px, rim - px, e));
            col += left * on * v * shine;
            left *= 1.0 - on;
        }
        left *= 1.0 - shade;
        if (left < 0.01) break;
    }
    // far behind: the photo behind six mirrors, in the shade
    if (left > 0.01) {
        vec4 r = mirrorTriangle(vec4(p + 0.3 * glide, 1.0, 0.0), 2, 0.6);
        col += left * mirrorShade(mirrorShine(mirrorPhoto(mirrorChamber(r, mirrorAxis(2, 0.6), 0.34, 0.0, 0.015 * sceneTime + vec2(1.0, 4.0)), mean), mean), mean, 0.14);
    }
    finish(col * 1.12);
}
