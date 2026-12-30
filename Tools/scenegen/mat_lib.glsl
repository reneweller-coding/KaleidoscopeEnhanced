// ---- materials and palettes (29.12.2026) ----
/**  One colour of the scene's palette.  Fifteen palettes of five colours each, made to go together; the knob schemeP
 * chooses one for as long as the scene runs.  The harmony turns all of them a little (at most 0.016 of the circle).
 *
 * @param role  0 the dark ground, 1 the main colour, 2 the second (always of another hue than the main one, so that no
 *              picture is of one colour), 3 the accent (use little of it), 4 the light one; between two whole numbers
 *              their mixture. (in)
 *
 * @return
 *   The colour, linear enough to be multiplied by a light.
 **/
vec3 palOf(float role)
{
    const vec3 P[75] = vec3[75](
        vec3(0.02, 0.04, 0.10), vec3(0.05, 0.22, 0.52), vec3(0.86, 0.62, 0.22), vec3(0.80, 0.16, 0.12), vec3(0.96, 0.90, 0.76),
        vec3(0.03, 0.09, 0.10), vec3(0.02, 0.45, 0.47), vec3(0.95, 0.42, 0.30), vec3(0.99, 0.78, 0.30), vec3(0.97, 0.93, 0.84),
        vec3(0.07, 0.02, 0.12), vec3(0.32, 0.08, 0.50), vec3(0.88, 0.16, 0.46), vec3(1.00, 0.68, 0.20), vec3(0.98, 0.86, 0.80),
        vec3(0.06, 0.03, 0.03), vec3(0.62, 0.13, 0.08), vec3(0.10, 0.56, 0.60), vec3(0.97, 0.55, 0.18), vec3(0.97, 0.90, 0.76),
        vec3(0.02, 0.04, 0.09), vec3(0.01, 0.40, 0.36), vec3(0.58, 0.24, 0.82), vec3(1.00, 0.70, 0.34), vec3(0.96, 0.95, 0.86),
        vec3(0.03, 0.03, 0.10), vec3(0.10, 0.14, 0.46), vec3(0.96, 0.26, 0.12), vec3(0.12, 0.70, 0.72), vec3(0.97, 0.96, 0.92),
        vec3(0.04, 0.03, 0.12), vec3(0.14, 0.17, 0.62), vec3(0.98, 0.44, 0.62), vec3(0.18, 0.66, 0.86), vec3(0.92, 0.95, 1.00),
        vec3(0.10, 0.03, 0.04), vec3(0.58, 0.05, 0.14), vec3(0.13, 0.30, 0.42), vec3(0.93, 0.55, 0.50), vec3(0.98, 0.90, 0.84),
        vec3(0.07, 0.02, 0.05), vec3(0.66, 0.16, 0.24), vec3(0.28, 0.68, 0.70), vec3(1.00, 0.78, 0.26), vec3(0.97, 0.94, 0.88),
        vec3(0.02, 0.05, 0.14), vec3(0.10, 0.36, 0.66), vec3(0.98, 0.56, 0.18), vec3(0.99, 0.84, 0.40), vec3(0.90, 0.95, 0.96),
        vec3(0.06, 0.02, 0.07), vec3(0.46, 0.10, 0.34), vec3(0.24, 0.62, 0.60), vec3(0.98, 0.76, 0.34), vec3(0.95, 0.90, 0.92),
        vec3(0.04, 0.02, 0.09), vec3(0.22, 0.15, 0.48), vec3(0.95, 0.68, 0.24), vec3(0.14, 0.72, 0.70), vec3(0.98, 0.94, 0.86),
        vec3(0.02, 0.08, 0.12), vec3(0.08, 0.42, 0.56), vec3(0.96, 0.36, 0.22), vec3(0.62, 0.86, 0.80), vec3(0.96, 0.98, 0.94),
        vec3(0.01, 0.06, 0.06), vec3(0.02, 0.37, 0.29), vec3(0.97, 0.68, 0.24), vec3(0.18, 0.36, 0.92), vec3(0.98, 0.95, 0.84),
        vec3(0.03, 0.05, 0.08), vec3(0.09, 0.37, 0.50), vec3(0.90, 0.48, 0.22), vec3(0.46, 0.82, 0.96), vec3(0.95, 0.92, 0.86));
    int   s = clamp(int(schemeP * 14.999), 0, 14) * 5;
    float r = clamp(role, 0.0, 3.9999);
    int   k = int(r);
    vec3  c = mix(P[s + k], P[s + k + 1], r - float(k));
    // the harmony's turn: round the grey axis, small, so that the palette stays itself
    float a = 0.10 * sin(hueP), ca = cos(a), sa = sin(a);
    vec3  g = vec3(0.57735027);
    return max(c * ca + cross(g, c) * sa + g * dot(g, c) * (1.0 - ca), 0.0);
}

