//@doc
 * @brief SPIRAL HALFTONE LINE: a single spiral whose line width follows the photo (spiral halftone); the spiral turns, and its pitch sways slowly.  An Archimedean spiral wound out of the middle of the picture, drawn in dark ink with a width that grows where the photo is dark; the pitch sways slowly, so the
 * turns draw nearer and farther.
 *
 * Audio Reactivity (structure, not only light):
 *   (the pitch no longer follows the spread: 04.12.2026)
 *   audioAdvance -> the spiral turns (integrated)
 *
 * Knobs: sizeP (the line's strength), hueP.
//@params sizeP
//@audio audioAdvance
//@body
void main()
{
    vec2 p = screenP();
    float r = length(p) + 1e-4;
    float th = atan(p.y, p.x);
    // A fixed pitch with a slow sway: on the spectrum's spread the spiral -- a hundred turns to the edge -- ran by
    // whole turns at the edge from frame to frame (r / pitch; a jump on the catalogue bench with the event piece,
    // 04.12.2026).
    float pitch = 0.018 + 0.002 * sin(0.04 * sceneTime);
    float s = r / pitch - th / 6.2831853 - 0.02 * audioAdvance - 0.03 * sceneTime;
    float fr = abs(fract(s) - 0.5) * 2.0;
    vec3 c = imgLod(p * 0.85 + 0.5, 1.0);
    float dark = clamp(1.0 - luma(c) * 1.1, 0.0, 1.0);
    float w = (0.05 + 0.9 * dark) * (0.6 + 0.6 * clamp(sizeP, 0.0, 1.0));
    float line = 1.0 - smoothstep(w - 0.1, w, fr);
    vec3 paper = vec3(0.95, 0.93, 0.88);
    paper = groundOf(p, paper, 0.9);
    vec3 ink = mix(vec3(0.04, 0.04, 0.06), c * 0.3, 0.35);
    finish(mix(paper, ink, line));
}
