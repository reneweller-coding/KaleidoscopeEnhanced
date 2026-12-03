#version 330 core
/*****************************************************************************\
 *                              MoebiusSpiralLoxodrome.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MOEBIUS SPIRAL LOXODROME: Moebius transformations: two fixed points round which the photo streams in logarithmic
 *  spirals; the picture shows flow lines of the photo between source and sink.
 *
 *  The plane is mapped by the one-parameter group of a loxodromic Moebius map with fixed points at two places; the
 *  photo is read at the image of every pixel after a time that runs on, so it flows out of the one point into the
 *  other.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance     -> the flow runs (integrated)
 *    audioHarmAdvance -> the fixed points move apart and together with the key (integrated)
 *
 *  Knobs: sizeP (the spiral rate), hueP.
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

/**  Complex multiplication.
 *
 * @param a  One complex number. (in)
 * @param b  The other. (in)
 *
 * @return
 *   The product a b.
 **/
vec2 cmul( vec2 a, vec2 b )
{
    return vec2( a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x );
}
/**  Complex division.
 *
 * @param a  The numerator. (in)
 * @param b  The denominator. (in)
 *
 * @return
 *   The quotient a / b.
 **/
vec2 cdiv( vec2 a, vec2 b )
{
    return vec2( a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y ) / dot( b, b );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  z = screenP() * 1.3;
    float sep = 0.45 + 0.2 * sin( 0.04 * audioHarmAdvance + 0.015 * sceneTime );
    vec2  a = vec2( -sep, 0.0 );
    vec2  b = vec2( sep, 0.0 );
    float t = 0.012 * audioAdvance + 0.02 * sceneTime;
    float lam = 0.9 * t * 6.0;
    float mu = ( 0.6 + 1.6 * clamp( sizeP, 0.0, 1.0 ) ) * t * 6.0;
    vec2  w = cdiv( z - a, z - b );
    float r = length( w );
    float an = atan( w.y, w.x );
    vec2  w2 = exp( lam ) * r * vec2( cos( an + mu ), sin( an + mu ) );
    vec2  z2 = cdiv( a - cmul( b, w2 ), vec2( 1.0, 0.0 ) - w2 );
    vec3  c = imgLod( z2 * 0.5 + 0.5, 0.6 );
    float da = length( z - a );
    float db = length( z - b );
    float glow = exp( -da * da / 0.004 ) + exp( -db * db / 0.004 );
    finish( c * 1.1 + vec3( 1.0, 0.9, 0.7 ) * glow * 0.3 );
}
