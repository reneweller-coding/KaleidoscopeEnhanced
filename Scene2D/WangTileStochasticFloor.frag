#version 330 core
/*****************************************************************************\
 *                              WangTileStochasticFloor.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WANG TILE STOCHASTIC FLOOR: Wang tiles: a set of tiles with matching edges that make a floor without repetition;
 *  the photo is divided into sixteen tiles, and their arrangement is shuffled anew slowly, so that the floor
 *  wanders.
 *
 *  Every floor cell shows one of the sixteen pieces of the photo; at each shuffle the pieces change by a
 *  cross-fade, each cell with its own time.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread  -> the size of the tiles (smoothed)
 *    audioAdvance -> the shuffling runs on (integrated)
 *
 *  Knobs: sizeP (the size of the tiles), hueP.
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

uniform float sizeP; ///< Size knob, 0..1.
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

/**  The photo piece (one of sixteen) a floor cell shows in one round of the shuffle.
 *
 * @param ci  The floor cell. (in)
 * @param f   The place in the cell. (in)
 * @param k   The round of the shuffle. (in)
 *
 * @return
 *   The colour.
 **/
vec3 tilePick( vec2 ci, vec2 f, float k )
{
    float idx = floor( hash21( ci + k * 13.7 ) * 16.0 );
    vec2  t = vec2( mod( idx, 4.0 ), floor( idx / 4.0 ) );
    vec2  uv = ( t + f ) / 4.0;
    return imgLod( uv * 0.9 + 0.05, 0.7 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float S = ( 0.16 + 0.14 * clamp( sizeP, 0.0, 1.0 ) ) * ( 1.0 + 0.25 * clamp( audioSpread, 0.0, 1.0 ) );
    vec2  g = p / S;
    vec2  ci = floor( g );
    vec2  f = fract( g );
    float ph = 0.02 * audioAdvance + 0.03 * sceneTime + 3.0 * hash21( ci );
    float k = floor( ph );
    float w = smoothstep( 0.7, 1.0, fract( ph ) );
    vec3  a = tilePick( ci, f, k );
    vec3  b = tilePick( ci, f, float( int( k ) + 1 ) ); // through an integer: k + 1.0 is folded into the pick's hash
    vec3  col = mix( a, b, w );
    float edge = smoothstep( 0.0, 0.03, min( min( f.x, 1.0 - f.x ), min( f.y, 1.0 - f.y ) ) );
    finish( col * ( 0.85 + 0.15 * edge ) * 1.1 );
}
