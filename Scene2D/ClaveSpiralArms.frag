#version 330 core
/*****************************************************************************\
 *                              ClaveSpiralArms.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CLAVE SPIRAL ARMS: a spiral of sixteen arms, of which five carry the hits of the son clave -- steps one, four,
 *  seven, eleven and thirteen of the bar's sixteen -- and show the photo; each arm lights up as its step comes
 *  round and then shows the photo larger; the others are only dim ghost arms.
 *
 *  The spiral turns slowly with the drive of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBarPhase   -> the sixteen steps of the bar: each hit arm glows on its step and fades behind it
 *    audioAdvance    -> the spiral turns (integrated)
 *    audioSwell      -> the arms' width
 *
 *  Knobs: wrapP (how tightly the spiral winds), hueP.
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
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.
uniform float audioPhrasePos;   ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.

uniform float wrapP; ///< Wrap knob: how tightly the spiral winds, 0..1.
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


/**  The position inside the bar (four beats), 0..1, continuous (it stands where the tempo is not known).
 *
 * @return
 *   The phase; it wraps once a bar.
 **/
float rhyBar()
{
    return audioBarPhase;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float r = length( p ) + 0.001, a = atan( p.y, p.x );
    float spin = 0.04 * audioAdvance + 0.01 * sceneTime;
    float wr = 0.25 + 0.5 * clamp( wrapP, 0.0, 1.0 );
    float s = ( ( a + 3.1415927 ) / 6.2831853 + wr * log( r + 0.06 ) - spin ) * 16.0;
    float s16 = mod( s, 16.0 );
    float arm = floor( s16 );
    float f = fract( s16 );
    float step16 = rhyBar() * 16.0;
    float hit = ( arm < 0.5 || ( arm > 2.5 && arm < 3.5 ) || ( arm > 5.5 && arm < 6.5 ) || ( arm > 9.5 && arm < 10.5 )
                  || ( arm > 11.5 && arm < 12.5 ) )
                    ? 1.0
                    : 0.0;
    float dl = mod( step16 - arm - 0.5 + 8.0, 16.0 ) - 8.0;
    // The arm's hit comes up over about a step, not a third of one, and lights its arm by 40 %, zooming its photo by a
    // quarter: rising at 2.5 a step, an arm went to two and a half times its light and twice its zoom within three
    // or four frames (40 frames of a blinking tile on the catalogue bench with the event piece, 04.12.2026).
    float glow = exp( -max( dl, 0.0 ) * 0.5 + min( dl, 0.0 ) * 1.0 );
    float wid = 0.3 + 0.2 * clamp( audioSwell, 0.0, 1.0 ) + 0.1 * glow * hit;
    float body = smoothstep( wid, wid - 0.08, abs( f - 0.5 ) );
    float zoom = 0.8 + 0.25 * glow;
    vec3  c = imgLod( p * 0.8 * zoom + 0.5 + vec2( 0.05 * sin( arm ), 0.05 * cos( 1.7 * arm ) ), 0.6 );
    vec3  ghost = imgLod( p * 0.8 + 0.5, 1.5 ) * 0.4;
    vec3  col = mix( ghost * mix( 0.5, 1.2, body ), c * ( 0.85 + 0.35 * glow ), body * hit );
    finish( col * 1.1 );
}
