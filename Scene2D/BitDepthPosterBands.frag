#version 330 core
/*****************************************************************************\
 *                              BitDepthPosterBands.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BIT DEPTH POSTER BANDS: bit depth: the photo loses its resolution bit by bit, the tones snap into flat areas,
 *  and the areas pass into one another in bands; the number of bits glides steadily between one and eight, and two
 *  neighbouring depths are blended so no jump appears.
 *
 *  The rougher the music, the more noise is dithered into the steps.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell     -> the depth (full structure is eight bits)
 *    audioRoughness -> the amount of dither
 *
 *  Knobs: sizeP (the softness of the steps), hueP.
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

/**  Soft quantisation of the three channels to L steps, with soft edges.
 *
 * @param x     The argument. (in)
 * @param L     The number of levels. (in)
 * @param soft  The softness of the steps. (in)
 *
 * @return
 *   The quantised colour.
 **/
vec3 quant( vec3 x, float L, float soft )
{
    vec3 y = x * L;
    return ( floor( y ) + smoothstep( 0.5 - soft, 0.5 + soft, fract( y ) ) ) / L;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  uv = p * 0.85 + 0.5 + 0.03 * vec2( sin( 0.05 * sceneTime ), cos( 0.04 * sceneTime ) );
    vec3  c = imgLod( uv, 0.4 );
    float bits = 1.3 + 5.5 * ( 0.5 + 0.5 * sin( 0.06 * sceneTime + 2.0 * clamp( audioSwell, 0.0, 1.0 ) ) );
    float b0 = floor( bits );
    float fb = smoothstep( 0.0, 1.0, fract( bits ) );
    float soft = 0.02 + 0.3 * clamp( sizeP, 0.0, 1.0 );
    float dn = ( hash21( floor( gl_FragCoord.xy / ( resolution.y / 270.0 ) ) ) - 0.5 )
               * ( 0.1 + 0.8 * clamp( audioRoughness, 0.0, 1.0 ) );
    float L0 = exp2( b0 ) - 1.0;
    float L1 = exp2( b0 + 1.0 ) - 1.0;
    vec3  q0 = quant( c + dn / L0, L0, soft );
    vec3  q1 = quant( c + dn / L1, L1, soft );
    finish( mix( q0, q1, fb ) * 1.08 );
}
