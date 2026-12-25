//@doc
 * @brief KALEIDO BROCADE: the mirrored photo embroidered in silk.  What is about equally bright in the
 * photo becomes one field of satin stitch, thread beside thread, and every field lies its own way; round the
 * fields runs a laid cord.  A lamp goes slowly round the cloth, and silk shines only across its threads, so
 * field after field lights up and sinks back, and the star of the mirrors seems to turn without moving.
 *
 * Audio Reactivity (structure, not only light):
 *   audioSpectrumSlow -> the sheen of the fields: each listens to a band of its own
 *   audioPhase        -> the photo turns behind the mirrors (integrated)
 *   audioAdvance      -> the borders of the fields wander over the photo (integrated)
 *   audioSwell        -> the lamp
 *   voiceP            -> the voices' roles behind the mirrors (mirrorVoices()): kick, snare, hi-hat, melody,
 *                        stereo, build-up and bar phase each light a part of the chamber; 0 = none
 *
 * Knobs: tubeP (which mirrors), cellP (how large the pattern is), pieceP (how much of the photo is behind it),
 * threadP (fine or coarse silk), fieldsP (few fields or many), hueP.  Distinct from KaleidoFiligree (only the borders, as
 * threads of light) and from the woven scenes (warp and weft over the whole cloth).
//@params tubeP cellP pieceP threadP fieldsP
//@audio audioSpectrumSlow[32] audioSwell
//@body
void main()
{
    vec2 p = screenP();
    float corner = 0.5 * length(vec2(resolution.x / resolution.y, 1.0)), d = mix(0.42, 0.66, cellP), px = 1.0 / resolution.y;
    int tube = int(min(floor(6.0 * tubeP), 5.0));
    vec4 r = mirrorRay(p);
    vec3 axis = corner * vec3(0.5, 0.2, 0.56), mean = mirrorMean();
    if (tube < 3) {
        r = mirrorTriangle(mirrorMove(r, 1.0, 0.007 * sceneTime, 0.30 * d * vec2(sin(0.027 * sceneTime), cos(0.021 * sceneTime))), tube, d);
        axis = mirrorAxis(tube, d);
    } else r = mirrorWedge(mirrorMove(r, 1.0, 0.007 * sceneTime, vec2(0.0)), tube == 3 ? 5.0 : tube == 4 ? 6.0 : 8.0);
    float k = mirrorPiece(axis.z, mix(0.3, 1.0, pieceP));
    vec4 u = mirrorChamber(r, axis, k, 0.014 * sceneTime + 0.12 * audioPhase, vec2(0.0163, 0.0139) * sceneTime + 6.28 * vec2(fieldsP, pieceP));
    // the fields: bands of the photo's light
    vec3 h = mirrorHill(u.xy, log2(1024.0 * k / axis.z * 0.030) + 0.6 * gMirrorFine);
    float n = mix(1.3, 2.8, fieldsP), v = n * h.x + 0.30 * audioAdvance + 0.02 * sceneTime, id = floor(v), f = v - id;
    float e = min(f, 1.0 - f) / max(n * length(h.yz) * u.z, 1e-3);                // the way to the field's border, on the screen
    // satin stitch: threads side by side, each laid in stitches that meet at staggered places
    float a = 0.35 + 1.13 * id, pitch = mix(0.0062, 0.0115, threadP), seen = smoothstep(1.4, 3.4, pitch / px);
    vec2 along = vec2(cos(a), sin(a)), q = vec2(dot(r.xy, vec2(-along.y, along.x)) / pitch, dot(r.xy, along) / (pitch * 11.0));
    float thread = floor(q.x), across = 2.0 * (q.x - thread) - 1.0, own_ = hash21(vec2(thread, id + 40.0));
    float stitch = abs(2.0 * fract(q.y + 0.37 * thread + 0.3 * own_) - 1.0);
    float bow = sqrt(max(1.0 - across * across, 0.0)), body = mix(0.72, (0.42 + 0.58 * bow) * (0.72 + 0.28 * smoothstep(1.0, 0.86, stitch)) * (0.88 + 0.24 * own_), seen);
    // silk shines across its threads; the lamp goes round, and every stitch rises and dips a little
    float lamp = 0.115 * sceneTime + 0.35 * across * seen, tilt = dot(along, vec2(cos(lamp), sin(lamp))), band = audioSpectrumSlow[int(mod(5.0 * id, 24.0))];
    float sheen = pow(max(1.0 - tilt * tilt, 0.0), 7.0) * (0.75 + 0.25 * smoothstep(1.0, 0.3, stitch));
    vec3 c = mirrorShine(mirrorPhoto(vec4(u.xy, max(u.z, 5.0 * k / axis.z), u.w), mean), mean), own = c / max(max(c.r, max(c.g, c.b)), 0.05);
    c = mix(vec3(luma(c)), c, 1.25) * mix(vec3(1.0), own, 0.35) + 0.05 * own;
    vec3 col = max(c, 0.0) * body * (0.36 + (1.15 + 0.75 * band) * sheen * (0.8 + 0.4 * audioSwell));
    col += mix(own, vec3(1.0), 0.35) * body * sheen * sheen * (0.10 + 0.22 * band);
    // the cord round the fields: round, twisted, with its shadow
    float cord = mix(0.0045, 0.0070, threadP);
    col *= 1.0 - 0.55 * exp(-max(e - cord, 0.0) / 0.006);
    float on = smoothstep(cord + px, cord - px, e), turn = 0.5 + 0.5 * sin(dot(r.xy, vec2(0.8, 0.6)) / (0.45 * cord) + 2.4 * f);
    vec3 warm = mirrorShine(mirrorTap(vec2(0.5), 7.0), mean), gold = mix(vec3(1.0), warm / max(max(warm.r, max(warm.g, warm.b)), 0.05), 0.75);
    col = mix(col, gold * sqrt(max(1.0 - e * e / (cord * cord), 0.0)) * mix(0.75, 0.50 + 0.55 * turn, seen), on);
    finish(mirrorVoices(col, r, axis, axis.z));
}
