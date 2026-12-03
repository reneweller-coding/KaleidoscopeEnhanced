#version 330 core
/*****************************************************************************\
 *                              GaussianPrimeSnowflake.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GAUSSIAN PRIME SNOWFLAKE: the Gaussian primes in the complex plane form eight-fold flakes: every lattice point
 *  that is a Gaussian prime is a field showing a piece of the photo, the space between stays dark grey; the primes
 *  run out from the middle in a snowflake of fine structure that is the same turned and mirrored eight ways.
 *
 *  The radius of the flake follows the drive of the music (it breathes out and in), the size of the fields the
 *  spectral spread.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the radius of the flake breathes (integrated)
 *    audioSpread     -> the size of the fields (how many are seen)
 *
 *  Knobs: sizeP (the size of the fields), hueP.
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

/**  Whether an integer is a rational prime.
 *
 * @param n  The integer, 0..2000. (in)
 *
 * @return
 *   True for a prime.
 **/
bool isPrimeInt( int n )
{
    if ( n < 2 )
        return false;
    for ( int i = 2; i < 46; ++i )
    {
        if ( i * i > n )
            break;
        if ( n % i == 0 )
            return false;
    }
    return true;
}
/**  Whether a Gaussian integer is a Gaussian prime.
 *
 * @param a  The real part. (in)
 * @param b  The imaginary part. (in)
 *
 * @return
 *   True for a Gaussian prime.
 **/
bool isGaussPrime( int a, int b )
{
    a = abs( a );
    b = abs( b );
    if ( a == 0 )
        return b % 4 == 3 && isPrimeInt( b );
    if ( b == 0 )
        return a % 4 == 3 && isPrimeInt( a );
    return isPrimeInt( a * a + b * b );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float N = ( 14.0 + 14.0 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) ) )
              * ( 0.85 + 0.3 * ( 1.0 - clamp( audioSpread, 0.0, 1.0 ) ) );
    vec2  g = p * N;
    ivec2 ci = ivec2( floor( g + 0.5 ) );
    vec2  f = g - vec2( ci );
    float R = 12.0 + 8.0 * sin( 0.03 * audioAdvance + 0.01 * sceneTime );
    float in_flake = smoothstep( R, R - 3.0, length( vec2( ci ) ) );
    float prime = isGaussPrime( ci.x, ci.y ) ? 1.0 : 0.0;
    vec3  c = imgLod( vec2( ci ) / N * 0.8 + 0.5 + f * 0.6 / N * 0.8, 0.9 );
    float box = smoothstep( 0.5, 0.4, max( abs( f.x ), abs( f.y ) ) );
    vec3  ground = vec3( 0.1 ) + 0.08 * imgLod( p * 0.8 + 0.5, 4.0 );
    finish( mix( ground, c * 1.25, prime * box * in_flake ) );
}
