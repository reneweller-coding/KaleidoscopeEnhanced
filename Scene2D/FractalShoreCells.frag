#version 330 core
/*****************************************************************************\
 *                              FractalShoreCells.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FRACTAL SHORE CELLS: cells whose shores are fractal: a Voronoi division warped by noise at several scales so
 *  that every coast is ragged down to the pixel, each cell an island showing the photo in a window of its own; the
 *  shores keep growing finer as the spectrum widens, and the islands drift.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> how many scales of raggedness the shores have (the finer ones fade in)
 *    audioAdvance    -> the islands drift and the shores shift (integrated)
 *    audioSwell      -> the windows' zoom
 *
 *  Knobs: cellsP (how many islands), shoreP (how ragged), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float cellsP; ///< Cells knob: how many islands, 0..1.
uniform float shoreP; ///< Shore knob: how ragged, 0..1.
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
    float t = sceneTime * 0.1 + 0.8 * audioAdvance;
    float N = 2.5 + 3.5 * clamp( cellsP, 0.0, 1.0 );
    float A = 0.5 + 0.9 * clamp( shoreP, 0.0, 1.0 );
    float sp = clamp( audioSpread, 0.0, 1.0 );
    vec2  w = vec2( 0.0 );
    float amp = 0.11 * A;
    float fq = 2.0;
    for ( int o = 0; o < 4; ++o )
    {
        float wt = o < 2 ? 1.0 : ( o == 2 ? 0.3 + 0.7 * sp : sp );
        w += wt * amp
             * ( vec2( valueNoise2( p * fq + vec2( 0.05 * t, 3.0 * float( o ) ) ),
                       valueNoise2( p * fq + vec2( 7.0, 0.04 * t + 5.0 * float( o ) ) ) )
                 - 0.5 );
        amp *= 0.5;
        fq *= 2.1;
    }
    vec2  q = ( p + w * 2.0 ) * N + 0.1 * t * vec2( 0.6, 0.8 );
    vec2  g = floor( q );
    float best = 9.0;
    vec2  cg0 = vec2( 0.0 ), pt0 = vec2( 0.0 );
    for ( int j = -1; j <= 1; ++j )
    {
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  cg = g + vec2( float( i ), float( j ) );
            vec2  pt = cg + 0.15 + 0.7 * hash22( cg );
            float d = dot( q - pt, q - pt );
            if ( d < best )
            {
                best = d;
                cg0 = cg;
                pt0 = pt;
            }
        }
    }
    float z = 0.7 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    vec2  uv = ( q - pt0 ) * 0.3 * z + 0.5 + 0.2 * ( hash22( cg0 + 3.0 ) - 0.5 );
    vec3  col = imgLod( uv, 0.5 ) * ( 0.8 + 0.3 * hash21( cg0 ) );
    finish( col * 1.05 );
}
