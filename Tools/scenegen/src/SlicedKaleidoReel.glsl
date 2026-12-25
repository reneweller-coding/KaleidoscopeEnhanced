//@doc
 * @brief SLICED KALEIDO REEL: a rosette cut into rings like the reels of a combination lock.  Every ring turns against its
 * neighbours by whole petals and comes to rest; when all rest the rosette is whole again, and another one than before,
 * for the photo behind it has moved on.  While they turn, the cuts between the rings catch the light.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance      -> the rings' turns and rests (integrated)
 *   audioPhase        -> the photo turns behind the mirrors (integrated)
 *   audioSpectrumSlow -> the rings' light: each listens to a band of its own
 *   audioSwell        -> the glint of the cuts
 *
 * Knobs: stripP (how many rings), runP (how often they turn), petalsP (the mirrors), pieceP (how much of the photo is behind them), hueP.
//@params stripP runP petalsP pieceP
//@audio audioSwell audioSpectrumSlow[32]
//@body
void main()
{
    vec2 p = rot2(0.008 * sceneTime) * screenP();
    float corner = 0.5 * length(vec2(resolution.x / resolution.y, 1.0)), n = 4.0 + floor(min(petalsP, 0.999) * 6.0), wide = corner / (5.0 + floor(min(stripP, 0.999) * 4.0));
    float l = length(p), j = floor(l / wide), f = l - j * wide, h = hash21(vec2(j, 2.9)), way = mod(j, 2.0) < 0.5 ? 1.0 : -1.0;
    float run = mix(0.050, 0.085, runP) * sceneTime + 0.35 * audioAdvance, st = floor(run), late = 0.05 + 0.22 * h;
    float at = st + smoothstep(late, late + 0.55, run - st), moving = 4.0 * (at - st) * (1.0 - at + st);
    float turn = j < 0.5 ? 0.0 : way * at * (h > 0.55 ? 2.0 : 1.0) * 6.2831853 / n;
    vec4 r = mirrorWedge(vec4(rot2(turn) * p, 1.0, 0.0), n);
    vec3 axis = corner * vec3(0.5, 0.2, 0.56), mean = mirrorMean(), warm = mirrorShine(mirrorTap(vec2(0.5), 7.0), mean);
    vec2 wander = vec2(0.0187, 0.0153) * sceneTime + 6.28 * vec2(petalsP, pieceP);
    vec4 u = mirrorChamber(r, axis, mirrorPiece(axis.z, mix(0.3, 1.0, pieceP)), 0.018 * sceneTime + 0.16 * audioPhase, wander);
    float band = audioSpectrumSlow[int(mod(4.0 * j, 26.0))], e = min(f, wide - f), px = 1.0 / resolution.y;
    if (j < 0.5) e = wide - f;
    vec3 col = mirrorShine(mirrorPhoto(u, mean), mean) * (0.72 + 0.6 * band + 0.18 * moving);
    // a ring is ground a little toward its cuts; the lamp stands above on the left
    float lamp = dot(normalize(p + 1e-5), vec2(-0.6, 0.8)) * (f < 0.5 * wide ? -1.0 : 1.0), bevel = smoothstep(0.016, 0.003, e);
    col *= 1.0 + 0.55 * bevel * lamp;
    col += warm / max(max(warm.r, max(warm.g, warm.b)), 0.05) * bevel * pow(max(lamp, 0.0), 6.0) * (0.12 + 0.45 * audioSwell + 0.25 * moving);
    col *= smoothstep(0.0004, 0.0016 + px, e);
    finish(mirrorVoices(col * 1.08, r, axis, axis.z));
}
