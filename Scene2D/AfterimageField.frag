#version 330 core
/*****************************************************************************\
 *                              AfterimageField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  AFTERIMAGE FIELD: the eye's afterimage -- what was bright a moment ago glows on in its opponent colour.
 *
 *  The photo drifts and turns slowly; a memory of what the eye saw lags behind it, and wherever the picture has
 *  moved on, the memory shows through in complementary colours: red leaves cyan ghosts, yellow leaves violet ones.
 *  The field is never still, so the ghosts trail every edge.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the decay time: in quiet passages the afterimages linger
 *    audioPhase      -> the photo's turning (integrated)
 *    audioKick       -> the ghosts brighten (light)
 *
 *  Knobs: driftP (how fast the photo moves), ghostP (how strong the afterimages are), turnP (how much it turns),
 *  hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float driftP; ///< Drift knob: how fast the photo moves, 0..1.
uniform float ghostP; ///< Ghost knob: how strong the afterimages are, 0..1.
uniform float turnP;  ///< Turn knob: how much it turns, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 480 270 30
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
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
}
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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


/**  A cell wrapped into the field (the field is a torus).
 *
 * @param ip  The cell, anywhere. (in)
 *
 * @return
 *   The same cell inside 0..stateRes-1.
 *
 * The wrap uses floor, not %: GLSL leaves % undefined for a negative operand, and NVIDIA's -1 % 200 read a cell in
 * the middle of the field (a rotor-router grew four discs from one source).
 **/
ivec2 stWrap( ivec2 ip )
{
    vec2 s = stateRes;
    return ivec2( vec2( ip ) - s * floor( ( vec2( ip ) + 0.5 ) / s ) );
}
/**  The field at a cell, wrapped around.
 *
 * @param ip  The cell. (in)
 *
 * @return
 *   The cell's state from the last step.
 **/
vec4 stAt( ivec2 ip )
{
    return texelFetch( texState, stWrap( ip ), 0 );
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
/**  The field filtered at a coordinate in cells (linear, wrapped).
 *
 * @param c  The coordinate in cells (cell centres at .5). (in)
 *
 * @return
 *   The interpolated state.
 *
 * Outside the state pass it lies between the step before and the newest by the share of the next step already due
 * (stateFrac): the field takes its steps at its own rate, and shown as the newest alone it moved on unevenly -- one
 * step in one frame, two in the next (WaveSpeedPhotoTank, the shimmer measure 0.85 on the catalogue bench, 04.12.2026).
 **/
vec4 stLin( vec2 c )
{
    vec4 now = texture( texState, c / stateRes );
    return statePass == 1 ? now : mix( texture( texStatePrev, c / stateRes ), now, clamp( stateFrac, 0.0, 1.0 ) );
}
/**  The moving photo at a screen point, as the eye sees it now.
 *
 * @param p  The screen point. (in)
 *
 * @return
 *   The photo's colour there.
 **/
vec3 seen( vec2 p )
{
    float t = ( 0.12 + 0.25 * clamp( driftP, 0.0, 1.0 ) ) * sceneTime;
    vec2  q = rot2( ( 0.2 + 0.5 * clamp( turnP, 0.0, 1.0 ) ) * sin( 0.21 * sceneTime + 0.03 * audioPhase ) ) * p;
    q += 0.25 * vec2( sin( t * 2.3 ), cos( t * 1.7 ) );
    return imgLod( q * ( 0.8 + 0.1 * sin( t ) ) + 0.5, 0.8 );
}

/**  The eye's memory for this texel (the state pass): it follows what is seen, slowly.
 *
 * @return
 *   The remembered colour (rgb), 1.
 **/
vec4 stateStep()
{
    vec2 p = ( vec2( stCell() ) + 0.5 ) / stateRes * vec2( 1.7777778, 1.0 ) - vec2( 0.8888889, 0.5 );
    vec3 now = seen( p );
    if ( stateFrame < 0.5 )
        return vec4( now, 1.0 );
    float rate = 0.015 + 0.04 * clamp( audioSwell, 0.0, 1.0 ); // loud: the memory catches up faster
    return vec4( mix( stAt( stCell() ).rgb, now, rate ), 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2 p = screenP();
    vec3 now = seen( p );
    vec3 mem = stLin( ( p + vec2( 0.8888889, 0.5 ) ) / vec2( 1.7777778, 1.0 ) * stateRes ).rgb;
    // the afterimage: where the memory is brighter than what is seen now, its opponent colour glows
    vec3  diff = max( mem - now, 0.0 );
    vec3  opp = vec3( luma( diff ) ) * 2.0 - diff; // the opponent colour of what has faded
    float g = ( 1.2 + 1.8 * clamp( ghostP, 0.0, 1.0 ) ) * ( 0.8 + 0.6 * clamp( audioKick, 0.0, 1.0 ) );
    vec3  col = now * 0.7 + max( opp, 0.0 ) * g + diff * 0.2;
    finish( col );
}
