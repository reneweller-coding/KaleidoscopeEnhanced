#version 330 core
/*****************************************************************************\
 *                              BlurThrough.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Blur-through: both scenes melt through a soft-focus dip and resolve into the new one.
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

    vec2 px = ( 4.0 + 10.0 * mid ) / resolution;
    vec4 a = ( texture( tex0, p )
               + texture( tex0, p + vec2( px.x, px.y ) )
               + texture( tex0, p + vec2( -px.x, px.y ) )
               + texture( tex0, p + vec2( px.x, -px.y ) )
               + texture( tex0, p + vec2( -px.x, -px.y ) ) )
             * 0.2;
    vec4 b = ( texture( tex1, p )
               + texture( tex1, p + vec2( px.x, px.y ) )
               + texture( tex1, p + vec2( -px.x, px.y ) )
               + texture( tex1, p + vec2( px.x, -px.y ) )
               + texture( tex1, p + vec2( -px.x, -px.y ) ) )
             * 0.2;
    vec4 sharp = blend4( texture( tex0, p ), texture( tex1, p ), d );
    fragColor = mix( sharp, blend4( a, b, d ), mid );
}
