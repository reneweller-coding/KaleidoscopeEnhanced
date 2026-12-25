//@doc
 * @brief OCTAGRAMMIC MIRROR VAULT: a vault of star ribs seen from below.  Eight lines make the star {8/3}; its innermost
 * octagon carries the points of the next star, smaller by the square root of two less one, and so on up to the lantern.
 * Between the ribs lie flat panes, each with a piece of the photo of its own and tilted its own way, so the light that goes round
 * below lights one group of them after another.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance      -> the eye rises into the vault (integrated)
 *   audioPhase        -> the photo turns behind the panes (integrated)
 *   audioSpectrumSlow -> the panes' light: each group listens to a band of its own
 *   audioSwell        -> the lantern
 *
 * Knobs: ribP (the ribs' width), pieceP (how much of the photo is in a pane), lampP (where the light begins), hueP.  Distinct from
 * TextureGirihChambers (a flat field of straps).
//@params ribP pieceP lampP
//@audio audioSwell audioSpectrumSlow[32]
//@body
void main()
{
    const float Small = 0.41421356;                              // the next star's size
    vec2 p = rot2(0.010 * sceneTime) * screenP();
    vec4 r = mirrorWedge(vec4(p, 1.0, 0.0), 8.0);                // eight mirrors: every line of the stars is one of eight images of one
    float rise = 0.020 * sceneTime + 0.10 * audioAdvance, st = floor(rise), high = 0.95 * pow(Small, st - rise), code = 0.0, e = 1e3, scale = high, star = -st;
    // the star whose octagon does not hold the place any more
    for (int j = 0; j < 6; ++j) {
        code = 0.0;
        float in_ = 1.0;
        for (int i = 0; i < 5; ++i) {
            float a = 0.78539816 * float(i > 2 ? i - 5 : i), g = dot(r.xy, vec2(cos(a), sin(a))) - scale;      // the lines at 0, 45, 90, -90, -45 degrees
            e = min(e, abs(g));
            if (g > 0.0) { code += exp2(float(i)); in_ = 0.0; }
        }
        if (in_ < 0.5) break;
        scale *= Small;
        star += 1.0;
    }
    vec3 h = vec3(hash21(vec2(code, 3.1)), hash21(vec2(code, 8.7)), hash21(vec2(code + 32.0 * mod(star, 2.0), 1.9))), mean = mirrorMean();
    vec3 warm = mirrorShine(mirrorTap(vec2(0.5), 7.0), mean);
    warm = mix(vec3(1.0), warm / max(max(warm.r, max(warm.g, warm.b)), 0.05), 0.7);
    float turn = 0.02 * sceneTime + 0.16 * audioPhase, wedge = 0.39269908;
    vec4 u = mirrorChamber(vec4(r.xy / scale, 1.0 / scale, r.w), vec3(1.55, 0.35, 1.45), mirrorPiece(min(1.45 * scale, 0.6), mix(0.3, 1.0, pieceP)), turn + 0.9 * h.x, vec2(0.0171, 0.0143) * sceneTime + 6.28 * h.yz);
    // the lamp goes round below: in the wedge its angle runs to and fro
    float go = 0.10 * sceneTime + 0.25 * audioPhase + 6.28 * lampP, tilt = 0.5 + 0.5 * sin(go + 6.28 * h.x), band = audioSpectrumSlow[int(floor(24.0 * h.z))];
    vec3 col = mirrorShine(mirrorPhoto(u, mean), mean) * (0.28 + 0.80 * tilt * tilt + 0.55 * band);
    float rib = mix(0.0035, 0.0065, ribP) * mix(0.45, 1.0, clamp(length(p) * 1.6, 0.0, 1.0)), px = 0.75 / resolution.y;
    col *= 1.0 - 0.55 * exp(-max(e - rib, 0.0) / (2.2 * rib));
    float on = 1.0 - smoothstep(rib - px, rib + px, e), bow = sqrt(max(1.0 - e * e / (rib * rib), 0.0));
    col = mix(col, warm * bow * (0.22 + 0.55 * (0.5 + 0.5 * sin(go + 4.0 * length(p)))), on);
    float l = length(p);
    col = col * (0.55 + 0.45 * smoothstep(0.02, 0.45, l)) + warm * (0.55 + 0.7 * audioSwell) * exp(-l * l / 0.0011);
    vec3 axis = 0.5 * length(vec2(resolution.x / resolution.y, 1.0)) * vec3(0.5, 0.2, 0.56);
    finish(mirrorVoices(col * 1.12, r, axis, axis.z));
}
