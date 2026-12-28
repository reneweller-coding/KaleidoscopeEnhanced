#version 330 core
/*****************************************************************************\
 *                              IsingCriticalField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ISING CRITICAL FIELD: the two-dimensional Ising model by Metropolis dynamics on a checkerboard -- near the
 *  critical temperature the spins form domains on every scale at once, fractal islands within islands that boil and
 *  drift; above it they dissolve into fine grain, below it they coarsen into a few large continents.
 *
 *  The two spin directions show two cuts of the photo; the domain walls are a soft seam.  An endless, periodic
 *  field.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioArousal    -> the temperature: calm music below the critical point (continents), excited music above it
 *                       (boiling grain) -- the field changes its whole texture
 *    audioOnset      -> a domain flipped at a wandering place (structure)
 *    audioPhase      -> the palette turns through the photo (integrated)
 *    audioKick       -> the walls flash (light)
 *
 *  Knobs: tempP (the base temperature around the critical point), scaleP (spin size), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioArousal;   ///< Arousal of the music (energy, rhythm, brightness), 0..1.

uniform float tempP;  ///< Temp knob: the base temperature around the critical point, 0..1.
uniform float scaleP; ///< Scale knob.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 480 270 120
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
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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
/**  One Metropolis half-sweep for this cell (the state pass): the cells of one checkerboard colour try a flip.
 *
 * @return
 *   Spin (-1 or 1), spin smoothed over a few steps, 0, 1.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    if ( stateFrame < 0.5 )
    { // large domains to start from, a little salt in them
        float s = fbm( vec2( ip ) * 0.03 ) + 0.25 * ( stRand( 0 ) - 0.5 ) > 0.5 ? 1.0 : -1.0;
        return vec4( s, s, 0.0, 1.0 );
    }
    vec4  c = stAt( ip );
    float s = c.r;
    float s2 = s;
    if ( int( mod( float( ip.x + ip.y ) + stateFrame, 2.0 ) ) == 0 )
    {
        float nb = stAt( ip + ivec2( 1, 0 ) ).r + stAt( ip - ivec2( 1, 0 ) ).r + stAt( ip + ivec2( 0, 1 ) ).r
                   + stAt( ip - ivec2( 0, 1 ) ).r;
        float T = 2.269 * ( 0.8 + 0.35 * clamp( tempP, 0.0, 1.0 ) + 0.3 * ( clamp( audioArousal, 0.0, 1.0 ) - 0.5 ) );
        float d_e = 2.0 * s * nb;
        if ( d_e <= 0.0 || stRand( 1 ) < exp( -d_e / T ) )
            s2 = -s;
    }
    // an onset flips a disc at a place drawn every 30 steps
    float slot = floor( stateFrame / 30.0 );
    vec2  at = vec2( hash11( slot * 4.1 + 0.5 ), hash11( slot * 2.3 + 0.9 ) ) * stateRes;
    vec2  d = vec2( ip ) - at;
    d -= stateRes * floor( d / stateRes + 0.5 );
    if ( mod( stateFrame, 30.0 ) < 1.0 && clamp( audioOnset, 0.0, 1.0 ) > 0.6 && length( d ) < 9.0 )
        s2 = -s2;
    return vec4( s2, mix( c.g, s2, 0.10 ), 0.0, 1.0 ); // (0.35 until 28.12.2026: the salt of the heat flickered
                                                       // through)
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
    float zoom = 0.4 + 0.5 * clamp( scaleP, 0.0, 1.0 );
    vec2  cc = stView( p, zoom );
    float m = stLin( cc ).g;
    // a little blur on top of the filtering: the spins read as domains, not as pixels
    m = 0.4 * m
        + 0.15
              * ( stLin( cc + vec2( 1.2, 0.0 ) ).g + stLin( cc - vec2( 1.2, 0.0 ) ).g + stLin( cc + vec2( 0.0, 1.2 ) ).g
                  + stLin( cc - vec2( 0.0, 1.2 ) ).g );
    vec2  uv = p * 0.7 + 0.5 + 0.004 * sceneTime * vec2( 1.0, -0.5 );
    vec3  up = imgLod( uv, 0.7 );
    vec3  dn = imgLod( vec2( uv.y, 1.0 - uv.x ) * 1.2 + 0.2, 0.7 );
    vec3  t_u = imgPalette( 0.15 + 0.03 * audioPhase ), t_d = imgPalette( 0.65 + 0.03 * audioPhase );
    float w = smoothstep( -0.6, 0.6, m );
    vec3  col = mix( mix( dn, dn * t_d * 1.7, 0.35 ) * 0.6, mix( up, up * t_u * 1.7, 0.35 ) * 1.1, w );
    float wall = 1.0 - abs( m );
    col += mix( mix( t_u, t_d, 0.5 ), vec3( 1.0 ), 0.5 ) * wall * wall * ( 0.12 + 0.35 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
