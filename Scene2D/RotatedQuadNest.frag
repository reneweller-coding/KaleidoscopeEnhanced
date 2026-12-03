#version 330 core
/*****************************************************************************\
 *                              RotatedQuadNest.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ROTATED QUAD NEST: a nest of squares: the plane cut into a grid, every cell holding a smaller grid turned by the
 *  angle arctan one half (the pinwheel angle, an irrational part of the full turn), which holds a smaller one
 *  again, down to six levels; the nests turn slowly, every level at its own rate, and the photo stands in the
 *  innermost cells, turned by the sum of all the turns above it.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the levels' turns, each at its own rate (integrated)
 *    audioSpread     -> the size of the cells (the spectrum's width)
 *
 *  Knobs: levelsP (how many levels), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.

uniform float levelsP; ///< Levels knob: how many levels, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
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
    float t = sceneTime * 0.08 + 0.6 * audioPhase;
    float N = 0.8 + 0.3 * clamp( audioSpread, 0.0, 1.0 );
    vec2  q = p * N;
    float acc = 0.0;
    float path = 0.0;
    int   levels = 1 + int( 2.0 * clamp( levelsP, 0.0, 1.0 ) );
    for ( int i = 0; i < 6; ++i )
    {
        if ( i >= levels )
            break;
        vec2  cell = floor( q + 0.5 );
        vec2  f = q - cell;
        float a = 0.4636476 + 0.15 * sin( t * ( 0.6 + 0.2 * float( i ) ) + hash21( cell ) );
        acc += a;
        path = path * 3.1 + hash21( cell + float( i ) );
        q = rot2( a ) * f * 2.1 + 0.0;
    }
    vec2 uv = rot2( -acc ) * q * 0.6 + 0.5 + 0.1 * ( hash22( vec2( mod( path, 53.0 ), 1.0 ) ) - 0.5 );
    vec3 col = imgLod( uv, 1.1 * float( levels ) + 0.3 ) * ( 0.8 + 0.3 * hash21( vec2( mod( path, 97.0 ), 4.0 ) ) );
    finish( col * 1.05 );
}
