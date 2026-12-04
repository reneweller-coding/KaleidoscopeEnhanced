#version 330 core
/*****************************************************************************\
 *                              QuantumWalkCones.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  QUANTUM WALK CONES: a discrete-time quantum walk on the grid -- a two-state coin is turned at every cell, then
 *  each half of the amplitude steps left or right (and on the next step up or down).
 *
 *  From a few points the probability spreads not as a blur but in sharp, interfering cones, rings of fronts with
 *  fringes inside; when the fronts meet across the torus they weave a quantum carpet.  New sources are set in from
 *  time to time while the old pattern fades.  The probability lays bare the photo; the phase colours it.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioMode       -> the coin's angle (major and minor walk differently: wider or narrower cones)
 *    audioPhase      -> the coin's phase turns (integrated): the fringes slide
 *    audioOnset      -> new sources (structure)
 *    audioKick       -> the fronts flash (light)
 *
 *  Knobs: coinP (the coin's base angle), sourcesP (how many sources), scaleP (cell size), hueP.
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
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.

uniform float coinP;    ///< Coin knob: the coin's base angle, 0..1.
uniform float sourcesP; ///< Sources knob: how many sources, 0..1.
uniform float scaleP;   ///< Scale knob.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 400 225 60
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
/**  One walk step for this cell (the state pass): the coin acts on the neighbour's two amplitudes, then the first
 * half arrives from the left (or below), the second from the right (or above).
 *
 * @return
 *   The two coin states' complex amplitudes (re, im, re, im).
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    if ( stateFrame < 0.5 )
        return vec4( 0.0 );
    bool  xs = mod( stateFrame, 2.0 ) < 1.0;
    ivec2 e = xs ? ivec2( 1, 0 ) : ivec2( 0, 1 );
    // (the mode turns the coin softly: a step at 0.5 turned it by a quarter radian in one step of the walk, and the
    // whole pattern changed course -- the catalogue bench, 04.12.2026)
    float th = 0.785398 + ( clamp( coinP, 0.0, 1.0 ) - 0.5 ) * 0.9
               + 0.24 * ( smoothstep( 0.35, 0.65, audioMode ) - 0.5 );
    float ph = 0.05 * audioPhase;
    float ct = cos( th ), sn = sin( th );
    vec2  rot = vec2( cos( ph ), sin( ph ) );
    // the coin [[c, s], [s, -c]] with a phase on the second state, applied where the amplitude comes from
    vec4 a = stAt( ip - e ); // its first half moves on toward +e
    vec4 b = stAt( ip + e ); // its second half moves on toward -e
    vec2 up = ct * a.xy + sn * a.zw;
    vec2 dn = sn * b.xy - ct * b.zw;
    dn = vec2( dn.x * rot.x - dn.y * rot.y, dn.x * rot.y + dn.y * rot.x );
    vec4 psi = vec4( up, dn ) * 0.9985; // the old pattern fades, slowly
    // sources: every 240 steps (and on onsets, every 40) a few points start a new walk
    float every = clamp( audioOnset, 0.0, 1.0 ) > 0.6 ? 40.0 : 240.0;
    // A new walk is fed in over eight steps, not one: started in one step it stood there as a bright point at
    // once (04.12.2026).
    if ( mod( stateFrame, every ) < 8.0 || stateFrame < 1.5 )
    {
        float k = floor( stateFrame / 40.0 );
        int   count = 1 + int( 4.0 * clamp( sourcesP, 0.0, 1.0 ) );
        for ( int i = 0; i < 5; ++i )
        {
            if ( i >= count )
                break;
            ivec2 at = ivec2( vec2( hash11( k * 3.1 + float( i ) * 7.3 ), hash11( k * 5.7 + float( i ) * 2.9 ) )
                              * stateRes );
            if ( ip == at )
                psi += vec4( 0.7071, 0.0, 0.0, 0.7071 ) * 0.75;
        }
    }
    return psi;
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
    float zoom = 0.55 + 0.45 * clamp( scaleP, 0.0, 1.0 );
    vec2  cc = stView( p, zoom );
    // the probability over the 2 x 2 cells around the pixel (the walk fills one sublattice per step)
    ivec2 b = ivec2( floor( cc - 0.5 ) );
    float prob = 0.0;
    vec2  amp = vec2( 0.0 );
    for ( int i = 0; i < 4; ++i )
    {
        vec4 t = texelFetch( texState, stWrap( b + ivec2( i & 1, i >> 1 ) ), 0 );
        prob += dot( t, t );
        amp += t.xy + t.zw;
    }
    // logarithmic: the bright young fronts and the faint carpet they leave both read
    float lit = smoothstep( -4.8, -1.2, log( max( prob, 1e-9 ) ) / 2.302585 );
    float phase = atan( amp.y, amp.x ) / 6.2831853;
    vec2  uv = cc / stateRes.y * 0.6;
    vec3  photo = imgLod( uv, 0.8 );
    vec3  tone = imgPalette( phase + 0.03 * audioPhase );
    vec3  col = photo * 0.06 + mix( photo, tone, 0.5 ) * lit * 1.1;
    col += mix( tone, vec3( 1.0 ), 0.5 ) * smoothstep( 0.85, 1.0, lit ) * 0.4 * ( 0.5 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
