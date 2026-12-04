#version 330 core
/*****************************************************************************\
 *                              Push.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Push: the incoming scene shoves the old one out to the left, film-splice style.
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
    float mid = sin( Pi * d ); // 0 at both ends, 1 mid-transition
    // (squared since 04.12.2026: it rises from the ends with no slope -- as sin() it was steepest exactly there,
    // and what it gates set off at its full pace in the first frame of the fade)
    mid *= mid;
    // mid follows the progress only: a rotation, zoom or push that breathes with
    // the music is what the no-shake rule forbids, however slow the envelope.
    vec2  p0 = p, p1 = p; // sample coords old / new
    float w1 = d;         // weight of the NEW scene
    float dark = 1.0;     // optional dip factor

    // (the frame moves with the progress eased in and out since 04.12.2026: straight in d it set off at its full
    // pace in the first frame of the fade and stopped dead in the last)
    float de = d * d * ( 3.0 - 2.0 * d );
    float xs = p.x + de;
    p0 = vec2( clamp( xs, 0.0, 1.0 ), p.y );
    p1 = vec2( clamp( xs - 1.0, 0.0, 1.0 ), p.y );
    // Seam softness windowed by mid: a soft seam sitting exactly on the
    // frame edge at d=0/d=1 would otherwise leak the other scene there.
    float e = 0.015 * mid + 1e-4;
    w1 = smoothstep( 1.0 - e, 1.0 + e, xs );

    vec4 c0 = texture( tex0, p0 );
    vec4 c1 = texture( tex1, p1 );
    fragColor = blend4( c0, c1, w1 ) * dark;
}
