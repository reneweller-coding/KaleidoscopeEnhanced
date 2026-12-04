#version 330 core
/*****************************************************************************\
 *                              OuchiFloat.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  OUCHI FLOAT: the Ouchi illusion: a disc of upright bars lies in a ground of horizontal bars (both checkerboards
 *  of long rectangles) and swims free of the picture as soon as the eye moves; the bars are cut from the photo,
 *  dark and bright parts of its own colour.
 *
 *  The disc wanders over the picture with the melody (the melody's pitch, smoothed in a small field of the scene's
 *  own, lifts and lowers its path) and the number of bars follows the spectral spread.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioMelodyPitch -> the disc's path rises and falls (smoothed, never a jump)
 *    audioSpread     -> the number of bars
 *    audioAdvance    -> the disc wanders (integrated)
 *
 *  Knobs: barP (the bars' size), hueP.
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
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 over the tracked range.
uniform float audioSpread;      ///< Spectral spread, 0..1.

uniform float barP; ///< Bar knob: the bars' size, 0..1.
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


/**  The state pass: the melody's pitch, smoothed over a second or two.
 *
 * @return
 *   x the smoothed pitch, 0, 0, 1.
 **/
vec4 stateStep()
{
    float old = stateFrame < 0.5 ? clamp( audioMelodyPitch, 0.0, 1.0 ) : texelFetch( texState, ivec2( 0, 0 ), 0 ).x;
    return vec4( old + ( clamp( audioMelodyPitch, 0.0, 1.0 ) - old ) * 0.02, 0.0, 0.0, 1.0 );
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
    float t = sceneTime;
    vec4  st = texelFetch( texState, ivec2( 0, 0 ), 0 );
    vec2  ctr = vec2( 0.34 * sin( 0.05 * t + 0.15 * audioAdvance ),
                      0.1 * cos( 0.04 * t + 0.1 * audioAdvance ) + 0.3 * ( st.x - 0.5 ) );
    float nb = ( 7.0 + 10.0 * ( 1.0 - clamp( barP, 0.0, 1.0 ) ) ) * ( 0.8 + 0.5 * clamp( audioSpread, 0.0, 1.0 ) );
    float disc = smoothstep( 0.015, -0.015, length( ( p - ctr ) * vec2( 1.0, 1.1 ) ) - 0.27 );
    vec2  qh = vec2( p.x * nb * 0.45, p.y * nb * 1.8 );
    vec2  qv = vec2( p.x * nb * 1.8, p.y * nb * 0.45 );
    float th = mod( floor( qh.x ) + floor( qh.y ), 2.0 );
    float tv = mod( floor( qv.x ) + floor( qv.y ), 2.0 );
    float tone = mix( th, tv, disc );
    vec3  c = imgLod( p * 0.8 + 0.5, 1.5 );
    finish( c * mix( 0.14, 1.2, tone ) );
}
