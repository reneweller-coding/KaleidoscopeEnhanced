//@doc
 * @brief KALEIDO DEEP SKY: a piece of the night sky between three mirrors.  Behind them drift clouds of gas in
 * the photo's colours, one behind the other, darker lanes of dust before them, and stars at four depths,
 * round, scattered and of every size.  Where the mirrors meet stands one bright star, and round every such
 * star the clouds close to a rosette that no telescope has seen: arms, shells and dark petals that open and
 * drift apart again as the piece of sky turns behind the glass.  The near clouds pass before the far ones.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance      -> the clouds drift (integrated)
 *   audioPhase        -> the piece of sky turns (integrated)
 *   audioSpectrumSlow -> every depth of clouds and stars glows with a band of the spectrum of its own
 *   audioSwell        -> the light of the star in the middle of each rosette, and of the gas round it
 *   voiceP            -> the voices' roles behind the mirrors (mirrorVoices()): kick, snare, hi-hat, melody,
 *                        stereo, build-up and bar phase each light a part of the chamber; 0 = none
 *
 * Knobs: tubeP (which triangle), cellP (how large a rosette is), gasP (how dense the clouds are), dustP (how
 * much dust lies before them), starsP (how many stars), hueP.  Distinct from the nebula scenes (a sky as it
 * is) and KaleidoStarGlass (stars cut out of glass).
//@params tubeP cellP gasP dustP starsP
//@audio audioSwell audioSpectrumSlow[32]
//@body
/**  Noise in several sizes, each turned against the one before.
 *
 * @param p  The place. (in)
 * @param n  How many sizes. (in)
 *
 * @return
 *   0..1, 0.5 in the mean.
 **/
float cloud(vec2 p, int n)
{
    float v = 0.0, a = 0.5, all = 0.0;
    mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
    for (int i = 0; i < n; ++i) {
        v += a * valueNoise2(p);
        all += a;
        p = m * p + 17.3;
        a *= 0.52;
    }
    return v / all;
}

/**  A depth of stars: round, one to a cell at most, anywhere in it.
 *
 * @param p  The place in cells. (in)
 * @param k  The share of cells with a star. (in)
 * @param w  How many cells a pixel covers. (in)
 *
 * @return
 *   x the light, a core and a soft shine round it, y a number of the star's own.
 **/
vec2 starField(vec2 p, float k, float w)
{
    vec2 c = floor(p), f = fract(p) - 0.5, h = hash22(c);
    float on = step(h.x, k), mag = pow(hash21(c + 41.7), 5.0);
    vec2 at = 0.62 * (hash22(c + 9.1) - 0.5);
    float d = length(f - at), own = mix(0.024, 0.070, mag), r = own + 0.45 * w;     // never smaller than a pixel, but then fainter
    float core = exp(-d * d / (r * r)) * own * own / (r * r), glow = mag * exp(-d / 0.055) * smoothstep(0.5, 0.3, max(abs(f.x), abs(f.y)));
    return vec2(on * (core * mix(0.9, 2.4, mag) + 0.35 * glow), h.y);
}

