//@doc
 * @brief COLOUR LAMELLAE: three pictures on one relief.  Thin coloured fins stand upright on a painted ground; the first
 * picture is painted on the ground between them, the second on their left sides, the third on their right sides.  Which
 * of them is seen depends on the angle of view alone, and that changes over the plane and with the eye that wanders
 * before it: large shapes come out of the strips, mix with others and vanish.  The fins let light through, so each
 * throws its colour on the ground beside it, and there colours stand that nobody painted.  The geometry is true: every
 * ray is followed from the eye down between the fins.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance  -> the shapes of the three pictures glide (integrated)
 *   audioBassSlow -> the fins rise, and hide more of the ground
 *   audioSwell    -> the shapes grow
 *
 * Knobs: pitchP (how close the fins stand), heightP (how high they are), slantP (how far the fins lean on the wall), hueP.
//@params pitchP heightP slantP
//@audio audioSwell audioBassSlow
//@body
/**  The hue the scene's flat colours are built on: one rolled for each appearance, pulled toward the hue of the picture's
 * mean by no more than a ninth of the circle.  The pull goes by the sine of the way between the two hues: nothing when
 * they are the same or opposite, so it never flips.  famHue() beside a mirror world works the same way about the hue knob;
 * here the hue is the appearance's own and the harmony moves it only a little, since every colour of the frame hangs on it.
 *
 * @return
 *   The hue in turns, 0..1.
 **/
float steadyHue()
{
    vec3  a = textureLod(tex0, vec2(0.5), 9.0).rgb, b = textureLod(tex1, vec2(0.5), 9.0).rgb;
    float own = 6.2831853 * fract(7.3 * pitchP) + 0.35 * sin(hueP);
    float pull = interpolation * smoothstep(0.03, 0.3, satOf(a)) * sin(6.2831853 * hue_of(a) - own)
               + (1.0 - interpolation) * smoothstep(0.03, 0.3, satOf(b)) * sin(6.2831853 * hue_of(b) - own);
    return fract((own + 0.7 * pull) / 6.2831853 + 2.0);
}

