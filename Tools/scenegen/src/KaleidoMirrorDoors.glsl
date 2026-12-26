//@doc
 * @brief KALEIDO MIRROR DOORS: mirrors one can walk through.  The heart of every star is an opening, and behind it lies
 * another world with a field of stars of its own, in whose hearts the next world waits.  The eye glides slowly
 * through the opening in the middle: it grows beyond the picture's edge, and the stars that stood behind it are all around.
 * There is no last door.  The worlds are two running scenes of the show in turn, or two photos.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance     -> the way through the doors (integrated)
 *   audioPhase       -> the pictures turn behind the mirrors (integrated)
 *   audioHarmAdvance -> chord changes carry the chambers on to another part of the pictures (integrated)
 *   audioSwell       -> the light that falls out of the doors
 *   voiceP           -> the voices' roles behind the mirrors (mirrorVoices())
 *
 * Knobs: tubeP (the stars: six, eight or twelve points), doorP (how wide the doors are), pieceP (how much of a picture a
 * star shows), hueP.
//@params tubeP doorP pieceP
//@audio audioSwell audioHarmAdvance
//@body
void main()
{
    vec2 p = screenP();
    int tube = int(min(floor(3.0 * tubeP), 2.0));
    float points = tube == 0 ? 6.0 : tube == 1 ? 8.0 : 12.0;
    const float Zoom = 1.9459101;                                                  // every world is seven times as large as the next: ln 7
    float way = (0.085 * sceneTime + 0.9 * sceneAdvance) / Zoom, world = floor(way), f = way - world;
    float open = mix(0.36, 0.45, doorP) * (tube == 0 ? 1.1 : 1.0), big = 0.40 * exp(Zoom * f), turn = 0.010 * sceneTime;
    vec4 r = mirrorMove(mirrorRay(p), 1.0 / big, turn, vec2(0.0));
    vec3 axis = mirrorAxis(tube, 1.0), light = vec3(0.0), mean = vec3(0.2);
    float shade = 1.0, deep = -f;
    vec2 even = vec2(0.0171, 0.0143) * sceneTime + 0.3 * audioHarmAdvance + 6.28 * vec2(doorP, pieceP);
    for (int i = 0; i < 4; ++i) {
        r = mirrorTriangle(vec4(r.xyz, 0.0), tube, 1.0);
        float l = length(r.xy), a = atan(r.y, r.x), rim = open * (1.0 + 0.10 * cos(points * a));
        float px = r.z / resolution.y, in1 = 1.0 - smoothstep(rim - px, rim + px, l);     // 1 in the doorway
        if (in1 < 1.0 || i == 3) {
            // the wall of this world: the one picture for the even worlds, the other for the odd ones
            float odd = mod(world + float(i), 2.0);
            vec2 w = even + 2.4 * odd;
            float s = 0.26, k = mirrorPiece(s, pieceP), t = 0.022 * sceneTime * (1.0 - 2.0 * odd) + 0.15 * audioPhase;
            vec4 u = mirrorChamber(r, axis, k, t, w);
            vec3 c;
            if (odd < 0.5) {
                mean = mirrorSeen(mirrorMean(), k, w);
                c = mirrorShine(mirrorPhoto(u, mean), mean);
            } else {
                c = mirrorOther(u);
                mean = mirrorShine(imgB(vec2(0.5), 10.0), imgB(vec2(0.5), 10.0));
            }
            c = mirrorVoices(c, r, axis, s);
            // the door's frame: a bright edge, and the shadow of the wall on what lies behind it
            float edge = (l - rim) / open;
            c *= 1.0 + (0.7 + 0.9 * audioSwell) * exp(-edge * edge / 0.006) + 0.25 * exp(-max(edge, 0.0) / 0.25);
            float far = pow(0.80, max(deep + 1.0, 0.0)) * (0.35 + 0.65 * smoothstep(3.0, 2.0, deep + 1.0));
            light += shade * (1.0 - (i == 3 ? 0.0 : in1)) * c * far;
        }
        shade *= in1 * (0.45 + 0.55 * smoothstep(0.0, 0.30, 1.0 - l / rim));
        if (shade <= 0.0) break;
        r = vec4(7.0 * r.xy, 7.0 * r.z, 0.0);
        deep += 1.0;
    }
    finish(light);
}
