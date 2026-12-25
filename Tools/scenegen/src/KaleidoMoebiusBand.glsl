//@doc
 * @brief KALEIDO MOEBIUS BAND: a flight along a wide Moebius band.  The band twists half a turn over its length, so after one
 * round its left edge is the right one, and the road ahead rolls slowly over as the eye follows it.  It is paved with the
 * field of a 45-45-90 kaleidoscope, stars of eight and of four; mirrors run along its middle and its edges, so the pattern
 * closes after the round.  Below lies the night with the same photo far away.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance -> the flight along the band (integrated)
 *   audioPhase   -> the photo turns behind the mirrors (integrated)
 *   audioSwell   -> the band's edges glow
 *
 * Knobs: widthP (the band's width), heightP (how high the eye flies above it), pieceP (how much of the photo is in a star), hueP.
//@params widthP heightP pieceP
//@audio audioSwell audioSpectrumSlow[32]
//@body
/** The length of a half twist. */
const float Half = 14.0;

void main()
{
    vec2 p = screenP();
    float w = mix(1.7, 2.5, widthP), high = mix(0.75, 1.15, heightP), s0 = 0.35 * sceneTime + 1.6 * audioAdvance, a0 = 3.14159265 * s0 / Half;
    vec3 up = vec3(-sin(a0), cos(a0), 0.0), rt = vec3(cos(a0), sin(a0), 0.0), o = up * high + vec3(0.0, 0.0, s0);
    vec3 d = normalize(vec3(0.0, 0.0, 1.0) + rt * p.x + up * (p.y - 0.30));
    float t = 0.0, hit = 0.0, side = 0.0;
    for (int i = 0; i < 90; ++i) {
        vec3 x = o + t * d;
        float a = 3.14159265 * x.z / Half;
        vec2 c = vec2(cos(a), sin(a));
        side = dot(x.xy, c);
        float e = max(abs(dot(x.xy, vec2(-c.y, c.x))), abs(side) - w);
        if (e < 0.0015 * t + 0.001) { hit = 1.0; break; }
        t += max(0.62 * e, 0.004);
        if (t > 34.0) break;
    }
    vec3 mean = mirrorMean(), warm = mirrorShine(mirrorTap(vec2(0.5), 7.0), mean), col;
    vec2 wander = vec2(0.0173, 0.0141) * sceneTime + 6.28 * vec2(widthP, pieceP);
    float turn = 0.02 * sceneTime + 0.15 * audioPhase, k = mirrorPiece(0.30, mix(0.3, 1.0, pieceP));
    // the night below: a wide rosette, dim
    vec4 r = mirrorWedge(vec4(rot2(0.012 * sceneTime) * p, 1.0, 0.0), 6.0);
    vec3 axis = vec3(0.50, 0.20, 0.57);
    col = mirrorShade(mirrorShine(mirrorPhoto(mirrorChamber(r, axis, 0.42, -turn, wander + 2.0), mean), mean), mean, 0.16);
    if (hit > 0.5) {
        vec3 x = o + t * d;
        float a = 3.14159265 * x.z / Half, slope = 3.14159265 / Half * side, size = 0.5 * w;
        vec3 n = normalize(vec3(-sin(a), cos(a), -slope));
        float to = max(abs(dot(n, d)), 0.05), band = audioSpectrumSlow[int(clamp(1.2 * t, 0.0, 30.0))];
        // a cell is half as long as the band is wide, and a whole number of them fits the half twist
        float along = Half / max(floor(Half / w + 0.5), 1.0) * 0.5;
        r = mirrorTriangle(vec4(x.z / along, side / size, t / (size * sqrt(to)), 0.0), 1, 1.0);
        axis = mirrorAxis(1, 1.0);
        vec3 c = mirrorShine(mirrorPhoto(mirrorChamber(r, axis, k, turn, wander), mean), mean);
        float edge = (w - abs(side)) / t;
        c *= (0.35 + 0.75 * pow(to, 0.6)) * (0.85 + 0.5 * band);
        c += warm / max(max(warm.r, max(warm.g, warm.b)), 0.05) * exp(-edge / 0.004) * (0.35 + 0.8 * audioSwell);
        col = mix(col, c, exp(-0.055 * t));
    }
    finish(col * 1.1);
}
