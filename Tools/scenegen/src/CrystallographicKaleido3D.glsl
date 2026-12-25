//@doc
 * @brief CRYSTALLOGRAPHIC KALEIDO 3D: a room of mirrors -- six of them, floor, ceiling and four walls -- and in it one
 * jewel on thin rods.  The mirrors repeat it without end in all three directions: a crystal through whose channels
 * the eye glides.  The jewel's body is itself mirrored forty-eight ways, as a cube is, and shows the photo sharp in every
 * facet of that symmetry.
 *
 * Audio Reactivity (structure, not only light):
 *   audioSectionId/Age -> every new section gives the jewel another body, over six seconds: ball, cushion, octahedron
 *   audioAdvance       -> the flight (integrated)
 *   audioSpectrumSlow  -> the light of the jewels: each distance listens to a band of its own
 *
 * Knobs: cellP (the jewels' size), paneP (how much of the photo is on them), rodP (thin or thick rods), hueP.
//@params cellP paneP rodP
//@audio audioSectionId audioSectionPrev audioSectionAge audioSpectrumSlow[32]
//@body
/**  How far a place is from a body, for one of the three.
 *
 * @param q     The place, folded into the positive corner. (in)
 * @param s     The body's size. (in)
 * @param kind  0 ball, 1 cushion, 2 octahedron. (in)
 *
 * @return
 *   The distance.
 **/
float bodyAt(vec3 q, float s, float kind)
{
    if (kind < 0.5) return length(q) - s;
    if (kind < 1.5) return length(max(q - 0.52 * s, 0.0)) - 0.34 * s;
    return ((q.x + q.y + q.z) * 0.57735 - 0.80 * s) * 0.95;
}

/**  The room and its jewel.
 *
 * @param x    The place. (in)
 * @param s    The jewel's size. (in)
 * @param w    The rods' half width. (in)
 * @param rod  Returns the distance to the rods alone. (out)
 *
 * @return
 *   The distance to the nearest of both.
 **/
float room(vec3 x, float s, float w, out float rod)
{
    vec3 q = abs(mod(x + 1.0, 2.0) - 1.0);
    float body = mix(bodyAt(q, s, rhySecPrev(3.0)), bodyAt(q, s, rhySecCur(3.0)), rhySecBlend());
    rod = min(length(q.xy), min(length(q.yz), length(q.zx))) - w;
    return min(body, rod);
}

void main()
{
    vec2 p = rot2(0.015 * sceneTime) * screenP();
    float s = mix(0.42, 0.62, cellP), w = mix(0.018, 0.050, rodP), go = 0.16 * sceneTime + 0.9 * audioAdvance;
    vec3 o = vec3(1.0 + 0.16 * sin(0.11 * sceneTime), 1.0 + 0.16 * cos(0.083 * sceneTime), go), d = normalize(vec3(p, 0.85));
    d.xz = rot2(0.35 * sin(0.043 * sceneTime)) * d.xz;
    d.yz = rot2(0.30 * sin(0.034 * sceneTime + 1.0)) * d.yz;
    float t = 0.05, rod = 1.0, e = 1.0;
    for (int i = 0; i < 64; ++i) {
        e = room(o + t * d, s, w, rod);
        if (e < 0.0012 * t || t > 18.0) break;
        t += 0.92 * e;
    }
    vec3 mean = mirrorMean(), dim = mirrorShine(mirrorTap(vec2(0.5), 7.0), mean), col = vec3(0.0), x = o + t * d;
    float haze = exp(-0.20 * t), turn = 0.02 * sceneTime + 0.15 * audioPhase;
    if (t < 18.0) {
        vec2 h = vec2(0.002, -0.002);
        float no;
        vec3 n = normalize(h.xyy * room(x + h.xyy, s, w, no) + h.yyx * room(x + h.yyx, s, w, no) + h.yxy * room(x + h.yxy, s, w, no) + h.xxx * room(x + h.xxx, s, w, no));
        float seen = max(-dot(n, d), 0.0), gleam = pow(seen, 40.0), band = audioSpectrumSlow[int(clamp(2.0 * t, 0.0, 30.0))];
        if (rod > 0.004) {
            // the jewel: its place on the body in the cube's own symmetry
            vec3 q = abs(mod(x + 1.0, 2.0) - 1.0);
            q = vec3(max(q.x, max(q.y, q.z)), q.x + q.y + q.z - max(q.x, max(q.y, q.z)) - min(q.x, min(q.y, q.z)), min(q.x, min(q.y, q.z)));
            vec4 r = vec4(q.yz / q.x, t / (0.85 * s * max(seen, 0.25)), 0.0);
            vec2 wander = vec2(0.0161, 0.0137) * sceneTime + 6.28 * vec2(paneP, cellP);
            vec4 u = mirrorChamber(r, vec3(0.5, 0.4, 0.66), mirrorPiece(0.22, mix(0.3, 1.0, paneP)), turn, wander);
            col = mirrorShine(mirrorPhoto(u, mean), mean) * (0.30 + 0.85 * seen) * (0.75 + 0.7 * band) + (0.10 + 0.5 * band) * gleam;
        } else col = dim / max(max(dim.r, max(dim.g, dim.b)), 0.05) * (0.10 + 0.45 * seen + 0.6 * gleam);
    }
    col = col * haze + dim * dim * 0.35 * (1.0 - haze);
    finish(col * 1.15);
}