/**  A base colour drawn through with the photo: its light and shade as a calm grain, a breath of its hues; clean where
 * richOf() makes blotches.
 *
 * @param base  The material's colour. (in)
 * @param uv    The place in the photo: give every piece its own, carried along with it. (in)
 * @param lod   The level: 2 fine drawing, 4 soft clouds. (in)
 * @param k     How much of it, 0..1: 0.3 a finish, 0.6 a figured stone. (in)
 *
 * @return
 *   The colour.
 **/
vec3 matGrain(vec3 base, vec2 uv, float lod, float k)
{
    vec3  c = mix(imgLod(uv, lod), imgLod(uv, lod + 2.0), 0.4);
    float l = luma(c), m = max(luma(imgLod(vec2(0.5), 9.0)), 0.05);
    float x = (l - m) / (l + m);                                   // -1..1, 0 at the photo's mean
    vec3  hue = c / max(l, 0.03);
    return base * (1.0 + 1.1 * k * x) * mix(vec3(1.0), clamp(hue, 0.4, 1.8), 0.45 * k);
}

/**  The normal of a surface seen from above.
 *
 * @param slope  How it rises to the right and upward. (in)
 *
 * @return
 *   The normal, z toward the viewer.
 **/
vec3 matNormal(vec2 slope) { return normalize(vec3(-slope, 1.0)); }

/**  How steeply a rounded edge falls: the slope toward an edge at the distance d, 0 beyond the width.  Times the way
 * away from the edge it gives matNormal() its slope.
 *
 * @param d  The distance to the edge, positive inside. (in)
 * @param w  The rounding's width. (in)
 *
 * @return
 *   The slope, 0..2.5.
 **/
float matRound(float d, float w)
{
    float x = 1.0 - clamp(d / max(w, 1e-4), 0.0, 1.0);
    return min(x / sqrt(max(1.0 - x * x, 0.13)), 2.5);
}

/**  What a shining surface reflects: a room of the photo's own soft light and two long windows, upper left and right.
 *
 * @param n      The normal. (in)
 * @param rough  0 a mirror, 1 a dull sheen. (in)
 *
 * @return
 *   The light.
 **/
vec3 matRoom(vec3 n, float rough)
{
    vec3  r = reflect(vec3(0.0, 0.0, -1.0), n);
    vec3  c = imgLod(0.5 + 0.42 * r.xy, 5.5 + 1.5 * rough);
    c = mix(vec3(luma(c)), c, 0.65);                               // a passing red patch must not tint every white
    float up = 0.5 + 0.5 * dot(r.xy, vec2(-0.5, 0.86));
    vec2  q = rot2(0.42) * r.xy;
    float w = 0.05 + 0.3 * rough;
    float win = smoothstep(0.15 + w, 0.15 - w * 0.5, abs(q.x + 0.42)) * smoothstep(0.62 + w, 0.62 - w, abs(q.y - 0.22));
    float low = smoothstep(0.07 + w, 0.07 - w * 0.5, abs(q.x - 0.66)) * smoothstep(0.5 + w, 0.5 - w, abs(q.y + 0.1));
    return c * (0.25 + 0.6 * up) + vec3(1.0, 0.97, 0.92) * (1.5 * win + 0.45 * low) / (1.0 + 1.6 * rough);
}

