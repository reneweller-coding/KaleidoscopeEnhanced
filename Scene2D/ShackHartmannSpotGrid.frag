#version 330 core
/*****************************************************************************\
 *                              ShackHartmannSpotGrid.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SHACK HARTMANN SPOT GRID: the Shack-Hartmann wavefront sensor: a grid of small lenses makes spots of light that
 *  move with the tilt of the wavefront; the picture shows a grid of dots whose shift shows the hidden deformation,
 *  with the photo as the source.
 *
 *  A smooth wavefront (a few Zernike-like terms and noise) is tilted in every cell; each lens throws a soft spot in
 *  the photo's colour at its focal point, shifted by the local slope.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the strength of the deformation
 *    audioAdvance -> the deformation changes (integrated)
 *
 *  Knobs: sizeP (the size of the lenses), hueP.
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

/**  The wavefront deformation (a few low terms and noise).
 *
 * @param p  The point. (in)
 * @param t  The time. (in)
 * @param A  The strength. (in)
 *
 * @return
 *   The height of the wavefront.
 **/
float wf( vec2 p, float t, float A )
{
    return A
           * ( 0.4 * sin( 3.0 * p.x + 0.7 * t ) * cos( 2.0 * p.y - 0.5 * t )
               + 0.6 * ( fbm( p * 1.5 + vec2( 0.0, 0.05 * t ) ) - 0.5 )
               + 0.3 * ( p.x * p.x + p.y * p.y ) * sin( 0.3 * t ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float S = 0.06 + 0.05 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = p / S;
    vec2  gi = floor( g );
    vec2  f = fract( g ) - 0.5;
    float A = 0.4 + 1.4 * clamp( audioSwell, 0.0, 1.0 );
    float t = 0.1 * audioAdvance + 0.2 * sceneTime;
    vec2  cen = ( gi + 0.5 ) * S;
    float e = 0.01;
    float w0 = wf( cen, t, A );
    vec2  slope = vec2( wf( cen + vec2( e, 0.0 ), t, A ) - w0, wf( cen + vec2( 0.0, e ), t, A ) - w0 ) / e;
    vec2  shift = clamp( slope * 0.5, vec2( -0.4 ), vec2( 0.4 ) );
    float d = length( f - shift );
    float spot = exp( -d * d / 0.012 );
    vec3  c = imgLod( cen * 0.85 + 0.5, 1.5 );
    c = mix( vec3( luma( c ) ), c, 1.45 );
    float grid = smoothstep( 0.0, 0.03, min( min( f.x + 0.5, 0.5 - f.x ), min( f.y + 0.5, 0.5 - f.y ) ) );
    vec3  col = c * spot * 1.7 + vec3( 0.05, 0.06, 0.08 ) * ( 0.4 + 0.6 * grid ) + imgLod( p * 0.85 + 0.5, 2.5 ) * 0.08;
    finish( col );
}
