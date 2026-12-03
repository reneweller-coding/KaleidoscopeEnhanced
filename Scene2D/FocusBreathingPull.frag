#version 330 core
/*****************************************************************************\
 *                              FocusBreathingPull.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FOCUS BREATHING PULL: focus breathing: when a lens is focused its angle of view changes; the photo swells and
 *  shrinks in rings from the middle, pulling the edges after it, while the plane of sharpness travels through the
 *  depth (the brightness of the photo stands for depth: what lies at the focus is sharp, the rest soft).
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the focus's position (integrated, slow)
 *    audioSwell      -> the breath's depth
 *
 *  Knobs: breathP (the base breathing), softP (the base softness off the focus), hueP.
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

uniform float breathP; ///< Breath knob: the base breathing, 0..1.
uniform float softP;   ///< Soft knob: the base softness off the focus, 0..1.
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
    float t = 0.08 * sceneTime + 0.5 * audioPhase;
    float ph = sin( t );
    float r = length( p );
    float amp = ( 0.02 + 0.06 * clamp( breathP, 0.0, 1.0 ) ) * ( 0.5 + 1.0 * clamp( audioSwell, 0.0, 1.0 ) );
    float z = 1.0 + amp * ph * ( 0.4 + 1.2 * r );
    vec2  pp = p * z;
    vec2  uv = pp * 0.8 + 0.5;
    float depth = luma( imgLod( uv, 2.5 ) );
    float focus = 0.5 + 0.35 * sin( 0.7 * t + 1.0 );
    float lod = 0.2 + ( 1.0 + 4.5 * clamp( softP, 0.0, 1.0 ) ) * smoothstep( 0.0, 0.5, abs( depth - focus ) );
    finish( imgLod( uv, lod ) * 1.05 );
}
