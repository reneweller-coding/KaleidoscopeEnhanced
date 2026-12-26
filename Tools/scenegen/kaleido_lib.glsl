// ---- a real kaleidoscope as one of the 2D chain lab's worlds (make_chainpass.py: Engine/ChainPass/Kaleido.frag) ----
// The mirrors stand last, on the screen: the picture is its own mirror image whatever lies behind them, and every edge in it
// lies on a mirror.  Behind them the photo is only shifted, turned and zoomed, so its things stay sharp and undistorted.  For
// every pixel the pass writes the place on the photo and the light there; the chain's stages stay empty in such a world: a
// warp behind the mirrors would smear the pieces, one in front of them would bend the mirrors.
layout(location = 0) out vec4 startOut;   // the place on the photo (xy), its time offset (z, none), the light (w)
layout(location = 1) out vec4 pieceOut;   // no joint (x), the light (y), the share of the other photo (z), the light once more (w)
uniform vec2 resolution;      // the picture, pixels
uniform vec2 chainOff;        // the target viewport's origin
uniform float passScale;      // the passes' grid relative to the picture
uniform float sceneTime;      // seconds since the scene began
uniform float audioAdvance;   // the music's flow, integrated
uniform float audioPhase;     // the music's turn, integrated
uniform float sceneAdvance;   // the music's flow since the scene began
uniform float audioHarmAdvance; // the harmony's way: about 1 per change of the chord
uniform float audioKick;      // the kick, 0..1
uniform float audioSnare;     // the snare, 0..1
uniform float audioHat;       // the hi-hat, 0..1
uniform float audioSpectrumSlow[32]; // the spectrum, over seconds
uniform float speedP;         // the lab's pace, 0..1
uniform vec4 glassW;          // which mirrors (glassRay(), 0..7), the seed of all ways 0..1, few things large .. many small 0..1, the light a mirror takes 0..1
uniform vec4 glassK;          // the four knobs of the mirrors, 0..1
uniform vec2 glassP;          // the chamber (0 the photo, 1 cut into four panes, 2 with the other photo in one of them); the world's photo (0 the first, 1 the second)
uniform sampler2D tex0;       // the photo
uniform sampler2D tex1;       // the photo it comes from
uniform float interpolation;  // how far tex0 has come
uniform sampler2D texPhotoB0; // the second photo's two slots
uniform sampler2D texPhotoB1;
uniform float photoBMix;      // how far its second slot has come
uniform sampler2D texEndless0;   // the photo in tex0 with its surroundings (EndlessPhotos.h)
uniform sampler2D texEndless1;   // the photo in tex1 with its surroundings
uniform sampler2D texEndlessB0;  // the second photo's slot 0 with its surroundings
uniform sampler2D texEndlessB1;  // the second photo's slot 1 with its surroundings
uniform vec4 endlessAmt;         // how much of its tile each of the four shows beyond its edge, 0 (mirrored there) .. 1

/** The petals two mirrors can make when a field lies behind them. */
const float GlassPetals[6] = float[6](5.0, 7.0, 8.0, 9.0, 10.0, 12.0);
/** The worlds whose straight lines the ribbon runs along: petals round the middle of a tile and round its corners. */
const vec2 GlassGlide[6] = vec2[6](vec2(7.0, 3.0), vec2(5.0, 4.0), vec2(8.0, 3.0), vec2(6.0, 4.0), vec2(4.0, 5.0), vec2(5.0, 5.0));
/** The worlds seen whole: three balls, two planes, four hyperbolic ones. */
const vec2 GlassWorlds[9] = vec2[9](vec2(4.0, 3.0), vec2(5.0, 3.0), vec2(3.0, 4.0), vec2(6.0, 3.0), vec2(4.0, 4.0), vec2(7.0, 3.0), vec2(8.0, 3.0), vec2(5.0, 4.0), vec2(6.0, 4.0));
/** The walk over the petals of two mirrors: how many there are at the beginning of each step. */
const float GlassFrom[9] = float[9](4.0, 6.0, 8.0, 12.0, 9.0, 6.0, 5.0, 10.0, 8.0);
/** How many there are at its end. */
const float GlassTo[9] = float[9](6.0, 8.0, 12.0, 9.0, 6.0, 5.0, 10.0, 8.0, 4.0);
/** The rosette's turn in each step that leaves every mirror where the step before put it. */
const float GlassTurn[9] = float[9](0.0, 0.5235988, 0.1308997, 0.3926991, 0.0436332, 0.5672320, 0.5672320, 0.2530727, 0.6457718);
/** The turn that a whole round of the walk leaves behind. */
const float GlassRound = 1.4311700;

