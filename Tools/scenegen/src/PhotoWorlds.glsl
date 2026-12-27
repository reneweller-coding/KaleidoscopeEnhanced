//@doc
 * @brief PHOTO WORLDS: what the scenes see that work on the photo as a picture.  Many a scene draws its waves,
 * its glass, its threads on the photo and shows for the rest the photo as it is.  For these the program does not hand
 * out the photo but this picture of it (Source/LiveChamber.h, Engine/photo_worlds.tsv): the photo seen through mirrors,
 * wells and round worlds that travel through it.  Thirteen worlds, each with proportions of its own on every visit:
 * wedge, triangles, the well, two wells, circles that touch, the hyperbolic glide, a disc of the curved world, the ball of
 * mirrors, ellipses, turning stars, petals in groups, a field laid over a ball that rolls, and a shaft without an end.
 *
 * All of them keep every angle, so that the photo stays sharp and undistorted in every piece.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance, audioHarmAdvance -> the way through the photo and through the world (integrated)
 *   audioPhase                     -> the chamber turns behind the mirrors (integrated)
 *   the drums, the bands           -> the form of what lies in the chamber: it swells, twists and frets (mirrorPlay())
//@params
//@audio audioHarmAdvance
//@target engine
//@body
/** How the scene looks at this picture (LiveChamber): x the world, 0..1 over all of them; y a number its proportions
 * are taken from, 0..1; z how many of its own heights the picture shows in x, w in y. */
uniform vec4 worldAt;

/** So many worlds there are. */
const float Worlds = 13.0;
/** From the middle to a corner of a frame of 16 to 9. */
const float Corner = 1.02;

/**  One of the proportions of this visit.
 *
 * @param i  Which. (in)
 *
 * @return
 *   0..1.
 **/
float roll(float i) { return fract(worldAt.y * (37.0 + 11.0 * i) + 0.618034 * i); }

/**  The field whose straight mirrors become the ellipses and hyperbolas round two points: the inverse of z = c cosh(w).
 *
 * @param r  The ray. (in)
 * @param c  How far each of the two points stands from the middle. (in)
 *
 * @return
 *   The ray: x across the ellipses (0 on the line between the points), y round them.
 **/
vec4 mirrorEllipse(vec4 r, float c)
{
    float a = length(r.xy + vec2(c, 0.0)), b = length(r.xy - vec2(c, 0.0));
    float ch = max(0.5 * (a + b) / c, 1.0), co = clamp(0.5 * (a - b) / c, -1.0, 1.0);
    return vec4(log(ch + sqrt(ch * ch - 1.0)), (r.y < 0.0 ? -1.0 : 1.0) * acos(co), r.z / max(sqrt(a * b), 1e-3), r.w);
}

/**  Winds up the field of squares round every corner where its stars stand.
 *
 * @param r     The ray in the field, before mirrorTriangle(). (in)
 * @param d     Its size, as for mirrorTriangle(). (in)
 * @param turn  How far the middle of each kind of star is turned. (in)
 *
 * @return
 *   The ray: turned inside a star, the same as before on its border.
 **/
vec4 mirrorSpring(vec4 r, float d, vec3 turn)
{
    for (int i = 0; i < 4; ++i) {
        vec2 o = i == 0 ? vec2(0.0) : i == 1 ? vec2(1.0) : i == 2 ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
        float s = i < 2 ? 0.7071068 : 0.2928932;
        vec2 v = mod(r.xy / d - o + 1.0, 2.0) - 1.0;
        float t = 1.0 - dot(v, v) / (s * s);
        if (t <= 0.0) continue;
        float w = turn[min(i, 2)], shear = 4.0 * w * t * (1.0 - t);
        return vec4(r.xy + d * (rot2(w * t * t) * v - v), r.z * (1.0 + 0.35 * abs(shear)), r.w);
    }
    return r;
}

