#version 330 core
/*****************************************************************************\
 *                              OoliteConcentricGrains.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  OOLITE CONCENTRIC GRAINS: ooids: close-packed grains of concentric shells, every shell in a colour taken from
 *  the photo, the grains growing from their cores and being overlaid by new shells at the rim; thin dark seams
 *  between the grains.
 *
 *  The number of shells follows the spectral spread, the growth (how many shells each grain has at the moment) the
 *  swell; the shells grow outward steadily with the drive of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> the number of shells
 *    audioSwell      -> the growth of the grains
 *    audioAdvance    -> the shells grow outward (integrated)
 *
 *  Knobs: grainP (the grain size), hueP.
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

uniform float grainP; ///< Grain knob: the grain size, 0..1.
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
    float N = 4.0 + 7.0 * ( 1.0 - clamp( grainP, 0.0, 1.0 ) );
    vec2  q = p * N;
    vec2  g = floor( q );
    float d1 = 9.0, d2 = 9.0;
    vec2  pt = vec2( 0.0 ), cg = vec2( 0.0 );
    for ( int j = -1; j <= 1; ++j )
    {
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  gg = g + vec2( float( i ), float( j ) );
            vec2  ptt = gg + 0.2 + 0.6 * hash22( gg );
            float d = length( q - ptt );
            if ( d < d1 )
            {
                d2 = d1;
                d1 = d;
                pt = ptt;
                cg = gg;
            }
            else if ( d < d2 )
                d2 = d;
        }
    }
    float K = 2.0 + 5.0 * clamp( audioSpread, 0.0, 1.0 );
    float grow = 0.55 + 0.45 * clamp( audioSwell, 0.0, 1.0 );
    float u = d1 * K * 1.6 - 0.04 * audioAdvance - 0.01 * sceneTime + hash21( cg ) * 6.0;
    float sh = floor( u ), f = fract( u );
    vec3  c = imgLod( ( pt / N + vec2( 0.04 * sin( sh * 1.9 ), 0.04 * cos( sh * 2.3 ) ) ) * 0.8 + 0.5, 2.0 );
    float rim = smoothstep( 0.0, 0.1, f ) * smoothstep( 1.0, 0.9, f );
    float seam = smoothstep( 0.0, 0.07, d2 - d1 );
    float in_grain = smoothstep( grow * 0.8 + 0.3, grow * 0.8, d1 );
    finish( c * ( 0.7 + 0.3 * rim ) * ( 0.35 + 0.65 * seam ) * ( 0.5 + 0.5 * in_grain ) * 1.2 );
}
