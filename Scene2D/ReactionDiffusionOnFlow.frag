#version 330 core
/*****************************************************************************\
 *                              ReactionDiffusionOnFlow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  REACTION-DIFFUSION ON FLOW: a Gray-Scott reaction carried by a stirring flow -- a lattice of counter-rotating
 *  vortex cells that shifts back and forth, so the spots and worms of the reaction are pulled out into spiral
 *  filaments, split, wound up and reborn.
 *
 *  Unlike the resting reaction-diffusion scenes, this one never stands still. The reaction engraves the photo.  An
 *  endless, periodic field.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flow's shift (integrated): the music stirs
 *    audioRoughness  -> the Gray-Scott type: smooth music grows spots, rough music worms and coral (the field
 *                       changes its kind)
 *    audioSwell      -> the flow's strength
 *    audioPhase      -> the palette turns through the photo (integrated)
 *    audioKick       -> the filaments flash (light)
 *
 *  Knobs: cellsP (vortex cells across the field), stirP (the base stirring), inkP (engraving depth), hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.

uniform float cellsP; ///< Cells knob: vortex cells across the field, 0..1.
uniform float stirP;  ///< Stir knob: the base stirring, 0..1.
uniform float inkP;   ///< Ink knob: engraving depth, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 360 200 1200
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


// ---- the scene's own field (state pass) ----
/**  An integer hash (Wellons' lowbias32).
 *
 * @param x  The input. (in)
 *
 * @return
 *   A well mixed 32-bit value.
 **/
uint stHashU( uint x )
{
    x ^= x >> 16u;
    x *= 0x7feb352du;
    x ^= x >> 15u;
    x *= 0x846ca68bu;
    x ^= x >> 16u;
    return x;
}
/**  A random number for this cell and this step (state pass): a different one for every k.
 *
 * @param k  Which of the cell's random streams. (in)
 *
 * @return
 *   A pseudo-random number 0..1, the same for the same cell, step and k.
 **/
float stRand( int k )
{
    uvec2 c = uvec2( gl_FragCoord.xy );
    uint  h = stHashU( c.x + stHashU( c.y + stHashU( uint( stateFrame ) * 8u + uint( k ) ) ) );
    return float( h >> 8u ) / 16777216.0;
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
/**  The five-point Laplacian of the field at a cell.
 *
 * @param ip  The cell. (in)
 *
 * @return
 *   The neighbours' sum minus four times the cell.
 **/
vec4 stLap( ivec2 ip )
{
    return stAt( ip + ivec2( 1, 0 ) ) + stAt( ip - ivec2( 1, 0 ) ) + stAt( ip + ivec2( 0, 1 ) )
           + stAt( ip - ivec2( 0, 1 ) ) - 4.0 * stAt( ip );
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
/**  The stirring flow at a cell: a lattice of counter-rotating vortices, shifted back and forth with the music.
 *
 * @param x  The cell coordinate. (in)
 *
 * @return
 *   The velocity in cells per step.
 **/
vec2 flowAt( vec2 x )
{
    float n = 2.0 + 2.0 * floor( clamp( cellsP, 0.0, 0.999 ) * 3.0 );  // an even number of cells: periodic
    float nx = 2.0 * floor( 0.5 * n * stateRes.x / stateRes.y + 0.5 ); // even across the width too
    vec2  q = x / stateRes * 3.14159265 * vec2( nx, n );
    q.x += 1.2 * sin( 0.15 * audioAdvance + 0.05 * sceneTime );
    float amp = ( 0.02 + 0.05 * clamp( stirP, 0.0, 1.0 ) ) * ( 0.5 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) );
    return amp * vec2( sin( q.x ) * cos( q.y ), -cos( q.x ) * sin( q.y ) );
}

/**  One semi-Lagrangian advection and Gray-Scott step for this cell (the state pass).
 *
 * @return
 *   u, v, 0, 1.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    if ( stateFrame < 0.5 )
    {
        bool seed = hash21( floor( vec2( ip ) / 8.0 ) + 1.3 ) < 0.15;
        return vec4( seed ? 0.5 : 1.0, seed ? 0.25 : 0.0, 0.0, 1.0 );
    }
    vec2  x = vec2( ip ) + 0.5;
    vec2  c = stLin( x - flowAt( x ) ).rg; // carried by the flow (traced back one step)
    vec2  lap = stLap( ip ).rg;
    float t = clamp( audioRoughness, 0.0, 1.0 );
    float F = mix( 0.035, 0.058, t ), K = mix( 0.065, 0.062, t );
    vec2  D = vec2( 0.2, 0.1 );
    float dt = 0.6;
    float uvv = c.x * c.y * c.y;
    float u2 = c.x + dt * ( D.x * lap.x - uvv + F * ( 1.0 - c.x ) );
    float v2 = c.y + dt * ( D.y * lap.y + uvv - ( F + K ) * c.y );
    if ( stRand( 0 ) < 2.0e-6 )
        v2 = 0.3; // a rare spore: the reaction never dies out
    return vec4( clamp( u2, 0.0, 1.0 ), clamp( v2, 0.0, 1.0 ), 0.0, 1.0 );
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
    float v = stLin( cc ).g;
    vec2  g = vec2( stLin( cc + vec2( 1.0, 0.0 ) ).g - stLin( cc - vec2( 1.0, 0.0 ) ).g,
                    stLin( cc + vec2( 0.0, 1.0 ) ).g - stLin( cc - vec2( 0.0, 1.0 ) ).g );
    vec2  uv = cc / stateRes.y * 0.62 + 0.003 * sceneTime * vec2( 1.0, 0.5 );
    vec3  photo = imgLod( uv, 0.4 );
    float cut = smoothstep( 0.08, 0.3, v );
    float ink = 0.5 + 0.45 * clamp( inkP, 0.0, 1.0 );
    vec3  tone = imgPalette( 0.2 + 0.4 * v + 0.03 * audioPhase );
    vec3  col = photo * mix( 1.0 - ink, 1.2, cut ) + tone * cut * 0.15;
    float lip = max( dot( normalize( vec3( -g * 6.0, 1.0 ) ), normalize( vec3( -0.4, 0.5, 0.8 ) ) ), 0.0 );
    col += mix( tone, vec3( 1.0 ), 0.5 ) * cut * pow( lip, 6.0 ) * ( 0.25 + 0.5 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
