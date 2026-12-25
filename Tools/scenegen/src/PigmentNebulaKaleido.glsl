//@doc
 * @brief PIGMENT NEBULA KALEIDO: a flight through clouds of pigment that hang between three mirrors.  The clouds have the
 * photo's own shapes: where the photo is bright there is pigment, in the photo's colour, and its slopes catch the
 * light of a lamp in the middle; where the photo is dark one sees through to the cloud behind.  Seven of them hang one behind the
 * other, each with the star in the middle, and come up and pass without end.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance      -> the flight (integrated)
 *   audioPhase        -> the clouds turn between the mirrors (integrated)
 *   audioSpectrumSlow -> the clouds' light: each listens to a band of its own
 *   audioSwell        -> the lamp
 *
 * Knobs: foldP (which mirrors), densP (how dense the clouds are), pieceP (how much of the photo is in a cloud), hueP.
//@params foldP densP pieceP
//@audio audioSwell audioSpectrumSlow[32]
//@body
void main()
{
    const float Clouds = 7.0;
    vec2 p = rot2(0.012 * sceneTime) * screenP();
    int tube = int(min(floor(3.0 * foldP), 2.0));
    float d = 0.62, fly = 0.055 * sceneTime + 0.32 * audioAdvance, st = floor(fly), fr = fly - st, left = 1.0;
    vec3 axis = mirrorAxis(tube, d), mean = mirrorMean(), col = vec3(0.0);
    float k = mirrorPiece(axis.z, mix(0.45, 1.0, pieceP));
    for (int i = 0; i < 7; ++i) {
        float f = (Clouds - 1.0 - float(i) + fr) / Clouds, id = st - (Clouds - 1.0 - float(i)), h = hash21(vec2(id, 5.1));     // f: 0 far .. 1 at the eye
        float far = exp2(2.3 * (1.0 - f) - 0.9), show = smoothstep(0.0, 0.20, f) * smoothstep(1.0, 0.72, f);
        vec4 r = mirrorTriangle(vec4(p * far, far, 0.0), tube, d);
        vec4 u = mirrorChamber(r, axis, k, 6.28 * h + (h - 0.5) * 0.05 * sceneTime + 0.10 * audioPhase, 40.0 * vec2(h, fract(11.0 * h)) + vec2(0.012, 0.009) * sceneTime);
        float l = clamp(log2(1024.0 * u.z / resolution.y) + 3.1, 4.0, 7.0);
        vec3 s = mirrorSpline(u.xy, floor(l)), up = mirrorSpline(u.xy, floor(l) + 1.0);
        s = mix(s, up, l - floor(l));
        float mid = max(luma(mean), 0.08), dens = smoothstep(mix(1.00, 0.72, densP) * mid, mix(1.45, 1.15, densP) * mid, s.x) * show;
        if (dens < 0.004) continue;
        // the slope against the lamp in the middle: the photo's own axes, turned back between the mirrors
        vec2 to = normalize(mirrorChamber(vec4(0.0, 0.0, 1.0, 0.0), axis, k, 6.28 * h + (h - 0.5) * 0.05 * sceneTime + 0.10 * audioPhase, 40.0 * vec2(h, fract(11.0 * h)) + vec2(0.012, 0.009) * sceneTime).xy - u.xy + 1e-5);
        float slope = clamp(0.5 + 0.16 * dot(s.yz, to) / mid * k, 0.0, 1.0), band = audioSpectrumSlow[int(floor(24.0 * fract(3.3 * h)))];
        vec3 c = mirrorShine(mirrorTap(u.xy, max(l - 3.2, 0.0)), mean);
        c = max(mix(vec3(luma(c)), c, 1.35), 0.0) * (0.30 + 1.15 * slope) * (0.75 + 0.7 * band) * (0.55 + 0.55 * f);
        col += left * dens * c;
        left *= 1.0 - 0.93 * dens;
        if (left < 0.02) break;
    }
    vec3 warm = mirrorShine(mirrorTap(vec2(0.5), 7.0), mean);
    col += left * warm * (0.05 + (0.35 + 0.5 * audioSwell) * exp(-length(p) / 0.10));
    finish(col * 1.12);
}
