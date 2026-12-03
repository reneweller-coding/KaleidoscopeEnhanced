#version 330 core
/*****************************************************************************\
 *                              ScreentoneBands.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SCREENTONE BANDS: manga screentone: every brightness step gets another pattern -- dots, lines, cross-hatching,
 *  sand -- and the patterns run and turn, the steps wandering with a threshold: the photo as an inked page tinted
 *  by its own colours.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the thresholds (the tones climb the steps)
 *    audioSectionId/Age -> a new section changes the patterns of the steps (the old ones fade out)
 *
 *  Knobs: gridP (the screen's fineness), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.

uniform float gridP; ///< Grid knob, 0..1.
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
    float t = 0.05 * sceneTime + 0.4 * audioPhase;
    float N = 40.0 + 50.0 * clamp( gridP, 0.0, 1.0 );
    vec3  c = imgLod( uv, 1.0 );
    float L = clamp( luma( c ) + 0.2 * ( clamp( audioSwell, 0.0, 1.0 ) - 0.5 ), 0.0, 0.999 );
    float sec = mix( mod( max( audioSectionPrev, 0.0 ), 3.0 ), mod( max( audioSectionId, 0.0 ), 3.0 ),
                     smoothstep( 0.0, 6.0, audioSectionAge ) );
    vec2  q = rot2( 0.5 + 0.2 * sin( t ) ) * p * N + vec2( 0.3 * t, 0.0 );
    vec2  f = fract( q ) - 0.5;
    float tone = 0.0;
    float lvl = ( 1.0 - L ) * 4.0;
    float dots = smoothstep( 0.1, -0.1, length( f ) - 0.5 * sqrt( clamp( lvl, 0.0, 1.0 ) ) );
    float lines = smoothstep( 0.1, -0.1, abs( f.y ) - 0.42 * clamp( lvl - 0.6, 0.0, 1.0 ) );
    float crs = max( smoothstep( 0.08, -0.08, abs( f.y ) - 0.28 * clamp( lvl - 1.6, 0.0, 1.0 ) ),
                     smoothstep( 0.08, -0.08, abs( f.x ) - 0.28 * clamp( lvl - 1.6, 0.0, 1.0 ) ) );
    float sand = smoothstep( 0.0, 0.1,
                             clamp( lvl - 2.6, 0.0, 1.0 ) * 0.7 + 0.15 * ( hash21( floor( q * 3.0 ) ) - 0.5 )
                                 + 0.2 * clamp( lvl - 3.3, 0.0, 1.0 ) - 0.15 );
    float a = lvl < 1.0 ? dots
                        : ( lvl < 2.0 ? mix( dots, lines, lvl - 1.0 )
                                      : ( lvl < 3.0 ? mix( lines, crs, lvl - 2.0 ) : mix( crs, sand, lvl - 3.0 ) ) );
    a = mix( a, 1.0 - a, 0.0 * sec );
    vec3 ink = vec3( 0.05 ) + 0.25 * c;
    vec3 col = mix( vec3( 0.96 ) * ( 0.7 + 0.45 * c ), ink, clamp( a * ( 0.85 + 0.15 * sin( sec ) ), 0.0, 1.0 ) );
    finish( col * 1.05 );
}
