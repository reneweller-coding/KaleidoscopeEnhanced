//@doc
 * @brief KALEIDO BRILLIANT: a cut stone through which the light is really traced.  The ray enters through the
 * crown and is refracted, meets the facets of the pavilion and is thrown back by every one of them that it
 * meets flatly enough, three to six times, until it finds a facet that lets it out; there it sees the photo,
 * which stands over the stone as its world, sharp and undistorted.  So each of the hundred small facets the
 * eye sees holds a piece of its own, and as the stone rocks by a few degrees the pieces change places and
 * flash up one after the other.  Leaving, the light splits a little: fire at the borders of the pieces.  One
 * stone stands over the whole frame, or a closed pavement of six- or four-cornered ones, each the mirror
 * image of its neighbours.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance      -> the stone rocks, the lamps wander (integrated)
 *   audioPhase        -> the photo over the stone turns (integrated)
 *   audioSpectrumSlow -> the lamps' light: bass, middle and highs each have one, so other facets flash for each
 *   audioSnare        -> the light on the polished crown
 *   voiceP            -> the voices' roles behind the mirrors (mirrorVoices()): kick, snare, hi-hat, melody,
 *                        stereo, build-up and bar phase each light a part of the chamber; 0 = none
 *
 * Knobs: tubeP (one stone, six- or four-cornered ones), sizeP (how large), cutP (brilliant, step or rose cut),
 * glassP (from sapphire to diamond), pieceP (how much of the photo is the stone's world), hueP.  Distinct
 * from DiamondFireMacro, TextureGemCut and DiamondCutFacetsField (painted facets, no traced light).
//@params tubeP sizeP cutP glassP pieceP
//@audio audioSnare audioSpectrumSlow[32]
//@body
/** How many classes of facets a cut has besides the table. */
const int Classes = 7;
/** A class: x the azimuth in halves of a sector (0 over an edge, 1 over a corner), y the slope, below 0 under the girdle, z where it meets the girdle's plane. */
vec3 gFacet[Classes];
/** Half a sector's angle. */
float gHalf = 0.5;
/** How many sectors the stone has. */
int gSides = 6;
/** The table's height. */
float gTable = 0.32;

/**  Where a ray leaves the stone.
 *
 * @param o  A place in the stone. (in)
 * @param d  The direction. (in)
 * @param n  Returns the normal of the facet it meets. (out)
 * @param e  Returns how far the place lies from the facet's nearest border. (out)
 *
 * @return
 *   The way to the facet.
 **/
float stoneExit(vec3 o, vec3 d, out vec3 n, out float e)
{
    float best = 1e6, next = 1e6, slope = 1.0;
    n = vec3(0.0, 0.0, 1.0);
    if (d.z > 1e-4) best = (gTable - o.z) / d.z;
    mat2 step_ = rot2(2.0 * gHalf);
    for (int c = 0; c < Classes; ++c) {
        vec3 f = gFacet[c];
        float s = sin(f.y), z = cos(f.y) * sign(f.y), h = abs(s) * f.z;
        s = abs(s);
        int m = f.x > 0.01 && f.x < 0.99 ? 2 : 1;
        for (int j = 0; j < m; ++j) {
            float a = (j == 0 ? f.x : -f.x) * gHalf;
            vec2 u = vec2(cos(a), sin(a));
            for (int k = 0; k < gSides; ++k) {
                float dn = s * dot(u, d.xy) + z * d.z;
                if (dn > 1e-4) {
                    float t = (h - s * dot(u, o.xy) - z * o.z) / dn;
                    if (t < best) { next = best; best = t; slope = dn; n = vec3(s * u, z); }
                    else if (t < next) { next = t; slope = dn; }
                }
                u = step_ * u;
            }
        }
    }
    e = (next - best) * slope;
    return max(best, 0.0);
}

/**  Where a ray that has left the stone meets the plane over it on which its world, the photo, lies.
 *
 * @param o  Where the light leaves the stone. (in)
 * @param d  Its direction; one that points down counts as if it pointed up. (in)
 *
 * @return
 *   The place on the plane.
 **/
vec2 worldAt(vec3 o, vec3 d) { return o.xy + d.xy * (1.5 - o.z) / max(abs(d.z), 0.35); }

/**  The photo at a place of the stone's world.
 *
 * @param q     The place. (in)
 * @param room  The chamber: radius on the photo, turn, the wandering's phases. (in)
 * @param l     How many units of the photo one unit of the screen covers. (in)
 * @param mean  The mean colour of the chamber. (in)
 *
 * @return
 *   The colour.
 **/
vec3 worldSeen(vec2 q, vec4 room, float l, vec3 mean)
{
    q *= 1.6 / sqrt(2.56 + dot(q, q));                              // never beyond the chamber's border
    return mirrorShine(mirrorPhoto(vec4(0.5 + (0.495 - room.x) * sin(room.zw) + room.x / 1.6 * (rot2(room.y) * q), l, 0.0), mean), mean);
}

void main()
{
    vec2 p = screenP();
    int tube = int(min(floor(3.0 * tubeP), 2.0)), cut = int(min(floor(3.0 * cutP), 2.0));
    float size = tube == 0 ? mix(1.06, 1.30, sizeP) : mix(0.42, 0.66, sizeP), px = 1.0 / resolution.y / size;
    gSides = tube == 0 ? 8 : tube == 1 ? 6 : 4;
    gHalf = 3.14159265 / float(gSides);
    vec4 r = mirrorMove(mirrorRay(p), 1.0, 0.007 * sceneTime, tube == 0 ? vec2(0.0) : 0.30 * size * vec2(sin(0.027 * sceneTime), cos(0.019 * sceneTime)));
    r = tube == 0 ? mirrorWedge(r, 8.0) : mirrorTriangle(r, tube == 1 ? 2 : 1, size);
    float out_ = 1.0 / cos(gHalf), bend = fract(3.0 * cutP) - 0.5;
    if (cut == 0) {                                                  // a brilliant: kites, stars and halves over a pavilion of mains and halves
        gTable = 0.33 + 0.05 * bend;
        gFacet[0] = vec3(0.0, 0.628, 1.0);
        gFacet[1] = vec3(1.0, 0.50, out_);
        gFacet[2] = vec3(0.0, 0.34, 1.36);
        gFacet[3] = vec3(0.5, 0.60, 1.03 * mix(1.0, out_, 0.5));
        gFacet[4] = vec3(0.0, -0.74, 1.0);
        gFacet[5] = vec3(1.0, -0.70 + 0.05 * bend, out_);
        gFacet[6] = vec3(0.45, -0.735, mix(1.0, out_, 0.35));
    } else if (cut == 1) {                                           // a step cut: terraces
        gTable = 0.31;
        gFacet[0] = vec3(0.0, 0.873, 1.0);
        gFacet[1] = vec3(0.0, 0.663, 1.053);
        gFacet[2] = vec3(0.0, 0.419, 1.285);
        gFacet[3] = vec3(1.0, 0.54, out_);
        gFacet[4] = vec3(0.0, -0.90, 1.0);
        gFacet[5] = vec3(0.0, -0.74 + 0.05 * bend, 1.073);
        gFacet[6] = vec3(1.0, -0.66, out_);
    } else {                                                         // a rose cut: a dome without a table
        gTable = 0.60;
        gFacet[0] = vec3(0.0, 0.80, 1.0);
        gFacet[1] = vec3(1.0, 0.60, out_);
        gFacet[2] = vec3(0.0, 0.36 + 0.06 * bend, 1.33);
        gFacet[3] = vec3(1.0, 0.17, 2.35);
        gFacet[4] = vec3(0.0, -0.78, 1.0);
        gFacet[5] = vec3(1.0, -0.72, out_);
        gFacet[6] = vec3(0.5, -0.66, 1.08 * mix(1.0, out_, 0.5));
    }
    float ior = mix(1.76, 2.42, glassP), beat = 0.21 * sceneTime + 1.1 * sceneAdvance;
    vec3 mean = mirrorMean();
    vec4 room = vec4(mirrorPiece(0.8, mix(0.5, 1.0, pieceP)), 0.020 * sceneTime + 0.14 * audioPhase, vec2(0.015, 0.0123) * sceneTime + 6.28 * vec2(cutP, sizeP));
    vec3 seen = mirrorSeen(mean, room.x, room.zw);
    // the eye's ray goes through this place of the girdle's plane, a little aslant as the stone rocks
    vec3 look = normalize(vec3(0.15 * vec2(sin(0.41 * beat), cos(0.33 * beat)), -1.0)), o = vec3(r.xy / size, 0.0), n, m;
    float e, l = room.x / (1.6 * size), line = 0.0, way = 0.0;
    o -= look * stoneExit(o, -look, n, e);
    // the polished crown: what it throws back before the light goes in
    vec3 up = reflect(look, n), top = worldSeen(worldAt(o, up), room, l, seen);
    float f0 = (ior - 1.0) / (ior + 1.0);
    f0 *= f0;
    line = smoothstep(1.7 * px, 0.0, e);
    float crown = line;
    vec3 d = refract(look, n, 1.0 / ior), glass = vec3(0.0), leave;
    bool gone = false;
    for (int i = 0; i < 6; ++i) {
        float t = stoneExit(o, d, m, e);
        o += d * t;
        way += t;
        line = max(line, smoothstep(1.5 * px, 0.0, e));
        leave = refract(d, -m, ior);
        if (dot(leave, leave) > 0.5) { gone = true; break; }
        d = reflect(d, m);
    }
    vec3 lampA = normalize(vec3(0.75 * vec2(cos(0.37 * beat), sin(0.29 * beat)), 1.0)), lampB = normalize(vec3(0.9 * vec2(cos(2.1 - 0.31 * beat), sin(2.1 + 0.27 * beat)), 0.9)),
         lampC = normalize(vec3(1.1 * vec2(cos(4.2 + 0.23 * beat), sin(4.2 - 0.35 * beat)), 0.8));
    vec3 fire = vec3(0.0);
    if (!gone) leave = d;                                             // light that never finds out: as if the last facet had let it
    vec2 hit = worldAt(o, leave);
    for (int c = 0; c < 3; ++c) {                                     // red, green and blue leave in slightly different directions
        vec3 q = gone && c != 1 ? refract(d, -m, ior * (1.0 + 0.010 * float(c - 1))) : leave;
        if (dot(q, q) < 0.5) q = leave;
        vec2 off = worldAt(o, q) - hit;
        glass[c] = worldSeen(hit + off * min(1.0, 0.045 / max(length(off), 1e-4)), room, l, seen)[c];
        if (q.z > 0.0 && gone) fire[c] = 0.55 * audioSpectrumSlow[3] * pow(max(dot(q, lampA), 0.0), 160.0) + 0.55 * audioSpectrumSlow[11] * pow(max(dot(q, lampB), 0.0), 240.0)
                                       + 0.55 * audioSpectrumSlow[21] * pow(max(dot(q, lampC), 0.0), 320.0);
    }
    glass *= gone ? mix(0.42, 1.0, smoothstep(-0.15, 0.15, leave.z)) : 0.42;
    float lost = pow(0.93, way);
    vec3 body = mean / max(luma(mean), 0.05), col = glass * lost * mix(vec3(1.0), body, 0.25 * (1.0 - glassP));
    col += fire * mix(vec3(1.0), body, 0.4) * 1.4 * (1.0 - 0.85 * smoothstep(0.1, 0.8, luma(col)));
    float shine = f0 + (1.0 - f0) * pow(1.0 - max(dot(-look, n), 0.0), 5.0);
    // where two facets meet the pieces on both sides run into one tone: a fine drawn line and no steps
    vec3 own = mix(body * body, vec3(1.0), 0.25);
    col = mix(col, 0.26 * own, 0.9 * line);
    float sheen = pow(max(dot(up, lampA), 0.0), 5.0);
    col = mix(col, top * 1.5, shine) + own * (0.06 * sheen + 0.6 * pow(sheen, 6.0) * (0.35 + 0.65 * clamp(audioSnare, 0.0, 1.0)) + 0.22 * crown * sheen);
    // the setting: a groove between two stones and a bead of metal at every corner
    vec2 g = r.xy / size;
    float groove = smoothstep(0.012 + px, 0.012 - px, 1.0 - g.x), b = length(g - vec2(1.0, tan(gHalf))) / 0.075;
    col = mix(col, 0.05 * own, 0.80 * groove);
    if (b < 1.0) {
        vec3 bn = vec3((g - vec2(1.0, tan(gHalf))) / 0.075, sqrt(max(1.0 - b * b, 0.0)));
        col = mix(col, own * (0.16 + 0.75 * max(dot(bn, lampB), 0.0) + 1.1 * pow(max(dot(reflect(look, bn), lampB), 0.0), 14.0)), smoothstep(1.0, 1.0 - 2.0 * px / 0.075, b));
    }
    col *= pow(0.94, r.w);
    vec3 axis = tube == 0 ? 0.5 * length(vec2(resolution.x / resolution.y, 1.0)) * vec3(0.5, 0.2, 0.56) : mirrorAxis(tube == 1 ? 2 : 1, size);
    finish(mirrorVoices(col, r, axis, axis.z));
}
