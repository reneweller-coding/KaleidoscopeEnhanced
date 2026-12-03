#version 330 core
/*****************************************************************************\
 *                              ShapeLadderHalftone.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SHAPE LADDER HALFTONE: every brightness step has a shape of its own -- dot, ring, cross, star, diamond, solid --
 *  and the shapes flow into one another at the thresholds, which wander: the photo as a ladder of ornaments, its
 *  colours from the photo at each place, grown or shrunk with the brightness.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the thresholds shift (the tones climb the ladder)
 *    audioPhase      -> the grid turns (integrated)
 *
 *  Knobs: gridP (the grid's fineness), hueP.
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

/**  A shape's mask in a cell: dot, ring, cross, star, diamond or solid.
 *
 * @param f   The place in the cell, -0.5..0.5. (in)
 * @param s   The shape, 0..5. (in)
 * @param sz  The size, 0..1. (in)
 *
 * @return
 *   The mask, 0..1.
 **/
float ladderShape( vec2 f, int s, float sz )
{
    float r = length( f ), a = atan( f.y, f.x );
    float h = 0.5 * sz;
    if ( s == 0 )
        return smoothstep( h * 0.85, h * 0.65, r );
    if ( s == 1 )
        return smoothstep( 0.06, 0.0, abs( r - h * 0.85 ) - 0.06 * sz );
    if ( s == 2 )
        return smoothstep( 0.1 * sz + 0.04, 0.1 * sz, min( abs( f.x ), abs( f.y ) ) )
               * smoothstep( h + 0.04, h, max( abs( f.x ), abs( f.y ) ) );
    if ( s == 3 )
        return smoothstep( 0.04, 0.0, r - h * ( 0.55 + 0.45 * cos( 5.0 * a ) ) );
    if ( s == 4 )
        return smoothstep( 0.04, 0.0, abs( f.x ) + abs( f.y ) - h * 1.15 );
    return smoothstep( 0.04, 0.0, max( abs( f.x ), abs( f.y ) ) - h );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float t = 0.05 * sceneTime + 0.4 * audioPhase;
    float N = 24.0 + 34.0 * clamp( gridP, 0.0, 1.0 );
    vec2  q = rot2( 0.2 * sin( t ) ) * p * N;
    vec2  cell = floor( q );
    vec2  f = fract( q ) - 0.5;
    vec3  c = imgLod( rot2( -0.2 * sin( t ) ) * ( ( cell + 0.5 ) / N ) * 0.8 + 0.5, 1.5 );
    float L = clamp( luma( c ) + 0.2 * ( clamp( audioSwell, 0.0, 1.0 ) - 0.5 ), 0.0, 0.999 );
    float s = L * 5.0;
    float s0 = floor( s );
    float fr = smoothstep( 0.35, 0.65, fract( s ) );
    float sz = 0.4 + 0.6 * fract( s * 1.0 );
    float m = mix( ladderShape( f, int( s0 ), 0.5 + 0.5 * L ),
                   ladderShape( f, int( min( s0 + 1.0, 5.0 ) ), 0.5 + 0.5 * L ), fr );
    vec3  col = mix( vec3( 0.06, 0.06, 0.07 ) + c * 0.12, c * 1.15, m );
    finish( col );
}
