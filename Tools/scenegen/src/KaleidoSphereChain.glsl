//@doc
 * @brief KALEIDO SPHERE CHAIN: a string of glass balls winds round the eye's way and off into the dark, and every ball is a kaleidoscope of its own:
 * three mirrors that meet in its middle, the group of the tetrahedron, of the cube or of the icosahedron in turn, cover it with stars of
 * the photo.  The balls turn as they pass, each about its own axis, and a lamp by the eye shines on them.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance      -> the eye glides along the string (integrated)
 *   audioPhase        -> the balls turn (integrated)
 *   audioSpectrumSlow -> the balls' light: each listens to a band of its own
 *   audioSwell        -> the gleam
 *
 * Knobs: sizeP (the balls' size), windP (how far the string winds), pieceP (how much of the photo is on a ball), hueP.
//@params sizeP windP pieceP
//@audio audioSwell audioSpectrumSlow[32]
//@body
/** The way from ball to ball. */
const float Step = 0.85;

/**  Where the string runs.
 *
 * @param z  The way along it. (in)
 *
 * @return
 *   Its place beside the straight line.
 **/
vec2 stringAt(float z)
{
    float a = mix(0.95, 1.30, windP) * z;
    return (1.22 + 0.16 * sin(0.7 * z)) * vec2(cos(a), sin(a));
}

void main()
{
    vec2 p = screenP();
    float size = mix(0.46, 0.62, sizeP), go = 0.13 * sceneTime + 0.8 * audioAdvance;
    vec3 o = vec3(0.12 * sin(0.17 * sceneTime), 0.12 * cos(0.13 * sceneTime), go), d = normalize(vec3(p, 0.92));
    vec3 mean = mirrorMean(), warm = mirrorShine(mirrorTap(vec2(0.5), 7.0), mean), col;
    // behind the string: the photo behind six mirrors, deep in the shade
    vec4 back = mirrorChamber(mirrorTriangle(vec4(rot2(0.011 * sceneTime) * p, 1.0, 0.0), 2, 0.62), mirrorAxis(2, 0.62), 0.36, 0.02 * sceneTime, 0.013 * sceneTime + vec2(1.0, 4.0));
    col = mirrorShade(mirrorShine(mirrorPhoto(back, mean), mean), mean, 0.17);
    float shade = 0.0, first = floor(go / Step) - 1.0, k = mirrorPiece(0.30, mix(0.35, 1.0, pieceP));
    for (int i = 0; i < 20; ++i) {
        float j = first + float(i), h = hash21(vec2(j, 3.7));
        vec3 c = vec3(stringAt(j * Step), j * Step), m = o - c;
        float b = dot(m, d), q = b * b - dot(m, m) + size * size, near = -b;
        if (near <= 0.0) continue;
        float miss = sqrt(max(dot(m, m) - b * b, 0.0)) - size, px = near / resolution.y, on = smoothstep(px, -px, miss);
        if (on <= 0.0) { shade = max(shade, exp(-max(miss, 0.0) / 0.10) * exp(-0.10 * near)); continue; }
        float t = -b - sqrt(max(q, 0.0)), fresh = smoothstep(0.15, 0.80, near);         // a ball by the eye has gone before it fills the frame
        if (t < 0.02) continue;
        vec3 n = normalize(o + t * d - c), e = n;
        float turn = (0.10 + 0.05 * h) * sceneTime + 0.35 * audioPhase + 6.28 * h, group = 3.0 + mod(j, 3.0), refl;
        e.xz = rot2(turn) * e.xz;
        e.xy = rot2(0.6 + 0.37 * turn) * e.xy;
        vec3 s = mirrorSolid(e, group, refl), c2 = mirrorCorner(group, 0), c3 = mirrorCorner(group, 1), cp = mirrorCorner(group, 2);
        vec3 mid = normalize(c2 + c3 + cp), u = normalize(cross(mid, vec3(0.1, 0.2, 1.0))), v = cross(mid, u);
        vec2 at = vec2(dot(s, u), dot(s, v)) / dot(s, mid);
        vec3 far = cp / dot(cp, mid) - mid, far3 = c3 / dot(c3, mid) - mid;
        float to = max(-dot(n, d), 0.0), band = audioSpectrumSlow[int(floor(24.0 * fract(h * 5.3)))];
        vec4 r = vec4(at, t / (size * max(to, 0.25)), 0.0);
        vec4 w = mirrorChamber(r, vec3(0.0, 0.0, sqrt(max(dot(far, far), dot(far3, far3)))), k, 6.28 * h, vec2(0.0163, 0.0131) * sceneTime + 40.0 * vec2(h, fract(7.0 * h)));
        vec3 g = mirrorShine(mirrorPhoto(w, mean), mean) * (0.22 + 0.95 * pow(to, 0.8)) * (0.85 + 0.5 * band);
        float gleam = pow(max(dot(reflect(d, n), normalize(vec3(-0.35, 0.55, -0.75))), 0.0), 40.0), rim = pow(1.0 - to, 4.0);
        g += (0.25 + 0.6 * audioSwell) * gleam + 0.30 * rim * warm;
        col = mix(col, g * exp(-0.075 * t) * (1.0 - 0.35 * shade), on * fresh);
        if (on * fresh > 0.98) break;
    }
    finish(col * 1.1);
}
