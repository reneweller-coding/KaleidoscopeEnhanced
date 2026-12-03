#version 330 core
/*****************************************************************************\
 *                              BlueNoiseDissolve.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BLUE NOISE DISSOLVE: a blue-noise threshold (evenly scattered grains): the photo appears out of grains that
 *  spread more evenly than white noise would, the threshold sweeping over the picture in a slow wave so that now
 *  one half, now the other is solid and the rest a scatter of the photo's own colour dots on a dimmed ground.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the threshold (how much of the photo has appeared)
 *    audioRoughness  -> the grain's size
 *    audioAdvance    -> the wave sweeps (integrated)
 *
 *  Knobs: grainP (the base grain size), hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.

uniform float grainP; ///< Grain knob: the base grain size, 0..1.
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
    float t = sceneTime * 0.15 + 1.0 * audioAdvance;
    float g = 1.0 + 2.5 * clamp( grainP, 0.0, 1.0 ) + 2.0 * clamp( audioRoughness, 0.0, 1.0 );
    vec2  q = floor( gl_FragCoord.xy / g );
    float ign = fract( 52.9829189 * fract( dot( q, vec2( 0.06711056, 0.00583715 ) ) ) );
    float wave = 0.5 + 0.5 * sin( 2.0 * p.x + 1.3 * p.y - 0.5 * t );
    float amount = clamp( 0.25 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) + 0.45 * ( wave - 0.5 ), 0.0, 1.0 );
    float on = smoothstep( ign - 0.04, ign + 0.04, amount );
    vec3  c = imgLod( uv, 0.5 );
    vec3  col = mix( imgLod( uv, 3.0 ) * 0.5, c, on );
    finish( col * 1.05 );
}
