//@doc
 * @brief KALEIDO POOL LIGHT: a basin of clear water between mirrors.  The photo is the basin's floor, and over
 * it runs the net of light that the sun throws through moving water: threads that bend, meet in bright knots,
 * let go of each other and close again.  The ripples are one set of waves behind the mirrors, so the net
 * closes at every axis to stars, rings and lace, never the same twice.  The water carries the photo a little
 * to and fro and takes the light's colour with the depth.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance      -> the waves run (integrated)
 *   audioPhase        -> the floor turns behind the mirrors (integrated)
 *   audioSpectrumSlow -> long waves follow the bass, short ones the highs: the net gets coarser or finer
 *   audioSwell        -> how bright the sun stands over the water
 *   voiceP            -> the voices' roles behind the mirrors (mirrorVoices()): kick, snare, hi-hat, melody,
 *                        stereo, build-up and bar phase each light a part of the chamber; 0 = none
 *
 * Knobs: tubeP (which mirrors), cellP (how large the pattern is), pieceP (how much of the photo is the floor),
 * depthP (how deep the basin is: a loose or a tight net), rippleP (long or short waves), hueP.  Distinct from
 * the water scenes (a surface as it is) and KaleidoStarGlass (stars cut by straight lines).
//@params tubeP cellP pieceP depthP rippleP
//@audio audioSwell audioSpectrumSlow[32]
//@body
/** How many waves run over the water. */
const int Waves = 11;
/** A wave: the direction times the wave number, the phase, the height. */
vec4 gWave[Waves];

/**  The water at a place: how it slopes and how it curves.
 *
 * @param p  The place. (in)
 * @param c  Returns the curvature: xx, yy, xy. (out)
 *
 * @return
 *   The slope.
 **/
vec2 water(vec2 p, out vec3 c)
{
    vec2 g = vec2(0.0);
    c = vec3(0.0);
    for (int i = 0; i < Waves; ++i) {
        vec4 w = gWave[i];
        float a = dot(w.xy, p) + w.z;
        g += w.w * cos(a) * w.xy;
        c -= w.w * sin(a) * vec3(w.x * w.x, w.y * w.y, w.x * w.y);
    }
    return g;
}

void main()
{
    vec2 p = screenP();
    float corner = 0.5 * length(vec2(resolution.x / resolution.y, 1.0)), d = mix(0.44, 0.70, cellP);
    int tube = int(min(floor(5.0 * tubeP), 4.0));
    vec4 r = mirrorMove(mirrorRay(p), 1.0, 0.008 * sceneTime, tube < 3 ? 0.35 * d * vec2(sin(0.029 * sceneTime), cos(0.021 * sceneTime)) : vec2(0.0));
    r = tube < 3 ? mirrorTriangle(r, tube, d) : mirrorWedge(r, tube == 3 ? 5.0 : 7.0);
    vec3 axis = tube < 3 ? mirrorAxis(tube, d) : corner * vec3(0.5, 0.2, 0.56);
    float flow = 0.24 * sceneTime + 1.7 * sceneAdvance, fine = mix(10.0, 17.0, rippleP);
    for (int i = 0; i < Waves; ++i) {
        float f = float(i), k = fine * (0.50 + 0.17 * f), a = 2.399963 * f + 0.9 * sin(0.7 * f + 6.28 * rippleP);
        gWave[i] = vec4(k * cos(a), k * sin(a), 1.7 * f * f + sqrt(k) * flow * 0.55, (0.75 + 0.6 * audioSpectrumSlow[2 + 2 * i]) * pow(k, -1.75) * 1.05);
    }
    // where on the surface the light came in that falls on this place of the floor: four steps back along the refracted rays
    float deep = mix(0.17, 0.32, depthP);
    vec2 q = r.xy - axis.xy, s = q, g;
    vec3 c;
    for (int i = 0; i < 4; ++i) { g = water(s, c); s = mix(s, q + deep * g, 0.72); }
    g = water(s, c);
    // how much the bundle of light has been narrowed on its way down, a little differently for each colour
    vec3 light;
    for (int i = 0; i < 3; ++i) {
        float e = deep * (1.0 + 0.045 * float(i - 1)), area = abs((1.0 - e * c.x) * (1.0 - e * c.y) - e * e * c.z * c.z);
        light[i] = 1.0 / (area + 0.05);
    }
    light = light / (1.0 + 0.08 * light);
    float swell = clamp(audioSwell, 0.0, 1.0);
    vec2 wander = vec2(0.0157, 0.0129) * sceneTime + 6.28 * vec2(rippleP, depthP);
    float k = mirrorPiece(axis.z, mix(0.35, 1.0, pieceP));
    // the eye looks through the same water: the floor swims to and fro
    vec3 bent;
    vec2 lean = water(q, bent);
    vec4 u = mirrorChamber(vec4(r.xy + 0.10 * deep * lean, r.zw), axis, k, 0.017 * sceneTime + 0.14 * audioPhase, wander);
    vec3 mean = mirrorSeen(mirrorMean(), k, wander), floor_ = mirrorShine(mirrorPhoto(u, mean), mean);
    vec3 own = mean / max(luma(mean), 0.05);
    vec3 col = floor_ * (0.30 + 0.60 * light * (0.85 + 0.4 * swell)) * mix(vec3(1.0), own, 0.25 * depthP);
    col += mix(vec3(1.0), own, 0.5) * 0.020 * light * light * (0.4 + 0.6 * luma(floor_));
    col *= pow(0.95, r.w);
    finish(mirrorVoices(col, r, axis, axis.z));
}
