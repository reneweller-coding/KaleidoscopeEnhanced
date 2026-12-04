#version 330 core
/*****************************************************************************\
 *                              KroneckerGoldenStripes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KRONECKER GOLDEN STRIPES: the photo on a torus, read along a straight line of golden slope: stripe after stripe,
 *  each carrying the photo from a place that is the previous one's plus the golden number (a Kronecker sequence),
 *  so the stripes nearly repeat and never exactly -- every n-th stripe is nearly the same, and no one is.
 *
 *  The slope wanders about the golden value with the chords of the music, the stripes run with the phase.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> each stripe's window sways with the harmony (bounded)
 *    audioPhase      -> the stripes run (integrated)
 *
 *  Knobs: stripeP (the width of the stripes), hueP.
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

uniform float stripeP; ///< Stripe knob: the width of the stripes, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    vec2 p = screenP();
    // The golden ratio fixed; the harmony moves each stripe's window by a bounded way.  (With phi on the harmony, a
    // stripe's window fract( k phi ) moved by its number times the change -- the numbers grow with the scroll, and a
    // change of harmony put another photo under every stripe within a few frames: 13 times the neighbourhood on the
    // catalogue bench with the event piece, 04.12.2026.)
    float phi = 1.6180339;
    float hs = 0.45 * audioHarmAdvance;
    float ang = 0.45 + 0.08 * sin( 0.02 * sceneTime );
    vec2  d = vec2( cos( ang ), sin( ang ) ), dp = vec2( -d.y, d.x );
    float N = 8.0 + 14.0 * ( 1.0 - clamp( stripeP, 0.0, 1.0 ) );
    float u = dot( p, d ) * N + 0.05 * audioPhase + 0.01 * sceneTime;
    float k = floor( u );
    float l = fract( u );
    float m = dot( p, dp );
    vec2  uv = vec2( fract( k * phi ) * 0.8 + 0.1 + 0.06 * sin( hs + 2.4 * k ) + ( l - 0.5 ) * 0.12,
                     m * 0.8 + 0.5 + 0.3 * fract( k * phi * phi ) + 0.04 * cos( 0.7 * hs + 1.7 * k ) );
    vec3  c = imgLod( uv, 0.7 );
    float edge = smoothstep( 0.0, 0.06, min( l, 1.0 - l ) );
    finish( c * ( 0.7 + 0.3 * edge ) * 1.08 );
}
