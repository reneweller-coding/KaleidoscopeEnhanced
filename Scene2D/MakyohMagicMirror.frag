#version 330 core
/*****************************************************************************\
 *                              MakyohMagicMirror.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MAKYOH MAGIC MIRROR: the magic mirror: an almost flat metal surface whose tiny curvature holds the photo throws
 *  a spot of light on the wall in which the picture appears without ever having been painted; the surface is bent
 *  by hand, the lamp moves, and the picture swells and fades as the curvature passes through the right shape.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the bending (the picture sharpens as the curvature closes)
 *    audioPhase      -> the lamp moves (integrated)
 *
 *  Knobs: bendP (the base curvature), hueP.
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

uniform float bendP; ///< Bend knob: the base curvature, 0..1.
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
    float t = 0.1 * sceneTime + 0.8 * audioPhase;
    vec2  lamp = 0.3 * vec2( sin( 0.6 * t ), cos( 0.45 * t ) );
    float e = 0.006;
    float L0 = luma( imgLod( uv, 3.0 ) );
    vec2  g = vec2( luma( imgLod( uv + vec2( e, 0.0 ), 3.0 ) ) - luma( imgLod( uv - vec2( e, 0.0 ), 3.0 ) ),
                    luma( imgLod( uv + vec2( 0.0, e ), 3.0 ) ) - luma( imgLod( uv - vec2( 0.0, e ), 3.0 ) ) )
              / ( 2.0 * e );
    float lap = luma( imgLod( uv + vec2( e, 0.0 ), 3.0 ) ) + luma( imgLod( uv - vec2( e, 0.0 ), 3.0 ) )
                + luma( imgLod( uv + vec2( 0.0, e ), 3.0 ) ) + luma( imgLod( uv - vec2( 0.0, e ), 3.0 ) ) - 4.0 * L0;
    float k = ( 0.4 + 1.4 * clamp( bendP, 0.0, 1.0 ) ) * ( 0.5 + 0.9 * clamp( audioSwell, 0.0, 1.0 ) );
    float focus = 1.0 + k * 22.0 * lap;
    vec2  uv2 = uv + ( lamp * 0.3 + g * 0.01 * k );
    vec3  col = imgLod( uv2, 0.5 ) * clamp( focus, 0.35, 2.2 );
    col = mix( vec3( luma( col ) ) * 0.8, col, 0.4 + 0.6 * clamp( k, 0.0, 1.0 ) );
    col *= 0.9 + 0.2 * exp( -dot( p - lamp, p - lamp ) * 1.5 );
    finish( col );
}
