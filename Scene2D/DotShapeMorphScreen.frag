#version 330 core
/*****************************************************************************\
 *                              DotShapeMorphScreen.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DOT SHAPE MORPH SCREEN: a dot screen whose dot glides from circle through square to line while the whole screen
 *  turns: the photo in a changing hand, every dot's size and colour the photo's at its centre.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the shape (round to square to line)
 *    audioPhase      -> the screen turns (integrated)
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float t = 0.05 * sceneTime + 0.4 * audioPhase;
    float N = 32.0 + 40.0 * clamp( gridP, 0.0, 1.0 );
    mat2  R = rot2( 0.35 + 0.3 * sin( t ) );
    vec2  q = R * p * N;
    vec2  cell = floor( q );
    vec2  f = fract( q ) - 0.5;
    vec3  c = imgLod( transpose( R ) * ( ( cell + 0.5 ) / N ) * 0.8 + 0.5, 1.5 );
    float L = clamp( luma( c ), 0.05, 1.0 );
    float sh = 0.5 + 0.5 * sin( 0.4 * t * 10.0 + 2.0 * clamp( audioSwell, 0.0, 1.0 ) );
    float ex = 2.0 + 6.0 * clamp( sh * 2.0, 0.0, 1.0 );
    float asp = 1.0 + 3.0 * clamp( sh * 2.0 - 1.0, 0.0, 1.0 );
    vec2  g = vec2( f.x / asp, f.y * 1.0 );
    float r = pow( pow( abs( g.x ), ex ) + pow( abs( g.y ), ex ), 1.0 / ex );
    float m = smoothstep( 0.05, -0.05, r - 0.52 * sqrt( L ) );
    vec3  col = vec3( 0.05 ) + c * 1.2 * m;
    finish( col );
}
