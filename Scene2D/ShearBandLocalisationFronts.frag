#version 330 core
/*****************************************************************************\
 *                              ShearBandLocalisationFronts.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SHEAR BAND LOCALISATION FRONTS: shear bands in granular matter: under shearing the deformation collects in thin
 *  bands that branch and wander; the photo becomes fields of plates that slip against each other along the bands.
 *
 *  Two families of bands (at different angles, mixed by a slow noise mask) cut the picture into plates; every plate
 *  slides along its band at its own slow speed, and the bands are thin dark lines.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the plates slip a little further, each its own way (bounded)
 *    audioSpread  -> how dark the bands are
 *
 *  Knobs: sizeP (the number of bands), hueP.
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
    vec2 p = screenP();
    // The number of bands without the music: with the spread in it every band's edge moved, and a place that an
    // edge passed changed its plate -- and the plates had slid apart by their pace times the clock.  The plates
    // slide at a fixed pace; the swell lets them slip on by a bounded amount.  (The swell was the pace: the clock
    // times its change moved every plate at once; 03.12.2026.)
    float N = 8.5 + 8.0 * clamp( sizeP, 0.0, 1.0 );
    float slip = 0.05 * ( clamp( audioSwell, 0.0, 1.0 ) - 0.5 );
    float dark = 0.3 + 0.4 * clamp( audioSpread, 0.0, 1.0 );
    float t = sceneTime + 0.5 * 0.0;
    float mask = smoothstep( 0.35, 0.65, fbm( p * 1.5 + vec2( 0.0, 0.02 * t ) ) );
    vec2  q = p;
    float shade = 1.0;
    for ( int f = 0; f < 2; ++f )
    {
        float ang = f == 0 ? 0.6 : -0.45;
        vec2  ax = vec2( cos( ang ), sin( ang ) );
        vec2  nx = vec2( -ax.y, ax.x );
        float b = dot( p, nx ) * N + 0.5 * fbm( p * 3.0 + float( f ) * 5.0 );
        float k = floor( b );
        float fb = fract( b );
        float h = hash21( vec2( k, float( f ) * 7.0 ) );
        float vel = ( h - 0.5 ) * 2.0 * ( 0.025 * ( 0.3 * sceneTime + 3.0 ) + slip );
        float wgt = f == 0 ? mask : 1.0 - mask;
        q += ax * vel * wgt;
        shade *= 1.0 - dark * wgt * ( 1.0 - smoothstep( 0.0, 0.05, min( fb, 1.0 - fb ) ) );
    }
    vec3 c = imgLod( q * 0.85 + 0.5, 0.6 );
    finish( c * ( 0.4 + 0.6 * shade ) * 1.1 );
}
