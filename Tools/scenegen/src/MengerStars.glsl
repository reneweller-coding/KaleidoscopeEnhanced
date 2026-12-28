//@doc
 * @brief MENGER STARS: a slanted cut through a Menger sponge that goes on without an end in all three directions.  The
 * cutting plane stands square to the space diagonal and sinks along it, and where it meets the sponge's shafts there are
 * six-pointed stars: they open as a triangle, become a star with smaller stars at its points, close again and hand on to
 * the next ones.  Nothing is drawn as a star; it is only the place in the lattice that decides, a third at a time.  The
 * cut face shows the sponge's own cubes, each with a piece of the photo's world; through the stars the eye falls down the
 * shafts to the walls below.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance   -> the plane sinks (integrated)
 *   audioSwell     -> how wide the shafts are bored
 *   audioBassSlow  -> how far down the light reaches into the shafts
 *
 * Knobs: sizeP (the cubes' size), tiltP (a little out of the diagonal: the stars grow lopsided), pairP (how far the colours
 * lie apart), hueP.
//@params sizeP tiltP pairP
//@audio audioSwell audioBassSlow
//@body
/**  The endless sponge.
 *
 * @param x     The place; the largest shafts stand one apart. (in)
 * @param bore  Half the shafts' breadth, in their own cells. (in)
 *
 * @return
 *   x the distance to the sponge (below zero in the solid), y which size of shaft is the nearest, 0 or 1.
 **/
vec2 sponge(vec3 x, float bore)
{
    float d = -1e3, kind = 0.0, s = 1.0;
    for (int i = 0; i < 2; ++i) {
        vec3  r = abs(fract(x * s) - 0.5);
        float shaft = min(max(r.x, r.y), min(max(r.y, r.z), max(r.z, r.x)));
        float in1 = (bore - shaft) / s;
        if (in1 > d) { d = in1; kind = float(i); }
        s *= 3.0;
    }
    return vec2(d, kind);
}

void main()
{
    float many = 1.25 - 0.4 * clamp(sizeP, 0.0, 1.0);          // large cubes over the screen's height
    float lean = 0.018 * sceneTime + 0.03 * audioPhase;
    vec2  p = rot2(-lean) * screenP() * many;
    float t = 0.4 * clamp(tiltP, 0.0, 1.0);
    vec3  n = normalize(vec3(1.0, 1.0 + 0.35 * t, 1.0 - 0.3 * t));
    vec3  e1 = normalize(cross(n, vec3(0.0, 0.0, 1.0))), e2 = cross(n, e1);
    float sink = 0.036 * sceneTime + 0.08 * audioAdvance;
    vec3  x = p.x * e1 + p.y * e2 - n * sink + 0.021 * sceneTime * e1 + vec3(0.31, 0.77, 0.13);
    float px = many / resolution.y;
    float bore = 0.145 + 0.035 * clamp(audioSwell, 0.0, 1.0);
    vec2  s = sponge(x, bore);
    float fh = famHue(), apart = 0.25 + 0.25 * clamp(pairP, 0.0, 1.0);
    vec3  lamp = normalize(-0.5 * e1 + 0.7 * e2 + 0.75 * n);
    // the cut face: the sponge's cubes, a third of the large ones
    vec3  cube = floor(x * 3.0), mid = (cube + 0.5) / 3.0, off = x - mid;
    float who = hash21(cube.xy + 17.0 * cube.z + 5.0);
    float three = mod(cube.x + cube.y + cube.z, 3.0);
    vec2  loc = vec2(dot(off, e1), dot(off, e2));
    float uvScale = 0.42;
    vec3  photo = richOf(vec2(fract(who * 17.3), fract(who * 91.7)) + loc * uvScale, clamp(log2(1024.0 * uvScale * px) + 0.3, 0.4, 5.0));
    float l = luma(photo);
    vec3  tint = three < 0.5 ? famLight(fh, 0.5, 0.45) * 0.92 : three < 1.5 ? famCol(fh, 0.2) : famCol(fract(fh + apart), 0.6) * 0.75;
    vec3  face = mix(photo, tint * (0.22 + 1.3 * l), 0.62);
    vec3  near3 = 0.5 - abs(fract(x * 3.0) - 0.5);            // the joints between the cubes, as they are cut
    vec3  flatness = sqrt(max(1.0 - n * n, 0.05));
    vec3  j3 = near3 / (3.0 * flatness);
    float joint = min(j3.x, min(j3.y, j3.z));
    face *= 0.4 + 0.6 * smoothstep(0.0, 0.012 + 1.5 * px, joint);
    float rim = 1.0 - smoothstep(0.0, 0.03, -s.x);            // the edge of a shaft is broken and catches the light
    const float E = 0.004;
    vec2  slope = vec2(sponge(x + E * e1, bore).x - sponge(x - E * e1, bore).x, sponge(x + E * e2, bore).x - sponge(x - E * e2, bore).x) / (2.0 * E);
    face *= 1.0 + 0.8 * rim * dot(slope, vec2(-0.6, 0.8));
    vec3  col = face;
    float open = smoothstep(-px, px, s.x);
    if (open > 0.0) {                                         // down the shafts
        float go = 0.003;
        vec2  h = s;
        for (int i = 0; i < 26; ++i) {
            h = sponge(x - n * go, bore);
            if (h.x < 0.0015 || go > 1.8) break;
            go += h.x;
        }
        vec3  y = x - n * go;
        const float D = 0.002;
        vec3  g = vec3(sponge(y + vec3(D, 0.0, 0.0), bore).x - h.x, sponge(y + vec3(0.0, D, 0.0), bore).x - h.x, sponge(y + vec3(0.0, 0.0, D), bore).x - h.x);
        vec3  m = g / max(length(g), 1e-6);
        vec3  am = abs(m);
        vec2  on = am.x > am.y && am.x > am.z ? y.yz : am.y > am.z ? y.zx : y.xy;
        vec3  wall = richOf(0.42 * on + 0.27 * h.y, clamp(log2(1024.0 * 0.42 * px) + 0.8, 0.8, 5.0));
        float lw = luma(wall);
        vec3  wt = h.y < 0.5 ? famCol(fract(fh + apart), 0.3) : h.y < 1.5 ? famCol(fract(fh + 0.5 * apart), 0.6) : famCol(fh, 0.8);
        wall = mix(wall, wt * (0.3 + 1.3 * lw), 0.6);
        float reach = 0.35 + 0.5 * clamp(audioBassSlow, 0.0, 1.0);
        wall *= (0.25 + 0.95 * max(dot(m, lamp), 0.0)) * exp(-go / reach) * (0.35 + 0.65 * smoothstep(0.0, 0.05, go));
        col = mix(col, wall, open);
    }
    finish(col);
}
