//@doc
 * @brief POLAR GRATING PETALS: a grating in polar coordinates -- an angular and a radial frequency -- modulated by the photo: a pattern of
 * petals in whose blades the photo stands; its brightness bends the lines so the picture is drawn in their wavering.
 *
 * Audio Reactivity (structure, not only light):
 *   audioHarmAdvance -> the petal count steps along with the key (cross-faded, integrated)
 *   audioSwell      -> the radial frequency and the photo's bend
 *   audioAdvance    -> the pattern turns and runs outward (integrated)
 *
 * Knobs: petalsP (the base petal count), radialP (the base radial frequency), hueP.
//@params petalsP radialP
//@audio audioSwell audioHarmAdvance
//@body
void main()
{
    vec2 p = screenP();
    vec2 uv = p * 0.8 + 0.5;
    float t = sceneTime * 0.2 + 1.5 * audioAdvance;
    float nf = 5.0 + 10.0 * clamp(petalsP, 0.0, 1.0);
    // The count of petals rises and falls with the harmony (by up to four), and between two counts the two
    // gratings are mixed as pictures.  Until 03.12.2026 the count stayed n and the fraction of the next one wrapped:
    // ( 1 - fr ) * n * th + fr * ( n + 1 ) * th went from n + 1 petals back to n in one frame at every wrap (21 times
    // its neighbourhood on the catalogue bench), and a fractional count tore the grating along the angle's seam.
    float m = nf + 4.0 * (0.5 - 0.5 * cos(0.15 * audioHarmAdvance));
    float n = floor(m);
    float fr = smoothstep(0.55, 1.0, fract(m));
    float th = atan(p.y, p.x);
    float r = length(p);
    float L = luma(imgLod(uv, 1.5));
    float F = 3.0 + 9.0 * clamp(radialP, 0.0, 1.0) + 4.0 * clamp(audioSwell, 0.0, 1.0);
    float ph = 6.2831853 * (F * r - 0.3 * t) + 3.0 * (0.5 + clamp(audioSwell, 0.0, 1.0)) * L + 0.4 * t;
    float g = mix(0.5 + 0.5 * cos(ph + n * th), 0.5 + 0.5 * cos(ph + (n + 1.0) * th), fr);
    vec3 col = imgLod(uv, 0.5) * (0.3 + 0.9 * g);
    finish(col);
}
