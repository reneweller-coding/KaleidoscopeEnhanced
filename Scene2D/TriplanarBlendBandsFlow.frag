#version 330 core
/*****************************************************************************\
 *                              TriplanarBlendBandsFlow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRIPLANAR BLEND BANDS FLOW: triplanar projection: three projections of the photo from three axes are mixed by
 *  the normal; the picture shows a relief of bands in which the projections meet at edges.
 *
 *  A drifting height field gives the normal; the photo is read along the three axes at the surface point and the
 *  three readings are mixed by the cubes of the normal's components.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the sharpness of the mix and the height of the relief
 *    audioAdvance -> the field drifts (integrated)
 *
 *  Knobs: sizeP (the scale of the relief), hueP.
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

/**  The height field of the triplanar relief (two octaves of noise).
 *
 * @param p   The point. (in)
 * @param sc  The scale. (in)
 * @param t   The time. (in)
 *
 * @return
 *   The height.
 **/
float hf( vec2 p, float sc, float t )
{
    return 0.5 * fbm( p * sc + vec2( 0.0, 0.02 * t ) ) + 0.25 * fbm( p * sc * 2.1 + vec2( 3.0, -0.03 * t ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float sc = 1.2 + 2.0 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) );
    float t = 0.5 * audioAdvance + 0.6 * sceneTime;
    float H = 1.0 + 3.0 * clamp( audioSwell, 0.0, 1.0 );
    float h = hf( p, sc, t ) * H;
    float e = 0.004;
    float hx = ( hf( p + vec2( e, 0.0 ), sc, t ) * H - h ) / e;
    float hy = ( hf( p + vec2( 0.0, e ), sc, t ) * H - h ) / e;
    vec3  n = normalize( vec3( -hx, -hy, 1.0 ) );
    float sharp = 2.0 + 4.0 * clamp( audioSwell, 0.0, 1.0 );
    vec3  w = pow( abs( n ), vec3( sharp ) );
    w /= w.x + w.y + w.z;
    vec3  cx = imgLod( vec2( p.y, h * 0.6 ) * 0.85 + 0.5, 0.8 );
    vec3  cy = imgLod( vec2( p.x, h * 0.6 ) * 0.85 + 0.5, 0.8 );
    vec3  cz = imgLod( p * 0.85 + 0.5, 0.8 );
    vec3  col = cx * w.x + cy * w.y + cz * w.z;
    float lit = 0.55 + 0.7 * max( dot( n, normalize( vec3( -0.5, 0.6, 0.65 ) ) ), 0.0 );
    finish( col * lit * 1.15 );
}