/**  Lacquer, glaze, polished stone: the colour under a clear shining coat.
 *
 * @param base   The colour. (in)
 * @param n      The normal. (in)
 * @param rough  0 lacquer, 0.4 china, 1 matt paint. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 matGloss(vec3 base, vec3 n, float rough)
{
    float dif = max(dot(n, normalize(vec3(-0.45, 0.6, 0.75))), 0.0);
    float f = 0.16 + 0.84 * pow(1.0 - clamp(n.z, 0.0, 1.0), 3.0);
    return base * (0.30 + 1.05 * dif) + matRoom(n, rough) * f * (1.0 - 0.75 * rough) * 1.5;
}

/**  Metal: only the room's light, in the metal's colour.
 *
 * @param tint   The metal's colour: palOf(4) silver, (1.0, 0.76, 0.36) gold, (0.95, 0.55, 0.38) copper. (in)
 * @param n      The normal. (in)
 * @param rough  0 polished, 1 brushed. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 matMetal(vec3 tint, vec3 n, float rough)
{
    vec3 room = matRoom(n, rough);
    return tint * (0.10 + 0.8 * room + 0.35 * vec3(luma(room)));
}

/**  Satin, silk, straw, brushed metal: threads that shine across their run, so that the light travels when they turn.
 *
 * @param base  The colour. (in)
 * @param along The threads' run in the picture (any length). (in)
 * @param n     The normal. (in)
 * @param lamp  Where the lamp stands, an angle; let it go round slowly with a clock or leave it at 2.2. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 matSatin(vec3 base, vec2 along, vec3 n, float lamp)
{
    vec3  t = normalize(vec3(along, 0.0) - n * dot(vec3(along, 0.0), n));
    vec3  l = normalize(vec3(cos(lamp), sin(lamp), 0.55)), h = normalize(l + vec3(0.0, 0.0, 1.0));
    float s = dot(t, h), sheen = pow(max(1.0 - s * s, 0.0), 18.0), wide = pow(max(1.0 - s * s, 0.0), 4.0);
    float dif = max(dot(n, l), 0.0);
    return base * (0.10 + 0.25 * dif + 0.60 * wide) + mix(base, vec3(1.0, 0.96, 0.88), 0.4) * 0.6 * sheen;
}

/**  The colours of a thin film (soap, nacre, beetle, tempered steel).
 *
 * @param path  The film's thickness times the view's cosine, in turns of green light: 0.8..3 is colourful. (in)
 *
 * @return
 *   The colour, mean 0.5.
 **/
vec3 matFilm(float path) { return 0.5 - 0.5 * cos(6.2831853 * path * vec3(0.84, 1.0, 1.2)); }

/**  A pale thing's shade takes the colour of what stands round it: ivory lit, blue or rose where the lamp does not reach,
 * never the grey of a dirty white.  And the shade of gold and yellow goes to orange and copper, as a painter has it, not
 * to a muddy olive.  Other colours and full light are left as they are.
 *
 * @param col  The lit colour. (in)
 *
 * @return
 *   The colour.
 **/
vec3 matShade(vec3 col)
{
    float hi = max(col.r, max(col.g, col.b)), pale = 1.0 - smoothstep(0.14, 0.40, (hi - min(col.r, min(col.g, col.b))) / max(hi, 1e-3));
    vec3  round1 = palOf(1.0);
    float gold = smoothstep(0.52, 0.68, col.g / max(col.r, 1e-3)) * (1.0 - smoothstep(0.98, 1.10, col.g / max(col.r, 1e-3))) * smoothstep(0.30, 0.60, (col.r - col.b) / max(col.r, 1e-3));
    col *= mix(vec3(1.0), vec3(1.10, 0.80, 0.86), gold * (1.0 - smoothstep(0.22, 0.78, hi)));
    return col * mix(vec3(1.0), min(round1 / max(luma(round1), 0.02), 2.6), 0.34 * pale * smoothstep(0.02, 0.16, hi) * (1.0 - smoothstep(0.42, 0.82, hi)));
}

/**  The last step of a scene of materials: like finish(), but light colours stay light (white comes out at 0.9, not
 * at 0.74).
 *
 * @param col  The picture. (in)
 **/
void matFinish(vec3 col)
{
    vec3 t = matShade(max(col, 0.0) * (0.94 + 0.1 * audioLevel));
    t /= 1.0 + 0.12 * max(t.r, max(t.g, t.b));
    float over = max(max(t.r, max(t.g, t.b)) - 0.8, 0.0);
    t = mix(t, vec3(luma(t)), 0.35 * over / (0.3 + over));
    fragColor = vec4(clamp(t / (1.0 + 0.4 * over), 0.0, 1.0), 1.0);
}
