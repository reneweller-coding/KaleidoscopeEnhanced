#version 330 core
/*****************************************************************************\
 *                              SpinZoom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Spin-zoom cross-fade: the old scene twists away while the new one untwists in.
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

    // (the frame moves with the progress eased in and out since 04.12.2026: straight in d it set off at its full
    // pace in the first frame of the fade and stopped dead in the last)
    float de = d * d * ( 3.0 - 2.0 * d );
    float a0 = de * 0.55;            // old twists away
    float a1 = -( 1.0 - de ) * 0.55; // new untwists in
    float z0 = 1.0 + 0.55 * de;
    float z1 = 1.0 + 0.55 * ( 1.0 - de );
    vec2  s0 = mat2( cos( a0 ), -sin( a0 ), sin( a0 ), cos( a0 ) ) * cc;
    vec2  s1 = mat2( cos( a1 ), -sin( a1 ), sin( a1 ), cos( a1 ) ) * cc;
    s0.x /= aspect;
    s1.x /= aspect;
    p0 = clamp( s0 / z0 + 0.5, 0.0, 1.0 );
    p1 = clamp( s1 / z1 + 0.5, 0.0, 1.0 );

    vec4 c0 = texture( tex0, p0 );
    vec4 c1 = texture( tex1, p1 );
    fragColor = blend4( c0, c1, w1 ) * dark;
}
