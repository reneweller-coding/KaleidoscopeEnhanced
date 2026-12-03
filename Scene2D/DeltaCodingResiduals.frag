#version 330 core
/*****************************************************************************\
 *                              DeltaCodingResiduals.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DELTA CODING RESIDUALS: predictive coding: only what the prediction from the neighbours missed is shown, in grey
 *  with colour only at the errors; the picture shows its own surprise, and the predictor glides slowly between
 *  left, up and the median edge detector.
 *
 *  Where the photo is smooth the screen is grey, where it is surprising it shows its colours.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the predictor glides between left, up and MED (integrated)
 *    audioSwell       -> the amplification of the errors
 *
 *  Knobs: sizeP (the distance of the neighbours), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float sizeP; ///< Size knob, 0..1.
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

/**  The median edge detector's prediction from the left, upper and upper-left neighbour.
 *
 * @param l   The left neighbour. (in)
 * @param u   The upper neighbour. (in)
 * @param ul  The upper-left neighbour. (in)
 *
 * @return
 *   The predicted colour.
 **/
vec3 med( vec3 l, vec3 u, vec3 ul )
{
    vec3 mx = max( l, u );
    vec3 mn = min( l, u );
    vec3 grad = l + u - ul;
    vec3 hi = step( mx, ul );
    vec3 lo = step( ul, mn );
    return mix( mix( grad, mn, hi ), mx, lo * ( 1.0 - hi ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  uv = p * 0.85 + 0.5 + 0.03 * vec2( sin( 0.05 * sceneTime ), cos( 0.04 * sceneTime ) );
    float e = 0.004 + 0.012 * clamp( sizeP, 0.0, 1.0 );
    vec3  c = imgLod( uv, 0.4 );
    vec3  l = imgLod( uv - vec2( e, 0.0 ), 0.4 );
    vec3  u = imgLod( uv - vec2( 0.0, e ), 0.4 );
    vec3  ul = imgLod( uv - vec2( e, e ), 0.4 );
    float a = 0.2 * audioHarmAdvance + 0.04 * sceneTime;
    vec3  w = exp( vec3( sin( a ), sin( a + 2.09 ), sin( a + 4.19 ) ) * 2.2 );
    w /= w.x + w.y + w.z;
    vec3  pred = w.x * l + w.y * u + w.z * med( l, u, ul );
    vec3  r = c - pred;
    float k = 3.0 + 4.0 * clamp( audioSwell, 0.0, 1.0 );
    float g = 0.5 + k * luma( r );
    vec3  col = vec3( g ) + ( r - vec3( luma( r ) ) ) * k * 1.6;
    finish( clamp( col, 0.0, 1.0 ) * 1.1 );
}
