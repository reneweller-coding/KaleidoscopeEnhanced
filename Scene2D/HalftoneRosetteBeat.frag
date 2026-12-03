#version 330 core
/*****************************************************************************\
 *                              HalftoneRosetteBeat.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HALFTONE ROSETTE BEAT: a four-colour halftone (cyan, magenta, yellow and black at 15, 75, 0 and 45 degrees)
 *  whose angles glide with time: rosettes and moire form and form again, the dots printed one over another on white
 *  paper in the photo's own colours.
 *
 *  The dot size follows the swell and the screens' angles turn with the music's phase.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the screens' angles glide (integrated)
 *    audioSwell      -> the dots' size
 *
 *  Knobs: fineP (the screen's fineness), inkP (how heavy the ink lies), hueP.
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

uniform float fineP; ///< Fine knob: the screen's fineness, 0..1.
uniform float inkP;  ///< Ink knob: how heavy the ink lies, 0..1.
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
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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
    vec2  uv = p * 0.8 + 0.5;
    float t = 0.04 * sceneTime + 0.3 * audioPhase;
    float N = 55.0 + 70.0 * clamp( fineP, 0.0, 1.0 );
    vec3  c = imgLod( uv, 0.8 );
    float k = 1.0 - max( c.r, max( c.g, c.b ) );
    vec3  cmy = ( 1.0 - c - k ) / max( 1.0 - k, 0.03 );
    float amp = 0.7 + 0.5 * clamp( inkP, 0.0, 1.0 ) + 0.3 * clamp( audioSwell, 0.0, 1.0 );
    vec4  ink = vec4( cmy, k ) * amp;
    vec3  paper = vec3( 0.97, 0.95, 0.9 );
    vec3  col = paper;
    for ( int i = 0; i < 4; ++i )
    {
        float base = i == 0 ? 0.2618 : ( i == 1 ? 1.309 : ( i == 2 ? 0.0 : 0.7854 ) );
        float a = base + 0.5 * sin( 0.7 * t + float( i ) );
        vec2  f = fract( rot2( a ) * p * N ) - 0.5;
        float cov = i == 0 ? ink.x : ( i == 1 ? ink.y : ( i == 2 ? ink.z : ink.w ) );
        float dt = smoothstep( 0.08, -0.08, length( f ) - 0.62 * sqrt( clamp( cov, 0.0, 1.0 ) ) );
        vec3  ink_col = i == 0 ? vec3( 0.0, 0.62, 0.86 )
                               : ( i == 1 ? vec3( 0.9, 0.1, 0.5 )
                                          : ( i == 2 ? vec3( 1.0, 0.9, 0.0 ) : vec3( 0.08, 0.08, 0.1 ) ) );
        col *= mix( vec3( 1.0 ), ink_col, dt * 0.92 );
    }
    finish( col * 1.08 );
}
