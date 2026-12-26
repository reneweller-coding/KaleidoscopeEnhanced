//@doc
 * @brief CLING FILM CREASES: clear film over the photo, drawn tight at one point: from there sharp creases run in every direction, bending
 * the light so the photo shifts across each crease and a hard glint runs along it.  The point of tension wanders, more creases
 * crowd in as the music swells.
 *
 * Audio Reactivity (structure, not only light):
 *   audioPhase      -> the point of tension wanders (integrated)
 *   audioSwell      -> how many creases are in view and how hard they bend the light
 *
 * Knobs: creasesP (the base number of creases), reachP (how far they bend the photo), hueP.
//@params creasesP reachP
//@audio audioSwell
//@body
/**  The film with a whole number of creases round its middle, so that the way round ends as it began.
 *
 * @param uv      The point in the photo. (in)
 * @param r       Distance from the middle. (in)
 * @param th      Angle, radians. (in)
 * @param n       Number of creases, whole. (in)
 * @param pull    How far a face shifts the photo. (in)
 * @param sheen   Light on the creases. (in)
 *
 * @return
 *   The colour.
 **/
vec3 film(vec2 uv, float r, float th, float n, float pull, float sheen)
{
    float warp = (valueNoise2(vec2(r * 4.0, 3.1) + 1.6 * vec2(cos(th), sin(th))) - 0.5) * 0.5 * r;
    float arc = th * n / 6.2831853 + warp * 4.0;
    float fr = abs(fract(arc) - 0.5) * 2.0;
    float crease = exp(-pow(fr / 0.05, 2.0)) * smoothstep(0.0, 0.12, r);
    float face = mod(floor(arc), n);
    vec2 off = (hash22(vec2(face, 5.0)) - 0.5) * pull * smoothstep(0.0, 0.5, r);
    return imgLod(uv + off, 0.5) * (0.85 + 0.25 * hash21(vec2(face, 1.0))) + crease * sheen * vec3(1.0, 0.98, 0.95);
}

void main()
{
    vec2 p = screenP();
    vec2 uv = p * 0.8 + 0.5;
    float t = sceneTime * 0.15 + 1.0 * audioPhase;
    vec2 c = 0.3 * vec2(sin(0.7 * t), cos(0.5 * t));
    vec2 d = p - c;
    float r = length(d);
    float th = atan(d.y, d.x);
    float N = 7.0 + 8.0 * clamp(creasesP, 0.0, 1.0) + 4.0 * clamp(audioSwell, 0.0, 1.0);
    // whole numbers of creases, the next one melting in as the swell asks for more
    float pull = 0.02 + 0.07 * clamp(reachP, 0.0, 1.0), sheen = 0.25 + 0.25 * clamp(audioSwell, 0.0, 1.0);
    vec3 col = mix(film(uv, r, th, floor(N), pull, sheen), film(uv, r, th, floor(N) + 1.0, pull, sheen),
                   smoothstep(0.0, 1.0, fract(N)));
    finish(col);
}
