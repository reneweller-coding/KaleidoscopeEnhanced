//@doc
 * @brief CLIFFORD TORUS STEREOGRAPHIC KALEIDO: the one ring that is flat.  On the sphere of four-dimensional space lies a torus
 * without any curvature of its own, so a square field of mirrors fits it without strain: stars of eight and of four run round it both ways and
 * close.  It turns in four dimensions and is seen in ours by the stereographic projection, which keeps every angle: the
 * ring swells on one side and grows thin on the other, wanders through itself, and every star on it stays a star.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance      -> the pattern runs round the ring both ways, a turn in four dimensions (integrated)
 *   audioPhase        -> the photo turns behind the mirrors (integrated)
 *   audioSpectrumSlow -> the stars' light: bands round the ring
 *   audioSwell        -> the gleam
 *
 * Knobs: cellP (how many stars), pieceP (how much of the photo is in one), poseP (how the ring lies), hueP.  Distinct from
 * KaleidoTorusFlight (inside a round tube of our own space).
//@params cellP pieceP poseP
//@audio audioSwell audioSpectrumSlow[32]
//@body
/**  From our space onto the sphere of four-dimensional space, turned there.
 *
 * @param x  The place. (in)
 * @param a  The turn that carries the ring out of its even shape. (in)
 *
 * @return
 *   The place on the sphere, of length 1.
 **/
vec4 onSphere(vec3 x, float a)
{
    float l = dot(x, x);
    vec4 s = vec4(2.0 * x, l - 1.0) / (l + 1.0);
    s.xw = rot2(a) * s.xw;
    return s;
}

/**  How far a place is from the ring.
 *
 * @param x  The place. (in)
 * @param a  The turn in four dimensions. (in)
 *
 * @return
 *   The distance, a little too small far away.
 **/
float ringAt(vec3 x, float a)
{
    vec4 s = onSphere(x, a);
    return 0.5 * (1.0 + dot(x, x)) * (atan(length(s.zw), length(s.xy)) - 0.78539816);
}

void main()
{
    vec2 p = screenP();
    float bend = 0.26 * sin(0.071 * sceneTime + 6.28 * poseP), look = 0.10 * sceneTime + 6.28 * poseP, nod = 0.58 + 0.34 * sin(0.053 * sceneTime);
    mat3 m = mat3(cos(look), sin(look), 0.0, -sin(look) * cos(nod), cos(look) * cos(nod), sin(nod), sin(look) * sin(nod), -cos(look) * sin(nod), cos(nod));
    vec3 o = m * vec3(0.0, 0.0, 5.3), d = m * normalize(vec3(p, -1.12));
    float t = 1.2, e = 1.0, hit = 0.0, near = 1e3;
    for (int i = 0; i < 72; ++i) {
        e = abs(ringAt(o + t * d, bend));
        near = min(near, e / t);
        if (e < 0.0008 * t) { hit = 1.0; break; }
        t += 0.62 * min(e, 1.2);
        if (t > 11.0) break;
    }
    vec3 mean = mirrorMean(), warm = mirrorShine(mirrorTap(vec2(0.5), 7.0), mean);
    vec2 wander = vec2(0.0171, 0.0139) * sceneTime + 6.28 * vec2(poseP, pieceP);
    float turn = 0.02 * sceneTime + 0.15 * audioPhase;
    // behind the ring: the same photo behind six mirrors, deep in the shade
    vec4 r = mirrorTriangle(vec4(rot2(0.01 * sceneTime) * p, 1.0, 0.0), 0, 0.62);
    vec3 col = mirrorShade(mirrorShine(mirrorPhoto(mirrorChamber(r, mirrorAxis(0, 0.62), 0.36, -turn, wander + 2.0), mean), mean), mean, 0.13) * (1.0 - 0.6 * exp(-near / 0.05));
    if (hit > 0.5) {
        vec3 x = o + t * d;
        vec2 h = vec2(0.002, -0.002);
        vec3 n = normalize(h.xyy * ringAt(x + h.xyy, bend) + h.yyx * ringAt(x + h.yyx, bend) + h.yxy * ringAt(x + h.yxy, bend) + h.xxx * ringAt(x + h.xxx, bend));
        n *= dot(n, d) > 0.0 ? -1.0 : 1.0;
        vec4 s = onSphere(x, bend);
        float g = 3.14159265 / (3.0 + floor(min(cellP, 0.999) * 3.0)), to = max(-dot(n, d), 0.05);
        vec2 at = vec2(atan(s.y, s.x), atan(s.w, s.z)) + vec2(0.050, -0.037) * sceneTime + vec2(0.30, 0.18) * audioAdvance;
        r = mirrorTriangle(vec4(at, t / 1.12 * 2.8284271 / (1.0 + dot(x, x)) / sqrt(to), 0.0), 1, g);
        vec3 axis = mirrorAxis(1, g);
        vec3 c = mirrorShine(mirrorPhoto(mirrorChamber(r, axis, mirrorPiece(0.24, mix(0.3, 1.0, pieceP)), turn, wander), mean), mean);
        vec3 lamp = m * normalize(vec3(-0.45, 0.65, 0.62));
        float lit = max(dot(n, lamp), 0.0), gleam = pow(max(dot(reflect(d, n), lamp), 0.0), 36.0), band = audioSpectrumSlow[int(clamp(12.0 + 11.0 * sin(atan(s.y, s.x)), 0.0, 30.0))];
        float seam = min(r.y, min(g - r.x, 0.70710678 * (r.x - r.y)));
        c *= (0.26 + 0.55 * lit + 0.35 * to) * (0.80 + 0.6 * band);
        c *= 1.0 - 0.6 * mirrorLine(r, seam, 0.0011);
        c += (0.20 + 0.6 * audioSwell) * gleam + 0.25 * pow(1.0 - to, 4.0) * warm;
        col = c;
    }
    finish(col * 1.12);
}
