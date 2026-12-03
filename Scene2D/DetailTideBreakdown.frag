#version 330 core
/*****************************************************************************\
 *                              DetailTideBreakdown.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DETAIL TIDE BREAKDOWN: the photo's level of detail follows the arc of the music's energy: in a break it blurs
 *  into broad fields of colour (the coarse levels of the pyramid), with the build-up the detail comes back, and in
 *  the drop it is sharp down to the grain.
 *
 *  The tide is the slow energy (arousal, swell and build-up), never a raw signal, so the picture sharpens and
 *  softens like breathing.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioArousal    -> the slow level of the energy
 *    audioSwell      -> the swell on top of it
 *    audioBuildUp    -> the sharpening toward the drop
 *
 *  Knobs: depthP (how deep the blur goes), hueP.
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
uniform float audioArousal;   ///< Arousal of the music (energy, rhythm, brightness), 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBuildUp;   ///< Build-up toward a drop, 0..1.

uniform float depthP; ///< Depth knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
}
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
    float E = clamp( 0.2 + 0.55 * clamp( audioArousal, 0.0, 1.0 ) + 0.5 * clamp( audioSwell, 0.0, 1.0 )
                         + 0.45 * clamp( audioBuildUp, 0.0, 1.0 ),
                     0.0, 1.0 );
    float lod = ( 3.0 + 4.0 * clamp( depthP, 0.0, 1.0 ) ) * ( 1.0 - E );
    vec2  uv = ( p + 0.03 * vec2( sin( 0.06 * sceneTime + 0.1 * audioAdvance ), cos( 0.05 * sceneTime ) ) ) * 0.8 + 0.5;
    vec3  c = imgLod( uv, lod );
    float grain = ( hash21( gl_FragCoord.xy + 17.0 * fract( sceneTime ) ) - 0.5 ) * 0.12 * smoothstep( 0.6, 1.0, E );
    finish( c * ( 0.9 + 0.2 * E ) + grain );
}
