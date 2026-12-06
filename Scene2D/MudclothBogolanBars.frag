#version 330 core
/*****************************************************************************\
 *                              MudclothBogolanBars.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MUDCLOTH BOGOLAN BARS: bogolan: stripes and signs of mud dye on cotton with white joints; in the picture bars of
 *  dark tone run with a fine drawing from the photo, and their white space breathes.
 *
 *  The marks are cream-coloured dots and dashes whose density follows the brightness of the photo, set in cells of
 *  a few pixels, in the dark mud bars between pale cotton.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the width of the white space between the bars
 *    audioAdvance -> the marks drift slowly (integrated)
 *
 *  Knobs: sizeP (the number of bars), hueP.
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

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
}
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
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
    vec2  fc = gl_FragCoord.xy;
    float px = resolution.y / 270.0;
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    float N = 5.0 + 7.0 * clamp( sizeP, 0.0, 1.0 );
    float xw = p.x / asp + 0.5;
    float k = floor( xw * N );
    float fx = fract( xw * N );
    float wsp = 0.12 + 0.2 * clamp( audioSwell, 0.0, 1.0 ) + 0.04 * sin( 0.2 * sceneTime + k );
    float bar = smoothstep( wsp, wsp + 0.03, fx ) * ( 1.0 - smoothstep( 1.0 - wsp - 0.03, 1.0 - wsp, fx ) );
    float cell = 3.2 * px;
    vec2  g = floor( ( fc + vec2( 0.0, 0.4 * ( 0.05 * audioAdvance + 0.04 * sceneTime ) * 40.0 * px ) ) / cell );
    vec3  c = imgLod( p * 0.85 + 0.5, 0.8 );
    float l = luma( c );
    float hh = hash21( g + k * 13.0 );
    float mark = smoothstep( hh - 0.1, hh + 0.1, l * l * 1.15 );
    float band = 0.5 + 0.5 * sin( p.y * 40.0 + 3.0 * k );
    vec3  mud = vec3( 0.1, 0.065, 0.04 ) + vec3( 0.02 ) * valueNoise2( fc / px * 0.3 );
    vec3  cream = mix( vec3( 0.92, 0.86, 0.7 ), c, 0.2 );
    vec3  col = mix( mud, cream, mark * 0.9 );
    vec3  cotton = vec3( 0.93, 0.9, 0.82 ) * ( 0.92 + 0.08 * valueNoise2( fc / px * 0.6 ) );
    finish( mix( cotton, col, bar ) * 1.05 );
}