/**  One of the three pictures: large flat shapes that glide.  Like the ground of a print it holds only pure colours; two of
 * them take turns from fin to fin, and the eye mixes them.  Every picture has shapes and ground in opposite hues, one
 * light and one dark: whichever of the three wins the frame, the frame is never of one colour.
 *
 * @param q     The place on the wall. (in)
 * @param which The picture: 0 the ground, 1 the left sides, 2 the right sides. (in)
 * @param odd   0 or 1: which of the two colours this strip has. (in)
 * @param way   How far the shapes have glided. (in)
 * @param h     The family's hue. (in)
 * @param grow  How large the shapes are, about 1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 paintedAt(vec2 q, int which, float odd, float way, float h, float grow)
{
    float s;
    vec3  a, b;
    if (which == 0) {                                          // rings about wandering middles
        vec2 g = q * 0.95 + vec2(0.11 * way, 0.05 * way);
        g.y += 0.5 * mod(floor(g.x), 2.0);
        vec2 f = fract(g) - 0.5;
        s = smoothstep(0.006, -0.006, abs(length(f) / grow - 0.27) - 0.13);
        a = hsv2rgb(vec3(fract(h + 0.55 + 0.05 * odd), 0.85, 0.2 + 0.25 * odd));
        b = odd > 0.5 ? mix(vec3(1.0, 0.95, 0.85), hsv2rgb(vec3(fract(h + 0.1), 0.6, 1.0)), 0.25) : hsv2rgb(vec3(fract(h + 0.12), 0.85, 1.0));
    } else if (which == 1) {                                   // broad waves
        float w = q.y + 0.14 * sin(3.1 * q.x + 0.5 * way) + 0.16 * way;
        s = smoothstep(-0.03, 0.03, sin(7.5 * w) + 1.2 * (grow - 1.0));
        a = hsv2rgb(vec3(fract(h - 0.05 + 0.07 * odd), 0.92, 0.95 - 0.35 * odd));
        b = odd > 0.5 ? mix(vec3(0.9, 0.97, 1.0), hsv2rgb(vec3(fract(h + 0.45), 0.6, 1.0)), 0.35) : hsv2rgb(vec3(fract(h + 0.45), 0.7, 0.85));
    } else {                                                   // lozenges
        vec2 g = rot2(0.7853982) * q * 1.5 + vec2(-0.13 * way, 0.09 * way);
        vec2 f = abs(fract(g) - 0.5);
        s = smoothstep(0.008, -0.008, max(f.x, f.y) - 0.34 * grow);
        a = hsv2rgb(vec3(fract(h + 0.6 - 0.05 * odd), 0.86, 0.62 - 0.3 * odd));
        b = odd > 0.5 ? hsv2rgb(vec3(fract(h + 0.02), 0.88, 0.95)) : hsv2rgb(vec3(fract(h + 0.11), 0.75, 1.0));
    }
    float l = min(luma(richOf(0.5 + 0.55 * q + vec2(0.31, 0.17) * float(which) + 0.03 * way, 2.6)), 2.0);
    return mix(a, b, s) * (0.74 + 0.36 * l);
}

void main()
{
    vec2  p = screenP();
    float lean = 0.7 * (clamp(slantP, 0.0, 1.0) - 0.5);
    vec2  q = rot2(lean) * p;                                 // the fins stand along q.y
    float pitch = 0.045 + 0.025 * clamp(pitchP, 0.0, 1.0);
    float way = 0.55 * sceneTime + 1.1 * audioAdvance, fh = steadyHue();
    float drift = 0.012 * sceneTime, grow = 0.85 + 0.35 * clamp(audioSwell, 0.0, 1.0);
    float x = q.x + drift;
    float t = 0.16 * sceneTime + 0.2 * audioAdvance;
    vec2  eye = vec2(0.75 * sin(t + 5.0 * pitchP), 0.6);               // before the wall, and how far away
    // the ray's slope: from the eye's place, and from the wall itself, which bends to and fro in long waves
    float m = 0.75 * (q.x - eye.x) / eye.y + 0.85 * sin(2.6 * q.y + 1.9 * q.x + 0.21 * way) + 0.4 * sin(3.7 * q.x - 2.2 * q.y - 0.13 * way);
    m /= sqrt(1.0 + 0.2 * m * m);                              // never so flat that a ray would pass more than five fins
    float tall = pitch * (0.75 + 0.6 * clamp(heightP, 0.0, 1.0) + 0.75 * clamp(audioBassSlow, 0.0, 1.0));
    float thick = 0.09 * pitch, px = 1.0 / resolution.y;
    // the fins a ray may meet, from the top down: the one it meets highest hides all others
    float k0 = floor(x / pitch), side = m > 0.0 ? 1.0 : -1.0;
    float topZ = -1.0, atK = 0.0, soft = 0.0;
    for (int i = 0; i < 5; ++i) {
        float k = m > 0.0 ? k0 - float(i) : k0 + 1.0 + float(i);
        float h = tall;
        float z = (x - k * pitch) / (abs(m) > 1e-3 ? m : side * 1e-3);
        if (z >= 0.0 && z < h && z > topZ) { topZ = z; atK = k; soft = smoothstep(0.0, abs(px / max(abs(m), 0.05)) * 1.5, h - z); }
    }
    // the ground: its own picture, stained by the light that came through the fins on both sides
    float in1 = x / pitch - k0;
    float odd = mod(k0, 2.0);
    vec3  left = paintedAt(vec2(k0 * pitch - drift, q.y), 2, odd, way, fh, grow), right = paintedAt(vec2((k0 + 1.0) * pitch - drift, q.y), 1, 1.0 - odd, way, fh, grow);
    vec3  floor1 = paintedAt(q, 0, odd, way, fh, grow);
    float castLeft = smoothstep(0.75, 0.0, in1), castRight = smoothstep(0.55, 0.0, 1.0 - in1);
    vec3  col = floor1 * (1.0 - 0.45 * castLeft - 0.35 * castRight) + 0.5 * left * castLeft + 0.45 * right * castRight;
    col *= 0.4 + 0.6 * smoothstep(0.0, 0.3, min(in1, 1.0 - in1));
    if (topZ >= 0.0) {
        // a side is painted with its own slice of the picture, so the picture closes up when only sides are seen
        vec3 fin = paintedAt(vec2((atK + side * (topZ / tall - 0.5)) * pitch - drift, q.y), m > 0.0 ? 1 : 2, mod(atK, 2.0), way, fh, grow);
        fin *= 0.35 + 0.85 * smoothstep(0.0, tall, topZ);       // deep down it is darker
        col = mix(col, fin, soft);
    }
    // the fins' upper edges
    float up = (x - m * tall) / pitch, rim = abs(up - floor(up + 0.5)) * pitch;
    col = mix(col, famLight(fh, 0.5, 0.75) * 0.95, smoothstep(0.5 * thick + px, 0.5 * thick - px, rim) * 0.85);
    finish(col);
}
