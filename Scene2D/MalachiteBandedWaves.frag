#version 330 core
/*****************************************************************************\
 *                              MalachiteBandedWaves.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MALACHITE BANDED WAVES: concentric banding as in malachite: bands that follow the contours of a bent field in
 *  which the brightness of the photo shifts the waves; several centres grow their systems of bands that meet in
 *  sharp cusps, every band shaded from dark rim to light middle and coloured by the photo.
 *
 *  The number of bands follows the spectral spread, the bending the swell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> the number of bands
 *    audioSwell      -> the bending of the field
 *    audioAdvance    -> the centres drift slowly (integrated)
 *
 *  Knobs: bandP (how fine the bands are), hueP.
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

uniform float bandP; ///< Band knob, 0..1.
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
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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
    float t = 0.01 * sceneTime + 0.04 * audioAdvance;
    float lum = luma( imgLod( p * 0.8 + 0.5, 3.0 ) );
    float bend = 0.25 + 0.4 * clamp( audioSwell, 0.0, 1.0 );
    vec2  q = p + bend * 0.3 * vec2( fbm( p * 2.0 + t ), fbm( p * 2.0 + 7.0 - t ) ) - 0.15 * bend;
    float d = 9.0, idc = 0.0;
    for ( int i = 0; i < 4; ++i )
    {
        float fi = float( i );
        vec2  c = vec2( sin( 1.7 * fi + 3.0 * t ), cos( 2.3 * fi + 2.0 * t ) ) * vec2( 0.7, 0.35 );
        float di = length( q - c ) * ( 1.0 + 0.4 * fi * 0.0 ) + 0.18 * lum * ( 1.0 + fi * 0.3 );
        if ( di < d )
        {
            d = di;
            idc = fi;
        }
    }
    float N = ( 7.0 + 14.0 * clamp( bandP, 0.0, 1.0 ) ) * ( 0.7 + 0.6 * clamp( audioSpread, 0.0, 1.0 ) );
    float s = d * N;
    float b = floor( s ), f = fract( s );
    vec3  base = imgLod( vec2( fract( b * 0.137 + idc * 0.31 ), fract( b * 0.311 + 0.2 ) ) * 0.8 + 0.1, 2.5 );
    vec3  pc = imgLod( p * 0.8 + 0.5, 1.5 );
    float shade = 0.45 + 0.7 * sin( 3.1415927 * f );
    float line = smoothstep( 0.0, 0.07, f ) * smoothstep( 1.0, 0.93, f );
    finish( mix( base, pc, 0.45 ) * shade * ( 0.5 + 0.5 * line ) * 1.2 );
}
