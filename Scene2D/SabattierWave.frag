#version 330 core
/*****************************************************************************\
 *                              SabattierWave.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SABATTIER WAVE: a wave of partial tone reversal (solarisation) runs across the photo: where the wave is, the
 *  tones above a moving threshold fold back on themselves and the brightness turns negative while the hue stays,
 *  and along the edges of the reversed regions the bright Mackie lines stand, made by the effect itself.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the threshold of the reversal and the wave's depth
 *    audioPhase      -> the wave's travel (integrated)
 *
 *  Knobs: waveP (the wave's length), depthP (the base depth of the reversal), hueP.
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

uniform float waveP;  ///< Wave knob.
uniform float depthP; ///< Depth knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    vec2  uv = p * 0.8 + 0.5;
    float t = sceneTime * 0.5 + 3.0 * audioPhase;
    float k = 1.5 + 2.5 * clamp( waveP, 0.0, 1.0 );
    float wave = 0.5 + 0.5 * sin( k * ( p.x + 0.6 * p.y ) - 0.6 * t );
    float depth = ( 0.5 + 0.5 * clamp( depthP, 0.0, 1.0 ) ) * ( 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    float th = 0.62 - 0.25 * wave * depth;
    vec3  c = imgLod( uv, 0.4 );
    float L = luma( c );
    float lr = L < th ? L : th - ( L - th ) * 0.7;
    float lb = luma( imgLod( uv, 2.0 ) );
    float lbr = lb < th ? lb : th - ( lb - th ) * 0.7;
    float mackie = smoothstep( 0.0, 0.06, abs( lr - lbr ) )
                   * smoothstep( 0.1, 0.0, abs( L - th ) - 0.02 + 0.2 * ( 1.0 - wave ) );
    vec3  col = c * ( clamp( lr, 0.18, 1.2 ) / max( L, 0.08 ) );
    col = mix( c, col, smoothstep( 0.1, 0.5, wave * depth + 0.2 ) );
    col += 0.35 * mackie * vec3( 1.0, 0.96, 0.9 ) * wave;
    finish( col );
}
