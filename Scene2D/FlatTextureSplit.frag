#version 330 core
/*****************************************************************************\
 *                              FlatTextureSplit.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FLAT TEXTURE SPLIT: the photo split by its local scatter into two sheets -- the smooth areas (sky, wall, skin)
 *  as one blanket, the textured ones (foliage, stone, hair) as another -- and the two sheets slide past each other
 *  in opposite directions with soft seams between.
 *
 *  Where they overlap the textured sheet lies on top.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> the threshold between smooth and rough moves with it
 *    audioAdvance    -> the sheets' sliding (integrated)
 *    audioSwell      -> how far they slide
 *
 *  Knobs: reachP (how far the sheets slide), splitP (the base threshold), hueP.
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

uniform float reachP; ///< Reach knob: how far the sheets slide, 0..1.
uniform float splitP; ///< Split knob: the base threshold, 0..1.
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

/**  How textured the photo is at a place (0 smooth, 1 rough): the local scatter of its brightness.
 *
 * @param uv  The place. (in)
 * @param th  The threshold between smooth and rough. (in)
 *
 * @return
 *   The mask, 0..1.
 **/
float texMask( vec2 uv, float th )
{
    vec2  e = vec2( 0.012, 0.0 );
    float c = luma( imgLod( uv, 1.0 ) );
    float s = abs( luma( imgLod( uv + e.xy, 1.0 ) ) - c ) + abs( luma( imgLod( uv - e.xy, 1.0 ) ) - c )
              + abs( luma( imgLod( uv + e.yx, 1.0 ) ) - c ) + abs( luma( imgLod( uv - e.yx, 1.0 ) ) - c );
    s = 0.5 * s + abs( luma( imgLod( uv, 0.0 ) ) - luma( imgLod( uv, 2.5 ) ) );
    return smoothstep( th - 0.04, th + 0.04, s );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  uv = p * 0.8 + 0.5;
    float t = sceneTime * 0.5 + 3.0 * audioAdvance;
    float th = 0.025 + 0.07 * clamp( splitP, 0.0, 1.0 ) + 0.04 * clamp( audioSpread, 0.0, 1.0 );
    float reach = ( 0.4 + 0.8 * clamp( reachP, 0.0, 1.0 ) ) * ( 0.5 + 0.7 * clamp( audioSwell, 0.0, 1.0 ) );
    vec2  dir = vec2( cos( 0.05 * t ), sin( 0.05 * t ) );
    vec2  d_a = dir * reach * 0.22 * sin( 0.4 * t + 1.0 );
    vec2  d_b = -d_a;
    vec2  u_b = uv + d_b, u_a = uv + d_a;
    float m_b = texMask( u_b, th );
    vec3  col = mix( imgLod( u_a, 0.4 ), imgLod( u_b, 0.4 ), m_b );
    float seam = m_b * ( 1.0 - m_b ) * 4.0;
    col *= 1.0 - 0.18 * seam;
    finish( col * 1.05 );
}
