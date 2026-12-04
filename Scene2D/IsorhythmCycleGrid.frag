#version 330 core
/*****************************************************************************\
 *                              IsorhythmCycleGrid.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ISORHYTHM CYCLE GRID: isorhythm: two cycles of unequal length -- seven tones and five beats -- run against each
 *  other and their phase shift is a grid in which every cell is another piece of the photo: the 35 cells are met
 *  one after the other, a bright cell as each comes up and a glow fading behind it, and only after thirty-five
 *  beats does the pattern close.
 *
 *  The beats are counted in a small field of the scene's own, so the walk never jumps.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBeatPhase  -> the beats counted (35 to a cycle), the share of the current one
 *    audioSwell      -> the cells' light
 *
 *  Knobs: gapP (the width of the joints), hueP.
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

uniform float gapP; ///< Gap knob: the width of the joints, 0..1.
uniform float hueP; ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 1 1 30 32
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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

/**  The state pass: the beats counted modulo thirty-five (x) and the last beat phase (y).
 *
 * @return
 *   x the counted beats, y the last beat phase, 0, 1.
 **/
vec4 stateStep()
{
    float bp = rhyBeat();
    if ( stateFrame < 0.5 )
        return vec4( 0.0, bp, 0.0, 1.0 );
    vec4 old = texelFetch( texState, ivec2( 0, 0 ), 0 );
    return vec4( mod( old.x + ( bp < old.y - 0.5 ? 1.0 : 0.0 ), 35.0 ), bp, 0.0, 1.0 );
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
    float asp = resolution.x / resolution.y;
    vec4  st = texelFetch( texState, ivec2( 0, 0 ), 0 );
    float bp = rhyBeat();
    float pos = mod( st.x + ( bp < st.y - 0.5 ? 1.0 : 0.0 ) + bp, 35.0 );
    vec2  g = vec2( ( p.x / asp + 0.5 ) * 7.0, ( 0.5 - p.y ) * 5.0 );
    vec2  cell = floor( clamp( g, vec2( 0.0 ), vec2( 6.999, 4.999 ) ) );
    vec2  f = fract( g );
    float n = mod( 15.0 * cell.x + 21.0 * cell.y, 35.0 );
    float dl = mod( pos - n + 17.5, 35.0 ) - 17.5;
    float glow = exp( -max( dl, 0.0 ) * 0.2 + min( dl, 0.0 ) * 3.0 );
    vec2  tile = ( cell + 0.5 ) / vec2( 7.0, 5.0 );
    float z = 1.0 - 0.3 * glow;
    vec2  q = ( ( tile - 0.5 ) + ( f - 0.5 ) / vec2( 7.0, 5.0 ) * z ) * vec2( asp, 1.0 );
    vec3  c = imgLod( q * 0.8 + 0.5, 0.6 );
    float gap = 0.02 + 0.05 * clamp( gapP, 0.0, 1.0 );
    float joint = smoothstep( 0.0, gap, min( f.x, 1.0 - f.x ) ) * smoothstep( 0.0, gap * 1.4, min( f.y, 1.0 - f.y ) );
    float lit = 0.5 + 0.9 * glow + 0.25 * clamp( audioSwell, 0.0, 1.0 );
    finish( c * lit * joint * 1.1 );
}
