#version 330 core
/*****************************************************************************\
 *                              KerrSelfFocusingFilaments.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KERR SELF-FOCUSING FILAMENTS: an intense light beam in a Kerr medium focuses itself -- where it is brighter the
 *  medium refracts more, which gathers more light there -- and breaks up into filaments that wander, merge and
 *  split as the beam travels on.
 *
 *  Shown as the beam's history: the propagation runs outward from the centre line, each row one step of the
 *  nonlinear Schroedinger equation (saturable, so the filaments do not collapse), mirrored up and down.  The
 *  filaments carry the photo's colours.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the beam's power: loud passages break it into more filaments
 *    audioOnset      -> noise is sprinkled into the beam (new filaments seed there)
 *    audioKick       -> the filaments flash (light)
 *
 *  Knobs: powerP (the base power), spreadP (how much the filaments wander), photoP (photo share), hueP.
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
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.

uniform float powerP;  ///< Power knob: the base power, 0..1.
uniform float spreadP; ///< Spread knob, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 256 160 40 32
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
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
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
/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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
/**  One propagation step for this cell (the state pass): the ring buffer's next row is the saturable 1D nonlinear
 * Schroedinger equation advanced by leapfrog from the two rows before it; every other row keeps its step.
 *
 * @return
 *   Re A, Im A, |A|^2, 1.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    int   h = int( stateRes.y );
    if ( stateFrame < 1.5 )
    {
        // the input beam: a broad, slightly noisy profile in the first two rows
        float x = ( float( ip.x ) + 0.5 ) / stateRes.x - 0.5;
        float amp = ( 0.8 + 0.6 * clamp( powerP, 0.0, 1.0 ) ) * ( 0.85 + 0.15 * cos( 6.2831853 * x * 3.0 ) )
                    * ( 0.96 + 0.08 * valueNoise2( vec2( float( ip.x ) * 0.15, 0.5 ) ) ); // smooth ripples seed the
                                                                                          // filaments
        return vec4( amp, 0.0, amp * amp, 1.0 );
    }
    int row = int( mod( stateFrame, float( h ) ) );
    if ( ip.y != row )
        return stAt( ip );
    int r1 = ( row + h - 1 ) % h, r2 = ( row + h - 2 ) % h;
    // the beam drifts sideways a little (both earlier rows read at the same shifted place): the filaments wander
    float dr = 0.25 * sin( 0.05 * sceneTime ) + 0.15 * sin( 0.013 * sceneTime + 1.0 );
    float xs = float( ip.x ) + 0.5 + dr;
    vec2  a = stLin( vec2( xs, float( r1 ) + 0.5 ) ).rg, a_old = stLin( vec2( xs, float( r2 ) + 0.5 ) ).rg;
    vec2  lap = stLin( vec2( xs + 1.0, float( r1 ) + 0.5 ) ).rg + stLin( vec2( xs - 1.0, float( r1 ) + 0.5 ) ).rg
                - 2.0 * a;
    float dz = 0.06; // leapfrog: stable while dz (4 D + N) < 1
    float I = dot( a, a );
    float gain = 0.5 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float nl = gain * I / ( 1.0 + 0.25 * I ); // saturable Kerr nonlinearity
    float diff = 0.5 * ( 0.6 + 0.8 * clamp( spreadP, 0.0, 1.0 ) );
    // i A_z = -(D A_xx + N A): A_z = i (D A_xx + N A); leapfrog A_new = A_old + 2 dz A_z
    vec2 rhs = diff * lap + nl * a;
    vec2 az = vec2( -rhs.y, rhs.x );
    // a touch of real diffusion damps the grid's own noise: taken from the older row (leapfrog with a lagged
    // diffusion is stable while 8 nu dz < 1; on the current row it would not be)
    vec2 lap_old = stLin( vec2( xs + 1.0, float( r2 ) + 0.5 ) ).rg + stLin( vec2( xs - 1.0, float( r2 ) + 0.5 ) ).rg
                   - 2.0 * a_old;
    vec2 an = a_old + 2.0 * dz * az + 2.0 * dz * 0.25 * lap_old;
    // a gentle pump holds the beam's mean power (the medium neither starves nor runs away), and onsets ripple it
    an *= 1.0 + 0.004 * ( 1.0 - dot( an, an ) );
    if ( clamp( audioOnset, 0.0, 1.0 ) > 0.6 )
        an *= 1.0 + 0.06 * ( valueNoise2( vec2( float( ip.x ) * 0.2, stateFrame * 0.1 ) ) - 0.5 );
    float m = length( an );
    if ( m > 4.0 )
        an *= 4.0 / m; // a guard, never reached in a healthy run
    return vec4( an, dot( an, an ), 1.0 );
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
    float rows = 0.5 * stateRes.y * 0.9;
    float age = abs( p.y ) * 2.0 * rows; // the newest row on the centre line
    float g_f = stateFrame - 1.0 + stateFrac - age;
    float g = floor( g_f );
    int   h = int( stateRes.y );
    float xs = ( p.x / 1.7777778 + 0.5 ) * stateRes.x;
    vec2  c = vec2( xs, mod( g, float( h ) ) + 0.5 );
    float I = texture( texState, c / stateRes ).b;
    float lit = smoothstep( 0.3, 2.2, I ) + 0.15 * min( I, 1.0 ); // the filaments against the dimmer beam
    vec2  uv = p * 0.7 + 0.5;
    vec3  photo = imgLod( uv, 0.6 );
    vec3  tone = imgPalette( 0.1 + 0.3 * lit + 0.03 * audioPhase );
    vec3  col = photo * 0.12 + mix( tone * 1.6, photo * 2.0, 0.35 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * lit;
    col += mix( tone, vec3( 1.0 ), 0.6 ) * smoothstep( 0.85, 1.0, lit ) * 0.3 * ( 0.4 + clamp( audioKick, 0.0, 1.0 ) );
    col *= g < 1.0 ? 0.0 : 1.0;
    finish( col );
}
