//@doc
 * @brief KALEIDO TORUS FLIGHT: a flight through the inside of a ring whose wall is paved with the field of a 45-45-90
 * kaleidoscope: stars of eight and of four run round the tube and round the ring at once and close in both directions.  The tube
 * bends away ahead, the far wall sinks into the dark, and along the mirrors runs a thin bright seam.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance      -> the travel round the ring (integrated)
 *   audioPhase        -> the photo turns behind the mirrors (integrated)
 *   audioSpectrumSlow -> the wall's light: each distance listens to a band of its own
 *   audioSwell        -> the seams glow
 *
 * Knobs: cellP (how many stars round the tube), twistP (how the pattern turns round the tube), pieceP (how much of the
 * photo is in a star), hueP.
//@params cellP twistP pieceP
//@audio audioSwell audioSpectrumSlow[32]
//@body
void main()
{
    const float Ring = 4.0;                                      // the ring's radius; the tube's is 1
    vec2 p = rot2(0.03 * sceneTime) * screenP();
    float m = 2.0 + floor(min(cellP, 0.999) * 3.0), d = 3.14159265 / m, travel = 0.035 * sceneTime + 0.16 * audioAdvance;
    vec3 o = vec3(Ring * cos(travel), 0.0, Ring * sin(travel)), fw = normalize(vec3(-sin(travel + 0.22), 0.0, cos(travel + 0.22)));
    vec3 up = vec3(0.0, 1.0, 0.0), rt = normalize(cross(fw, up)), e = normalize(fw * 0.85 + rt * p.x + up * p.y), x = o;
    float t = 0.0;
    vec2 w = vec2(0.0);
    for (int i = 0; i < 60; ++i) {
        x = o + t * e;
        w = vec2(length(x.xz) - Ring, x.y);
        float g = 1.0 - length(w);
        if (g < 0.0015) break;
        t += 0.9 * g;
    }
    vec3 n = -vec3(w.x * x.xz / length(x.xz), w.y).xzy;
    float to = max(-dot(normalize(n), e), 0.06);
    // the wall's two angles; round the ring fit four times as many cells as round the tube
    vec2 at = vec2(4.0 * atan(x.z, x.x), atan(w.y, w.x) + mix(0.01, 0.05, twistP) * sceneTime);
    vec4 r = mirrorTriangle(vec4(at, t / (0.85 * sqrt(to)), 0.0), 1, d);
    vec3 axis = mirrorAxis(1, d), mean = mirrorMean();
    vec2 wander = vec2(0.0177, 0.0139) * sceneTime + 6.28 * vec2(twistP, pieceP);
    vec4 u = mirrorChamber(r, axis, mirrorPiece(0.32, mix(0.3, 1.0, pieceP)), 0.02 * sceneTime + 0.15 * audioPhase, wander);
    vec3 col = mirrorShine(mirrorPhoto(u, mean), mean), warm = mirrorShine(mirrorTap(vec2(0.5), 7.0), mean);
    float seam = min(r.y, min(d - r.x, 0.70710678 * (r.x - r.y))), band = audioSpectrumSlow[int(clamp(4.0 * t, 0.0, 30.0))];
    col *= (0.45 + 0.65 * to) * (0.80 + 0.6 * band);
    col += warm / max(max(warm.r, max(warm.g, warm.b)), 0.05) * mirrorLine(vec4(r.xy, r.z, 0.0), seam, 0.0016) * (0.25 + 0.6 * audioSwell);
    finish(col * exp(-0.30 * max(t - 0.8, 0.0)) * 1.1);
}
