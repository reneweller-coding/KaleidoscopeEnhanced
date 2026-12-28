//@doc
 * @brief SPACE FILLING BEARING: a ball bearing without a gap -- round discs of every size fill the plane, each touching its
 * neighbours, and all of them roll on each other without slipping, for ever.  That needs a packing in which every closed
 * chain of touching discs has an even number of links, so that neighbours can always turn opposite ways: here the packing
 * that grows out of the eight corners of a cube by mirroring in its six faces.  The eye sinks into it along a spiral that
 * leads the packing into itself, so the way in never ends; every disc turns by its curvature on the screen, which is
 * exactly the rolling that belongs to the sinking.  Each disc carries a piece of the photo's world, its neighbours the
 * same world in turned colours.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance          -> the way in, and with it every disc's rolling (integrated)
 *   audioSpectrumSlow     -> the hubs: the large discs' open with the bass, the small ones' with the highs
 *   audioSwell            -> how deep the discs are dished
 *
 * Knobs: rollP (how fast the rims run), spokeP (how many spokes), rimP (the rims' width), hueP.
//@params rollP spokeP rimP
//@audio audioSwell audioPhase audioSpectrumSlow[32]
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const float SELF_LOG = 5.1067475;                             ///< The packing repeats itself at e^this times the size ...
const float SELF_TURN = 2.1763524;                            ///< ... turned by this angle.
/// From the plane (as points of the light cone) into the cube's own space.
const mat4  FRAME = mat4(0.8880738, 0.3250576, 0.9751728, 0.9194017, 0.0, -0.9610283, 0.2797782, -0.0430252,
                         1.3448400, -0.0478021, -0.3106893, 0.9525793, 1.2638314, 0.1775466, 0.3546344, 1.6596861);
const float ROOT2 = 1.4142136;                                ///< The square root of two.

/**  Mirrors a vector in one of the cube's faces.
 *
 * @param v  The vector: a point of the light cone or a disc. (in)
 * @param k  The face: twice the axis, plus one for its negative side. (in)
 *
 * @return
 *   The mirrored vector.
 **/
vec4 faceMirror(vec4 v, int k)
{
    vec4 c = vec4(0.0, 0.0, 0.0, 1.0);
    c[k / 2] = (k & 1) == 0 ? ROOT2 : -ROOT2;
    return v - 2.0 * (dot(v.xyz, c.xyz) - v.w * c.w) * c;
}

/**  A piece of the photo's world on a disc: on a large one finer copies take over, by whole octaves.
 *
 * @param own   Where the piece lies in the photo. (in)
 * @param q     The place in the piece. (in)
 * @param unit  A pixel in the measure of q. (in)
 * @param soft  How much softer than that it is read, in mip levels. (in)
 *
 * @return
 *   The colour.
 **/
vec3 sharpOf(vec2 own, vec2 q, float unit, float soft)
{
    float oct = max(0.4 - log2(max(unit * resolution.y / 720.0 * 1024.0, 1e-5)), 0.0), k = floor(oct), f = smoothstep(0.0, 1.0, oct - k);
    float lod = clamp(log2(max(unit * 1024.0, 1e-5)) + k + soft, 0.8, 7.5);
    vec3  c = richOf(own + exp2(k) * q, lod);
    return f > 0.0 ? mix(c, richOf(own + 2.0 * exp2(k) * q, lod + 1.0), f) : c;
}

void main()
{
    vec2  p = screenP() + vec2(0.13, -0.08);                  // the spiral's eye lies beside the middle
    float way = 0.05 * sceneTime + 0.14 * audioAdvance + SELF_LOG * startSeed.x;
    float turn = 0.035 * sceneTime + 0.05 * audioPhase;
    float lap = floor(way / SELF_LOG);
    float zoom = 12.85 * exp(lap * SELF_LOG - way);
    float at = SELF_TURN * lap - turn;
    vec2  z = rot2(-at) * p * zoom;
    vec4  x = FRAME * vec4(2.0 * z, dot(z, z) - 1.0, dot(z, z) + 1.0);
    int   path[16];
    int   steps = 0;
    bool  found = false;
    for (int i = 0; i < 15; ++i) {
        vec3 a = abs(x.xyz);
        if (a.x + a.y + a.z > ROOT2 * x.w) { found = true; break; }                     // in one of the corners' discs
        int axis = a.x > a.y ? (a.x > a.z ? 0 : 2) : (a.y > a.z ? 1 : 2);
        if (a[axis] * ROOT2 <= x.w) break;                                               // in the gap between them
        int k = 2 * axis + (x[axis] < 0.0 ? 1 : 0);
        x = faceMirror(x, k);
        path[steps] = k;
        ++steps;
    }
    float fh = famHue();
    vec3  col = famCol(fh, 0.2) * 0.05;
    if (found) {
        vec3 corner = vec3(x.x < 0.0 ? -1.0 : 1.0, x.y < 0.0 ? -1.0 : 1.0, x.z < 0.0 ? -1.0 : 1.0);
        vec4 v = vec4(corner, ROOT2);
        for (int i = steps - 1; i >= 0; --i) v = faceMirror(v, path[i]);
        // back into the plane: the inverse of a Lorentz frame is its transpose with the signs of time turned round
        vec4  u = vec4(dot(v.xyz, FRAME[0].xyz) - v.w * FRAME[0].w, dot(v.xyz, FRAME[1].xyz) - v.w * FRAME[1].w,
                       dot(v.xyz, FRAME[2].xyz) - v.w * FRAME[2].w, v.w * FRAME[3].w - dot(v.xyz, FRAME[3].xyz));
        float bend = u.w - u.z;                                                          // the disc's curvature
        vec2  q = rot2(at) * (z - u.xy / bend) * abs(bend);
        float size = zoom > 0.0 ? 1.0 / (abs(bend) * zoom) : 1.0;                        // its radius on the screen
        float odd = corner.x * corner.y * corner.z;
        float id = dot(corner, vec3(1.0, 2.0, 4.0)) * 0.5 + 3.5;
        vec2  s = rot2(odd * (0.6 + 0.6 * clamp(rollP, 0.0, 1.0)) * bend * zoom - turn) * q;
        float r = length(q), px = 1.5 / (resolution.y * size);
        float band = clamp(log2(0.42 / size) / 4.5, 0.0, 1.0);                           // large: bass, small: highs
        float loud = clamp(audioSpectrumSlow[int(1.0 + 24.0 * band)], 0.0, 1.0);
        float hub = 0.2 + 0.42 * loud;
        float rim = 1.0 - 0.05 - 0.07 * clamp(rimP, 0.0, 1.0);
        float slow = smoothstep(0.022, 0.085, size);                                     // a small one spins too fast for detail
        float pix = 1.0 / (resolution.y * size), soft = 0.8 + 4.0 * (1.0 - slow);
        vec2  own = vec2(hash11(id + 0.3), hash11(id + 7.9));
        vec3  plate = sharpOf(own, 0.31 * s, 0.31 * pix, soft);
        vec3  core = sharpOf(own.yx, 0.45 * rot2(1.3) * s, 0.45 * pix, soft);
        if (odd < 0.0) { plate = plate.brg; core = core.gbr; }
        // the spokes, softly raised, so that the eye sees the wheel turn
        float n = 3.0 + floor(4.99 * fract(clamp(spokeP, 0.0, 1.0) * 0.99 + 0.31 * id));
        float ang = atan(s.y, s.x);
        float wave = cos(n * ang) * smoothstep(0.0, 0.25, r) * slow;
        vec2  lamp = vec2(-0.6, 0.8);
        float dish = dot(q, lamp) * (0.35 + 0.35 * clamp(audioSwell, 0.0, 1.0));
        vec3  c = plate * (0.95 + 0.42 * wave - dish);
        float inHub = smoothstep(hub + px, hub - px, r);
        c = mix(c, core * (1.15 + 1.4 * dish * r / hub), inHub);
        c *= 1.0 - 0.75 * exp(-abs(r - hub) / (0.02 + px));
        float inRim = smoothstep(rim - px, rim + px, r);
        vec3  metal = mix(famLight(fh, odd > 0.0 ? 0.1 : 0.9, 0.35), plate, 0.35);
        c = mix(c, metal * (0.55 + 0.75 * smoothstep(-0.9, 0.9, dot(q, lamp) / max(r, 1e-3))), inRim);
        c *= 1.0 - 0.6 * exp(-abs(r - rim) / (0.012 + px));
        col = mix(col, c, smoothstep(1.0, 1.0 - 2.0 * px, r));
    }
    finish(col);
}
