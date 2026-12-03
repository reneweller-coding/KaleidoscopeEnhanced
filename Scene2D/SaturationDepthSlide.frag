#version 330 core
/*****************************************************************************\
 *                              SaturationDepthSlide.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SATURATION DEPTH SLIDE: saturated pixels lie in front and slide fast, grey ones lie behind and slide slowly, so
 *  a parallax tears the photo into colour before grey.
 *
 *  The slide's direction wanders slowly round, the depth spread breathes.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> how far the depths spread (the parallax's reach)
 *    audioPhase      -> the slide's direction (integrated)
 *    audioSwell      -> the slide's amplitude
 *
 *  Knobs: depthP (the base depth spread), biasP (which saturation counts as "in front"), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float depthP; ///< Depth knob, 0..1.
uniform float biasP;  ///< Bias knob: which saturation counts as "in front", 0..1.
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
    vec2  uv = p * 0.8 + 0.5;
    float t = sceneTime * 0.4 + 2.0 * audioPhase;
    float spread = ( 0.4 + 0.8 * clamp( depthP, 0.0, 1.0 ) ) * ( 0.6 + 0.6 * clamp( audioSpread, 0.0, 1.0 ) );
    float A = 0.1 * spread * ( 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    vec2  dir = vec2( cos( 0.3 * t ), sin( 0.3 * t ) * 0.6 );
    float bias = 0.2 + 0.3 * clamp( biasP, 0.0, 1.0 );
    vec2  q = uv;
    for ( int i = 0; i < 3; ++i )
    {
        float s = satOf( imgLod( q, 2.0 ) );
        q = uv + dir * A * ( s - bias );
    }
    vec3 col = imgLod( q, 0.4 );
    finish( col * 1.05 );
}
