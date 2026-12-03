#version 330 core
/*****************************************************************************\
 *                              SquareTiledSurfaceFlow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SQUARE TILED SURFACE FLOW: a surface of squares with cone points, the L-shaped table: a flow in a direction
 *  theta leads the photo past the corners and branches it, every square handing its content on to a different
 *  neighbour; the photo flows along straight lines through the squares and at the corners the flow splits.
 *
 *  The direction theta turns steadily with the phase of the music, the number of squares follows the key.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the direction of the flow turns (integrated)
 *    audioHarmAdvance -> the size of the squares (gliding)
 *
 *  Knobs: flowP (the speed of the flow), hueP.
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

uniform float flowP; ///< Flow knob: the speed of the flow, 0..1.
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
    float th = 0.25 * audioPhase + 0.03 * sceneTime + 0.3;
    vec2  dir = vec2( cos( th ), sin( th ) );
    float N = 4.0 + 3.0 * ( 0.5 + 0.5 * sin( 0.45 * audioHarmAdvance ) );
    vec2  q = p * N + 0.5;
    float flow = ( 0.3 + 0.9 * clamp( flowP, 0.0, 1.0 ) ) * ( 0.2 * audioAdvance + 0.3 * sceneTime );
    vec2  q0 = q - flow * dir;
    vec2  cell = floor( q0 );
    vec2  loc = fract( q0 );
    float s = mod( cell.x + 2.0 * cell.y, 3.0 );
    vec2  off = vec2( 0.31 * s, 0.23 * fract( s * 0.618 ) );
    vec3  c = imgLod( off + loc * 0.36 + 0.2, 0.9 );
    float edge = smoothstep( 0.0, 0.05, min( min( loc.x, 1.0 - loc.x ), min( loc.y, 1.0 - loc.y ) ) );
    finish( c * ( 0.7 + 0.3 * edge ) * ( 0.85 + 0.15 * s ) * 1.1 );
}