void main()
{
    // the scene's own frame: it stretches this picture and shows a part of it
    vec2 p = (gl_FragCoord.xy / resolution - 0.5) * worldAt.zw;
    vec4 r = vec4(p, sqrt(worldAt.z * worldAt.w), 0.0);
    int kind = int(min(floor(Worlds * worldAt.x), Worlds - 1.0)), tube = int(min(floor(3.0 * roll(0.0)), 2.0));
    float go = sceneTime + 14.0 * sceneAdvance;
    float big, spin = 0.022 * sceneTime + 0.40 * audioPhase;
    vec3 axis;
    r = mirrorMove(r, 1.0, (roll(1.0) < 0.5 ? 1.0 : -1.0) * (0.010 * sceneTime + 0.05 * audioPhase), vec2(0.0));
    if (kind == 0) {                                            // the tube: petals round the middle
        r = mirrorWedge(r, 4.0 + floor(4.99 * roll(2.0)));
        axis = Corner * vec3(0.5, 0.2, 0.56);
        big = axis.z;
    } else if (kind == 1) {                                     // three or four mirrors: the whole field
        float d = mix(0.34, 0.56, roll(2.0));
        r = mirrorTriangle(mirrorMove(r, 1.0, 0.0, 0.010 * go * vec2(0.8, 0.6)), tube, d);
        axis = mirrorAxis(tube, d);
        big = axis.z;
    } else if (kind == 2 || kind == 3) {                        // a well that winds inwards without end, or two
        float m = 2.0 + floor(2.99 * roll(2.0)), n = 1.0 + floor(2.99 * roll(3.0)), c = mix(0.42, 0.60, roll(4.0));
        vec2 t = tube == 1 ? vec2(2.0 * m, 2.0 * n) : vec2(2.0 * m + n, 1.7320508 * n);
        r = kind == 2 ? mirrorWell(r, t) : mirrorTwoWells(r, c, t);
        float size = length(t) / 6.2831853;
        vec2 up = vec2(t.y, -t.x) / length(t);
        r.xy -= size * up * 0.055 * go;
        r = mirrorTriangle(r, tube, 1.0);
        axis = mirrorAxis(tube, 1.0);
        big = (kind == 2 ? 0.42 : 0.6 * c) * axis.z / size;
    } else if (kind == 4) {                                     // a ring of circles that touch, rolling over the ball
        float n = 3.0 + floor(3.99 * roll(2.0)), a = 3.14159265 / n, ca = cos(a), sa = sin(a);
        float way = 0.045 * go, dir = 6.2831853 * roll(3.0) + 0.3 * way, size = mix(0.50, 0.70, roll(4.0));
        r = mirrorCarry(mirrorMove(r, 1.0 / size, 0.0, vec2(0.0)), 1.0, vec2(cos(dir), sin(dir)), way + 6.2831853 * roll(5.0));
        r = mirrorRing(mirrorMove(r, ca, 0.0, vec2(0.0)), n);
        float e = step(dot(r.xy, r.xy), ca * ca) > 0.5 ? 1.0 - sa : 1.0 + sa;
        vec2 A = vec2(e, 0.0), B = ca * vec2(ca, sa), C = e * vec2(ca, sa), m = 0.5 * (A + B);
        axis = vec3(m, max(length(A - m), length(C - m)));
        big = size * axis.z / ca;
    } else if (kind == 5) {                                     // along a ribbon of the hyperbolic plane
        float k = floor(3.99 * roll(2.0)), w = mix(2.1, 2.5, roll(3.0));
        vec2 s = k < 0.5 ? vec2(7.0, 3.0) : k < 1.5 ? vec2(5.0, 4.0) : k < 2.5 ? vec2(6.0, 4.0) : vec2(5.0, 5.0);
        float size = mirrorWorldSize(s.x, s.y);
        r = mirrorMove(r, w, 0.0, vec2(0.0));
        r.x = mirrorGlide(r.x + 0.060 * go, s.x, s.y);
        r = mirrorWorld(mirrorMove(mirrorRibbon(r), 1.0 / size, 0.0, vec2(0.0)), s.x, s.y);
        axis = mirrorWorldAxis(s.x, s.y);
        big = 2.0 * size * axis.z / w;
    } else if (kind == 6) {                                     // a disc of the curved world, wandering below the eye
        float k = floor(3.99 * roll(2.0)), cell = 1.35;
        vec2 s = k < 0.5 ? vec2(6.0, 4.0) : k < 1.5 ? vec2(5.0, 4.0) : k < 2.5 ? vec2(4.0, 5.0) : vec2(7.0, 3.0);
        float size = mirrorWorldSize(s.x, s.y), way = 0.035 * go;
        r = mirrorCarry(mirrorMove(r, 1.0 / cell, 0.0, vec2(0.0)), -1.0, vec2(cos(0.37 * way), sin(0.37 * way)), 1.2 * sin(0.61 * way));
        r = mirrorWorld(mirrorMove(r, 1.0 / size, 0.0, vec2(0.0)), s.x, s.y);
        axis = mirrorWorldAxis(s.x, s.y);
        big = cell * size * axis.z;
    } else if (kind == 7) {                                     // the ball of mirrors, seen from inside, turning
        float n, q = 4.0 + floor(1.99 * roll(2.0)), a = 0.045 * go, b = 0.6 * a + 6.28 * roll(3.0);
        vec3 d = normalize(vec3(p, 0.75));
        d.xz = rot2(a) * d.xz;
        d.xy = rot2(b) * d.xy;
        d = mirrorSolid(d, q, n);
        vec3 mid = normalize(mirrorCorner(q, 0) + mirrorCorner(q, 1) + mirrorCorner(q, 2));
        vec3 u1 = normalize(cross(mid, vec3(0.0, 1.0, 0.0))), u2 = cross(mid, u1);
        r = vec4(vec2(dot(d, u1), dot(d, u2)) / dot(d, mid), r.z / 0.75, n);
        axis = vec3(0.0, 0.0, 0.42);
        big = 0.32;
    } else if (kind == 8) {                                     // ellipses and hyperbolas for mirrors
        float d = 3.14159265 / (3.0 + floor(2.99 * roll(2.0)));
        r = mirrorEllipse(r, mix(0.26, 0.5, roll(3.0)) * (1.0 + 0.15 * sin(0.031 * go)));
        r.x -= 0.026 * go;
        r = mirrorTriangle(r, 1, d);
        axis = mirrorAxis(1, d);
        big = 0.26;
    } else if (kind == 9) {                                     // stars that wind up and unwind
        float d = mix(0.34, 0.50, roll(2.0));
        r = mirrorMove(r, 1.0, 0.0, 0.010 * go * vec2(0.8, 0.6));
        r = mirrorSpring(r, d, mix(0.8, 1.5, roll(3.0)) * sin(0.10 * go + vec3(0.0, 2.0943951, 4.1887902)));
        r = mirrorTriangle(r, 1, d);
        axis = mirrorAxis(1, d);
        big = axis.z;
    } else if (kind == 10) {                                    // petals in groups, the new ones opening and closing
        float m = 3.0 + floor(1.99 * roll(2.0));
        r = mirrorFan(r, m, 1.0 + floor(1.99 * roll(3.0)), 0.5 - 0.5 * cos(0.045 * go + 6.28 * roll(4.0)));
        axis = Corner * vec3(0.5, 0.2, 0.59);
        big = axis.z;
    } else if (kind == 11) {                                    // the whole field laid over a ball that rolls
        float d = mix(0.55, 0.85, roll(2.0)), dir = 6.2831853 * roll(3.0) + 0.012 * go;
        r = mirrorCarry(mirrorMove(r, 1.15, 0.0, vec2(0.0)), 1.0, vec2(cos(dir), sin(dir)), 0.050 * go + 6.28 * roll(4.0));
        r = mirrorTriangle(r, tube, d);
        axis = mirrorAxis(tube, d);
        big = 0.8 * axis.z;
    } else {                                                    // a shaft of mirrors, going down without end
        float m = 3.0 + floor(2.99 * roll(2.0)), size = 2.0 * m / 6.2831853;
        r = mirrorWell(r, vec2(0.0, 2.0 * m));
        r.x -= size * 0.060 * go;
        r = mirrorTriangle(r, 1, 1.0);
        axis = mirrorAxis(1, 1.0);
        big = 0.42 * axis.z / size;
    }
    vec2 wander = mirrorWay(0.0);
    float piece = mirrorWiden(mirrorPiece(big, 0.5 + 0.4 * roll(6.0)));
    vec4 u = mirrorChamber(r, axis, piece, spin, wander);
    vec3 mean = mirrorSeen(mirrorMean(), piece, wander);
    vec3 col = mirrorForm(u, piece, mean) * mirrorPhoto(u, mean);
    fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
