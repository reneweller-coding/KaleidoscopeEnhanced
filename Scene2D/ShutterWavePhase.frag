#version 330 core
/*****************************************************************************\
 *                              ShutterWavePhase.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SHUTTER WAVE PHASE: venetian blinds before the photo: slats open and close in time with the bar, each one a
 *  little later than the one above it, so that a wave of opening runs down the picture and the photo shines through
 *  the slits; the slats are dark metal that catches the light by their tilt.
 *
 *  The wave runs twice a bar.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBarPhase   -> the wave of opening runs twice through the bar
 *    audioSwell      -> how wide the slats open
 *    audioPhrasePos  -> the photo behind drifts slowly and closes after a phrase
 *
 *  Knobs: slatP (the number of slats), hueP.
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

uniform float slatP; ///< Slat knob: the number of slats, 0..1.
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
/**  The position inside the phrase (eight bars), 0..1, continuous (16 s a phrase where the tempo is not known).
 *
 * @return
 *   The phase; it wraps once a phrase.
 **/
float rhyPhrase()
{
    return audioPhrasePos;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float N = 14.0 + 14.0 * clamp( slatP, 0.0, 1.0 );
    float bar = rhyBar(), ph = rhyPhrase();
    float yy = ( 0.5 - p.y ) * N;
    float k = floor( yy );
    float f = fract( yy );
    float o = 0.5 + 0.5 * sin( 6.2831853 * ( 2.0 * bar - k / N * 1.5 ) );
    float open = clamp( o * ( 0.55 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) ) + 0.05, 0.04, 0.97 );
    float hole = smoothstep( 0.5 * open + 0.03, 0.5 * open - 0.01, abs( f - 0.5 ) );
    vec2  uv = ( p + vec2( 0.25 * sin( 6.2831853 * ph ), 0.0 ) ) * 0.8 + 0.5;
    vec3  c = imgLod( uv, 0.5 );
    float tilt = ( f - 0.5 ) * ( 1.0 - open );
    vec3 metal = vec3( 0.06, 0.065, 0.075 ) + 0.3 * imgLod( uv, 5.0 ) * ( 0.35 + 0.65 * smoothstep( -0.3, 0.3, tilt ) );
    finish( mix( metal, c * 1.2, hole ) );
}
