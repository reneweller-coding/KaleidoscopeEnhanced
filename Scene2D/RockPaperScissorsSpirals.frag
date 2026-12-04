#version 330 core
/*****************************************************************************\
 *                              RockPaperScissorsSpirals.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ROCK-PAPER-SCISSORS SPIRALS: cyclic competition of three or four species (May-Leonard, with mobility) -- each
 *  species grows into empty space and is eaten by the one before it in the cycle, and the whole field organises
 *  itself into rotating spirals of species chasing each other, soft and endless.
 *
 *  Every species shows its own cut of the photo; where they meet, the colours blend.  An endless, periodic field.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSectionId  -> each new section switches between three and four species (the fourth fades in or dies out)
 *    audioPhase      -> the mobility breathes (integrated): the spirals widen and narrow
 *    audioOnset      -> a patch of one species dropped at a wandering place (new spiral cores)
 *    audioKick       -> the fronts flash (light)
 *
 *  Knobs: speciesP (three or four species at first), mobilityP (the spirals' size), scaleP (the field on screen),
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).

uniform float speciesP;  ///< Species knob: three or four species at first, 0..1.
uniform float mobilityP; ///< Mobility knob: the spirals' size, 0..1.
uniform float scaleP;    ///< Scale knob.
uniform float hueP;      ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 320 180 240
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
/**  The nine-point Laplacian (isotropic: the diagonals weigh a quarter, the sides a half).
 *
 * @param ip  The cell. (in)
 *
 * @return
 *   The isotropic Laplacian of the field.
 **/
vec4 stLap9( ivec2 ip )
{
    vec4 s = stAt( ip + ivec2( 1, 0 ) ) + stAt( ip - ivec2( 1, 0 ) ) + stAt( ip + ivec2( 0, 1 ) )
             + stAt( ip - ivec2( 0, 1 ) );
    vec4 d = stAt( ip + ivec2( 1, 1 ) ) + stAt( ip - ivec2( 1, 1 ) ) + stAt( ip + ivec2( 1, -1 ) )
             + stAt( ip + ivec2( -1, 1 ) );
    return 0.5 * s + 0.25 * d - 3.0 * stAt( ip );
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
/**  One explicit step of cyclic competition with diffusion for this cell (the state pass).
 *
 * @return
 *   The densities of the four species.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    if ( stateFrame < 0.5 )
    {
        vec4 a = vec4( stRand( 0 ), stRand( 1 ), stRand( 2 ), stRand( 3 ) ) * 0.3;
        return a;
    }
    vec4  a = stAt( ip );
    vec4  lap = stLap9( ip );
    bool  four = mod( floor( clamp( speciesP, 0.0, 0.999 ) * 2.0 ) + max( audioSectionId, 0.0 ), 2.0 ) > 0.5;
    float D = ( 0.06 + 0.25 * clamp( mobilityP, 0.0, 1.0 ) ) * ( 1.0 + 0.3 * sin( 0.2 * audioPhase ) );
    float rho = a.x + a.y + a.z + a.w;
    // the predator of each species is the one before it in the cycle (with three species, x is eaten by z)
    vec4 pred = four ? a.wxyz : vec4( a.z, a.x, a.y, 0.0 );
    vec4 grow = a * ( 1.0 - rho ) - 2.5 * a * pred; // strong predation: no coexistence, spirals
    if ( !four )
        grow.w = -0.5 * a.w; // the fourth dies out while only three play
    float dt = 0.1;
    vec4  a2 = a + dt * ( grow + D * lap );
    // a fourth species that is let back in starts from a trace
    if ( four && a.w < 0.002 )
        a2.w = 0.002 * stRand( 4 );
    // an onset: a patch of one species at a place drawn every 30 steps
    float slot = floor( stateFrame / 30.0 );
    vec2  at = vec2( hash11( slot * 3.1 + 0.2 ), hash11( slot * 1.3 + 0.7 ) ) * stateRes;
    vec2  d = vec2( ip ) - at;
    d -= stateRes * floor( d / stateRes + 0.5 );
    if ( mod( stateFrame, 30.0 ) < 1.0 && clamp( audioOnset, 0.0, 1.0 ) > 0.6 && length( d ) < 5.0 )
    {
        int sp = int( hash11( slot ) * ( four ? 4.0 : 3.0 ) );
        a2 = vec4( 0.0 );
        a2[sp] = 0.8;
    }
    return clamp( a2, 0.0, 1.0 );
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
    float zoom = 0.45 + 0.45 * clamp( scaleP, 0.0, 1.0 );
    vec2  cc = stView( p, zoom );
    vec4  a = stLin( cc );
    vec2  uv = p * 0.7 + 0.5 + 0.004 * sceneTime * vec2( 1.0, 0.4 );
    // every species its own cut of the photo, tinted by its own tone
    vec3  c0 = imgLod( uv, 0.7 ) * mix( vec3( 1.0 ), imgPalette( 0.0 + 0.03 * audioPhase ) * 1.6, 0.4 );
    vec3  c1 = imgLod( vec2( 1.0 - uv.y, uv.x ) + 0.2, 0.7 )
               * mix( vec3( 1.0 ), imgPalette( 0.25 + 0.03 * audioPhase ) * 1.6, 0.4 );
    vec3  c2 = imgLod( vec2( uv.y, 1.0 - uv.x ) * 1.2 + 0.1, 0.7 )
               * mix( vec3( 1.0 ), imgPalette( 0.5 + 0.03 * audioPhase ) * 1.6, 0.4 );
    vec3  c3 = imgLod( 1.0 - uv * 1.1, 0.7 ) * mix( vec3( 1.0 ), imgPalette( 0.75 + 0.03 * audioPhase ) * 1.6, 0.4 );
    float tot = max( a.x + a.y + a.z + a.w, 1e-3 );
    // the species told apart by brightness as well as by their cut and tone
    vec3 col = ( c0 * a.x * 1.35 + c1 * a.y * 0.8 + c2 * a.z * 0.45 + c3 * a.w * 1.05 ) / tot
               * smoothstep( 0.05, 0.5, tot ) * 1.2;
    // fronts: where the dominant species changes fastest
    vec4  ax = stLin( cc + vec2( 1.0, 0.0 ) ), ay = stLin( cc + vec2( 0.0, 1.0 ) );
    float front = length( ax - a ) + length( ay - a );
    col += mix( imgPalette( 0.6 + 0.03 * audioPhase ), vec3( 1.0 ), 0.5 ) * smoothstep( 0.05, 0.25, front )
           * ( 0.15 + 0.4 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
