#version 330 core
/*****************************************************************************\
 *                              NeonSpreadDiscs.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NEON SPREAD DISCS: neon colour spreading: a lattice of thin black crossed lines on a bright ground, and in discs
 *  scattered over it the lines are coloured instead of black: the colour seems to spill out of the lines and fill
 *  every disc as a pale, glowing, transparent disc that is not there.
 *
 *  The colours are the photo's saturated colours at the discs' places.  The line thickness (how much colour there
 *  is to spread) follows the swell, the lattice turns slowly with the phase of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the thickness of the lines
 *    audioPhase      -> the lattice turns (integrated)
 *
 *  Knobs: gridP (the lattice's fineness), hueP.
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
    float t = 0.02 * sceneTime + 0.1 * audioPhase;
    vec2  q = rot2( 0.2 * sin( t ) ) * p;
    float s = 0.5;
    vec2  cell = floor( q / s + 0.5 );
    vec2  dc = q - cell * s;
    float rd = 0.18 + 0.05 * hash21( cell );
    float in_disc = smoothstep( 0.008, -0.008, length( dc ) - rd );
    float N = 22.0 + 22.0 * clamp( gridP, 0.0, 1.0 );
    vec2  f = abs( fract( q * N ) - 0.5 );
    float th = 0.06 + 0.07 * clamp( audioSwell, 0.0, 1.0 );
    float line = max( smoothstep( th, th - 0.03, f.x ), smoothstep( th, th - 0.03, f.y ) );
    vec3  pc = imgLod( cell * s * 0.8 + 0.5, 3.0 );
    pc = clamp( mix( vec3( luma( pc ) ), pc, 2.5 ), 0.0, 1.0 );
    pc *= 0.9 / max( max( pc.r, max( pc.g, pc.b ) ), 0.2 );
    vec3 bg = mix( imgLod( p * 0.8 + 0.5, 4.5 ), vec3( 1.0 ), 0.7 );
    vec3 lc = mix( vec3( 0.05 ), pc, in_disc );
    finish( mix( bg, lc, line ) );
}
