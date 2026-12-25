//@doc
 * @brief KALEIDO PETAL BLOOM: a flower that never stops opening.  Whorls of petals grow out of the heart,
 * each turned by half a petal against the one before, spread, pass over the ones beneath with a soft shadow
 * and leave the frame, while new ones are born in the middle.  Two mirrors make every whorl whole: they
 * stand along the petals' midribs and between them, so each petal is its own mirror image and all petals of
 * a whorl are alike.  Each whorl is cut from a part of the photo of its own, and grows with it: what is a
 * grain in the heart becomes a landscape at the rim.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance -> the flower grows (integrated)
 *   audioSwell   -> the petals open wider, and the heart glows
 *   audioPhase   -> the photo turns in the petals (integrated)
 *   voiceP       -> the voices' roles behind the mirrors (mirrorVoices()), so that every star shows them:
 *                   kick, snare, hi-hat, melody, stereo, build-up and bar phase each light a part of the
 *                   chamber; 0 = none
 *
 * Knobs: petalsP (five to nine petals in a whorl), shapeP (from slender to broad), stepP (how fast the
 * whorls follow each other), pieceP (how much of the photo a petal shows), depthP (how dark the petals'
 * feet lie in the shade), hueP.  Distinct from LotusLayerUnfold, whose five layers open and close with the
 * phrase in shades of one colour.
//@params petalsP shapeP stepP pieceP depthP
//@audio audioSwell
//@body
/** The most whorls a place can lie under. */
const int Whorls = 24;
/** The size a whorl is born with. */
const float Bud = 0.018;

/**  A petal: between two arcs from its foot in the origin to its tip at (1, 0).
 *
 * @param z  The place. (in)
 * @param w  Half its width. (in)
 *
 * @return
 *   The distance to its edge, negative inside.
 **/
float mirrorPetal(vec2 z, float w)
{
    float R = (0.25 + w * w) / (2.0 * w);
    return length(vec2(z.x - 0.5, abs(z.y) + R - w)) - R;
}

void main()
{
    vec2 p = screenP(), t = rot2(0.012 * sceneTime) * p;
    float n = 5.0 + floor(4.99 * petalsP), a = 3.14159265 / n, swell = clamp(audioSwell, 0.0, 1.0);
    float th = abs(mod(atan(t.y, t.x) + a, 2.0 * a) - a), l = length(p), px = 0.75 / resolution.y;
    float grow = 0.06 * sceneTime + 0.8 * sceneAdvance, now = floor(grow), part = grow - now;
    float q = mix(1.44, 1.27, stepP), w = mix(1.15, 1.75, shapeP) / n * (0.92 + 0.16 * swell);
    vec3 mean = mirrorMean(), col = vec3(0.0);
    float left = 1.0, shade = 1.0, piece = clamp(mix(0.27, 0.46, pieceP) * mirrorGrain(), 0.22, 0.46);
    // from the youngest whorl, which lies on top, to the oldest
    for (int i = 0; i < Whorls; ++i) {
        float s = Bud * pow(q, float(i) + part);
        if (1.08 * s < l) continue;
        int id = int(now) - i;
        float u = (id & 1) == 0 ? th : a - th;
        vec2 z = l * vec2(cos(u), sin(u)) / s;
        float e = s * mirrorPetal(z, w), on = (1.0 - smoothstep(-px, px, e)) * smoothstep(1.0, 2.2, s / Bud);
        if (on > 0.0) {
            float h = hash21(vec2(float(id & 1023), 7.3)), g = hash21(vec2(float(id & 1023), 3.1));
            vec2 wander = vec2(9.0 * h, 5.0 * g) + 0.018 * sceneTime;
            float k = min(piece * pow(s / 0.5, 0.4), 0.485);                              // a petal shows more of the photo as it opens
            vec4 r = mirrorChamber(vec4(z, 1.0 / s, 0.0), vec3(0.5, 0.0, 0.52), k, 6.2831853 * g + 0.02 * sceneTime + 0.12 * audioPhase, wander);
            vec3 c = mirrorShine(mirrorPhoto(r, mean), mean);
            c = mirrorShade(c, mean, 1.0 - mix(0.45, 0.80, depthP) * (1.0 - smoothstep(0.05, 0.85, z.x)));
            c *= 1.0 + 0.45 * exp(e / (0.018 * s + 0.003));                               // the edge catches the light
            col += left * on * shade * c;
            left *= 1.0 - on;
            if (left < 0.01) break;
        }
        shade *= 1.0 - 0.72 * smoothstep(0.12 * s, -0.02 * s, e) * smoothstep(1.0, 2.2, s / Bud);
    }
    col += left * mirrorShade(mirrorShine(mean, mean), mean, 0.12);
    float heart = exp(-l * l / 0.0011);
    col += mirrorShine(mean, mean) * heart * (0.7 + 1.1 * swell);
    // the voices in the rosette's sector, up to the frame's corner
    vec3 axis = 0.5 * length(vec2(resolution.x / resolution.y, 1.0)) * vec3(0.5, 0.2, 0.56);
    finish(mirrorVoices(col, vec4(l * vec2(cos(th), sin(th)), 1.0, 0.0), axis, axis.z));
}
