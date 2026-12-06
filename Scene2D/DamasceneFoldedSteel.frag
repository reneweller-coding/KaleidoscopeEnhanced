#version 330 core
/*****************************************************************************\
 *                              DamasceneFoldedSteel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DAMASCENE FOLDED STEEL: Damascus steel: layers of hard and soft steel are folded, forged and etched, and the
 *  folds show as clouds and waves; the photo lies as the colour of the tempering (blue, gold, violet) on the
 *  layers.
 *
 *  A coordinate field is folded again and again, the layer bands are its level lines, and the etching shows the
 *  height as light and shade.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the number of folds (the fineness of the layers)
 *    audioAdvance -> the wave of the layers runs on (integrated)
 *
 *  Knobs: sizeP (the scale of the waves), hueP.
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

/**  The layer pattern of folded steel: a sine of a folded, noise-bent coordinate.
 *
 * @param p   The point. (in)
 * @param n   The fineness of the layers. (in)
 * @param t   The time. (in)
 * @param sc  The scale. (in)
 *
 * @return
 *   The layer value 0..1.
 **/
float damask( vec2 p, float n, float t, float sc )
{
    vec2 q = p * sc;
    q.x += 0.6 * fbm( q * 0.9 + vec2( 0.0, 0.03 * t ) );
    q.y += 0.6 * fbm( q * 0.9 + vec2( 5.0, -0.02 * t ) );
    float v = q.x * 6.0 + 2.0 * sin( q.y * 3.0 + 0.1 * t ) + 1.5 * fbm( q * 2.0 );
    return 0.5 + 0.5 * sin( v * n );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float t = 0.5 * audioAdvance + 0.6 * sceneTime;
    float sc = 0.8 + 1.4 * clamp( sizeP, 0.0, 1.0 );
    float n = 1.0 + 1.6 * clamp( audioSwell, 0.0, 1.0 );
    float b = damask( p, n, t, sc );
    float e = 0.004;
    float bx = damask( p + vec2( e, 0.0 ), n, t, sc ) - b;
    float by = damask( p + vec2( 0.0, e ), n, t, sc ) - b;
    float relief = ( bx * 0.6 + by * 0.8 ) / e * 0.012;
    vec3  c = imgLod( p * 0.85 + 0.5, 1.0 );
    vec3  temper = mix( vec3( 0.08, 0.1, 0.22 ), c * 1.25, 0.35 + 0.55 * b );
    temper = mix( temper, vec3( 0.9, 0.75, 0.35 ) * luma( c ), 0.2 * ( 1.0 - b ) );
    vec3 steel = vec3( 0.55, 0.57, 0.62 ) * ( 0.35 + 0.65 * b );
    vec3 col = mix( steel, temper, 0.78 ) + relief;
    finish( col * 1.1 );
}
