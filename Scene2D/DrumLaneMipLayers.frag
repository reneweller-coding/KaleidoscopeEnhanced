#version 330 core
/*****************************************************************************\
 *                              DrumLaneMipLayers.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DRUM LANE MIP LAYERS: the drum lanes are scales: the bass drum moves the coarsest level of the photo, the snare
 *  the middle one, the hi-hat the finest, each with a phase of its own that runs on with the lane's own smoothed
 *  energy (integrated in a small field of the scene's own), so the three levels of detail drift against each other
 *  like three separate transparencies: broad fields of colour, edges, and grain, each sliding its own way.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioKick/Snare/Hat -> the speed of the coarse, middle and fine level (integrated, never a jump)
 *    audioSwell      -> how strongly the detail levels are added
 *
 *  Knobs: gainP (how strongly the detail levels show), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSnare;     ///< Snare envelope, 0..1.
uniform float audioHat;       ///< Hi-hat / cymbal onset envelope, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float gainP; ///< Gain knob: how strongly the detail levels show, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 3 1 30 32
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


/**  This texel's cell in the state pass.
 *
 * @return
 *   The cell's integer coordinate.
 **/
ivec2 stCell()
{
    return ivec2( gl_FragCoord.xy );
}
/**  The state pass: for each lane the smoothed energy (y) and its running integral (x).
 *
 * @return
 *   x the lane's phase, y the lane's smoothed energy, 0, 1.
 **/
vec4 stateStep()
{
    ivec2 c = stCell();
    vec4  old = stateFrame < 0.5 ? vec4( 0.0 ) : texelFetch( texState, c, 0 );
    float e = c.x == 0 ? audioKick : ( c.x == 1 ? audioSnare : audioHat );
    float sm = old.y + ( clamp( e, 0.0, 1.0 ) - old.y ) * 0.06;
    return vec4( mod( old.x + sm / 30.0, 1000.0 ), sm, 0.0, 1.0 );
}
/**  A detail band of the photo, shifted.
 *
 * @param uv   The place. (in)
 * @param lod  The band's lower level; the band is this level minus the one two levels coarser. (in)
 *
 * @return
 *   The band (signed colour).
 **/
vec3 mipBand( vec2 uv, float lod )
{
    return imgLod( uv, lod ) - imgLod( uv, lod + 2.0 );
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
    vec2  uv = p * 0.8 + 0.5;
    vec4  s0 = texelFetch( texState, ivec2( 0, 0 ), 0 ), s1 = texelFetch( texState, ivec2( 1, 0 ), 0 ),
          s2 = texelFetch( texState, ivec2( 2, 0 ), 0 );
    float t = sceneTime;
    vec2  sh0 = vec2( cos( 0.6 ), sin( 0.6 ) ) * ( s0.x * 0.3 + 0.012 * t );
    vec2  sh1 = vec2( cos( 2.1 ), sin( 2.1 ) ) * ( s1.x * 0.3 + 0.018 * t );
    vec2  sh2 = vec2( cos( 3.9 ), sin( 3.9 ) ) * ( s2.x * 0.3 + 0.026 * t );
    float g = 0.4 + 0.5 * clamp( gainP, 0.0, 1.0 ) + 0.3 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col = imgLod( uv + sh0, 5.0 ) * 1.05;
    col += mipBand( uv + sh1, 2.2 ) * g * ( 0.8 + 0.8 * s1.y );
    col += mipBand( uv + sh2, 0.3 ) * g * ( 0.9 + 0.8 * s2.y );
    finish( max( col, 0.0 ) * ( 0.95 + 0.4 * s0.y ) );
}
