#version 330 core
/*****************************************************************************\
 *                              BellStrikePartialRings.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BELL STRIKE PARTIAL RINGS: a bell: on striking, prime, tierce, fifth and nominal sound with their own decay
 *  times; in the picture rings of the photo arise that swing in four modes, where the tierce forces the rings into
 *  a second symmetry.
 *
 *  Each partial is a ring pattern with its own angular count (2, 3, 4, 5) whose strength follows one band of the
 *  spectrum, and the photo is shifted by the sum.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSubBass, audioBass, audioMid, audioHigh -> the strength of the four partials (amplitudes only)
 *    audioRolloff -> the decay (how long the higher partials stand)
 *
 *  Knobs: sizeP (the ring spacing), hueP.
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
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioRolloff;   ///< Spectral rolloff: how far the energy reaches into the highs, 0..1.
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioMidSlow;   ///< The middle band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioHighSlow;  ///< The high band over about a second, 0..1: geometry may follow it (rule V7d).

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
    float r = length( p ) + 1e-4;
    float th = atan( p.y, p.x );
    float sp = 5.0 + 5.0 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) );
    float t = sceneTime;
    float rolloff = 0.4 + 0.6 * clamp( audioRolloff, 0.0, 1.0 );
    float a0 = 0.4 + 0.6 * clamp( audioBassSlow, 0.0, 1.0 );
    float a1 = 0.4 + 0.6 * clamp( audioBassSlow, 0.0, 1.0 );
    float a2 = ( 0.3 + 0.7 * clamp( audioMidSlow, 0.0, 1.0 ) ) * rolloff;
    float a3 = ( 0.3 + 0.7 * clamp( audioHighSlow, 0.0, 1.0 ) ) * rolloff * rolloff;
    float w0 = a0 * cos( sp * 1.0 * r * 6.2831853 - 0.7 * t ) * cos( 2.0 * th + 0.1 * t );
    float w1 = a1 * cos( sp * 1.2 * r * 6.2831853 - 0.9 * t ) * cos( 3.0 * th - 0.12 * t );
    float w2 = a2 * cos( sp * 1.5 * r * 6.2831853 - 1.2 * t ) * cos( 4.0 * th + 0.14 * t );
    float w3 = a3 * cos( sp * 2.0 * r * 6.2831853 - 1.6 * t ) * cos( 5.0 * th - 0.16 * t );
    float w = ( w0 + w1 + w2 + w3 ) * 0.25;
    vec2  dir = p / r;
    vec2  uv = p * 0.85 + 0.5 + 0.03 * w * dir;
    vec3  c = imgLod( uv, 0.5 );
    float ring = smoothstep( 0.35, 0.0, abs( w ) ) * 0.35;
    vec3  col = c * ( 0.7 + 0.6 * w ) + vec3( 0.9, 0.75, 0.4 ) * ring * exp( -r * 2.0 );
    finish( col * 1.1 );
}
