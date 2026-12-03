#version 330 core
/*****************************************************************************\
 *                              PillowEmbossBreath.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PILLOW EMBOSS BREATH: the photo as a padded surface whose height follows its softened brightness: a quilted
 *  cushion that breathes in and out, a raking light sweeping over it and picking out every swell with a soft shine;
 *  the colour is the photo's, shaded by the slope.
 *
 *  The cushion's rise follows the swell of the music, the light's direction its phase.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the cushion's rise (breathing)
 *    audioPhase      -> the light sweeps round (integrated)
 *
 *  Knobs: softP (how soft the cushion is), hueP.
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

uniform float softP; ///< Soft knob: how soft the cushion is, 0..1.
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
    float lod = 2.5 + 2.0 * clamp( softP, 0.0, 1.0 );
    float e = 0.005 * ( 1.0 + 0.5 * lod );
    vec2  g = vec2( luma( imgLod( uv + vec2( e, 0.0 ), lod ) ) - luma( imgLod( uv - vec2( e, 0.0 ), lod ) ),
                    luma( imgLod( uv + vec2( 0.0, e ), lod ) ) - luma( imgLod( uv - vec2( 0.0, e ), lod ) ) )
              / ( 2.0 * e );
    float breath = ( 0.7 + 0.5 * sin( 0.4 * sceneTime ) ) * ( 0.5 + 0.9 * clamp( audioSwell, 0.0, 1.0 ) );
    vec3  n = normalize( vec3( -g * 0.4 * breath, 1.0 ) );
    float t = 0.05 * sceneTime + 0.3 * audioPhase;
    vec3  L = normalize( vec3( cos( t ) * 0.8, sin( t ) * 0.8, 0.45 ) );
    float lam = clamp( dot( n, L ), 0.0, 1.0 );
    float spec = pow( clamp( dot( n, normalize( L + vec3( 0.0, 0.0, 1.0 ) ) ), 0.0, 1.0 ), 30.0 );
    vec3  c = imgLod( uv, 0.7 );
    finish( c * ( 0.35 + 0.9 * lam ) + 0.3 * spec * mix( c, vec3( 1.0 ), 0.5 ) );
}
