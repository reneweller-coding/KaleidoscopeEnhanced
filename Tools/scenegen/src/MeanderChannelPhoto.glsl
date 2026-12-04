//@doc
 * @brief MEANDER CHANNEL PHOTO: the photo flowing through a meandering channel: its coordinates (along, across) lay the picture in loops, and in the middle it runs faster than at the bank.  The photo is the dye in the flow: every pixel gathers the photo along its own streamline
 * (a line-integral convolution, the smear's length breathing with the swell), so the flow is seen as silk, flags and marbling of the
 * photo's own colours over the whole picture.
 *
 * Audio Reactivity (structure, not only light):
 *   audioSwell      -> the smear's length: the photo runs out into the flow as the music swells
 *   audioAdvance    -> the meander wave travels and the flow runs (integrated); audioSwell sets the bend's depth
 *
 * Knobs: lengthP (the base smear length), scaleP (the flow's scale), hueP.
//@params lengthP scaleP
//@audio audioSwell audioAdvance
//@body

/**  The flow: the photo flowing through a meandering channel
 *
 * @param p   The place (screen units, y -0.5..0.5). (in)
 * @param t   The flow clock. (in)
 * @param ch  The channel (unused: all colours follow the same flow). (in)
 *
 * @return
 *   The velocity.
 **/
vec2 licVel(vec2 p, float t, int ch)
{
    vec2 q = p * (1.8 + 3.0 * clamp(scaleP, 0.0, 1.0));
    return vec2(1.0, 0.0);
}
void main()
{
    vec2 p = screenP();
    float t = sceneTime * 0.3 + 3.0 * audioAdvance;
    float sw = clamp(audioSwell, 0.0, 1.0);
    float len = (0.1 + 0.32 * clamp(lengthP, 0.0, 1.0)) * (0.5 + 0.9 * sw);
    float bend = 0.12 + 0.12 * sw;
    float yc = bend * sin(2.6 * p.x - 0.15 * t);
    float n = p.y - yc;
    float u = max(1.0 - (n / 0.4) * (n / 0.4), 0.0);
    // The flow carries the photo in two layers that start over in turn, half a period apart, and cross-fade:
    // each runs for six units of the clock at most.  (Carried by the whole clock, the middle had run hundreds of
    // units further than the bank after some minutes: the photo was drawn into streaks, and the meander's travel
    // and the swell's bend moved a place across them by the clock times the change -- a new picture within a
    // frame, worse the longer the scene ran; 03.12.2026.)
    float v = 0.1 * u;                                   // what the middle runs ahead of the bank
    float ph1 = fract(t / 6.0), ph2 = fract(t / 6.0 + 0.5);
    vec3 c1 = licSmear(vec2(p.x - v * 6.0 * ph1 - 0.01 * t, n * 1.2), t, len, 0);
    vec3 c2 = licSmear(vec2(p.x - v * 6.0 * ph2 - 0.01 * t + 0.37, n * 1.2), t, len, 0);
    vec3 colS = mix(c1, c2, smoothstep(0.0, 1.0, abs(2.0 * ph1 - 1.0)));   // 1 where layer 1 starts over
    finish(colS * 1.05);
}
