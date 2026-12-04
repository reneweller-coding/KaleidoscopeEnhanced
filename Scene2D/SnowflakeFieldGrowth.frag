#version 330 core
/*****************************************************************************\
 *                              SnowflakeFieldGrowth.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SNOWFLAKE FIELD GROWTH: a field of snow crystals growing until they touch -- Gravner and Griffeath's snowflake
 *  model on a hexagonal lattice: vapour diffuses, freezes onto the crystals' boundary, and a boundary cell attaches
 *  when enough has gathered there (sooner where more crystal surrounds it), so plates, branches, sectored stars and
 *  ferny dendrites grow from scattered seeds.
 *
 *  The more humid the air (the music swelling), the more vapour feeds them; old crystal sublimes away from the
 *  middle, leaving room for new seeds.  The photo shines through the ice.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the humidity: more vapour, faster and ferny growth
 *    audioKick       -> the growing edges glint (light)
 *
 *  Knobs: branchP (beta: how readily tips attach -- low gives plates, high gives ferns), ageP (how long ice lasts),
 *  photoP (photo share), hueP.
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

uniform float branchP; ///< Branching knob, 0..1.
uniform float ageP;    ///< Age knob: how long ice lasts, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 240 136 40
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
/**  The hexagonal neighbour k (0..5) of a cell in offset coordinates (odd rows shifted half a cell right).
 *
 * @param ip  The cell. (in)
 * @param k   The neighbour. (in)
 *
 * @return
 *   The neighbour's cell.
 **/
ivec2 hexN( ivec2 ip, int k )
{
    int odd = ip.y & 1;
    if ( k == 0 )
        return ip + ivec2( 1, 0 );
    if ( k == 1 )
        return ip + ivec2( -1, 0 );
    if ( k == 2 )
        return ip + ivec2( odd, 1 );
    if ( k == 3 )
        return ip + ivec2( odd - 1, 1 );
    if ( k == 4 )
        return ip + ivec2( odd, -1 );
    return ip + ivec2( odd - 1, -1 );
}

/**  One step of the Gravner-Griffeath model (the state pass): diffusion, freezing, attachment, melting, sublimation.
 *
 * @return
 *   Attached (r), boundary mass or, attached, the ice's age (g), crystal mass (b), diffusive mass (a).
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    float rho = 0.42 + 0.25 * clamp( audioSwell, 0.0, 1.0 );
    if ( stateFrame < 0.5 )
    {
        bool seed = stRand( 0 ) < 0.0006;
        return seed ? vec4( 1.0, 0.0, 1.0, 0.0 ) : vec4( 0.0, 0.0, 0.0, rho );
    }
    vec4  s = stAt( ip );
    float beta = 1.2 + 1.2 * clamp( branchP, 0.0, 1.0 ), alpha = 0.08, theta = 0.025, kappa = 0.01, mu = 0.06,
          gam = 0.0001;
    if ( s.r > 0.5 )
    {
        // ice: it ages, and old ice sublimes back into vapour
        float age = s.g + 1.0 / 40.0;
        float life = 40.0 + 60.0 * clamp( ageP, 0.0, 1.0 );
        if ( age > life * ( 0.8 + 0.4 * stRand( 1 ) ) )
            return vec4( 0.0, 0.0, 0.0, rho * 0.5 + s.b * 0.2 );
        return vec4( 1.0, age, s.b, 0.0 );
    }
    float n_a = 0.0, d_sum = s.a;
    for ( int k = 0; k < 6; ++k )
    {
        vec4 n = stAt( hexN( ip, k ) );
        n_a += n.r;
        d_sum += n.r > 0.5 ? s.a : n.a; // attached neighbours reflect the vapour
    }
    float d = d_sum / 7.0; // diffusion
    float b = s.g, c = s.b;
    if ( n_a > 0.5 )
    {
        b += ( 1.0 - kappa ) * d;
        c += kappa * d;
        d = 0.0; // freezing on the boundary
        bool attach = ( n_a < 2.5 && b >= beta )
                      || ( n_a > 2.5 && n_a < 3.5 && ( b >= 1.0 || ( b >= alpha && d < theta ) ) ) || n_a > 3.5;
        if ( attach )
            return vec4( 1.0, 0.0, b + c, 0.0 );
        d += mu * b + gam * c;
        b *= 1.0 - mu;
        c *= 1.0 - gam; // melting
    }
    else
    {
        d = mix( d, rho, 0.002 ); // the air far off keeps its humidity
        if ( stRand( 2 ) < 0.0000015 )
            return vec4( 1.0, 0.0, 1.0, 0.0 ); // a new seed now and then
    }
    return vec4( 0.0, b, c, d );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2 p = screenP();
    // the screen in lattice units; rows are 0.866 apart, odd rows shifted half a cell
    vec2 g = vec2( ( p.x + 0.8888889 ) * stateRes.y * 0.866, ( p.y + 0.5 ) * stateRes.y ); // a cell is 1/0.866 of a row
                                                                                           // wide
    float row_f = floor( g.y );
    vec3  tone = imgPalette( 0.55 + 0.03 * audioPhase );
    vec3  col = imgLod( p * 0.35 + 0.5, 4.0 ) * 0.15 + tone * 0.04;
    float ice = 0.0, mass = 0.0, edge = 0.0, wsum = 0.0;
    for ( int j = 0; j <= 1; ++j )
    {
        float row = row_f + float( j );
        float odd = mod( row, 2.0 );
        float xc = floor( g.x - 0.5 * odd + 0.5 );
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  cpos = vec2( xc + float( i ) + 0.5 * odd, row );
            float dd = length( ( g - cpos ) * vec2( 1.0, 0.866 ) );
            float w = max( 1.0 - dd, 0.0 );
            vec4  s = texelFetch( texState, stWrap( ivec2( int( xc ) + i, int( row ) ) ), 0 );
            ice += w * s.r;
            mass += w * s.b;
            edge += w * ( s.r < 0.5 ? s.g : 0.0 );
            wsum += w;
        }
    }
    ice /= max( wsum, 1e-4 );
    mass /= max( wsum, 1e-4 );
    edge /= max( wsum, 1e-4 );
    float shown = smoothstep( 0.35, 0.65, ice );
    vec3  photo = imgLod( p * 0.5 + 0.5, 0.6 );
    vec3  icec = mix( tone * 1.2, photo * 1.5, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) )
                 * ( 0.7 + 0.25 * clamp( mass, 0.0, 2.0 ) );
    icec = mix( icec, vec3( 0.9, 0.95, 1.0 ), 0.2 );
    col = mix( col, icec, shown );
    col += mix( tone, vec3( 1.0 ), 0.6 ) * clamp( edge, 0.0, 1.0 ) * 0.4 * ( 0.3 + 0.8 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col * 1.1 );
}
