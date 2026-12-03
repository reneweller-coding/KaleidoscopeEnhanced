#version 330 core
/*****************************************************************************\
 *                              DivisorFunctionCarpet.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DIVISOR FUNCTION CARPET: the number n = x + W y is turned into brightness by its number of divisors: the primes
 *  are dark lines, the smooth numbers bright spots, and as the width W changes new patterns appear -- ripples of
 *  diagonals where W has many divisors, fine lattices where it has few.
 *
 *  The brightness is tinted by the photo at each cell.  The width W wanders with the drive of the music (the
 *  pattern for W and for W + 1 crossing over).
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the width W wanders (integrated; crossing over from one whole width to the next)
 *    audioSwell      -> the contrast
 *
 *  Knobs: sizeP (the size of the cells), hueP.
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

uniform float sizeP; ///< Size knob, 0..1.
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

/**  The number of divisors of an integer.
 *
 * @param n  The integer, 1..6400. (in)
 *
 * @return
 *   The number of divisors.
 **/
int divisorCount( int n )
{
    int c = 0;
    for ( int i = 1; i < 81; ++i )
    {
        if ( i * i > n )
            break;
        if ( n % i == 0 )
            c += ( i * i == n ) ? 1 : 2;
    }
    return c;
}
/**  The picture for one whole width.
 *
 * @param cell  The cell. (in)
 * @param W     The width. (in)
 *
 * @return
 *   The brightness.
 **/
float divBright( ivec2 cell, int W )
{
    int n = 1 + ( cell.x + W * cell.y ) % 6399;
    return clamp( log2( float( divisorCount( n ) ) ) / 4.5, 0.0, 1.0 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    float cs = 0.02 + 0.016 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = vec2( ( p.x + 0.5 * asp ) / cs, ( 0.5 - p.y ) / cs );
    ivec2 cell = ivec2( floor( g ) );
    float wf = 30.0 + 22.0 * ( 0.5 + 0.5 * sin( 0.02 * audioAdvance + 0.005 * sceneTime ) );
    int   W0 = int( floor( wf ) );
    float b = mix( divBright( cell, W0 ), divBright( cell, W0 + 1 ), smoothstep( 0.0, 1.0, fract( wf ) ) );
    vec3  c = imgLod( p * 0.8 + 0.5, 1.5 );
    float k = 1.0 + 0.8 * clamp( audioSwell, 0.0, 1.0 );
    vec2  f = fract( g ) - 0.5;
    float box = smoothstep( 0.55, 0.42, max( abs( f.x ), abs( f.y ) ) );
    finish( c * ( 0.08 + 1.4 * pow( b, k ) ) * mix( 0.85, 1.0, box ) );
}