void main()
{
    vec2 p = screenP();
    int tube = int(min(floor(3.0 * tubeP), 2.0));
    float d = mix(0.46, 0.72, cellP) * (tube == 1 ? 0.85 : 1.0), px = 1.0 / resolution.y;
    vec4 r = mirrorTriangle(mirrorMove(mirrorRay(p), 1.0, 0.006 * sceneTime, 0.30 * d * vec2(sin(0.019 * sceneTime), cos(0.0137 * sceneTime))), tube, d);
    vec3 axis = mirrorAxis(tube, d), mean = mirrorMean(), col = vec3(0.0);
    float swell = clamp(audioSwell, 0.0, 1.0), heart = length(r.xy);
    float drift = 0.020 * sceneTime + 0.35 * sceneAdvance;
    float near = exp(-heart / (0.38 * d));                          // how close the bright star is
    // from the back to the front: gas that shines, dust that takes light, stars between them
    for (int i = 0; i < 3; ++i) {
        float f = float(i), s = 1.0 + 0.70 * f, turn = (0.010 + 0.004 * f) * sceneTime + (0.05 + 0.03 * f) * audioPhase + 1.7 * f;
        vec2 q = rot2(turn) * (r.xy - axis.xy) / d * s + vec2(3.7 * f, 9.1) + 6.0 * vec2(cellP, gasP) + (0.5 + 0.25 * f) * drift * vec2(0.8, 0.6);
        float band = audioSpectrumSlow[2 + 9 * i];
        vec2 stars = starField(q * 9.0 + 31.0 * f, mix(0.35, 0.80, starsP), 9.0 * s * px / d * r.z);
        vec3 warm = mirrorShine(mirrorTap(fract(vec2(stars.y, 0.37 + 0.2 * f)), 5.0), mean);
        col += mix(vec3(1.0), warm / max(max(warm.r, max(warm.g, warm.b)), 0.05), 0.45) * stars.x * (0.45 + 0.9 * band) * (0.45 + 0.2 * f);
        vec2 bend = vec2(cloud(1.3 * q + 4.1, 3), cloud(1.3 * q + 27.9, 3)) - 0.5;
        float g = cloud(1.9 * q + 2.6 * bend, 5), ridge = 1.0 - abs(2.0 * cloud(2.6 * q - 2.2 * bend.yx + 11.0, 3) - 1.0);
        float gas = 0.75 * smoothstep(mix(0.62, 0.46, gasP), 0.90, g + 0.12 * near) * (0.16 + 1.05 * pow(ridge, 5.0));
        vec3 tint = mirrorShine(imgLod(0.5 + 0.40 * sin(0.9 * q.yx + 1.6 * bend + 2.1 * f), 4.2), mean);
        float l = luma(tint);
        tint *= mix(1.0, 0.45 / max(l, 0.08), 0.65);
        tint *= tint / max(luma(tint), 0.10);
        vec3 light = tint * gas * (0.65 + 0.8 * band) * (1.0 + (0.9 + 0.7 * swell) * near);
        light /= 1.0 + 0.55 * luma(light);
        float dust = smoothstep(0.52, 0.80, cloud(2.2 * q + 3.4 * bend + 51.0, 3)) * dustP * (1.0 - 0.6 * near);
        col = col * exp(-vec3(1.5, 2.0, 2.6) * dust * 0.8 - 0.45 * gas) + light;
    }
    // what the bright star threw off: two shells of gas round it, and the mirrors make a rose of them
    for (int i = 0; i < 2; ++i) {
        float f = float(i), age = (i == 0 ? 0.34 : 0.62) * d * (1.0 + 0.05 * sin(0.041 * sceneTime + 2.0 * f));
        vec2 q = rot2(0.012 * (1.0 - 2.0 * f) * sceneTime) * (r.xy - axis.xy) / d;
        float lump = cloud(3.1 * q + 7.0 * f + 0.4 * drift, 4), wisp = 1.0 - abs(2.0 * cloud(6.5 * q + 3.0 * lump + 19.0 * f, 3) - 1.0);
        float away = (heart - age * (0.62 + 0.76 * lump)) / d;
        float shell = exp(-away * away / (away > 0.0 ? 0.0011 : 0.0060)) * (0.30 + 1.3 * pow(wisp, 4.0));
        vec3 tint = mirrorShine(mirrorTap(0.5 + 0.38 * vec2(sin(1.9 + 2.6 * f + 0.02 * sceneTime), cos(0.7 + 3.1 * f)), 5.0), mean);
        tint = mix(vec3(luma(tint)), tint, 1.5) / max(luma(tint), 0.10);
        col += max(tint, 0.0) * shell * (i == 0 ? 0.42 : 0.22) * (0.7 + 0.7 * audioSpectrumSlow[4 + 10 * i]);
    }
    // the star where the mirrors meet, and smaller ones at the other two corners
    vec3 own = mirrorShine(mean, mean);
    own = mix(vec3(1.0), own / max(max(own.r, max(own.g, own.b)), 0.05), 0.35);
    float core = 0.0085 + 0.002 * swell;
    float star = 2.2 * exp(-heart * heart / (core * core)) + 0.50 * exp(-heart / 0.016) + 0.10 * exp(-heart / 0.07);
    vec2 other = tube == 0 ? d * vec2(1.0, 0.5773503) : tube == 1 ? vec2(d) : vec2(d, 0.5773503 * d);
    float far = min(length(r.xy - other), length(r.xy - vec2(other.x, tube == 0 ? -other.y : 0.0)));
    star += 0.55 * (2.0 * exp(-far * far / (0.4 * core * core)) + 0.45 * exp(-far / 0.009) + 0.05 * exp(-far / 0.045));
    col += own * star * (0.9 + 0.5 * swell);
    col *= pow(0.955, r.w);
    finish(mirrorVoices(col, r, axis, axis.z));
}
