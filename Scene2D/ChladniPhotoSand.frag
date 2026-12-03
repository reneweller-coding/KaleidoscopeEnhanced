#version 330 core
/*****************************************************************************\
 *                              ChladniPhotoSand.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHLADNI PHOTO SAND: the pixels of the photo wander to the nodal lines of a Chladni plate and the photo turns
 *  into sand figures: near the nodes the picture is gathered from a wide area (the sand piles up), away from them
 *  it is thin and dark.
 *
 *  The plate's mode glides from one eigenform to the next with the harmony.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the mode (n, m) glides from eigenform to eigenform (integrated, cross-faded)
 *    audioSwell      -> the amplitude: how far the sand gathers
 *
 *  Knobs: modeP (the base mode), hueP.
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

uniform float modeP; ///< Mode knob: the base mode, 0..1.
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

/**  A Chladni plate's eigenform (n, m) at a place.
 *
 * @param q  The place on the plate. (in)
 * @param n  The first mode number. (in)
 * @param m  The second mode number. (in)
 *
 * @return
 *   The plate's displacement.
 **/
float chladni( vec2 q, float n, float m )
{
    return cos( n * 3.14159265 * q.x ) * cos( m * 3.14159265 * q.y )
           - cos( m * 3.14159265 * q.x ) * cos( n * 3.14159265 * q.y );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  q = p * vec2( 0.5625, 1.0 ) * 1.1;
    float h = audioHarmAdvance + 4.0 * clamp( modeP, 0.0, 1.0 );
    float f = floor( h );
    float w = smoothstep( 0.55, 1.0, fract( h ) );
    float n1 = 2.0 + mod( f, 4.0 ), m1 = 3.0 + mod( f * 2.0, 4.0 );
    float n2 = 2.0 + mod( f + 1.0, 4.0 ), m2 = 3.0 + mod( f * 2.0 + 2.0, 4.0 );
    float e = 0.01;
    float u = mix( chladni( q, n1, m1 ), chladni( q, n2, m2 ), w );
    vec2  g = vec2( mix( chladni( q + vec2( e, 0.0 ), n1, m1 ), chladni( q + vec2( e, 0.0 ), n2, m2 ), w ) - u,
                    mix( chladni( q + vec2( 0.0, e ), n1, m1 ), chladni( q + vec2( 0.0, e ), n2, m2 ), w ) - u )
              / e;
    float A = 0.01 + 0.05 * clamp( audioSwell, 0.0, 1.0 );
    vec2  uv = p * 0.8 + 0.5 + A * u * g / ( dot( g, g ) + 0.5 ) * 6.0;
    float sand = exp( -u * u * 6.0 );
    vec3  col = imgLod( uv, 0.5 ) * ( 0.22 + 1.0 * sand );
    finish( col );
}
