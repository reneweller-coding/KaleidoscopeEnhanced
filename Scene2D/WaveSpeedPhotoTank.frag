#version 330 core
/*****************************************************************************\
 *                              WaveSpeedPhotoTank.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WAVE SPEED PHOTO TANK: a wave tank in which the speed of the waves depends on the brightness of the photo
 *  (bright is deep and fast, dark is shallow and slow): the waves run, bend toward the slow places, focus behind
 *  bright lenses and break at dark reefs, and the photo itself lies in the tank as the picture seen through the
 *  water, refracted by the slope of every wave, its crests catching a soft light.
 *
 *  Two sources wander through the tank; they swell softly on every beat (the beat's phase, never a jump) and their
 *  frequency follows the key.  The field runs on with the music (a small wave field of the scene's own).
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBeatPhase  -> the sources swell softly on every beat
 *    audioHarmAdvance -> the frequency of the sources follows the key
 *    audioSwell      -> the depth of the refraction
 *
 *  Knobs: depthP (how much the photo slows the waves), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.
uniform float audioPhrasePos;   ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.

uniform float depthP; ///< Depth knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 320 180 120 32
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
/**  One leapfrog step of the wave equation with the speed set by the photo (the state pass).
 *
 * @return
 *   u, the last u, 0, 1.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    if ( stateFrame < 0.5 )
        return vec4( 0.0, 0.0, 0.0, 1.0 );
    vec4  c = stAt( ip );
    float lap = stAt( ip + ivec2( 1, 0 ) ).r + stAt( ip - ivec2( 1, 0 ) ).r + stAt( ip + ivec2( 0, 1 ) ).r
                + stAt( ip - ivec2( 0, 1 ) ).r - 4.0 * c.r;
    // (the speed from a broader mip and at most 0.3 since 04.12.2026, 0.45 and mip 2 until then: the photo's sharp
    // lines set sharp jumps of the speed, which scatter the waves into the grid's finest modes, and at 0.45 those turn
    // by some 140 degrees a step -- nearly a new sign every frame, the refracted photo jumping to and fro along every
    // crack: the shimmer measure 0.84 on the catalogue bench; at 0.3 they turn by some 100 degrees.  And 120 steps a
    // second, not 240: the sources swing at 0.03 .. 0.05 of a turn a step, at 240 steps 7 to 12 Hz -- the ripples
    // themselves flickered)
    float l = luma( imgLod( photoUV( vec2( ip ) + 0.5 ), 3.0 ) );
    float c2 = 0.3 * ( 0.12 + 0.88 * pow( l, 0.5 + 1.5 * clamp( depthP, 0.0, 1.0 ) ) );
    float un = 2.0 * c.r - c.g + c2 * lap;
    vec2  q = ( vec2( ip ) + 0.5 ) / stateRes;
    float edge = min( min( q.x, 1.0 - q.x ), min( q.y, 1.0 - q.y ) );
    float damp = 1.0 - 0.07 * smoothstep( 0.1, 0.0, edge );
    un = c.r + damp * ( un - c.r ) - 0.0004 * c.r;
    float bp = rhyBeat();
    float env = smoothstep( 0.0, 0.15, bp ) * exp( -5.0 * bp );
    float fq = 0.03 + 0.02 * ( 0.5 + 0.5 * sin( 0.45 * audioHarmAdvance ) );
    for ( int k = 0; k < 2; ++k )
    {
        float fk = float( k );
        vec2  sp = stateRes
                   * ( 0.5
                       + 0.3
                             * vec2( sin( 0.00006 * stateFrame + 2.1 * fk ),
                                     cos( 0.00005 * stateFrame * 1.3 + 1.7 * fk ) ) );
        float d2 = dot( vec2( ip ) + 0.5 - sp, vec2( ip ) + 0.5 - sp );
        un += 0.12 * env * exp( -d2 / 6.0 ) * sin( 6.2831853 * fq * stateFrame + fk );
    }
    return vec4( clamp( un, -2.0, 2.0 ), c.r, 0.0, 1.0 );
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
    vec2  g = vec2( stLin( cc + vec2( 1.5, 0.0 ) ).r - stLin( cc - vec2( 1.5, 0.0 ) ).r,
                    stLin( cc + vec2( 0.0, 1.5 ) ).r - stLin( cc - vec2( 0.0, 1.5 ) ).r );
    float k = 0.025 + 0.06 * clamp( audioSwell, 0.0, 1.0 );
    vec3  c = imgLod( p * 0.8 + 0.5 + g * k * 4.0, 0.7 );
    vec3  n = normalize( vec3( -g * 5.0, 1.0 ) );
    float lam = clamp( dot( n, normalize( vec3( -0.4, 0.5, 0.8 ) ) ), 0.0, 1.0 );
    float spec = pow( clamp( dot( n, normalize( vec3( -0.4, 0.5, 1.8 ) ) ), 0.0, 1.0 ), 40.0 );
    finish( c * ( 0.45 + 0.75 * lam ) + 0.4 * spec * mix( c, vec3( 1.0 ), 0.5 ) );
}
