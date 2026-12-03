#version 330 core
/*****************************************************************************\
 *                              MorseDashScreen.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MORSE DASH SCREEN: lines in which the length of the dash is the brightness: the photo is assembled from short
 *  dots and long dashes as in Morse code, the lines running against one another, in the photo's own colours on a
 *  dark ground.
 *
 *  The dash length follows the swell and the lines' direction turns with the phase.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the dashes' length
 *    audioPhase      -> the lines run (alternating directions, integrated)
 *
 *  Knobs: rowsP (how many lines), hueP.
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

uniform float rowsP; ///< Rows knob: how many lines, 0..1.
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
    float t = 0.1 * sceneTime + 0.8 * audioPhase;
    float R = 40.0 + 50.0 * clamp( rowsP, 0.0, 1.0 );
    float row = floor( p.y * R );
    float fy = fract( p.y * R ) - 0.5;
    float dirr = mod( row, 2.0 ) < 0.5 ? 1.0 : -1.0;
    float W = 14.0;
    float x = p.x * W + dirr * t * 0.8;
    float cx = floor( x );
    float fx = fract( x );
    vec2  cp = vec2( ( cx - dirr * t * 0.8 + 0.5 ) / W, ( row + 0.5 ) / R );
    vec3  c = imgLod( cp * 0.8 + 0.5, 1.5 );
    float len = clamp( luma( c ) * ( 0.7 + 0.4 * clamp( audioSwell, 0.0, 1.0 ) ), 0.06, 0.95 );
    float dash = smoothstep( 0.0, 0.05, fx - ( 1.0 - len ) * 0.5 ) * smoothstep( 0.0, 0.05, ( 1.0 + len ) * 0.5 - fx );
    float body = smoothstep( 0.42, 0.28, abs( fy ) );
    vec3  col = vec3( 0.05, 0.05, 0.06 ) + c * 1.25 * dash * body;
    finish( col );
}
