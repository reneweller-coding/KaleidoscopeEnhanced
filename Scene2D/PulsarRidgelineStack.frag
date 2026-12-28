#version 330 core
/*****************************************************************************\
 *                              PulsarRidgelineStack.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PULSAR RIDGELINE STACK: the famous pulsar profile picture: hundreds of pulse profiles in rows on top of each
 *  other, each a soft mountain that hides the one behind it; the photo sets the height of every row, and the phase
 *  of every row glides.
 *
 *  Sixty rows are drawn from the back to the front; each fills itself with black below its ridge and shows a bright
 *  line along the ridge, so the front rows hide the rear ones.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the phases of the rows glide (integrated)
 *    audioSwell   -> the height of the ridges
 *
 *  Knobs: sizeP (the number of rows), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Mirror-repeat in the shader (the engine's textures mirror, the editor's repeat -- doing it here makes both
 * identical).
 *
 * @param uv  The coordinate, any range. (in)
 *
 * @return
 *   The coordinate mirror-repeated into 0..1.
 *
 * Identity inside [0,1].
 **/
vec2 mirrorUV( vec2 uv )
{
    return 1.0 - abs( fract( uv * 0.5 ) * 2.0 - 1.0 );
}
/**  The photo at a mip level: lod 0 is full detail, ~4 a soft field, ~7 broad masses.
 *
 * @param uv   Coordinate in the photo (mirror-repeated outside 0..1). (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 imgLod( vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    return ( interpolation * textureLod( tex0, uv, lod ) + ( 1.0 - interpolation ) * textureLod( tex1, uv, lod ) ).rgb;
}
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
}
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
}
/**  Centred coordinates: y in -0.5..0.5, x scaled by the aspect.
 *
 * @return
 *   The pixel's centred coordinate (y in -0.5..0.5, x scaled by the aspect).
 **/
vec2 screenP()
{
    return ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( resolution.x / resolution.y, 1.0 );
}
/**  House finish: loudness brightness and the soft highlight roll-off.
 *
 * @param col  The scene's colour; written to fragColor after the finish. (in)
 **/
void finish( vec3 col )
{
    col *= 0.9 + 0.2 * audioLevel;
    vec3 t = max( col, 0.0 );
    t /= 1.0 + 0.35 * max( t.r, max( t.g, t.b ) );
    fragColor = vec4( clamp( t, 0.0, 1.0 ), 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    float N = 20.0 + 20.0 * clamp( sizeP, 0.0, 1.0 );
    float amp = 0.12 + 0.12 * clamp( audioSwell, 0.0, 1.0 );
    float xn = p.x / asp * 0.9 + 0.5;
    vec3  col = vec3( 0.02 );
    float lw = 0.0045;
    for ( int i = 0; i < 80; ++i )
    {
        float fi = float( i );
        if ( fi >= N )
            break;
        float yb = 0.46 - 0.84 * fi / N;
        float ph = 0.05 * sin( 0.03 * audioAdvance * ( 0.5 + 0.1 * fi ) + 0.5 * fi + 0.04 * sceneTime );
        vec3  c = richOf( vec2( xn + ph, 0.15 + 0.7 * fi / N ), 2.0 );
        float prof = pow( min( luma( richOf( vec2( xn + ph, 0.3 + 0.4 * fi / N ), 4.6 ) ), 1.4 ), 1.5 );
        float H = yb + amp * prof;
        if ( p.y < H )
            col = c * 0.16;
        float d = abs( p.y - H );
        float ln = 1.0 - smoothstep( lw * 0.5, lw * 1.6, d );
        if ( ln > 0.0 )
            col = mix( col, mix( vec3( 1.0 ), mix( vec3( luma( c ) ), c, 1.4 ), 0.7 ) * ( 0.7 + 0.7 * prof ), ln );
    }
    finish( col * 1.1 );
}
