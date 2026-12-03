#version 330 core
/*****************************************************************************\
 *                              SpokeWheelAliasing.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SPOKE WHEEL ALIASING: two counter-rotating spoked wheels in front of the photo, like the carriage-wheel effect:
 *  the photo is peeled out in rotating sectors where the spokes of both wheels part, and the sectors seem to run
 *  backward whenever the wheels' turn is near a multiple of the spoke spacing.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the wheels' turn (integrated, never a jump)
 *    audioSwell      -> the spokes' width (the wheels open as the music swells)
 *
 *  Knobs: spokesP (the spoke count, rolled once), rimP (the rim rings), hueP.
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

uniform float spokesP; ///< Spokes knob: the spoke count, rolled once, 0..1.
uniform float rimP;    ///< Rim knob: the rim rings, 0..1.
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
    float t = sceneTime * 0.25 + 2.0 * audioAdvance;
    float n = 8.0 + 2.0 * floor( 6.0 * clamp( spokesP, 0.0, 1.0 ) );
    float th = atan( p.y, p.x );
    float r = length( p );
    float w = 0.22 + 0.25 * clamp( audioSwell, 0.0, 1.0 );
    float s1 = 0.5 + 0.5 * cos( n * ( th - 0.35 * t ) );
    float s2 = 0.5 + 0.5 * cos( n * ( th + 0.35 * t * 1.07 ) + 3.0 * r );
    float gap = smoothstep( 1.0 - w, 1.0 - w + 0.12, s1 ) * smoothstep( 1.0 - w, 1.0 - w + 0.12, s2 );
    float rim = smoothstep( 0.02, 0.0,
                            abs( fract( ( r + 0.05 * t ) * ( 2.0 + 6.0 * clamp( rimP, 0.0, 1.0 ) ) ) - 0.5 ) - 0.42 );
    vec3  col = imgLod( uv, 0.5 ) * ( 0.12 + 1.0 * clamp( gap + 0.4 * rim, 0.0, 1.0 ) );
    finish( col );
}
