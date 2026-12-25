//@doc
 * @brief KALEIDO LONG TUBE: the eye looks along the inside of a mirrored tube that does not end.  Discs,
 * stars, leaves and rings cut out of the photo hang in it at many depths, two or three to a depth, each
 * turning slowly on its own thread.  The tube glides towards the eye: a star opens in the distance as one
 * grain of light among hundreds, grows, shows its picture, passes and is gone, and behind it the next ones
 * stand, smaller and more, each depth an exact field of its own.  Every reflection takes a little light and
 * every step into the depth a little more, so the far field sinks into the photo's own dark colour.  The
 * eye stands where two mirrors meet: all depths share one star.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance      -> the glide along the tube (integrated)
 *   audioPhase        -> the pieces turn on their threads (integrated)
 *   audioSpectrumSlow -> every depth glows with a band of the spectrum of its own
 *   audioKick         -> the light of the nearest pieces
 *   voiceP            -> the voices' roles behind the mirrors (mirrorVoices()): kick, snare, hi-hat, melody,
 *                        stereo, build-up and bar phase each light a part of the chamber; 0 = none
 *
 * Knobs: tubeP (which triangle: a star of six, eight or twelve sectors), wideP (how wide the tube is),
 * fullP (how much hangs in it), glassP (paper or coloured glass), pieceP (how much of the photo a piece
 * holds), shapeP (which shapes), hueP.  Distinct from KaleidoMirrorTube (a flat picture behind the tube)
 * and KaleidoTunnelBranching (a tunnel with walls).
//@params tubeP wideP fullP glassP pieceP shapeP
//@audio audioKick audioSpectrumSlow[32]
//@body
/** How many depths the eye sees at a time. */
const int Depths = 18;

/**  The outline of a cut piece of radius one: below 0 inside.
 *
 * @param p  The place on the piece. (in)
 * @param s  Which shape, 0..1. (in)
 *
 * @return
 *   About the distance to the outline.
 **/
float cutOut(vec2 p, float s)
{
    float r = length(p), a = atan(p.y, p.x + 1e-6);
    if (s < 0.22) return r - 0.92;                                             // a disc
    if (s < 0.48) {                                                            // a star
        float n = s < 0.35 ? 5.0 : 8.0, w = 3.14159265 / n;
        a = abs(mod(a, 2.0 * w) - w);
        vec2 q = r * vec2(cos(w - a), sin(w - a)), t = vec2(1.0, 0.0), v = 0.52 * vec2(cos(w), sin(w)), e = v - t;
        return dot(q - t, normalize(vec2(-e.y, e.x))) * -1.0;
    }
    if (s < 0.74) return length(vec2(abs(p.x) + 0.62, p.y)) - 1.18;            // a leaf
    if (s < 0.86) return abs(r - 0.72) - 0.22;                                 // a ring
    a = 0.5 * 5.0 * a;                                                         // a flower
    return r - 0.62 - 0.32 * abs(cos(a));
}

void main()
{
    vec2 p = screenP();
    int tube = int(min(floor(3.0 * tubeP), 2.0));
    float d = mix(0.34, 0.60, wideP) * (tube == 0 ? 0.95 : tube == 1 ? 0.80 : 1.15), px = 1.0 / resolution.y;
    float glide = 0.16 * sceneTime + 1.5 * sceneAdvance, first = floor(glide), part = glide - first, step_ = 0.40;
    vec3 axis = mirrorAxis(tube, d), mean = mirrorMean();
    float k = mirrorPiece(0.26, pieceP);
    vec2 look = rot2(0.010 * sceneTime) * p;
    vec3 haze = mirrorShine(mean, mean), deep = haze * haze / max(luma(haze), 0.05) * 0.10, col = vec3(0.0);
    float left = 1.0;
    vec4 seen = mirrorTriangle(vec4(look, 1.0, 0.0), tube, d);
    for (int i = 0; i < Depths; ++i) {
        float id = first + float(i), z = (float(i) + 1.0 - part) * step_;
        float light = smoothstep(0.7 * step_, 2.0 * step_, z) * smoothstep(float(Depths) * step_, 0.45 * float(Depths) * step_, z);
        vec4 r = mirrorTriangle(vec4(look * z, z, 0.0), tube, d);
        float loss = pow(0.86, r.w), far = exp(-0.30 * max(z - 0.6, 0.0)), band = audioSpectrumSlow[int(mod(5.0 * id, 24.0))];
        for (int j = 0; j < 2; ++j) {
            vec2 h = hash22(vec2(id, 7.3 * float(j) + 1.7)), g = hash22(vec2(id + 31.7, 3.1 * float(j) + 5.9));
            if (j == 1 && h.x > mix(0.25, 0.95, fullP)) continue;
            // the thread it hangs on, somewhere between the mirrors, and the piece's size
            float at = 6.2831853 * g.x, size = d * (j == 0 ? mix(0.22, 0.40, g.y) : mix(0.09, 0.18, g.y));
            vec2 c = axis.xy + 0.72 * axis.z * sqrt(h.y) * vec2(cos(at), sin(at));
            c += 0.06 * d * sin(vec2(0.13, 0.11) * sceneTime + 6.28 * h.yx);
            vec2 q = rot2(at + (j == 1 ? -1.0 : 1.0) * (0.10 * sceneTime + 0.5 * audioPhase)) * (r.xy - c) / size;
            if (dot(q, q) > 4.0) continue;
            float e = cutOut(q, fract(g.y * 7.0 + shapeP + 0.37 * float(j))) * size, w = px * z;
            float on = smoothstep(w, -w, e) * light;
            left *= 1.0 - 0.55 * light * exp(-max(e, 0.0) / (0.10 * d)) * (1.0 - on);      // it keeps the light from what hangs behind it
            if (on <= 0.001) continue;
            vec2 wander = vec2(0.021, 0.017) * sceneTime + 6.28 * h;
            vec4 u = vec4(0.5 + (0.495 - k) * sin(wander) + 0.95 * k * q, z * k / size, r.w);
            vec3 c3 = mirrorShine(mirrorPhoto(u, mean), mean);
            // the cut edge catches the light, the piece is a little rounded towards it
            float rim = exp(-abs(e + 0.006) / 0.0045), round_ = 1.10 - 0.30 * dot(q, q);
            vec3 own = c3 / max(max(c3.r, max(c3.g, c3.b)), 0.05);
            c3 = c3 * round_ + mix(own, vec3(1.0), 0.3) * 0.55 * rim;
            c3 *= loss * (0.78 + 0.55 * band) * (1.0 + 0.35 * clamp(audioKick, 0.0, 1.0) * exp(-1.2 * z));
            c3 = mix(deep, c3, far);
            float solid = mix(1.0, 0.62, glassP);
            col += left * on * solid * c3 * mix(1.0, 1.25, glassP);
            left *= 1.0 - on * solid;
        }
        if (left < 0.015) break;
    }
    col += left * deep;
    finish(mirrorVoices(col, seen, axis, axis.z));
}
