#version 330 core
/*****************************************************************************\
 *                              RisoSpotLayers.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RISO SPOT LAYERS: risograph printing with two plates and a little misregistration: the warm places of the photo
 *  go onto one plate and the cool onto the other, each plate a grainy screen, in the photo's own saturated colours;
 *  the plates drift slowly against each other and overprint on cream paper.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the misregistration (the plates' offset)
 *    audioAdvance    -> the plates drift (integrated)
 *
 *  Knobs: grainP (the grain's size), hueP.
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

uniform float grainP; ///< Grain knob: the grain's size, 0..1.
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
/**  Saturation of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The saturation, 0..1.
 **/
float satOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) );
    return ( mx - min( c.r, min( c.g, c.b ) ) ) / max( mx, 1e-3 );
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
    float t = 0.05 * sceneTime + 0.4 * audioAdvance;
    float mis = 0.004 + 0.02 * clamp( audioSwell, 0.0, 1.0 );
    vec2  uv_a = ( p + mis * vec2( cos( t ), sin( 0.7 * t ) ) ) * 0.8 + 0.5;
    vec2  uv_b = ( p - mis * vec2( cos( 0.8 * t ), sin( t ) ) ) * 0.8 + 0.5;
    vec3  ca = imgLod( uv_a, 0.8 ), cb = imgLod( uv_b, 0.8 );
    vec3  ink_a = clamp( mix( vec3( luma( ca ) ), ca, 2.2 ), 0.0, 1.0 ) * 0.92;
    vec3  ink_b = clamp( mix( vec3( luma( cb ) ), cb, 2.2 ), 0.0, 1.0 ) * 0.92;
    float w_a = smoothstep( -0.04, 0.16, ca.r - ca.b );
    float w_b = smoothstep( -0.04, 0.16, cb.b - cb.r );
    float cov_a = clamp( w_a * ( 0.3 + 1.6 * satOf( ca ) + 0.7 * ( 1.0 - luma( ca ) ) ), 0.0, 1.0 );
    float cov_b = clamp( w_b * ( 0.3 + 1.6 * satOf( cb ) ) + smoothstep( 0.55, 0.1, luma( cb ) ) * ( 1.0 - w_b ) * 0.9,
                         0.0, 1.0 );
    float g = 1.0 + 2.5 * clamp( grainP, 0.0, 1.0 );
    vec2  q = floor( gl_FragCoord.xy / g );
    float n_a = fract( 52.9829189 * fract( dot( q, vec2( 0.06711056, 0.00583715 ) ) ) );
    float n_b = fract( 52.9829189 * fract( dot( q + 17.0, vec2( 0.06711056, 0.00583715 ) ) ) );
    float m_a = smoothstep( n_a - 0.05, n_a + 0.05, cov_a ), m_b = smoothstep( n_b - 0.05, n_b + 0.05, cov_b );
    vec3  paper = vec3( 0.97, 0.94, 0.86 );
    vec3  col = paper * mix( vec3( 1.0 ), ink_a, m_a ) * mix( vec3( 1.0 ), ink_b, m_b );
    finish( col * 1.1 );
}
