#version 330 core
/*****************************************************************************\
 *                              ShadedReliefPhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SHADED RELIEF PHOTO: a relief as in cartography: hill shading from a light source in the north-west that circles
 *  slowly, the photo's colour as the hypsometric tint and its brightness as the height; the resolution of the
 *  terrain glides between coarse and fine, so the relief swells from broad hills to the finest grain and back.
 *
 *  The light's direction follows the phase of the music, the resolution the spectral spread.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the light circles (integrated)
 *    audioSpread     -> the resolution of the relief (coarse to fine)
 *
 *  Knobs: reliefP (the exaggeration of the relief), hueP.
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

uniform float reliefP; ///< Relief knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float lod = 0.5 + 3.5 * ( 1.0 - clamp( audioSpread, 0.0, 1.0 ) ) * ( 0.7 + 0.3 * sin( 0.1 * sceneTime ) );
    float e = 0.004 * ( 1.0 + lod );
    vec2  g = vec2( luma( imgLod( uv + vec2( e, 0.0 ), lod ) ) - luma( imgLod( uv - vec2( e, 0.0 ), lod ) ),
                    luma( imgLod( uv + vec2( 0.0, e ), lod ) ) - luma( imgLod( uv - vec2( 0.0, e ), lod ) ) )
              / ( 2.0 * e );
    float ex = 0.3 + 0.9 * clamp( reliefP, 0.0, 1.0 );
    vec3  n = normalize( vec3( -g * ex, 1.0 ) );
    float az = 2.356 + 0.08 * audioPhase + 0.01 * sceneTime;
    vec3  L1 = normalize( vec3( cos( az ), sin( az ), 0.7 ) );
    vec3  L2 = normalize( vec3( cos( az + 1.2 ), sin( az + 1.2 ), 0.7 ) );
    float hs = 0.65 * clamp( dot( n, L1 ), 0.0, 1.0 ) + 0.35 * clamp( dot( n, L2 ), 0.0, 1.0 );
    vec3  c = imgLod( uv, lod * 0.5 + 0.3 );
    finish( c * ( 0.35 + 0.95 * hs ) * 1.05 );
}
