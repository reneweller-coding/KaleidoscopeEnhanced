#version 330 core
/*****************************************************************************\
 *                              TempoSpiralDensity.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEMPO SPIRAL DENSITY: a spiral whose number of arms follows the tempo: the faster the music, the more arms, and
 *  the change is a cross-over between a spiral of n arms and one of n + 1, never a jump; every arm carries the
 *  photo at its own scale.
 *
 *  The tempo is measured from the beats in a small field of the scene's own (the time between beat wraps,
 *  smoothed); the spiral turns slowly with the drive of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBeatPhase  -> the tempo (measured over the beats, smoothed): from three arms at a slow tempo to twelve at
 *    a fast one
 *    audioAdvance    -> the spiral turns (integrated)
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
// @state 1 1 30 32
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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


// ---- the beat, the bar and the phrase as clocks ----
/**  The position inside the beat, 0..1 (it stands where the tempo is not known).
 *
 * @return
 *   The phase; use it only through periodic functions, it wraps once a beat.
 **/
float rhyBeat()
{
    return audioBeatPhase;
}

/**  The state pass: the tempo in beats a second (x), the last beat phase (y) and the steps since the last beat (z).
 *
 * @return
 *   The state.
 **/
vec4 stateStep()
{
    float bp = rhyBeat();
    if ( stateFrame < 0.5 )
        return vec4( 0.0, bp, 0.0, 0.0 );
    vec4  old = texelFetch( texState, ivec2( 0, 0 ), 0 );
    float steps = old.z + 1.0;
    float tempo = old.x;
    if ( bp < old.y - 0.5 )
    {
        float bps = 30.0 / steps;
        if ( bps > 1.0 && bps < 4.0 )
            tempo = tempo < 0.1 ? bps : mix( tempo, bps, 0.25 );
        steps = 0.0;
    }
    // w: the tempo the picture shows, following the measured one over ~1.5 s -- the measurement moves a quarter of the
    // way on every beat, and the arms changed in steps there (the jump screening of 02.12.2026)
    float shown = old.w < 0.1 ? tempo : old.w + ( tempo - old.w ) * 0.022;
    return vec4( tempo, bp, steps, shown );
}
/**  A spiral of n arms, the photo in every arm.
 *
 * @param p     The pixel. (in)
 * @param n     The number of arms. (in)
 * @param spin  The turn. (in)
 * @param wr    The winding. (in)
 *
 * @return
 *   The colour.
 **/
vec3 armSpiral( vec2 p, float n, float spin, float wr )
{
    float r = length( p ) + 0.001, a = atan( p.y, p.x );
    float s = ( ( a + 3.1415927 ) / 6.2831853 + wr * log( r + 0.05 ) - spin ) * n;
    float fa = fract( s );
    float arm = mod( floor( s ), n );
    float body = smoothstep( 0.0, 0.1, fa ) * smoothstep( 1.0, 0.9, fa );
    float z = 0.6 + 0.9 * hash21( vec2( arm, n ) );
    vec3  c = imgLod( p * z * 0.8 + 0.5 + 0.1 * vec2( sin( arm ), cos( arm ) ), 0.6 );
    return c * ( 0.25 + 0.85 * body );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2  p = screenP();
    vec4  st = texelFetch( texState, ivec2( 0, 0 ), 0 );
    float bpm = st.w > 0.1 ? st.w * 60.0 : 120.0;
    float arms = 3.0 + 9.0 * clamp( ( bpm - 70.0 ) / 100.0, 0.0, 0.999 );
    float n0 = floor( arms );
    float spin = 0.03 * audioAdvance + 0.01 * sceneTime;
    float wr = 0.2 + 0.5 * clamp( wrapP, 0.0, 1.0 );
    vec3  col = mix( armSpiral( p, n0, spin, wr ), armSpiral( p, n0 + 1.0, spin, wr ),
                     smoothstep( 0.0, 1.0, fract( arms ) ) );
    finish( col * ( 0.95 + 0.2 * clamp( audioSwell, 0.0, 1.0 ) ) * 1.1 );
}
