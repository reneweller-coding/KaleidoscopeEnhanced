#version 330 core
/*****************************************************************************\
 *                              ReactionFrontsOnPhotoRelief.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  REACTION FRONTS ON PHOTO RELIEF: a reaction front (Fisher-KPP) whose speed depends on the relief of the photo:
 *  it runs downhill faster, hangs on the ridges and flows round the summits; the photo's brightness is the height,
 *  the front is the edge of a spreading colour that lights the photo up behind it.
 *
 *  New seeds are sown at new places on every cycle and the picture fades before the next, so the fronts start again
 *  and again.  The field is a small field of the scene's own.  The vigour of the front follows the swell of the
 *  music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the vigour of the front (the growth rate)
 *
 *  Knobs: slopeP (how strongly the relief steers the front), hueP.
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

uniform float slopeP; ///< Slope knob: how strongly the relief steers the front, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 320 180 240 32
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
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
/**  The photo coordinate of a field cell.
 *
 * @param c  The cell coordinate. (in)
 *
 * @return
 *   The photo coordinate.
 **/
vec2 photoUV( vec2 c )
{
    return ( ( c / stateRes ) - 0.5 ) * vec2( 1.7778, 1.0 ) * 0.8 + 0.5;
}
/**  The relief height of a cell: the photo's brightness, softened.
 *
 * @param c  The cell. (in)
 *
 * @return
 *   The height.
 **/
float heightOf( vec2 c )
{
    return luma( imgLod( photoUV( c + 0.5 ), 2.5 ) );
}
/**  One step of the front: diffusion, a drift down the relief and logistic growth (the state pass).
 *
 * @return
 *   u, 0, 0, 1.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    if ( stateFrame < 0.5 )
        return vec4( 0.0, 0.0, 0.0, 1.0 );
    float u = stAt( ip ).r;
    float u_e = stAt( ip + ivec2( 1, 0 ) ).r, u_w = stAt( ip - ivec2( 1, 0 ) ).r, u_n = stAt( ip + ivec2( 0, 1 ) ).r,
          u_s = stAt( ip - ivec2( 0, 1 ) ).r;
    vec2  c = vec2( ip );
    vec2  grad = vec2( heightOf( c + vec2( 1.0, 0.0 ) ) - heightOf( c - vec2( 1.0, 0.0 ) ),
                       heightOf( c + vec2( 0.0, 1.0 ) ) - heightOf( c - vec2( 0.0, 1.0 ) ) )
                 * 0.5;
    float kap = 30.0 * ( 0.3 + 1.4 * clamp( slopeP, 0.0, 1.0 ) );
    vec2  vel = -kap * grad;
    float adv = -( vel.x > 0.0 ? vel.x * ( u - u_w ) : vel.x * ( u_e - u ) )
                - ( vel.y > 0.0 ? vel.y * ( u - u_s ) : vel.y * ( u_n - u ) );
    float h = heightOf( c );
    float r = 0.025 * ( 1.15 - 0.9 * h ) * ( 0.5 + 1.0 * clamp( audioSwell, 0.0, 1.0 ) );
    float dt = 0.5;
    float un = u + dt * ( 0.3 * ( u_e + u_w + u_n + u_s - 4.0 * u ) + clamp( adv, -0.3, 0.3 ) + r * u * ( 1.0 - u ) );
    float cyc = floor( stateFrame / 6000.0 );
    float ph = mod( stateFrame, 6000.0 );
    if ( ph < 30.0 )
    {
        for ( int k = 0; k < 3; ++k )
        {
            vec2 at = stateRes
                      * ( 0.15
                          + 0.7
                                * vec2( hash11( cyc * 5.1 + float( k ) * 1.3 ),
                                        hash11( cyc * 2.7 + float( k ) * 4.1 + 0.5 ) ) );
            vec2 d = c + 0.5 - at;
            un += 0.25 * exp( -dot( d, d ) / 10.0 );
        }
    }
    if ( ph > 5200.0 )
        un *= 0.985;
    return vec4( clamp( un, 0.0, 1.0 ), 0.0, 0.0, 1.0 );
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
    vec2  cc = ( p / vec2( asp, 1.0 ) + 0.5 ) * stateRes;
    float u = stLin( cc ).r;
    vec3  c = imgLod( p * 0.8 + 0.5, 0.7 );
    float front = 4.0 * u * ( 1.0 - u );
    finish( c * ( 0.3 + 0.85 * smoothstep( 0.0, 0.9, u ) ) + 0.5 * front * mix( c, vec3( 1.0 ), 0.6 ) );
}
