#version 330 core
/*****************************************************************************\
 *                              PhaseFieldCrystalGrains.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHASE-FIELD CRYSTAL GRAINS: a crystal of round atoms grown from seeds in a melt -- the hexagonal phase of a
 *  Swift-Hohenberg equation, so every seed grows a grain in its own orientation, and where grains meet, grain
 *  boundaries and dislocations remain.
 *
 *  A slow band of heat sweeps the field and melts it; behind the band the neighbouring grains grow back in.  Each
 *  atom is a small lens on the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmChange -> a new seed, turned against its neighbours, grows a grain of its own (structure)
 *    audioSwell      -> the undercooling: loud passages grow the crystal faster and sharper
 *    audioPhase      -> the palette turns through the photo (integrated)
 *    audioKick       -> the atoms flash (light)
 *
 *  Knobs: seedsP (how many seeds at the start), meltP (how often the heat band passes), lensP (atom lens strength),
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
uniform float audioHarmChange; ///< Harmonic change (chord change) envelope, 0..1.

uniform float seedsP; ///< Seeds knob: how many seeds at the start, 0..1.
uniform float meltP;  ///< Melt knob: how often the heat band passes, 0..1.
uniform float lensP;  ///< Lens knob, 0..1.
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
/**  A hexagonal crystal's density at a point, turned by an angle (the seed of a grain).
 *
 * @param x  The point in cells. (in)
 * @param a  The crystal's orientation. (in)
 *
 * @return
 *   The density, about -0.5..1.
 **/
float hexAt( vec2 x, float a )
{
    float k = 6.2831853 / 8.4; // the pattern's wavelength in cells (0.75 apart)
    float s = 0.0;
    for ( int i = 0; i < 3; ++i )
    {
        float b = a + 2.0944 * float( i );
        s += cos( k * dot( x, vec2( cos( b ), sin( b ) ) ) );
    }
    return s / 3.0;
}

/**  One explicit Swift-Hohenberg step (hexagonal phase) for this cell, with seeds and the heat band (the state pass).
 *
 * @return
 *   u, 0, 0, 1.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    vec2  x = vec2( ip );
    if ( stateFrame < 0.5 )
    {
        float u0 = 0.0;
        int   n = 3 + int( 5.0 * clamp( seedsP, 0.0, 1.0 ) );
        for ( int i = 0; i < 8; ++i )
        {
            if ( i >= n )
                break;
            vec2 at = vec2( hash11( float( i ) * 3.7 + 0.2 ), hash11( float( i ) * 5.3 + 0.6 ) ) * stateRes;
            vec2 d = x - at;
            d -= stateRes * floor( d / stateRes + 0.5 );
            if ( length( d ) < 10.0 )
                u0 = 0.6 * hexAt( d, 6.2831853 * hash11( float( i ) * 1.9 ) );
        }
        return vec4( u0, 0.0, 0.0, 1.0 );
    }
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
    // undercooling, and the heat band: a slow stripe in which r drops below the hexagons' existence
    float r = 0.03 + 0.12 * clamp( audioSwell, 0.0, 1.0 );
    float period = 60.0 - 40.0 * clamp( meltP, 0.0, 1.0 );
    float bx = fract( sceneTime / period ) * ( stateRes.x + 60.0 ) - 30.0;
    float dx = x.x + 0.3 * x.y - bx;
    dx -= stateRes.x * floor( dx / stateRes.x + 0.5 );
    r -= 0.5 * exp( -dx * dx / 120.0 );
    float g = 1.0;
    float du = r * u - ( u + 2.0 * lap + bih ) + g * u * u - u * u * u;
    float u2 = u + dt * du;
    // a change of harmony: a new seed, turned at random, at a place drawn every 300 steps
    float slot = floor( stateFrame / 300.0 );
    vec2  at = vec2( hash11( slot * 2.3 + 0.1 ), hash11( slot * 4.9 + 0.5 ) ) * stateRes;
    vec2  d = x - at;
    d -= stateRes * floor( d / stateRes + 0.5 );
    // (it grows in over the slot's third of a second and has a soft rim: set in one step, a disc of crystal stood
    // in the melt from one frame to the next, 03.12.2026)
    float seed = 0.015 * smoothstep( 0.4, 0.8, clamp( audioHarmChange, 0.0, 1.0 ) )
                 * smoothstep( 9.0, 5.0, length( d ) );
    u2 = mix( u2, 0.6 * hexAt( d, 6.2831853 * hash11( slot * 0.77 ) ), seed );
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
    vec2  cc = stView( p, 0.5 );
    float u = stLin( cc ).r;
    vec2  g = vec2( stLin( cc + vec2( 1.0, 0.0 ) ).r - stLin( cc - vec2( 1.0, 0.0 ) ).r,
                    stLin( cc + vec2( 0.0, 1.0 ) ).r - stLin( cc - vec2( 0.0, 1.0 ) ).r )
              * 0.5;
    // every atom a small lens: the photo pulled toward the atom's centre, the atom's rim lit
    vec2  uv = p * 0.7 + 0.5 - g * ( 0.01 + 0.04 * clamp( lensP, 0.0, 1.0 ) ) + 0.004 * sceneTime * vec2( 1.0, 0.5 );
    vec3  photo = imgLod( uv, 0.4 );
    float atom = smoothstep( 0.05, 0.6, u );
    vec3  tone = imgPalette( 0.35 + 0.03 * audioPhase );
    vec3  n = normalize( vec3( -g * 3.0, 1.0 ) );
    float l = max( dot( n, normalize( vec3( -0.5, 0.6, 0.9 ) ) ), 0.0 );
    vec3  col = photo * ( 0.3 + 0.9 * atom ) * ( 0.6 + 0.5 * l );
    col += mix( tone, vec3( 1.0 ), 0.5 ) * atom * pow( l, 8.0 ) * ( 0.3 + 0.6 * clamp( audioKick, 0.0, 1.0 ) );
    col += photo * 0.08 * ( 1.0 - atom ); // the melt between the grains
    finish( col );
}
