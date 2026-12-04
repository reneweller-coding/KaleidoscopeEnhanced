#version 330 core
/*****************************************************************************\
 *                              PhysarumPhotoNetwork.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHYSARUM PHOTO NETWORK: slime-mould cells that strive toward the brightness of the photo and lay veins between
 *  the bright zones: a network of veins that joins the photo's lights.
 *
 *  The cells are a density that moves up the gradient of a chemical they themselves release and the bright places
 *  feed (the Keller-Segel model of chemotaxis, which forms exactly such networks); the density and the chemical are
 *  calculated in a small field of the scene's own.  The veins wear the photo's colours.  The strength of the
 *  chemotaxis follows the spectral spread.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> the strength of the chemotaxis (more spread, finer networks)
 *    audioSwell      -> the glow of the veins
 *
 *  Knobs: foodP (how strongly the photo's light feeds the network), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float foodP; ///< Food knob: how strongly the photo's light feeds the network, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 320 180 400 32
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
/**  The photo coordinate of a field cell.
 *
 * @param c  The cell coordinate. (in)
 *
 * @return
 *   The photo coordinate.
 **/
vec2 photoUV( vec2 c )
{
    return ( ( c / stateRes ) - 0.5 ) * vec2( 1.7778, 1.0 ) * 0.8 + 0.5;
}
/**  One step of the Keller-Segel model with the photo as food (the state pass).
 *
 * @return
 *   The cell density, the chemical, 0, 1.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    if ( stateFrame < 0.5 )
        return vec4( 0.35 + 0.15 * stRand( 1 ), 0.0, 0.0, 1.0 );
    vec4  c = stAt( ip );
    vec4  e = stAt( ip + ivec2( 1, 0 ) ), w = stAt( ip - ivec2( 1, 0 ) ), n = stAt( ip + ivec2( 0, 1 ) ),
          s = stAt( ip - ivec2( 0, 1 ) );
    float u = c.r, v = c.g;
    float chemo = 0.5 * ( u + e.r ) * ( e.g - v ) - 0.5 * ( u + w.r ) * ( v - w.g ) + 0.5 * ( u + n.r ) * ( n.g - v )
                  - 0.5 * ( u + s.r ) * ( v - s.g );
    float food = ( 0.01 + 0.05 * clamp( foodP, 0.0, 1.0 ) ) * luma( imgLod( photoUV( vec2( ip ) + 0.5 ), 2.0 ) );
    float chi = 0.5 + 0.9 * clamp( audioSpread, 0.0, 1.0 );
    float dt = 0.2;
    float un = u + dt * ( 0.15 * ( e.r + w.r + n.r + s.r - 4.0 * u ) - chi * chemo + 0.05 * u * ( 1.0 - u * 0.7 ) );
    float vn = v + dt * ( 1.0 * ( e.g + w.g + n.g + s.g - 4.0 * v ) + 0.5 * u - 0.1 * v + food );
    return vec4( clamp( un, 0.0, 6.0 ), clamp( vn, 0.0, 30.0 ), 0.0, 1.0 );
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
    float asp = resolution.x / resolution.y;
    vec2  cc = ( p / vec2( asp, 1.0 ) + 0.5 ) * stateRes;
    vec4  s = stLin( cc );
    float vein = smoothstep( 0.15, 1.1, s.r );
    vec3  c = imgLod( p * 0.8 + 0.5, 0.7 );
    float gl = 0.7 + 0.8 * clamp( audioSwell, 0.0, 1.0 );
    finish( c * ( 0.3 + 1.0 * vein * gl ) + 0.2 * pow( vein, 3.0 ) * mix( c, vec3( 1.0 ), 0.5 ) );
}
