#version 330 core
/*****************************************************************************\
 *                              AntisymmetryNegativeKaleido.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ANTISYMMETRY NEGATIVE KALEIDO: colour-changing symmetry (antisymmetry): a kaleidoscope in which every mirroring
 *  also turns the photo into its negative, so that the cells stand in turn positive and negative like Escher's
 *  black-and-white patterns, only with all the colours of the photo.
 *
 *  The strength of the reversal glides with the swell, from the plain photo to the full negative; the number of
 *  cells follows the key and the turning the phase of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the strength of the reversal (from positive to negative, continuously)
 *    audioHarmAdvance -> the number of cells (crossing over)
 *    audioPhase      -> the turning (integrated)
 *
 *  Knobs: zoomP (the zoom into the photo), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float zoomP; ///< Zoom knob, 0..1.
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

/**  The antisymmetric kaleidoscope with a given number of cells.
 *
 * @param p  The pixel. (in)
 * @param n  The number of cells (even). (in)
 *
 * @return
 *   The colour.
 **/
vec3 antiKaleido( vec2 p, float n )
{
    float r = length( p ), a = atan( p.y, p.x ) + 0.08 * audioPhase + 0.01 * sceneTime;
    float w = 6.2831853 / n;
    float k = floor( a / w );
    float fa = a - k * w;
    float fold = abs( fa - 0.5 * w );
    vec2  q = r * vec2( cos( fold ), sin( fold ) ) * ( 0.8 + 0.9 * clamp( zoomP, 0.0, 1.0 ) );
    vec3  c = imgLod( q * 0.8 + 0.5, 0.7 );
    float par = mod( k, 2.0 );
    float amt = 0.15 + 0.85 * clamp( audioSwell, 0.0, 1.0 );
    return mix( c, vec3( 1.0 ) - c, par * amt );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float n = 2.0 * ( 3.0 + 4.0 * ( 0.5 + 0.5 * sin( 0.45 * audioHarmAdvance ) ) );
    float n0 = 2.0 * floor( 0.5 * n );
    finish( mix( antiKaleido( p, n0 ), antiKaleido( p, n0 + 2.0 ), smoothstep( 0.0, 1.0, fract( 0.5 * n ) ) ) * 1.05 );
}
