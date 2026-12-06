#version 330 core
/*****************************************************************************\
 *                              VelvetNapSweep.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  VELVET NAP SWEEP: velvet: a stroke of the hand turns the pile into streaks, and the photo brightens and darkens
 *  where the fibres lie against or with the light; the streaks wander across the picture.
 *
 *  The colours are the photo's; the pile changes only the sheen.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioMelodyPitch -> the streaks' angle follows the melody (smoothed)
 *    audioSwell      -> the streaks' width and contrast
 *    audioPhase      -> the hand's stroke moves across (integrated)
 *
 *  Knobs: strokeP (the stroke's width), sheenP (the pile's sheen), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 over the tracked range.

uniform float strokeP; ///< Stroke knob: the stroke's width, 0..1.
uniform float sheenP;  ///< Sheen knob: the pile's sheen, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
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
    vec2  uv = p * 0.8 + 0.5;
    float t = sceneTime * 0.2 + 1.5 * audioPhase;
    float a = 1.3 * sin( 2.0 * p.x + 0.3 * t ) + 1.1 * sin( 2.5 * p.y - 0.2 * t + 1.0 )
              + 2.0 * ( valueNoise2( p * 3.0 + 0.05 * t ) - 0.5 );
    vec2  c = 0.7 * vec2( sin( 0.17 * t ), cos( 0.13 * t ) );
    vec2  dir = vec2( cos( 0.6 + 0.3 * sin( 0.1 * t ) ), sin( 0.6 + 0.3 * sin( 0.1 * t ) ) );
    float w = 0.12 + 0.3 * clamp( strokeP, 0.0, 1.0 ) + 0.1 * clamp( audioSwell, 0.0, 1.0 );
    float stroke = smoothstep( w, 0.0, abs( dot( p - c, vec2( -dir.y, dir.x ) ) ) );
    float nap_a = a + 1.1 * stroke + 0.6 * clamp( audioMelodyPitch, 0.0, 1.0 );
    float sheen = pow( abs( sin( nap_a - 0.4 ) ), 2.0 );
    float amt = 0.5 + 0.8 * clamp( sheenP, 0.0, 1.0 ) * ( 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    vec3  col = imgLod( uv, 0.5 ) * ( 0.5 + amt * sheen );
    finish( col * 1.05 );
}
