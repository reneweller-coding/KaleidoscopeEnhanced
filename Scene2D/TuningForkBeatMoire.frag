#version 330 core
/*****************************************************************************\
 *                              TuningForkBeatMoire.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TUNING FORK BEAT MOIRE: two almost equal tuning forks make a beat; in the picture two gratings of almost equal
 *  pitch lie on top of each other, and their moiré pulses with the difference.
 *
 *  The photo is the surface through which both gratings are seen; the detuning follows the roughness, and the
 *  gratings turn slowly against each other.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioRoughness -> the detuning of the second grating (glides)
 *    audioAdvance   -> the gratings turn and run (integrated)
 *
 *  Knobs: sizeP (the grating pitch), hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.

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
    float f1 = 30.0 + 40.0 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) );
    float det = 0.02 + 0.07 * clamp( audioRoughness, 0.0, 1.0 );
    float a1 = 0.02 * audioAdvance + 0.03 * sceneTime;
    float a2 = a1 + 0.05 + 0.04 * sin( 0.05 * sceneTime );
    float g1 = 0.5 + 0.5 * cos( 6.2831853 * f1 * dot( p, vec2( cos( a1 ), sin( a1 ) ) ) + 0.4 * sceneTime );
    float g2 = 0.5
               + 0.5 * cos( 6.2831853 * f1 * ( 1.0 + det ) * dot( p, vec2( cos( a2 ), sin( a2 ) ) ) - 0.3 * sceneTime );
    float T = smoothstep( 0.15, 0.6, g1 ) * smoothstep( 0.15, 0.6, g2 );
    vec3  c = imgLod( p * 0.85 + 0.5, 0.5 );
    vec3  col = c * ( 0.12 + 1.0 * T ) + imgLod( p * 0.85 + 0.5, 3.0 ) * 0.1;
    finish( col * 1.25 );
}
