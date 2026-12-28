#version 330 core
/*****************************************************************************\
 *                              PolycrystalGrainLines.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  POLYCRYSTAL GRAIN LINES: a polycrystal: grains, each with a lattice of lines running along the direction of the
 *  photo's edges at the grain's heart, so that at the grain boundaries the lines bend away to another direction;
 *  the line colour is the photo's, on a dark ground.
 *
 *  The grain size follows the spectral spread (bigger grains with more spread), the lattice turns with the phase of
 *  the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> how close the lines lie
 *    audioPhase      -> the lattice turns (integrated)
 *
 *  Knobs: lineP (how fine the lines are), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpread;    ///< Spectral spread, 0..1 (0 a single tone .. 1 the whole range).

uniform float lineP; ///< Line knob: how fine the lines are, 0..1.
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
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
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
    float N = 6.0; // (5 .. 10 with the spread until 28.12.2026: the whole mosaic grew and shrank with it)
    vec2  q = p * N;
    vec2  g = floor( q );
    float d1 = 9.0, d2 = 9.0;
    vec2  pt = vec2( 0.0 );
    for ( int j = -1; j <= 1; ++j )
    {
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  gg = g + vec2( float( i ), float( j ) );
            vec2  ptt = gg + 0.15 + 0.7 * hash22( gg );
            float d = length( q - ptt );
            if ( d < d1 )
            {
                d2 = d1;
                d1 = d;
                pt = ptt;
            }
            else if ( d < d2 )
                d2 = d;
        }
    }
    vec2 cuv = pt / N * 0.8 + 0.5;
    // (the picture's slope over a broad field: a fine one turned with every detail that moved under it, and the lines
    // swung round from frame to frame; 28.12.2026)
    float e = 0.05;
    vec2  gr = vec2( luma( imgLod( cuv + vec2( e, 0.0 ), 5.2 ) ) - luma( imgLod( cuv - vec2( e, 0.0 ), 5.2 ) ),
                     luma( imgLod( cuv + vec2( 0.0, e ), 5.2 ) ) - luma( imgLod( cuv - vec2( 0.0, e ), 5.2 ) ) );
    float ang = atan( gr.y, gr.x ) + 1.5707963 + 0.15 * audioPhase + 0.4 * hash21( pt );
    float M = ( 22.0 + 30.0 * clamp( lineP, 0.0, 1.0 ) ) * ( 0.9 + 0.2 * clamp( audioSpread, 0.0, 1.0 ) );
    float s = dot( p - pt / N, vec2( cos( ang ), sin( ang ) ) ) * M; // the lines turn about their own grain
    float line = smoothstep( 0.5, 0.25, abs( fract( s ) - 0.5 ) * 2.0 - 0.25 + 0.0 );
    float b = smoothstep( 0.0, 0.08, d2 - d1 );
    vec3  c = richOf( p * 0.8 + 0.5, 1.0 );
    finish( mix( vec3( 0.04 ) + 0.12 * imgLod( p * 0.8 + 0.5, 4.0 ), c * 1.3, line ) * ( 0.5 + 0.5 * b ) );
}