vec3 startSeed;                // where this world's chamber begins and where it goes (mirrorWay()): from the world's own seed
bool gOther = false;          ///< Whether mirrorTap() reads the other photo of the show instead of the world's own.

/**  The turn by -a.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The matrix.
 **/
mat2 rot2(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

/**  The light of a colour.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The light.
 **/
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

/**  A photo as the lab shows it: beyond its edge it goes on with its tile, or mirrored as long as it has none.
 *
 * @param t    The photo. (in)
 * @param e    Its tile of two by two photos. (in)
 * @param on   How much of the tile shows. (in)
 * @param p    The place on the photo. (in)
 * @param l    The level. (in)
 *
 * @return
 *   The colour.
 **/
vec3 glassTap(sampler2D t, sampler2D e, float on, vec2 p, float l)
{
    vec3 c = vec3(0.0);
    if (on < 1.0) c = textureLod(t, 1.0 - abs(fract(0.5 * p) * 2.0 - 1.0), l).rgb * (1.0 - on);
    if (on > 0.0) c += textureLod(e, 0.5 * p, l).rgb * on;
    return c;
}

/**  The photo at a mip level: the world's own, or with gOther the other one of the show; of its two slots only the one that
 * shows is read while they do not cross-fade (mirror_lib.glsl asks thirty times and more for every pixel).
 *
 * @param p  The place on the photo. (in)
 * @param l  The level. (in)
 *
 * @return
 *   The colour.
 **/
vec3 mirrorTap(vec2 p, float l)
{
    bool second = (glassP.y > 0.5) != gOther;
    float m = second ? 1.0 - smoothstep(0.0, 1.0, clamp(photoBMix, 0.0, 1.0)) : interpolation;
    vec3 c = vec3(0.0);
    if (m > 0.0) c = m * (second ? glassTap(texPhotoB0, texEndlessB0, endlessAmt.z, p, l) : glassTap(tex0, texEndless0, endlessAmt.x, p, l));
    if (m < 1.0) c += (1.0 - m) * (second ? glassTap(texPhotoB1, texEndlessB1, endlessAmt.w, p, l) : glassTap(tex1, texEndless1, endlessAmt.y, p, l));
    return c;
}

//@mirrors

/**  The mirrors of this world: from the screen to a place between them.
 *   0  two, whose petals are born out of a mirror and close again (4 .. 12)        knobs: the walk's beginning
 *   1  three, one of three triangles, or four: a field without an end                      the tube, its size
 *   2  two, looking at the field of three                                                   the petals, the tube, its size
 *   3  the well: a field rolled up round the middle, growing out of it                      the tube, its arms, their lean
 *   4  two wells: what grows out of the one shrinks into the other                          the tube, arms, lean, the distance
 *   5  the ribbon: along a straight line of the hyperbolic plane                            the world, the width, the slope
 *   6  a ball, a plane or the hyperbolic plane, carried under the eye                       the world, its size
 *   7  round mirrors that touch, on a ball that turns                                       how many, the size, the axis
 *
 * @param p     The place on the screen. (in)
 * @param axis  Returns the tube's axis and the circle that holds all places between the mirrors: xy, z its radius. (out)
 * @param big   Returns that circle's radius on the screen (of the picture's height). (out)
 * @param side  Returns 1 in the second kind of gap that round mirrors leave, else 0. (out)
 *
 * @return
 *   The ray between the mirrors.
 **/
vec4 glassRay(vec2 p, out vec3 axis, out float big, out float side)
{
    int kind = int(glassW.x + 0.5);
    vec4 k = clamp(glassK, 0.0, 0.9999);
    float seed = 6.2831853 * glassW.y, pace = mix(0.030, 0.070, clamp(speedP, 0.0, 1.0));
    float way = pace * sceneTime + 1.4 * audioAdvance, corner = 0.5 * length(vec2(resolution.x / resolution.y, 1.0));
    vec4 r = mirrorMove(mirrorRay(p), 1.0, seed + 0.010 * sceneTime + 0.04 * audioPhase, vec2(0.0));
    side = 0.0;
    if (kind == 0) {
        float walk = 9.0 * k.x + 0.5 * way, st = floor(walk);
        int i = int(mod(st, 9.0));
        float a = GlassFrom[i], b = GlassTo[i], m = abs(b - a), open = smoothstep(0.1, 0.9, walk - st);
        r = mirrorFan(mirrorMove(r, 1.0, GlassTurn[i] + GlassRound * floor(st / 9.0), vec2(0.0)), m, min(a, b) / m, b > a ? open : 1.0 - open);
        axis = corner * vec3(0.5, 0.2, 0.59);
        big = axis.z;
        return r;
    }
    if (kind == 1 || kind == 2) {
        int tube = kind == 1 ? int(4.0 * k.x) : int(3.0 * k.y);
        float d = (kind == 1 ? mix(0.27, 0.46, k.y) : mix(0.13, 0.25, k.z)) * (tube == 1 ? 0.85 : 1.0);
        if (kind == 1) r.xy -= 0.05 * vec2(sin(0.62 * way), cos(0.47 * way));
        else {
            r = mirrorMove(mirrorWedge(r, GlassPetals[int(6.0 * k.x)]), 1.0, 0.020 * sceneTime + 0.05 * audioPhase, vec2(-0.2, 0.0));
            r.xy += vec2(0.30, 0.24) * sin(vec2(0.62, 0.47) * way + seed);
        }
        if (tube < 3) {
            r = mirrorTriangle(r, tube, d);
            axis = mirrorAxis(tube, d);
        } else {
            vec2 s = d * (1.0 + vec2(0.32, -0.32) * sin(0.8 * way + seed));
            r = mirrorBox(r, s);
            axis = vec3(0.5 * s, 0.5 * length(s));
        }
        big = axis.z;
        return r;
    }
    if (kind == 3 || kind == 4) {
        int tube = int(3.0 * k.x);
        float m = (kind == 3 ? 3.0 : 2.0) + floor(3.0 * k.y), n = kind == 3 ? floor(4.0 * k.z) : 1.0 + floor(3.0 * k.z), c = mix(0.42, 0.60, k.w);
        vec2 t = tube == 1 ? vec2(2.0 * m, 2.0 * n) : vec2(2.0 * m + n, 1.7320508 * n);       // the shift a turn round the well is
        r = kind == 3 ? mirrorWell(r, t) : mirrorTwoWells(mirrorRay(rot2(0.35 * sin(0.8 * way + seed)) * p), c, t);
        float size = length(t) / 6.2831853;
        vec2 up = vec2(t.y, -t.x) / length(t);                                                 // the way out
        r.xy -= size * (up * way + vec2(-up.y, up.x) * (0.012 * sceneTime + 0.03 * audioPhase));
        r = mirrorTriangle(r, tube, 1.0);
        axis = mirrorAxis(tube, 1.0);
        big = (kind == 3 ? 0.42 : 0.6 * c) * axis.z / size;
        return r;
    }
    if (kind == 5 || kind == 6) {
        vec2 w = kind == 5 ? GlassGlide[int(6.0 * k.x)] : GlassWorlds[int(9.0 * k.x)];
        float size = mirrorWorldSize(w.x, w.y), wide = 1.0;
        if (kind == 5) {
            wide = mix(2.25, 2.70, k.y) + 0.10 * sin(1.1 * way);                              // hyperbolic length over the frame's height
            r = mirrorMove(mirrorRay(p), wide, 0.05 * (2.0 * k.z - 1.0) + 0.015 * sin(0.8 * way), vec2(0.0));
            r.x = mirrorGlide(r.x + way + seed, w.x, w.y);
            r = mirrorRibbon(r);
            wide = 0.5 * wide / size;
        } else {
            float bend = 4.0 - (w.x - 2.0) * (w.y - 2.0), curv = abs(bend) < 0.5 ? 0.0 : sign(bend), cell = mix(0.19, 0.29, k.y);
            if (curv < 0.0) cell = max(cell, 1.05 * corner * size);                             // the disc's edge stays outside the frame
            r = mirrorMove(r, size / cell, 0.0, vec2(0.0));
            r = mirrorCarry(r, curv, vec2(cos(0.37 * way + seed), sin(0.37 * way + seed)), 1.5 * size * sin(0.61 * way + 2.0 * seed));
            wide = 1.0 / cell;
        }
        r = mirrorWorld(mirrorMove(r, 1.0 / size, 0.0, vec2(0.0)), w.x, w.y);
        axis = mirrorWorldAxis(w.x, w.y);
        big = axis.z / wide;
        return r;
    }
    // the ring lies along the ball's equator, the inner and the outer mirror round its poles
    float n = 3.0 + floor(5.0 * k.x), a = 3.14159265 / n, ca = cos(a), sa = sin(a), size = mix(0.46, 0.68, k.y), dir = 6.2831853 * k.z + 0.25 * way;
    r = mirrorCarry(mirrorMove(r, 1.0 / size, 0.0, vec2(0.0)), 1.0, vec2(cos(dir), sin(dir)), 0.8 * way + seed);
    r = mirrorRing(mirrorMove(r, ca, 0.0, vec2(0.0)), n);
    side = step(ca * ca, dot(r.xy, r.xy));
    // the gap's three corners: where the ring's mirror touches the middle one, where it touches its neighbour, and the edge
    float e = 1.0 + (2.0 * side - 1.0) * sa;
    vec2 A = vec2(e, 0.0), B = ca * vec2(ca, sa), C = e * vec2(ca, sa), m = 0.5 * (A + B);
    axis = vec3(m, max(length(A - m), length(C - m)));
    big = size * axis.z / ca;
    return r;
}

/**  How far a place lies in front of a cut through the chamber.
 *
 * @param q  The place in the chamber, a disc of radius 1. (in)
 * @param a  The cut's angle. (in)
 * @param b  How far it lies from the middle. (in)
 *
 * @return
 *   The distance, negative behind the cut.
 **/
float glassCut(vec2 q, float a, float b) { return dot(q, vec2(cos(a), sin(a))) - b; }

/**  The light that brings a chamber's mean to the picture's: the lab's last pass darkens dark tones and brightens light ones,
 * and a chamber in a dark corner of the photo would be a dark screen for minutes.
 *
 * @param mean  What the chamber shows on the mean (mirrorSeen()). (in)
 *
 * @return
 *   The factor.
 **/
float glassLight(vec3 mean)
{
    float m = luma(mean);
    return clamp(0.40 / max(m * (0.45 + 1.1 * smoothstep(0.05, 0.7, m)), 0.01), 0.8, 3.0);
}

void main()
{
    startSeed = fract(vec3(3.0, 7.0, 13.0) * glassW.y);
    vec2 fc = gl_FragCoord.xy / (passScale > 0.0 ? passScale : 1.0) + chainOff;
    vec2 p = (fc / resolution - 0.5) * vec2(resolution.x / resolution.y, 1.0);
    vec3 axis;
    float big, side, other = 0.0, line = 0.0, glow = 0.0;
    vec4 r = glassRay(p, axis, big, side);
    float n = r.w, turn = (1.0 - 2.0 * side) * (0.035 * sceneTime + 0.40 * audioPhase);
    vec2 wander = mirrorWay(0.45 * side);
    if (glassP.x > 0.5) {
        // the first cut goes right through the chamber, the other two each through one of its halves
        vec2 q = (r.xy - axis.xy) / axis.z;
        float s = 0.9 * (mix(0.030, 0.070, clamp(speedP, 0.0, 1.0)) * sceneTime + 1.4 * audioAdvance) + 6.2831853 * fract(5.0 * glassW.y);
        float a = glassCut(q, 0.3 + 0.9 * sin(s), 0.22 * sin(0.83 * s + 0.5));
        float b = glassCut(q, 2.2 + 0.8 * sin(0.73 * s + 1.0), 0.22 * sin(0.91 * s + 2.5));
        float c = glassCut(q, 4.1 + 0.9 * sin(0.61 * s + 3.0), 0.22 * sin(0.77 * s + 4.5));
        float pane = a > 0.0 ? (b > 0.0 ? 0.0 : 1.0) : (c > 0.0 ? 2.0 : 3.0), e = axis.z * min(abs(a), a > 0.0 ? abs(b) : abs(c));
        wander += vec2(2.3, 1.3) * pane;
        turn = (pane == 0.0 || pane == 2.0 ? turn : -turn) + 1.7 * pane;
        gOther = glassP.x > 1.5 && pane == 1.0;
        other = gOther ? 1.0 : 0.0;
        line = mirrorLine(r, e, 0.0024);
        glow = exp(-max(e / r.z - 0.0024, 0.0) / 0.009);
    }
    float piece = mirrorWiden(mirrorPiece(big, glassW.z));
    vec4 u = mirrorChamber(r, axis, piece, turn, wander);
    vec3 mean = mirrorSeen(mirrorMean(), piece, wander);
    float light = glassLight(mean) * mirrorForm(u, piece, mean) * mirrorWhite(mirrorTap(u.xy, mirrorField(u)), mean);
    light *= (1.0 + 0.35 * glow) * (1.0 - 0.9 * line);
    // round mirrors take more than flat ones, so that the dust of ever smaller images sinks into the dark; so does the bottom of a well
    int kind = int(glassW.x + 0.5);
    light *= kind == 7 ? pow(mix(0.84, 0.70, clamp(glassW.w, 0.0, 1.0)), n) : kind == 0 || kind == 3 || kind == 4 ? 1.0 : mirrorLoss(n, glassW.w);
    if (kind == 3) light *= 1.0 - 0.8 * exp(-length(p) / 0.07);
    startOut = vec4(u.xy, 0.0, light);
    pieceOut = vec4(9.0, light, other, light);
}
