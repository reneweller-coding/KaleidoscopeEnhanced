#version 330 core
/*****************************************************************************\
 *                              MessiaenModeKaleidoscope.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MESSIAEN MODE KALEIDOSCOPE: the modes of limited transposition: symmetric scales such as the whole tone scale or
 *  the diminished scale repeat themselves after a few transpositions; the picture is a kaleidoscope whose fold
 *  count equals the number of transpositions (2, 3, 4, 6), and the photo sits in every segment.
 *
 *  The fold count changes by crossfading two neighbouring layers, and the whole turns slowly.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the mode changes: the fold counts cross-fade (integrated)
 *    audioAdvance     -> the kaleidoscope turns
 *
 *  Knobs: sizeP (the zoom into the photo), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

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

/**  The photo read through a kaleidoscope with N segments.
 *
 * @param p     The point. (in)
 * @param N     The number of segments. (in)
 * @param rot   The turn. (in)
 * @param zoom  The zoom. (in)
 *
 * @return
 *   The colour.
 **/
vec3 kal( vec2 p, float N, float rot, float zoom )
{
    float r = length( p );
    float a = atan( p.y, p.x ) - rot;
    float w = 6.2831853 / N;
    float af = abs( mod( a, w ) - 0.5 * w );
    vec2  q = r * vec2( cos( af ), sin( af ) );
    return imgLod( q * zoom + 0.5 + 0.06 * vec2( sin( 0.05 * sceneTime ), cos( 0.04 * sceneTime ) ), 0.5 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float rot = 0.03 * audioAdvance + 0.02 * sceneTime;
    float zoom = 0.7 + 0.5 * clamp( sizeP, 0.0, 1.0 );
    float ph = 0.05 * audioHarmAdvance + 0.015 * sceneTime;
    vec4  ns = vec4( 2.0, 3.0, 4.0, 6.0 );
    int   i0 = int( mod( floor( ph ), 4.0 ) );
    int   i1 = int( mod( floor( ph ) + 1.0, 4.0 ) );
    float f = smoothstep( 0.15, 0.85, fract( ph ) );
    vec3  a = kal( p, ns[i0] * 2.0, rot, zoom );
    vec3  b = kal( p, ns[i1] * 2.0, rot, zoom );
    finish( mix( a, b, f ) * 1.1 );
}
