//@doc
 * @brief FAREY IDEAL TRIANGLES: the Farey diagram in the upper half-plane: ideal triangles between fractions, each the same hyperbolic triangle seen under the modular group, in every one the photo, ever narrower toward the real axis
 * at the bottom of the picture where the fractions crowd.  The picture is the modular tessellation: every point is moved back into the fundamental domain by translations and inversions, and the photo is read there; thin bright lines
 * are the domain's walls.  The domain's translation wanders with the drive of the music, the depth of the reduction follows the spectral spread.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance    -> the half-plane slides along the real axis (integrated)
 *   audioSpread     -> the depth of the reduction (finer triangles fading in)
 *
 * Knobs: scaleP (the scale of the half-plane), hueP.
//@params scaleP
//@audio audioSpread
//@body
/**  The picture of one state of the reduction: the photo in the reduced point, the triangles' walls and their turn.
 *
 * @param z      The reduced point in the half-plane. (in)
 * @param flip   How many inversions the reduction took (its parity shades the triangle). (in)
 * @param steps  How many steps the reduction took (the photo's level of detail). (in)
 *
 * @return
 *   The colour.
 *
 * One function for both pictures of the level that fades in (main()): the modulation moves each number of the source
 * on its own (ShaderModScan), and written out twice only one copy moved -- the two pictures differed by it, and the
 * picture jumped whenever a level came or went (ChairTilingZoom on the review bench: the whole frame 18 % brighter
 * from one frame to the next, 03.12.2026).
 **/
vec3 fareyShown(vec2 z, float flip, float steps)
{
    z.x -= floor(z.x + 0.5);
    float wall = min(abs(abs(z.x) - 0.5), abs(length(z) - 1.0));
    vec2 uv = vec2(0.5 + z.x * 0.9, 0.5 - (z.y - 1.3) * 0.5);
    return imgLod(uv, 0.8 + 0.1 * steps) * (0.85 + 0.15 * mod(flip, 2.0)) + 0.35 * smoothstep(0.02, 0.0, wall);
}

void main()
{
    vec2 p = screenP();
    float sc = 1.2 + 2.5 * clamp(scaleP, 0.0, 1.0);
    vec2 z = vec2(p.x * sc + 0.05 * audioAdvance + 0.01 * sceneTime, (p.y + 0.5 + 0.01) * sc);
    float flip = 0.0;
    float steps = 0.0;
    // The last step of the reduction fades in (wLast): the picture one step short of it is kept and mixed with it.
    // As a whole number of steps (6 + int(8.0 * spread)) the deepest triangles came and went from one frame to the
    // next whenever the sound's spread crossed an eighth (02.12.2026).
    // (Eight levels over the spread's range, as ever.  A first version of the fade showed three frames at 26 times
    // their neighbourhood in 21 s on the review bench and was taken for the spread moving too fast; it was the
    // modulation moving one of two copies of a number -- see fareyShown().)
    float D = 6.0 + 8.0 * clamp(audioSpread, 0.0, 1.0);
    vec2 zPar = z;
    float flipPar = 0.0;
    float stepsPar = 0.0;
    float wLast = 1.0;
    for (int i = 0; i < 14; ++i) {
        float w = clamp(D - float(i), 0.0, 1.0);
        if (w <= 0.0) break;
        zPar = z; flipPar = flip; stepsPar = steps; wLast = w;
        z.x -= floor(z.x + 0.5);
        float n2 = dot(z, z);
        if (n2 < 1.0) { z = vec2(-z.x, z.y) / n2; flip += 1.0; }
        steps += 1.0;
    }
    float depth = smoothstep(0.0, 0.05, p.y + 0.5);
    vec3 shown = fareyShown(z, flip, steps);
    if (wLast < 1.0) shown = mix(fareyShown(zPar, flipPar, stepsPar), shown, wLast);
    finish(shown * mix(0.5, 1.1, depth));
}
