//@doc
 * @brief GOLDBERG KALEIDO SHELL: a shell of facets round the eye -- mostly six-sided, a few with five or seven, like a
 * Goldberg polyhedron grown from the sunflower's spiral lattice -- and every facet is a flat pane with a kaleidoscope of its own,
 * five or six mirrors round its middle, held by lead.  The eye turns slowly inside the shell, and a lamp goes round with
 * it.  The facets are the cells round the points of a spherical Fibonacci lattice: the nearest point to a view direction is
 * found directly (Keinert's inverse mapping), the cell's edge lies where the two nearest are equally near.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance      -> the eye turns inside the shell (integrated)
 *   audioPhase        -> the photo turns behind the facets' mirrors (integrated)
 *   audioSpectrumSlow -> the facets' light: each listens to a band of its own
 *   audioSwell        -> the gleam on the lead
 *
 * Knobs: facetP (the number of facets), pieceP (how much of the photo a facet shows), hueP.
//@params facetP pieceP
//@audio audioSwell audioSpectrumSlow[32]
//@body
/**  The fractional part of a product.
 *
 * @param a  One factor. (in)
 * @param b  The other. (in)
 *
 * @return
 *   fract(a b).
 **/
float madfrac(float a, float b)
{
    return a * b - floor(a * b);
}

/**  The nearest point of the spherical Fibonacci lattice of n points and the gap to the second nearest (Keinert).
 *
 * @param p    The unit direction. (in)
 * @param n    The number of points. (in)
 * @param q    Returns the nearest point. (out)
 * @param gap  Returns how much nearer the nearest is than the second (0 on a cell's edge). (out)
 *
 * @return
 *   The nearest point's index.
 **/
float inverseSF(vec3 p, float n, out vec3 q, out float gap)
{
    const float PHI = 1.6180339887, PI = 3.14159265;
    float m = 1.0 - 1.0 / n;
    float phi = min(atan(p.y, p.x), PI), cosTheta = p.z;
    float k = max(2.0, floor(log(n * PI * sqrt(5.0) * (1.0 - cosTheta * cosTheta)) / log(PHI * PHI)));
    float Fk = pow(PHI, k) / sqrt(5.0);
    vec2 F = vec2(floor(Fk + 0.5), floor(Fk * PHI + 0.5));
    vec2 ka = 2.0 * F / n;
    vec2 kb = 2.0 * PI * (fract((F + 1.0) * PHI) - (PHI - 1.0));
    mat2 iB = mat2(ka.y, -ka.x, kb.y, -kb.x) / (ka.y * kb.x - ka.x * kb.y);
    vec2 c = floor(iB * vec2(phi, cosTheta - m));
    float b1 = 8.0, b2 = 8.0, j = 0.0;
    q = vec3(0.0, 0.0, 1.0);
    for (int s = 0; s < 9; ++s) {
        vec2 uv = vec2(float(s % 3) - 1.0, float(s / 3) - 1.0);    // the lattice cells -1..1 round c
        float i = clamp(dot(F, uv + c), 0.0, n - 1.0);
        float ph = 2.0 * PI * madfrac(i, PHI - 1.0);
        float ct = m - 2.0 * i / n;
        float st = sqrt(max(1.0 - ct * ct, 0.0));
        vec3 cand = vec3(cos(ph) * st, sin(ph) * st, ct);
        float dd = length(cand - p);
        if (dd < b1) { b2 = b1; b1 = dd; q = cand; j = i; }
        else if (dd < b2 && dd > b1 + 1e-5) { b2 = dd; }
    }
    gap = b2 - b1;
    return j;
}

void main()
{
    vec2 p = screenP();
    float n = floor(mix(26.0, 72.0, facetP)), orbit = 0.030 * sceneTime + 0.10 * audioAdvance, gap;
    vec3 fw = normalize(vec3(cos(orbit), 0.45 * sin(0.7 * orbit), sin(orbit))), rt = normalize(cross(fw, vec3(0.0, 1.0, 0.0))), up = cross(rt, fw), q;
    vec3 d = normalize(fw * 0.95 + rt * p.x + up * p.y);
    float j = inverseSF(d, n, q, gap), hj = fract(j * 0.618034);
    vec3 u1 = normalize(cross(q, vec3(0.3, 0.0, 1.0))), u2 = cross(q, u1), mean = mirrorMean();
    // the facet is flat: where the look meets its plane, in units of the facet's radius
    float size = sqrt(4.0 / n), to = dot(d, q);
    vec2 w = vec2(dot(d, u1), dot(d, u2)) / (to * size);
    vec4 r = mirrorWedge(vec4(rot2(6.2831853 * hj + 0.03 * (hj - 0.5) * sceneTime) * w, 1.0 / (0.95 * size), 0.0), j < 0.5 || mod(j, 5.0) > 0.5 ? 6.0 : 5.0);
    vec2 wander = vec2(0.0157, 0.0139) * sceneTime + 40.0 * vec2(hj, fract(hj * 7.13));
    vec3 axis = vec3(0.62, 0.18, 0.66);
    vec4 u = mirrorChamber(r, axis, mirrorPiece(0.95 * size * 0.66, mix(0.3, 1.0, pieceP)), 0.02 * sceneTime + 0.12 * audioPhase + 6.28 * hj, wander);
    vec3 col = mirrorShine(mirrorPhoto(u, mean), mean), warm = mirrorShine(mirrorTap(vec2(0.5), 7.0), mean);
    warm = mix(vec3(1.0), warm / max(max(warm.r, max(warm.g, warm.b)), 0.05), 0.65);
    // a lamp goes round inside the shell; every facet takes its light as a whole, its ground edge a little more
    vec3 lamp = normalize(fw + 0.8 * cos(0.11 * sceneTime) * rt + 0.6 * sin(0.083 * sceneTime) * up);
    float lit = pow(max(dot(q, lamp), 0.0), 3.0), band = audioSpectrumSlow[int(floor(24.0 * fract(hj * 3.7)))], e = gap / size;
    col *= (0.42 + 0.75 * lit) * (0.80 + 0.55 * band);
    col *= 1.0 + 0.45 * smoothstep(0.17, 0.13, e) - 0.35 * smoothstep(0.075, 0.055, e);
    float lead = smoothstep(0.050, 0.035, e);
    col = mix(col, warm * (0.10 + (0.45 + 0.4 * audioSwell) * lit) * (0.4 + 0.6 * smoothstep(0.0, 0.03, e)), lead);
    finish(col);
}
