#version 330 core
/*****************************************************************************\
 *                              PottsGrainFoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  POTTS GRAIN FOTO: the Potts model: cells with q states grow into grains, with small grains shrinking; the photo
 *  colours the grains with its mean values.
 *
 *  Every cell carries the place of the photo it was born at; a boundary cell takes the state of a neighbour if that
 *  lowers the energy of the boundary (or by chance, at a temperature), and the grains' colour is the photo at their
 *  birth place.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the temperature (rougher grain boundaries)
 *    audioAdvance -> a slow shift of the colours through the photo (integrated)
 *
 *  Knobs: scaleP (cell size), hueP.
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

uniform float scaleP; ///< Scale knob.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 320 180 40 32
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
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
/**  The photo at a field cell (the photo fitted to the field's height, 0.8 of it).
 *
 * @param c    The colour. (in)
 * @param lod  The lod. (in)
 *
 * @return
 *   The photo's colour.
 **/
vec3 phAt( vec2 c, float lod )
{
    return imgLod( ( c - 0.5 * stateRes ) / stateRes.y * 0.8 + 0.5, lod );
}
/**  The state pass: the next state of this cell from the last one (the rule of the scene).
 *
 * @return
 *   The cell's new state.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    if ( stateFrame < 0.5 )
    {
        vec2  blk = floor( vec2( ip ) / 4.0 );
        vec2  h = hash22( blk );
        float id = floor( h.x * 1500.0 ) + 1.0;
        return vec4( id, ( blk.x + h.y ) * 4.0, ( blk.y + h.x ) * 4.0, 1.0 );
    }
    vec4 c = stAt( ip );
    if ( ( ( ip.x + ip.y + int( stateFrame ) ) & 1 ) != 0 )
        return c;
    int   dir = int( stRand( 0 ) * 8.0 );
    ivec2 o = ivec2( 0 );
    if ( dir == 0 )
        o = ivec2( 1, 0 );
    else if ( dir == 1 )
        o = ivec2( -1, 0 );
    else if ( dir == 2 )
        o = ivec2( 0, 1 );
    else if ( dir == 3 )
        o = ivec2( 0, -1 );
    else if ( dir == 4 )
        o = ivec2( 1, 1 );
    else if ( dir == 5 )
        o = ivec2( -1, 1 );
    else if ( dir == 6 )
        o = ivec2( 1, -1 );
    else
        o = ivec2( -1, -1 );
    vec4 n = stAt( ip + o );
    if ( abs( n.r - c.r ) < 0.5 )
        return c;
    float e0 = 0.0;
    float e1 = 0.0;
    for ( int dy = -1; dy <= 1; ++dy )
        for ( int dx = -1; dx <= 1; ++dx )
        {
            if ( dx == 0 && dy == 0 )
                continue;
            float v = stAt( ip + ivec2( dx, dy ) ).r;
            e0 += abs( v - c.r ) > 0.5 ? 1.0 : 0.0;
            e1 += abs( v - n.r ) > 0.5 ? 1.0 : 0.0;
        }
    float d_e = e1 - e0;
    float T = 0.15 + 0.7 * clamp( audioSwell, 0.0, 1.0 );
    if ( d_e <= 0.0 || stRand( 1 ) < exp( -d_e / T ) )
        return n;
    return c;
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
    float zoom = 1.0 - 0.45 * clamp( scaleP, 0.0, 1.0 );
    vec2  cc = stView( p, zoom );
    ivec2 ic = stWrap( ivec2( floor( cc ) ) );
    vec4  s = texelFetch( texState, ic, 0 );
    vec4  sr = texelFetch( texState, stWrap( ic + ivec2( 1, 0 ) ), 0 );
    vec4  su = texelFetch( texState, stWrap( ic + ivec2( 0, 1 ) ), 0 );
    float edge = ( abs( sr.r - s.r ) > 0.5 || abs( su.r - s.r ) > 0.5 ) ? 1.0 : 0.0;
    vec3  c = phAt( s.gb + 3.0 * vec2( sin( 0.02 * audioAdvance ), cos( 0.017 * audioAdvance ) ), 2.8 );
    c = mix( vec3( luma( c ) ), c, 1.3 );
    finish( c * ( 1.15 - 0.55 * edge ) );
}
