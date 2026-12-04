#version 330 core
/*****************************************************************************\
 *                              ChemicalOscillatorLattice.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHEMICAL OSCILLATOR LATTICE: a field of chemical oscillators coupled to their neighbourhood (nonlocal Kuramoto
 *  with a phase lag) -- phase waves run across it, spirals turn, and around their cores the order breaks into a
 *  turbulent disc while the arms stay coherent: spiral chimeras, islands of order next to islands of chaos.
 *
 *  The phase shifts the photo: every oscillator reads the photo a little further along its cycle.  An endless,
 *  periodic field.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the coupling strength: loud music orders the field, quiet music lets it fall apart
 *    audioChroma     -> the natural frequencies: every cell's pitch class sets how fast it wants to turn
 *    audioOnset      -> a new spiral seeded at a wandering place (structure)
 *    audioPhase      -> the palette turns (integrated)
 *    audioKick       -> the incoherent cores flash (light)
 *
 *  Knobs: lagP (the phase lag: waves .. chimeras), reachP (the coupling radius), shiftP (how far the photo moves
 *  along the cycle), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;       ///< Seconds since this scene was activated.
uniform float sceneAdvance;    ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;    ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                               ///< backwards).
uniform float audioLevel;      ///< Overall loudness, 0..1.
uniform float audioValence;    ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;  ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;      ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;      ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;       ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioOnset;      ///< Onset envelope (any instrument), 0..1.
uniform float audioChroma[12]; ///< Pitch-class energies (12 values).

uniform float lagP;   ///< Lag knob: the phase lag: waves .. chimeras, 0..1.
uniform float reachP; ///< Reach knob: the coupling radius, 0..1.
uniform float shiftP; ///< Shift knob: how far the photo moves along the cycle, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 320 180 120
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
/**  Where the screen shows the field: a screen point (screenP()) mapped to field cells, the field's height filling
 * the screen's height divided by zoom; the field repeats beyond it.
 *
 * @param p     The screen point. (in)
 * @param zoom  How many field heights the screen shows. (in)
 *
 * @return
 *   The coordinate in cells.
 **/
vec2 stView( vec2 p, float zoom )
{
    return ( p * zoom + vec2( 0.5 * stateRes.x / stateRes.y, 0.5 ) ) * stateRes.y;
}
/**  One step of nonlocal Kuramoto coupling for this cell (the state pass): the mean field is sampled on two rings
 * around the cell; the phase is kept as (cos, sin).
 *
 * @return
 *   cos theta, sin theta, local order 0..1, 1.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    vec2  x = vec2( ip );
    if ( stateFrame < 0.5 )
    {
        // a few spiral seeds: the phase winds once around each
        float th = 0.0;
        for ( int i = 0; i < 4; ++i )
        {
            vec2 at = vec2( hash11( float( i ) * 2.9 + 0.1 ), hash11( float( i ) * 4.3 + 0.5 ) ) * stateRes;
            vec2 d = x - at;
            d -= stateRes * floor( d / stateRes + 0.5 );
            th += ( mod( float( i ), 2.0 ) < 0.5 ? 1.0 : -1.0 ) * atan( d.y, d.x );
        }
        return vec4( cos( th ), sin( th ), 1.0, 1.0 );
    }
    vec4  c = stAt( ip );
    float R = 3.0 + 6.0 * clamp( reachP, 0.0, 1.0 );
    vec2  z = vec2( 0.0 );
    for ( int i = 0; i < 16; ++i )
    {
        float a = 6.2831853 * ( float( i ) + 0.5 ) / 16.0;
        z += stLin( x + 0.5 + R * vec2( cos( a ), sin( a ) ) ).rg;
        z += stLin( x + 0.5 + 0.5 * R * vec2( cos( a + 0.2 ), sin( a + 0.2 ) ) ).rg;
    }
    z /= 32.0;
    float lag = 1.0 + 0.5 * clamp( lagP, 0.0, 1.0 ); // 1.4 or so gives chimeras
    float th = atan( c.g, c.r );
    float K = 0.6 + 1.4 * clamp( audioSwell, 0.0, 1.0 );
    // sum sin(theta_j - theta_i - lag) = Im(z e^{-i (theta + lag)})
    float ph = th + lag;
    float coup = z.y * cos( ph ) - z.x * sin( ph );
    int   pc = int( mod( floor( hash21( floor( x / 6.0 ) ) * 12.0 ), 12.0 ) );
    float omega = 0.15 + 0.25 * clamp( audioChroma[pc], 0.0, 1.0 );
    float dt = 0.1;
    float th2 = th + dt * ( omega + K * coup );
    // an onset seeds a spiral at a place drawn every 60 steps
    float slot = floor( stateFrame / 60.0 );
    vec2  at = vec2( hash11( slot * 1.9 + 0.3 ), hash11( slot * 6.1 + 0.8 ) ) * stateRes;
    vec2  d = x - at;
    d -= stateRes * floor( d / stateRes + 0.5 );
    if ( mod( stateFrame, 60.0 ) < 1.0 && clamp( audioOnset, 0.0, 1.0 ) > 0.6 && length( d ) < 12.0 )
        th2 = atan( d.y, d.x );
    return vec4( cos( th2 ), sin( th2 ), length( z ), 1.0 );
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
    vec2  cc = stView( p, 0.6 );
    vec4  s = stLin( cc );
    float th = atan( s.g, s.r );
    float order = clamp( s.b, 0.0, 1.0 );
    // the photo read a little further along the cycle: the waves slide the picture back and forth
    float sh = 0.02 + 0.06 * clamp( shiftP, 0.0, 1.0 );
    vec2  uv = p * 0.7 + 0.5 + sh * vec2( cos( th ), sin( th ) ) + 0.004 * sceneTime * vec2( 1.0, 0.3 );
    vec3  photo = imgLod( uv, 0.6 );
    vec3  tone = imgPalette( th / 6.2831853 + 0.03 * audioPhase );
    vec3  col = mix( photo, photo * tone * 1.8, 0.35 ) * ( 0.45 + 0.55 * ( 0.5 + 0.5 * cos( th ) ) );
    col += mix( tone, vec3( 1.0 ), 0.5 ) * smoothstep( 0.7, 0.2, order )
           * ( 0.15 + 0.5 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
