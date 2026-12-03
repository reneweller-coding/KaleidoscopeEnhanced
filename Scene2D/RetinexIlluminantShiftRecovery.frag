#version 330 core
/*****************************************************************************\
 *                              RetinexIlluminantShiftRecovery.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RETINEX ILLUMINANT SHIFT RECOVERY: Land's retinex: a picture under changing light, from which the eye calculates
 *  back the colour of the things; the picture shows the photo at the same time in the light and in the calculation,
 *  separated by a wandering border.
 *
 *  A coloured light that follows the key turns the whole photo; on the other side of the border every pixel is
 *  divided by the local mean of the colour over a wide area, which brings the colours back.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the colour of the light follows the key: a chord change turns it on (integrated)
 *    sceneAdvance     -> the border wanders: the music carries it (integrated)
 *
 *  Knobs: sizeP (the width of the averaging), hueP.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  uv = p * 0.85 + 0.5;
    float a = 0.5 * audioHarmAdvance + 0.02 * sceneTime;
    vec3  tint = vec3( 1.0 + 0.55 * sin( a ), 1.0 + 0.3 * sin( a + 2.1 ), 1.0 + 0.55 * sin( a + 4.2 ) );
    vec3  c = imgLod( uv, 0.6 ) * tint;
    vec3  mean_ = imgLod( uv, 6.5 - 1.5 * clamp( sizeP, 0.0, 1.0 ) ) * tint;
    float gm = luma( mean_ );
    vec3  rec = c / max( mean_, vec3( 0.05 ) ) * ( 0.35 + 0.4 * gm ) * 1.2;
    float ang = 1.2;
    float pos = 0.3 * sin( 1.6 * sceneAdvance + 0.012 * sceneTime );
    float d = dot( p, vec2( cos( ang ), sin( ang ) ) ) - pos;
    float m = smoothstep( -0.015, 0.015, d );
    float line = exp( -pow( d / 0.004, 2.0 ) );
    vec3  col = mix( c * 1.1, clamp( rec, 0.0, 1.4 ), m );
    finish( col + vec3( 1.0 ) * line * 0.35 );
}
