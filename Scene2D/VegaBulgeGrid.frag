#version 330 core
/*****************************************************************************\
 *                              VegaBulgeGrid.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  VEGA BULGE GRID: Vasarely's Vega: a chessboard drawn over a bulge that wanders through the picture: the squares
 *  grow toward the bulge's middle and shrink to its edge, and the surface seems to rise out of the plane.
 *
 *  The squares are cut from the photo (the photo bulges with the grid) and alternate light and dark.  The bulge
 *  wanders with the phase of the music, its height follows the swell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the bulge wanders (integrated)
 *    audioSwell      -> the bulge's height
 *
 *  Knobs: gridP (how many squares), hueP.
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

uniform float gridP; ///< Grid knob, 0..1.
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
    float t = 0.02 * sceneTime + 0.15 * audioPhase;
    vec2  ctr = vec2( 0.4 * sin( t * 2.0 ), 0.18 * sin( t * 3.0 + 1.0 ) );
    vec2  d = p - ctr;
    float h = 0.45 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    float sig = 0.38;
    vec2  q = ctr + d / ( 1.0 + h * 1.6 * exp( -dot( d, d ) / ( sig * sig ) ) );
    float N = 7.0 + 7.0 * clamp( gridP, 0.0, 1.0 );
    vec2  g = q * N;
    float tone = mod( floor( g.x ) + floor( g.y ), 2.0 );
    vec3  c = imgLod( q * 0.8 + 0.5, 0.8 );
    vec2  f = abs( fract( g ) - 0.5 );
    float edge = smoothstep( 0.5, 0.46, max( f.x, f.y ) );
    finish( c * mix( 0.17, 1.2, tone ) * ( 0.85 + 0.15 * edge ) );
}
