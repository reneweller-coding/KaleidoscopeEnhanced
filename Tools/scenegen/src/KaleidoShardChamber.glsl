//@doc
 * @brief KALEIDO SHARD CHAMBER: the object chamber of a real kaleidoscope, filled with oil and with shards
 * cut from the photo.  The chamber turns; its wall carries the shards up on one side, there they let go,
 * tilt and sink through the oil down to the other side, each at its own pace, over and under each other,
 * with a soft shadow on what lies below.  The mirrors in front make a pattern of them that opens and
 * closes: a shard that drifts across a mirror meets its own image, the two melt into one figure with a new
 * outline and vanish into each other.  The photo is sharp in every shard, cut but never bent, in its own
 * colours, and behind the shards it lies once more, whole and in the shade.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance          -> the chamber turns: the shards rise and sink (integrated)
 *   audioPhase            -> the photo behind the shards turns (integrated)
 *   audioKick, audioSnare -> a third of the shards flashes on the kick, another third on the snare
 *   audioMidSlow          -> how flat the shards lie: they tilt with the middle voices
 *   audioHarmAdvance      -> chord changes carry the photo behind the shards on (integrated)
 *   voiceP                -> the voices' roles behind the mirrors (mirrorVoices()), so that every star
 *                            shows them: kick, snare, hi-hat, melody, stereo, build-up and bar phase each
 *                            light a part of the chamber; 0 = none
 *
 * Knobs: tubeP (two mirrors with five, six or eight petals, or three mirrors with one of the three
 * triangles), sizeP (the shards' size), pieceP (how much of the photo a shard holds), cutP (their shapes),
 * groundP (the light behind them), hueP.  Distinct from ObjectCellKaleidoscope and OilCellKaleidoscope,
 * whose cells hold coloured shapes instead of the photo.
//@params tubeP sizeP pieceP cutP groundP
//@audio audioHarmAdvance audioKick audioSnare audioMidSlow
//@body
/** How many shards the chamber holds. */
const int Shards = 15;

void main()
{
    vec2 p = screenP();
    float corner = 0.5 * length(vec2(resolution.x / resolution.y, 1.0));
    int tube = int(min(floor(6.0 * tubeP), 5.0));
    vec4 r = mirrorMove(mirrorRay(p), 1.0, 0.010 * sceneTime, vec2(0.0));
    vec3 axis;
    if (tube < 3) {
        r = mirrorWedge(r, tube == 0 ? 5.0 : tube == 1 ? 6.0 : 8.0);
        axis = corner * vec3(0.5, 0.2, 0.56);
    } else {
        r = mirrorTriangle(r, tube - 3, 0.5);
        axis = mirrorAxis(tube - 3, 0.5);
    }
    vec3 mean = mirrorMean();
    float th = 0.11 * sceneTime + 1.1 * sceneAdvance, g = r.z / axis.z, px = 0.75 * g / resolution.y;
    vec4 u = mirrorChamber(r, axis, mirrorPiece(axis.z, 0.3), -0.02 * sceneTime - 0.12 * audioPhase, vec2(0.021, 0.017) * sceneTime + 0.35 * audioHarmAdvance + 6.28 * vec2(cutP, sizeP));
    vec3 col = mirrorShade(mirrorShine(mirrorPhoto(u, mean), mean), mean, mix(0.30, 0.62, groundP));
    // the chamber as a disc of radius 1, the shards from the lowest to the highest
    vec2 q = (r.xy - axis.xy) / axis.z;
    float size = mix(0.30, 0.44, sizeP), piece = mirrorPiece(0.55 * axis.z, pieceP), tilt = clamp(audioMidSlow, 0.0, 1.0);
    for (int i = 0; i < Shards; ++i) {
        float f = float(i), s1 = f + 50.0 * floor(20.0 * cutP);
        vec4 h = vec4(hash21(vec2(s1, 1.3)), hash21(vec2(s1, 5.1)), hash21(vec2(s1, 9.7)), hash21(vec2(s1, 13.3)));
        // the way through the turning chamber: slowly up along the wall, faster down through the middle
        float ps = mix(0.55, 1.25, h.x) * th + 2.3999632 * f;
        ps += 0.65 * sin(ps);
        float lane = 0.10 + 0.85 * sqrt((f + 0.5) / float(Shards));
        vec2 c = lane * vec2(cos(ps), 0.9 * sin(ps)) + vec2(0.10, -0.08);
        vec2 z = rot2(6.2831853 * h.y + (h.z - 0.5) * 2.4 * ps + 0.5 * sin(1.7 * ps)) * (q - c);
        float lie = sin(1.3 * ps + 6.2831853 * h.w), lean = 0.80 + 0.20 * lie - 0.14 * tilt * (1.0 - lie * lie);
        z.y /= lean;
        // a shard: five cuts at uneven angles and distances
        float s = size * mix(0.65, 1.1, h.w), e = -9.0;
        for (int j = 0; j < 5; ++j) {
            float k = 1.2566371 * (float(j) + 0.55 * hash21(vec2(s1, float(j) + 20.0)));
            e = max(e, dot(z, vec2(cos(k), sin(k))) - s * mix(0.45, 0.85, hash21(vec2(s1, float(j) + 40.0))));
        }
        e *= lean;
        col *= 1.0 - 0.55 * smoothstep(0.10, -0.03, e);        // its shadow on what lies below
        float on = 1.0 - smoothstep(-px, px, e);
        if (on <= 0.0) continue;
        vec3 c1 = mirrorShine(mirrorPhoto(mirrorChamber(vec4(z, g, 0.0), vec3(0.0, 0.0, 0.5), piece, 6.2831853 * h.z, 40.0 * h.xy), mean), mean);
        float flash = h.x < 0.33 ? clamp(audioKick, 0.0, 1.0) : h.x < 0.66 ? clamp(audioSnare, 0.0, 1.0) : 0.0;
        c1 *= 0.86 + 0.28 * lie + 0.30 * flash;
        c1 *= 1.0 + 0.50 * exp(e / 0.030) - 0.55 * smoothstep(-0.012, 0.0, e);           // the cut edge: a bright bevel, a dark rim
        col = mix(col, c1 * (0.82 + 0.45 * luma(col)), 0.94 * on);
    }
    finish(mirrorVoices(col, r, axis, axis.z));
}
