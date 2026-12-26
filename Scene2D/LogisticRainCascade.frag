#version 330 core
/*****************************************************************************\
 *                              LogisticRainCascade.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LOGISTIC RAIN CASCADE: the logistic map as rain: every column of the photo iterates with its own parameter that
 *  rises from left to right; the photo shows where it becomes a limit cycle and where chaos, as stripes from calm
 *  to flickering.
 *
 *  The photo's brightness is the start value, the number of iterations runs on slowly (the neighbouring counts are
 *  cross-faded), and the picture is the colour of the photo scaled by the iterate.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the parameter range slides up (over seconds)
 *    audioAdvance -> the number of iterations runs on (integrated)
 *
 *  Knobs: sizeP (the width of the parameter range), hueP.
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

/**  The logistic map iterated n times.
 *
 * @param x  The argument. (in)
 * @param r  The parameter r. (in)
 * @param n  The number of iterations. (in)
 *
 * @return
 *   The iterate.
 **/
float iter( float x, float r, float n )
{
    for ( int i = 0; i < 64; ++i )
    {
        if ( float( i ) >= n )
            break;
        x = r * x * ( 1.0 - x );
    }
    return x;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  q = gl_FragCoord.xy / resolution;
    vec2  p = vec2( ( q.x - 0.5 ) * resolution.x / resolution.y, q.y - 0.5 );
    float w = 0.4 + 0.7 * clamp( sizeP, 0.0, 1.0 );
    float cen = 3.3 + 0.3 * clamp( audioSwell, 0.0, 1.0 ) + 0.1 * sin( 0.02 * sceneTime );
    float r = clamp( cen - 0.5 * w + w * q.x, 2.8, 4.0 );
    vec3  c = imgLod( p * 0.85 + 0.5, 0.6 );
    float x0 = clamp( luma( c ) * 0.9 + 0.05, 0.02, 0.98 );
    // down the cascade and up again: from the 46th step back to the 6th everything was another picture
    float nn = 26.0 - 20.0 * cos( 3.14159265 * ( 0.01 * audioAdvance + 0.015 * sceneTime ) );
    float n0 = floor( nn );
    float f = smoothstep( 0.0, 1.0, fract( nn ) );
    float a = iter( x0, r, n0 );
    float b = iter( x0, r, n0 + 1.0 );
    float v = mix( a, b, f );
    vec3  col = c * ( 0.25 + 1.2 * v ) * ( 0.9 + 0.2 * sin( 40.0 * v ) );
    finish( col * 1.1 );
}
