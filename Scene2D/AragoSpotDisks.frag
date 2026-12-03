#version 330 core
/*****************************************************************************\
 *                              AragoSpotDisks.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ARAGO SPOT DISKS: a field of opaque discs in front of the photo; inside each disc's shadow a diffraction pattern
 *  of rings with the bright Poisson spot in the middle, through which the photo seems to look, and a faint ring
 *  system around each disc on the lit photo.
 *
 *  The discs drift and change size.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the discs' radius
 *    audioSpread     -> the number of rings in the pattern
 *    audioAdvance    -> the discs' drift (integrated)
 *
 *  Knobs: sizeP (the base size), densityP (how many discs), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.

uniform float sizeP;    ///< Size knob, 0..1.
uniform float densityP; ///< Density knob, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The zeroth Bessel function J0 (the Poisson spot's profile), by a series near zero and its asymptote beyond.
 *
 * @param x  The argument. (in)
 *
 * @return
 *   J0(x).
 **/
float besselJ0( float x )
{
    x = abs( x );
    if ( x < 2.5 )
    {
        float y = x * x * 0.25;
        return 1.0 - y + y * y * 0.25 - y * y * y / 36.0 + y * y * y * y / 576.0;
    }
    return sqrt( 2.0 / ( 3.14159265 * x ) ) * cos( x - 0.7853982 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  uv = p * 0.8 + 0.5;
    float t = sceneTime * 0.3 + 2.0 * audioAdvance;
    float cell = 0.5 - 0.22 * clamp( densityP, 0.0, 1.0 );
    vec2  q = p / cell + 0.05 * t * vec2( 0.8, 0.6 );
    vec2  g = floor( q );
    float best = 9.0;
    vec2  cc = vec2( 0.0 );
    float rr = 0.0;
    for ( int j = -1; j <= 1; ++j )
    {
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  cg = g + vec2( float( i ), float( j ) );
            vec2  pt = cg + 0.2 + 0.6 * hash22( cg );
            float d = length( q - pt );
            if ( d < best )
            {
                best = d;
                cc = pt;
                rr = 0.18 + 0.2 * hash21( cg + 7.0 );
            }
        }
    }
    float R = rr * ( 0.7 + 0.9 * clamp( sizeP, 0.0, 1.0 ) ) * ( 0.7 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) );
    float k = 5.0 + 14.0 * clamp( audioSpread, 0.0, 1.0 );
    vec3  c = imgLod( uv, 0.5 );
    float j0 = besselJ0( k * best );
    vec3  col;
    if ( best < R )
        col = c * ( 0.12 + 0.95 * j0 * j0 * smoothstep( R, R * 0.4, best ) + 0.15 );
    else
        col = c * ( 1.0 + 0.18 * cos( k * ( best - R ) * 2.0 ) * exp( -( best - R ) * 3.0 / R ) );
    finish( col );
}
