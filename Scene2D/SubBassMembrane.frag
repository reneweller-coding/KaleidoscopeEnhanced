#version 330 core
/*****************************************************************************\
 *                              SubBassMembrane.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SUB BASS MEMBRANE: the photo as a membrane over which deep waves run from two centres outward and deform it:
 *  broad swells that lift and lower the picture, shaded by their slope so the surface can be seen; the amplitude
 *  follows the sub-bass smoothed over a second, the phase of the waves runs on with it (both in a small field of
 *  the scene's own), so the membrane swells and the waves run faster as the bass deepens -- never shaking, always
 *  flowing.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSubBass    -> the amplitude and the running of the waves (smoothed, integrated)
 *    audioSwell      -> the shading's depth
 *
 *  Knobs: waveP (how long the waves are), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float waveP; ///< Wave knob.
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


/**  The state pass: the smoothed sub-bass (x) and the wave clock that runs on with it (y).
 *
 * @return
 *   x the smoothed sub-bass, y the wave clock, 0, 1.
 **/
vec4 stateStep()
{
    vec4  old = stateFrame < 0.5 ? vec4( 0.0 ) : texelFetch( texState, ivec2( 0, 0 ), 0 );
    float sm = old.x + ( clamp( audioSubBass, 0.0, 1.0 ) - old.x ) * 0.04;
    return vec4( sm, mod( old.y + ( 0.12 + 0.6 * sm ) / 30.0, 1000.0 ), 0.0, 1.0 );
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
    float K = 2.0 + 4.0 * ( 1.0 - clamp( waveP, 0.0, 1.0 ) );
    float gr = 0.14 + 0.28 * clamp( st.x * 2.0, 0.0, 1.0 ) + 0.05 * clamp( audioSwell, 0.0, 1.0 );
    float amp = gr / ( 6.2831853 * K );
    vec2  c1 = vec2( -0.2, 0.05 ), c2 = vec2( 0.45, -0.12 );
    vec2  d1 = p - c1, d2 = p - c2;
    float r1 = length( d1 ) + 0.001, r2 = length( d2 ) + 0.001;
    float ph1 = 6.2831853 * ( r1 * K - st.y ), ph2 = 6.2831853 * ( r2 * K * 0.8 - st.y * 0.7 + 0.3 );
    float h1 = sin( ph1 ) * exp( -1.1 * r1 ), h2 = sin( ph2 ) * exp( -1.1 * r2 );
    float s1 = cos( ph1 ) * exp( -1.1 * r1 ), s2 = cos( ph2 ) * exp( -1.1 * r2 );
    vec2  disp = amp * ( d1 / r1 * h1 + d2 / r2 * h2 );
    float slope = ( s1 * 0.7 + s2 * 0.5 ) * gr;
    vec3  c = imgLod( ( p + disp ) * 0.8 + 0.5, 0.6 );
    float shade = 1.0 + ( 0.8 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) ) * slope + 0.25 * ( h1 + h2 ) * gr;
    finish( c * clamp( shade, 0.5, 1.6 ) * 1.05 );
}
