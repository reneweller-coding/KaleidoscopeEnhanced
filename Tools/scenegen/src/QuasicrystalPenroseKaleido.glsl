//@doc
 * @brief QUASICRYSTAL PENROSE KALEIDO: Penrose's tiling of two rhombs, which never repeats and still has the star of five
 * in the middle.  The wedge between two mirrors is cut into golden triangles again and again (each into two or three, by
 * the golden section) until the rhombs have their size.  Each rhomb is a kaleidoscope with mirrors along both its diagonals: all thick
 * ones show one piece of the photo, all thin ones another, set in lead, and light runs over them in rings.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance      -> the rings of light run outwards (integrated)
 *   audioPhase        -> the photo turns behind the rhombs (integrated)
 *   audioSpectrumSlow -> the light: each distance from the middle listens to a band of its own
 *
 * Knobs: stepsP (how small the rhombs are), pieceP (how much of the photo is in one), leadP (the lead's width), hueP.
//@params stepsP pieceP leadP
//@audio audioSpectrumSlow[32]
//@body
/**  Which side of a line a place lies on.
 *
 * @param p  The place. (in)
 * @param a  A point of the line. (in)
 * @param b  Another one. (in)
 *
 * @return
 *   Above 0 on the left of the way from a to b, below 0 on the right.
 **/
float sideOf(vec2 p, vec2 a, vec2 b) { return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x); }

void main()
{
    const float Gold = 0.61803399;
    float size = 1.75 + 0.18 * sin(0.041 * sceneTime);
    vec2 p = rot2(0.012 * sceneTime) * screenP();
    vec4 r = mirrorWedge(vec4(p, 1.0, 0.0), 5.0);
    vec2 q = r.xy, a = vec2(0.0), b = size * vec2(1.0, 0.0), c = size * vec2(0.80901699, 0.58778525);
    int steps = 4 + int(floor(min(stepsP, 0.999) * 3.0));
    bool thin = true;                                            // the sharp triangle, half a thin rhomb; else half a thick one
    for (int i = 0; i < steps; ++i) {
        if (thin) {
            vec2 e = a + (b - a) * Gold;
            if (sideOf(q, c, e) * sideOf(b, c, e) > 0.0) { a = c; c = b; b = e; }
            else { vec2 o = a; a = e; b = c; c = o; thin = false; }
        } else {
            vec2 e = b + (a - b) * Gold, f = b + (c - b) * Gold;
            if (sideOf(q, f, a) * sideOf(c, f, a) > 0.0) { b = c; c = a; a = f; }
            else if (sideOf(q, e, f) * sideOf(b, e, f) > 0.0) { a = e; c = b; b = f; }
            else { vec2 o = a; a = f; b = e; c = o; thin = true; }
        }
    }
    // the rhomb round the triangle: its middle lies half way between b and c, and both its diagonals are mirrors
    vec2 mid = 0.5 * (b + c), x = normalize(mid - a), y = vec2(-x.y, x.x);
    float high = length(mid - a), half_ = 0.5 * length(b - c), rad = max(high, half_);
    vec2 w = vec2(abs(dot(q - mid, x)), abs(dot(q - mid, y)));
    float e = abs(dot(w - vec2(0.0, half_), normalize(vec2(half_, high)))), kind = thin ? 1.0 : 0.0;
    vec3 mean = mirrorMean(), warm = mirrorShine(mirrorTap(vec2(0.5), 7.0), mean);
    warm = mix(vec3(1.0), warm / max(max(warm.r, max(warm.g, warm.b)), 0.05), 0.7);
    vec4 u = mirrorChamber(vec4(w / rad, 1.0 / rad, 0.0), vec3(0.42, 0.24, 0.62), mirrorPiece(max(0.62 * rad, 0.10), mix(0.25, 0.9, pieceP)),
                           (0.03 - 0.055 * kind) * sceneTime + 0.2 * audioPhase, vec2(0.0163, 0.0141) * sceneTime + 2.4 * kind + 6.28 * vec2(pieceP, leadP));
    float far = length(mid), ring = 0.5 + 0.5 * sin(9.0 * far - 0.35 * sceneTime - 2.2 * audioAdvance), band = audioSpectrumSlow[int(clamp(26.0 * far, 0.0, 30.0))];
    vec3 col = mirrorShine(mirrorPhoto(u, mean), mean) * (0.55 + 0.40 * ring * ring + 0.7 * band) * mix(1.0, 0.72, kind);
    float lead = mix(0.0016, 0.0036, leadP), px = 0.75 / resolution.y;
    col *= 1.0 + 0.40 * exp(-max(e - lead, 0.0) / 0.006) - 0.45 * exp(-max(e - lead, 0.0) / 0.002);
    col = mix(col, warm * (0.10 + 0.5 * ring * ring), 1.0 - smoothstep(lead - px, lead + px, e));
    vec3 axis = 0.5 * length(vec2(resolution.x / resolution.y, 1.0)) * vec3(0.5, 0.2, 0.56);
    finish(mirrorVoices(col * 1.1, r, axis, axis.z));
}
