//@doc
 * @brief ORIGAMI MIRROR KALEIDOSCOPE: a sheet of paper with the photo printed on it behind the mirrors, folded along every
 * mirror line.  The creases are those of the waterbomb fold, mountain and valley in turn; the sheet opens and
 * closes slowly, and a low lamp lays light on one half of the facets and shade on the other.  The print is an exact
 * kaleidoscope, the folds give it body.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance      -> the sheet opens and closes (integrated)
 *   audioPhase        -> the print turns behind the mirrors (integrated)
 *   audioSpectrumSlow -> the facets' light, order by order of reflections
 *
 * Knobs: foldP (how deep the folds are), sizeP (how large the facets are), pieceP (how much of the photo a facet shows),
 * tubeP (which triangle), hueP.
//@params foldP sizeP pieceP tubeP
//@audio audioSpectrumSlow[32]
//@body
void main()
{
    int tube = int(min(floor(3.0 * tubeP), 2.0));
    float d = mix(0.26, 0.42, sizeP) * (tube == 2 ? 1.2 : 1.0), bend = mix(0.45, 0.95, foldP) * (0.70 + 0.30 * sin(0.11 * sceneTime + 0.9 * audioAdvance));
    // the folded sheet is shorter: the whole pattern draws together a little
    vec2 p = rot2(0.010 * sceneTime) * screenP() / (0.80 + 0.20 * cos(bend));
    vec2 mid = 0.3 * d * vec2(sin(0.027 * sceneTime), cos(0.021 * sceneTime));
    const float E = 1e-3;
    vec4 r = mirrorTriangle(vec4(p + mid, 1.0, 0.0), tube, d);
    vec3 axis = mirrorAxis(tube, d), mean = mirrorMean();
    // how the facet lies: the mirrors have turned the triangle's own directions by this matrix
    vec2 ex = (mirrorTriangle(vec4(p + mid + vec2(E, 0.0), 1.0, 0.0), tube, d).xy - r.xy) / E, ey = (mirrorTriangle(vec4(p + mid + vec2(0.0, E), 1.0, 0.0), tube, d).xy - r.xy) / E;
    float odd = mod(r.w, 2.0) < 0.5 ? 1.0 : -1.0;
    vec2 own = normalize(vec2(0.35, 0.94)) * sin(bend), tilt = odd * vec2(dot(ex, own), dot(ey, own));
    vec3 n = normalize(vec3(tilt, cos(bend) + 0.25)), lamp = normalize(vec3(-0.55, 0.62, 0.75)), look = normalize(vec3(p * 0.6, 1.0));
    float lit = max(dot(n, lamp), 0.0), gleam = pow(max(dot(n, normalize(lamp + look)), 0.0), 26.0);
    vec2 wander = vec2(0.0171, 0.0147) * sceneTime + 6.28 * vec2(sizeP, pieceP);
    vec4 u = mirrorChamber(r, axis, mirrorPiece(axis.z, mix(0.3, 1.0, pieceP)), 0.016 * sceneTime + 0.14 * audioPhase, wander);
    vec3 col = mirrorShine(mirrorPhoto(u, mean), mean);
    // the crease: a fine line of light on a mountain, of shade in a valley, and shade that gathers along it
    float seam = tube == 0 ? min(min(r.y + 0.0, d - r.x), 1.0) : min(r.y, d - r.x);
    vec2 slant = tube == 0 ? vec2(-0.5, 0.8660254) : tube == 1 ? vec2(-0.70710678, 0.70710678) : vec2(-0.5, 0.8660254);
    seam = min(abs(seam), abs(dot(r.xy, slant)));
    col *= (0.16 + 1.10 * lit) * (0.86 + 0.14 * smoothstep(0.0, 0.05, seam)) * mirrorOrder(r.w, 0.5);
    col += mix(col, vec3(1.0), 0.4) * 0.30 * gleam;
    col *= 1.0 + odd * 0.35 * mirrorLine(r, seam, 0.0010);
    finish(mirrorVoices(col * 1.1, r, axis, axis.z));
}
