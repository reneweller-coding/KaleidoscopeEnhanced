//@doc
 * @brief PRINT GALLERY CONFORMAL LOOP: Escher's print gallery: a picture that contains itself, by a conformal map that is zoom and turn at the same time; the photo winds in a spiral towards the middle, each turn smaller and continuing the picture.  In log-polar coordinates the plane is turned and
 * stretched (a multiplication by a complex number) so that one turn of the angle moves whole periods of the log radius;
 * the photo goes in and out again in every period, so it closes round the middle and continues itself without a border.
 *
 * Audio Reactivity (structure, not only light):
 *   audioSpread  -> the number of turns of the spiral (smoothed)
 *   audioAdvance -> the picture winds inwards (integrated)
 *
 * Knobs: sizeP (the zoom ratio of one turn), hueP.
//@params sizeP
//@audio audioSpread audioAdvance
//@body
/**  The photo through the gallery's map.
 *
 * @param w      The place in log-polar coordinates: log radius, angle. (in)
 * @param L      The log of the zoom from the photo's rim to its middle. (in)
 * @param turns  How many periods one turn of the angle passes (whole, or the picture does not close). (in)
 * @param wind   The way inwards. (in)
 *
 * @return
 *   The photo's colour.
 **/
vec3 gallery(vec2 w, float L, float turns, float wind)
{
    float k = L * turns / 3.14159265;                          // a period is 2 L: in and out again
    vec2 z = vec2(w.x + k * w.y - wind, w.y - k * w.x);
    float depth = L * abs(fract(z.x / (2.0 * L)) * 2.0 - 1.0);
    vec2 uv = exp(-depth) * vec2(cos(z.y), sin(z.y)) * 0.85 + 0.5;
    return imgLod(abs(fract(uv * 0.5) * 2.0 - 1.0), 0.6);
}
void main()
{
    vec2 p = screenP();
    float r = length(p) + 1e-4;
    float th = atan(p.y, p.x);
    float L = log(3.0 + 5.0 * clamp(sizeP, 0.0, 1.0));
    float wind = 0.012 * audioAdvance + 0.02 * sceneTime;
    vec2 w = vec2(log(r), th);
    // one turn or two, the wide sound fading the second spiral in
    vec3 c = mix(gallery(w, L, 1.0, wind), gallery(w, L, 2.0, wind), smoothstep(0.35, 0.75, clamp(audioSpread, 0.0, 1.0)));
    finish(c * 1.1 * smoothstep(0.0, 0.03, r));
}
