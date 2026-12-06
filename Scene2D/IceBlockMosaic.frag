#version 330 core
/*****************************************************************************\
 *                              IceBlockMosaic.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ICE BLOCK MOSAIC: ice cubes in a grid, each with cracks and air bubbles that bend the photo and break it into
 *  shards; the cubes melt and freeze anew, each at its own phase: a melting cube shrinks and rounds, and its
 *  picture smears; a fresh one is sharp-edged and full of cracks.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the melting (the cubes shrink as it grows)
 *    audioAdvance    -> the melt cycle runs (integrated)
 *
 *  Knobs: cellsP (how many cubes), hueP.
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

uniform float cellsP; ///< Cells knob: how many cubes, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  uv = p * 0.8 + 0.5;
    float t = 0.04 * sceneTime + 0.3 * audioAdvance;
    float N = 4.0 + 4.0 * clamp( cellsP, 0.0, 1.0 );
    vec2  q = p * N;
    vec2  cell = floor( q );
    vec2  f = fract( q ) - 0.5;
    float melt = 0.5 + 0.5 * sin( 6.2831853 * ( t * 0.3 + hash21( cell ) ) );
    melt = clamp( melt * 0.6 + 0.4 * clamp( audioSwell, 0.0, 1.0 ) * 0.8, 0.0, 1.0 );
    float size = 0.46 - 0.18 * melt;
    float rnd = melt;
    float sh = pow( pow( abs( f.x ), 2.0 + 6.0 * ( 1.0 - rnd ) ) + pow( abs( f.y ), 2.0 + 6.0 * ( 1.0 - rnd ) ),
                    1.0 / ( 2.0 + 6.0 * ( 1.0 - rnd ) ) );
    float cube = smoothstep( size, size * 0.9, sh );
    vec2  g = floor( f * 4.0 + 0.5 );
    vec2  sub = hash22( cell * 7.0 + g );
    vec2  crack = ( sub - 0.5 ) * 0.09 * ( 1.0 - melt );
    vec2  bub = vec2( valueNoise2( f * 9.0 + cell * 3.0 ), valueNoise2( f * 9.0 + cell * 3.0 + 5.0 ) ) - 0.5;
    vec3  col = imgLod( uv + crack + bub * 0.05, 0.5 + 1.5 * melt );
    float ca = smoothstep( 0.02, 0.0, abs( fract( f.x * 4.0 + sub.x ) - 0.5 ) - 0.48 ) * ( 1.0 - melt );
    col = col * ( 0.85 + 0.25 * ( 1.0 - melt ) ) + 0.12 * ca;
    vec3 bg = imgLod( uv, 3.0 ) * 0.42;
    finish( mix( bg, col, cube ) );
}
