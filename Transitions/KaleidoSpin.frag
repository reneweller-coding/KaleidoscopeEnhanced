#version 330 core
/*****************************************************************************\
 *                              KaleidoSpin.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Spinning 8-mirror kaleido fold: an 8-fold rosette that also rotates carries the frame through the blend.
 *
 *  Scene TRANSITION shader (Transitions/): blends the outgoing scene
 *  (tex0) into the incoming one (tex1) over one cross-fade.
 *  interpolation: 1 = old scene fully visible .. 0 = new scene.
 *  Extracted from the former FxPlain.frag 28-style library.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.


const float Pi = 3.14159265358979; ///< Pi.

/**  Folds a centred coordinate into one mirrored sector.
 *
 * @param c      The centred coordinate. (in)
 * @param sides  Number of sectors. (in)
 *
 * @return
 *   The folded coordinate.
 **/
vec2 kaleidoT( vec2 c, float sides )
{
    float a = atan( c.y, c.x );
    float r = length( c );
    float seg = Pi / sides;
    a = mod( a + Pi, 2.0 * seg ) - seg;
    a = abs( a );
    return vec2( cos( a ), sin( a ) ) * r;
}

/**  Mixes two RGBA values with a clamped weight.
 *
 * @param a  The value at weight 0. (in)
 * @param b  The value at weight 1. (in)
 * @param w  The weight; clamped to 0..1. (in)
 *
 * @return
 *   The mixed value.
 **/
vec4 blend4( vec4 a, vec4 b, float w )
{
    return mix( a, b, clamp( w, 0.0, 1.0 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = gl_FragCoord.xy / resolution;
    float d = 1.0 - interpolation; // transition progress 0..1
    // No beat surge any more: pushing the progress forward on every beat
    // made the geometry jump in time with the music (speed pass 14.09.2026).
    float mid = sin( Pi * d ); // 0 at both ends, 1 mid-transition
    // (squared since 04.12.2026: it rises from the ends with no slope -- as sin() it was steepest exactly there,
    // and what it gates set off at its full pace in the first frame of the fade)
    mid *= mid;
    // mid follows the progress only: a rotation, zoom or push that breathes with
    // the music is what the no-shake rule forbids, however slow the envelope.
    float aspect = resolution.x / resolution.y;
    vec2  cc = p - 0.5; // centred, aspect-corrected
    cc.x *= aspect;
    vec2  p0 = p, p1 = p; // sample coords old / new
    float w1 = d;         // weight of the NEW scene
    float dark = 1.0;     // optional dip factor

    float a = d * 1.2;
    vec2  rc = mat2( cos( a ), -sin( a ), sin( a ), cos( a ) ) * cc;
    vec2  f = kaleidoT( rc, 8.0 );
    f.x /= aspect;
    vec2 pf = mix( p, clamp( f + 0.5, 0.0, 1.0 ), mid * 0.9 );
    p0 = pf;
    p1 = pf;

    vec4 c0 = texture( tex0, p0 );
    vec4 c1 = texture( tex1, p1 );
    fragColor = blend4( c0, c1, w1 ) * dark;
}
