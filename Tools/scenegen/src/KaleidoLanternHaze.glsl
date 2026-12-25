//@doc
 * @brief KALEIDO LANTERN HAZE: a kaleidoscope as a lantern slide.  A dark plate stands between the mirrors,
 * and in it wander round windows and rings that show the photo; behind it burns a lamp, before it hangs
 * smoke, and every window throws its colours as a shaft of light through it, out of the depth towards the
 * eye.  All shafts leave one point, so they stand round it as a crown that opens, sweeps on, crosses itself
 * and never breaks its star.  The smoke drifts through the light and shows it.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance      -> the smoke drifts, the windows wander (integrated)
 *   audioPhase        -> the photo turns behind the plate (integrated)
 *   audioSpectrumSlow -> every window opens and shines with a band of its own, the large ones with the bass
 *   audioKick         -> the lamp
 *   voiceP            -> the voices' roles behind the mirrors (mirrorVoices()): kick, snare, hi-hat, melody,
 *                        stereo, build-up and bar phase each light a part of the chamber; 0 = none
 *
 * Knobs: tubeP (which mirrors), cellP (how large the pattern is), pieceP (how much of the photo is the
 * slide), windowP (small windows or large ones), smokeP (thin or thick smoke), hueP.  Distinct from
 * TextureLightShafts (shafts out of a picture that is not mirrored).
//@params tubeP cellP pieceP windowP smokeP
//@audio audioKick audioSpectrumSlow[32]
//@body
/** How many slices of smoke stand between the slide and the eye. */
const int Slices = 28;
/** How many windows wander between the mirrors. */
const int Windows = 6;
/** A window: its middle, its radius and how wide its ring is (as wide as the radius: a disc). */
vec4 gWindow[Windows];

/**  Between the mirrors: where a place on the screen lies there.  The lamp stands where they meet, so all shafts share the star.
 *
 * @param p     The place. (in)
 * @param z     The scale grown so far. (in)
 * @param tube  Which mirrors: 0..2 the three triangles, 3..5 two mirrors. (in)
 * @param d     The triangle's size. (in)
 *
 * @return
 *   The ray between the mirrors.
 **/
vec4 mirrorsAt(vec2 p, float z, int tube, float d)
{
    vec4 r = vec4(p, z, 0.0);
    return tube < 3 ? mirrorTriangle(r, tube, d) : mirrorWedge(r, tube == 3 ? 5.0 : tube == 4 ? 6.0 : 8.0);
}

/**  How far a place of the slide stands open.
 *
 * @param p  The place between the mirrors. (in)
 * @param w  How soft the windows' borders are. (in)
 * @param e  Returns the distance to the nearest border, below 0 in a window. (out)
 *
 * @return
 *   0 the plate .. 1 a window.
 **/
float slideOpen(vec2 p, float w, out float e)
{
    e = 1e3;
    for (int i = 0; i < Windows; ++i) {
        vec4 g = gWindow[i];
        e = min(e, abs(length(p - g.xy) - g.z + g.w) - g.w);
    }
    return smoothstep(w, -w, e);
}

void main()
{
    vec2 p = rot2(0.009 * sceneTime) * screenP();
    float corner = 0.5 * length(vec2(resolution.x / resolution.y, 1.0)), d = mix(0.42, 0.66, cellP), px = 1.0 / resolution.y;
    int tube = int(min(floor(6.0 * tubeP), 5.0));
    vec3 axis = tube < 3 ? mirrorAxis(tube, d) : corner * vec3(0.5, 0.2, 0.56), mean = mirrorMean();
    vec2 wander = vec2(0.0177, 0.0141) * sceneTime + 6.28 * vec2(pieceP, windowP);
    float k = mirrorPiece(axis.z, mix(0.3, 1.0, pieceP)), turn = 0.018 * sceneTime + 0.15 * audioPhase, drift = 0.05 * sceneTime + 0.5 * sceneAdvance;
    vec3 seen = mirrorSeen(mean, k, wander), col = vec3(0.0);
    float wide = tube == 0 ? 1.12 * d : tube == 1 ? 1.32 * d : tube == 2 ? 1.12 * d : 1.05 * corner;       // how far the chamber reaches
    float half_ = 3.14159265 / (tube == 0 ? 3.0 : tube == 1 ? 4.0 : tube == 2 ? 6.0 : tube == 3 ? 5.0 : tube == 4 ? 6.0 : 8.0);
    for (int i = 0; i < Windows; ++i) {
        // they leave the lamp's point one after the other and go outwards, small and growing, and close at the chamber's end
        float f = float(i), way = fract((f + 0.5) / float(Windows) + 0.009 * sceneTime + 0.10 * sceneAdvance), band = audioSpectrumSlow[1 + 4 * i];
        float far = wide * mix(0.10, 1.0, way * (0.6 + 0.4 * way)), a = half_ * (0.5 + 0.5 * sin(2.4 * f + 0.053 * sceneTime));
        float life = smoothstep(0.0, 0.14, way) * smoothstep(1.0, 0.86, way);
        // (closed for good at either end, a little less than a point: a point still shone through as a spot)
        float size = far * min(mix(0.12, 0.20, windowP), 0.36 * half_) * (0.72 + 0.55 * band) * life - 0.05 * (1.0 - life);
        gWindow[i] = vec4(far * vec2(cos(a), sin(a)), size, i % 3 == 1 ? 0.20 * size : 0.5 * size);
    }
    float e, smoke = mix(0.55, 1.15, smokeP);
    for (int i = 0; i < Slices; ++i) {
        float f = (float(i) + 0.5) / float(Slices), s = mix(1.0, 0.14, f);            // from the slide towards the eye the shafts widen
        vec4 r = mirrorsAt(p * s, s, tube, d);
        float open = slideOpen(r.xy, 0.012 + 0.020 * f, e);
        if (open <= 0.002) continue;
        vec4 u = mirrorChamber(r, axis, k, turn, wander);
        vec3 c = mirrorShine(imgLod(u.xy, 3.0 + 1.0 * f), seen);
        c *= c / max(luma(c), 0.10);
        c = mix(vec3(luma(c)), c, 1.25);
        float haze = 0.45 + 1.1 * valueNoise2(p * (3.4 - 2.0 * f) + vec2(5.0 * f, -drift) + 11.0);
        col += c * open * haze * (1.0 - 0.80 * f);
    }
    col = max(col, 0.0) * 3.2 * smoke / float(Slices) * (0.9 + 0.35 * clamp(audioKick, 0.0, 1.0));
    // the slide itself: the photo in its windows, each with a bright rim, and the plate, which shows it only darkly
    vec4 r = mirrorsAt(p, 1.0, tube, d), u = mirrorChamber(r, axis, k, turn, wander);
    float open = slideOpen(r.xy, px, e);
    vec3 c = mirrorShine(mirrorPhoto(u, seen), seen), own = c / max(max(c.r, max(c.g, c.b)), 0.05);
    col += c * mix(0.10, 0.95, open) + mix(own * own, vec3(1.0), 0.3) * 0.35 * exp(-abs(e) / 0.0025);
    col /= 1.0 + 0.75 * max(luma(col) - 0.40, 0.0);
    finish(mirrorVoices(col, r, axis, axis.z));
}
