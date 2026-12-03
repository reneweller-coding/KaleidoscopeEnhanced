#version 330 core
/*****************************************************************************\
 *                              CornsweetPlateaus.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CORNSWEET PLATEAUS: Cornsweet edges: the photo cut into flat plateaus of tone, and at every edge between them a
 *  ramp that darkens on one side and lightens on the other; the eye reads the plateaus as lighter and darker than
 *  they are -- the plateaus themselves are in fact flat.
 *
 *  The edge ramps are made by lifting the difference to the local mean (a difference of tones, Cornsweet's
 *  profile); the colours are the photo's.  The ramps' strength follows the swell of the music, the plateaus drift
 *  slowly across the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the strength of the edge ramps
 *    audioAdvance    -> the plateaus drift (integrated)
 *
 *  Knobs: levelP (how many tone plateaus), hueP.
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
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float levelP; ///< Level knob: how many tone plateaus, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The photo cut into plateaus of tone (its colour kept).
 *
 * @param uv  The place in the photo. (in)
 * @param L   The number of tone levels. (in)
 *
 * @return
 *   The plateau colour.
 **/
vec3 plateau( vec2 uv, float L )
{
    vec3  c = imgLod( uv, 1.5 );
    float l = max( luma( c ), 0.04 );
    return c * ( floor( l * L + 0.5 ) / L / l );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float L = 3.0 + 4.0 * clamp( levelP, 0.0, 1.0 );
    vec2  uv = ( p + 0.04 * vec2( sin( 0.03 * audioAdvance ), cos( 0.025 * audioAdvance ) ) ) * 0.8 + 0.5;
    vec3  q0 = plateau( uv, L );
    vec3  m = q0;
    float rho = 0.028;
    for ( int i = 0; i < 8; ++i )
    {
        float a = 0.785398 * float( i );
        m += plateau( uv + rho * vec2( cos( a ), sin( a ) ), L );
    }
    m /= 9.0;
    float k = 1.4 + 2.2 * clamp( audioSwell, 0.0, 1.0 );
    finish( max( q0 + k * ( q0 - m ), 0.0 ) * 1.05 );
}
