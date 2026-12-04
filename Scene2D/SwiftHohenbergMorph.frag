#version 330 core
/*****************************************************************************\
 *                              SwiftHohenbergMorph.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SWIFT-HOHENBERG MORPH: the Swift-Hohenberg equation, u_t = r u - (1 + lap)^2 u + g u^2 - u^3, the archetype of
 *  pattern formation -- stripes (rolls) when g is small, hexagons when it is large, with defects that creep,
 *  dislocations that climb and grain boundaries between both.
 *
 *  A slow wave of the control parameter sweeps the field, so the pattern swells and fades in bands.  The pattern is
 *  pressed into glass: the photo behind it is refracted by every roll and cell, and lit from above.  An endless,
 *  periodic field.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the control parameter r: loud passages deepen the pattern, quiet ones let it melt toward
 *    rolls
 *    audioMode       -> the symmetry-breaking g: major leans to hexagons, minor to rolls (the field reorganises)
 *    audioHarmChange -> a gentle disturbance (new defects)
 *    audioPhase      -> the light turns (integrated)
 *    audioKick       -> the crests flash (light)
 *
 *  Knobs: hexP (the base of g: rolls or hexagons), scaleP (the pattern's size on screen), glassP (how strongly the
 *  glass refracts), hueP.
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
uniform float audioMode;       ///< Mode of the music: 0 minor .. 1 major.
uniform float audioHarmChange; ///< Harmonic change (chord change) envelope, 0..1.

uniform float hexP;   ///< Hex knob: the base of g: rolls or hexagons, 0..1.
uniform float scaleP; ///< Scale knob.
uniform float glassP; ///< Glass knob: how strongly the glass refracts, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 320 180 900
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
/**  One explicit Euler step of the Swift-Hohenberg equation for this cell (the state pass).
 *
 * @return
 *   u, 0, 0, 1.
 *
 * Cells are 0.75 apart (8.4 cells a wavelength); the biharmonic is the 13-point stencil.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    if ( stateFrame < 0.5 )
        return vec4( 0.2 * ( stRand( 0 ) - 0.5 ), 0.0, 0.0, 1.0 );
    float h2 = 0.5625, h4 = h2 * h2, dt = 0.01;
    float u = stAt( ip ).r;
    float s4 = stAt( ip + ivec2( 1, 0 ) ).r + stAt( ip - ivec2( 1, 0 ) ).r + stAt( ip + ivec2( 0, 1 ) ).r
               + stAt( ip - ivec2( 0, 1 ) ).r;
    float sd = stAt( ip + ivec2( 1, 1 ) ).r + stAt( ip - ivec2( 1, 1 ) ).r + stAt( ip + ivec2( 1, -1 ) ).r
               + stAt( ip + ivec2( -1, 1 ) ).r;
    float sf = stAt( ip + ivec2( 2, 0 ) ).r + stAt( ip - ivec2( 2, 0 ) ).r + stAt( ip + ivec2( 0, 2 ) ).r
               + stAt( ip - ivec2( 0, 2 ) ).r;
    float lap = ( s4 - 4.0 * u ) / h2;
    float bih = ( 20.0 * u - 8.0 * s4 + 2.0 * sd + sf ) / h4;
    // the control parameter: the music's swell, and a slow wave sweeping the field
    vec2  q = vec2( ip ) / stateRes;
    float wave = 0.12 * sin( 6.2831853 * ( q.x + 0.5 * q.y ) - 0.07 * sceneTime );
    float r = 0.08 + 0.35 * clamp( audioSwell, 0.0, 1.0 ) + wave;
    float g = 0.3 + 1.2 * clamp( hexP, 0.0, 1.0 ) * ( 0.5 + 0.5 * smoothstep( 0.3, 0.7, audioMode ) );
    float du = r * u - ( u + 2.0 * lap + bih ) + g * u * u - u * u * u;
    float u2 = u + dt * du;
    // a change of harmony: a gentle disturbance, a little in every step while the change is heard (the same in
    // sum as the 0.15 it got in one step of sixty until 03.12.2026 -- a grain over the whole field in one frame)
    u2 += 0.02 * ( stRand( 1 ) - 0.5 ) * smoothstep( 0.4, 0.8, clamp( audioHarmChange, 0.0, 1.0 ) );
    return vec4( clamp( u2, -2.0, 2.0 ), 0.0, 0.0, 1.0 );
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
    float zoom = 0.45 + 0.4 * clamp( scaleP, 0.0, 1.0 );
    vec2  cc = stView( p + 0.02 * vec2( sin( 0.023 * sceneTime ), cos( 0.019 * sceneTime ) ), zoom );
    float u = stLin( cc ).r;
    vec2  g = vec2( stLin( cc + vec2( 1.0, 0.0 ) ).r - stLin( cc - vec2( 1.0, 0.0 ) ).r,
                    stLin( cc + vec2( 0.0, 1.0 ) ).r - stLin( cc - vec2( 0.0, 1.0 ) ).r )
              * 0.5;
    vec3  n = normalize( vec3( -g * 2.5, 1.0 ) );
    vec2  uv = p * 0.75 + 0.5 + g * ( 0.03 + 0.1 * clamp( glassP, 0.0, 1.0 ) ); // the photo refracted by the glass
    vec3  photo = imgLod( uv + 0.01 * sceneTime * vec2( 1.0, 0.4 ), 0.5 );
    float la = 0.4 * audioPhase + 0.05 * sceneTime;
    vec3  l = normalize( vec3( cos( la ), sin( la ), 1.4 ) );
    float diff = 0.55 + 0.45 * dot( n, l );
    float spec = pow( max( dot( reflect( -l, n ), vec3( 0.0, 0.0, 1.0 ) ), 0.0 ), 24.0 );
    vec3  tint = imgPalette( 0.25 + 0.15 * u + 0.03 * audioPhase );
    vec3  col = mix( photo, photo * tint * 1.6, 0.25 ) * diff * ( 0.75 + 0.35 * u );
    col += mix( tint, vec3( 1.0 ), 0.6 ) * spec * ( 0.5 + 0.8 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
