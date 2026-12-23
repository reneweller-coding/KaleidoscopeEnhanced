#version 330 core
/*****************************************************************************\
 *                              RotoscopeLineBoil.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ROTOSCOPE LINE BOIL: the boiling of rotoscoped contours: the photo as flat areas of colour with outlines that
 *  shift a little at every moment, so that they tremble as if drawn by hand without anything jolting (a steady
 *  noise).
 *
 *  The outlines are thin and dark and stay discreet.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioRoughness -> the amplitude of the trembling
 *    audioSwell     -> the width of the lines
 *
 *  Knobs: sizeP (the flatness of the areas), hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.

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

/**  The colour flattened to n soft levels.
 *
 * @param c  The colour. (in)
 * @param n  The number of levels. (in)
 *
 * @return
 *   The flat colour.
 **/
vec3 flatten( vec3 c, float n )
{
    vec3 x = c * n;
    return ( floor( x ) + smoothstep( 0.3, 0.7, fract( x ) ) ) / n;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  uv = p * 0.85 + 0.5;
    float n = 3.0 + 4.0 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) );
    float amp = 0.002 + 0.006 * clamp( audioRoughness, 0.0, 1.0 );
    vec2  w1 = amp
               * vec2( valueNoise2( p * 14.0 + 0.5 * sceneTime ) - 0.5,
                       valueNoise2( p * 14.0 + 7.0 - 0.45 * sceneTime ) - 0.5 )
               * 2.0;
    vec2  w2 = amp
               * vec2( valueNoise2( p * 9.0 + 3.0 + 0.35 * sceneTime ) - 0.5,
                       valueNoise2( p * 9.0 + 11.0 + 0.3 * sceneTime ) - 0.5 )
               * 2.0;
    vec3  c = flatten( imgLod( uv + w2 * 0.5, 2.3 ), n );
    float e = 0.006;
    float l0 = luma( imgLod( uv + w1, 2.0 ) );
    float gx = luma( imgLod( uv + w1 + vec2( e, 0.0 ), 2.0 ) ) - l0;
    float gy = luma( imgLod( uv + w1 + vec2( 0.0, e ), 2.0 ) ) - l0;
    float g = length( vec2( gx, gy ) );
    float lw = 0.35 + 0.35 * clamp( audioSwell, 0.0, 1.0 );
    float line = smoothstep( 0.05 - 0.03 * lw, 0.12 - 0.04 * lw, g );
    vec3  col = mix( c, c * 0.18, line * 0.8 );
    finish( col * 1.1 );
}
