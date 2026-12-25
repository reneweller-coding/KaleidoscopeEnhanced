//@doc
 * @brief PYTHAGOREAN COMMA SPIRAL: the spiral of fifths: twelve pure fifths exceed seven octaves by the Pythagorean comma, so the spiral does not close; the picture shows a spiral of photo strips that does not quite meet itself, and the gap wanders.  Where the end misses the beginning,
 * by a fraction of a strip that follows the tension of the harmony, the strips of one round dissolve into the next one's.
 *
 * Audio Reactivity (structure, not only light):
 *   audioHarmAdvance -> the size of the gap (the comma) swells and fades with the harmony (integrated)
 *   audioAdvance     -> the spiral turns
 *
 * Knobs: sizeP (the width of the strips), hueP.
//@params sizeP
//@audio audioAdvance audioHarmAdvance
//@body
/**  The spiral of strips.
 *
 * @param p    The point. (in)
 * @param r    Its distance from the middle. (in)
 * @param th   Its angle (any round of it). (in)
 * @param gap  How much a round is longer than a turn. (in)
 * @param N    The number of strips a round. (in)
 *
 * @return
 *   The colour.
 **/
vec3 strips(vec2 p, float r, float th, float gap, float N)
{
    float psi = (th / 6.2831853) * (1.0 + gap) - 0.55 * log(r / 0.05) + 0.012 * audioAdvance + 0.01 * sceneTime;
    float m = floor(psi * N);
    float fr = fract(psi * N);
    float line = smoothstep(0.0, 0.07, fr) * (1.0 - smoothstep(0.93, 1.0, fr));
    vec2 sh = 0.012 * m * vec2(cos(0.7 * m), sin(0.7 * m));
    return imgLod(rot2(0.04 * m) * p * 0.85 + 0.5 + sh, 0.6) * (0.3 + 0.7 * line);
}
void main()
{
    vec2 p = screenP();
    float r = length(p) + 1e-4;
    float th = atan(p.y, p.x);
    float comma = 0.12 + 0.12 * sin(0.15 * audioHarmAdvance + 0.04 * sceneTime);
    float N = 12.0 - 4.0 * clamp(sizeP, 0.0, 1.0);
    // on the way to the left the next round's strips come in, so nothing tears where the angle starts over
    vec3 c = strips(p, r, th, comma, N);
    float over = smoothstep(1.9, 3.1, th);
    if (over > 0.0) c = mix(c, strips(p, r, th - 6.2831853, comma, N), over);
    float fade = smoothstep(0.02, 0.07, r);
    finish(c * fade * 1.2);
}
