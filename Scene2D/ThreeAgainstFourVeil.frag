#version 330 core
/*****************************************************************************\
 *                              ThreeAgainstFourVeil.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  THREE AGAINST FOUR VEIL: two sets of lines whose periods stand to each other as three to four, tied to the bar:
 *  one set moves three lines through a bar, the other four, and where they cross a moire forms, opening and closing
 *  again in time.
 *
 *  The veil lies over the photo and bends it a little where the lines are thick; the directions of the two sets
 *  turn once through a phrase, so the picture never repeats within the phrase and closes at its end.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBarPhase   -> the two sets run three and four lines a bar
 *    audioPhrasePos  -> the directions turn a half-turn a phrase (the lines look the same after it)
 *    audioSwell      -> the moire's contrast
 *
 *  Knobs: lineP (how fine the lines), hueP.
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

uniform float lineP; ///< Line knob: how fine the lines, 0..1.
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
    vec2  uv = p * 0.8 + 0.5;
    float bar = rhyBar(), ph = rhyPhrase();
    float f0 = 26.0 + 30.0 * clamp( lineP, 0.0, 1.0 );
    float a0 = 0.3 + 3.1415927 * ph, b0 = 1.25 - 3.1415927 * ph;
    float s_a = dot( p, vec2( cos( a0 ), sin( a0 ) ) ) * f0 - 3.0 * bar;
    float s_b = dot( p, vec2( cos( b0 ), sin( b0 ) ) ) * f0 * 1.07 - 4.0 * bar;
    float l_a = smoothstep( 0.2, 0.5, abs( fract( s_a ) - 0.5 ) );
    float l_b = smoothstep( 0.2, 0.5, abs( fract( s_b ) - 0.5 ) );
    float cn = 0.35 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    float veil = ( 1.0 - cn * l_a ) * ( 1.0 - cn * l_b );
    vec3  c = imgLod( uv + 0.012 * vec2( l_a - l_b, l_b + l_a - 1.0 ), 0.6 );
    vec3  col = c * veil * 1.25 + 0.06 * imgLod( uv, 5.0 ) * ( 1.0 - veil );
    finish( col );
}
