#version 330 core
/*****************************************************************************\
 *                              ClockSweep.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Clock sweep: a soft radial hand sweeps once around the centre, revealing the new scene behind it.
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
    float aspect = resolution.x / resolution.y;
    vec2  cc = p - 0.5; // centred, aspect-corrected
    cc.x *= aspect;
    vec2  p0 = p, p1 = p; // sample coords old / new
    float w1 = d;         // weight of the NEW scene
    float dark = 1.0;     // optional dip factor

    float ang = atan( cc.y, cc.x ) / ( 2.0 * Pi ) + 0.5;
    // (the hand sets off from rest and comes to rest, eased since 04.12.2026: straight in d it swept the widest part of
    // the frame -- toward the far left corner -- at its full pace in the first frames of the fade, six times the
    // motion before it on the bench with the event piece)
    float de = d * d * ( 3.0 - 2.0 * d );
    w1 = smoothstep( ang - 0.035, ang + 0.035, de * 1.07 - 0.035 );

    vec4 c0 = texture( tex0, p0 );
    vec4 c1 = texture( tex1, p1 );
    fragColor = blend4( c0, c1, w1 ) * dark;
}
