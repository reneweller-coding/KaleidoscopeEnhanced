#version 330 core
/*****************************************************************************\
 *                              CyclicTrafficJamDiagonals.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CYCLIC TRAFFIC JAM DIAGONALS: the Biham-Middleton-Levin model: red cars drive to the right, blue ones upwards,
 *  and jams become diagonal bands or a total blockade; the photo colours the cars and sets the density.
 *
 *  The cars carry the place of the photo they started at, so the picture is the photo at first and then smears into
 *  the diagonal bands of the traffic.  Red cars move in the even steps, blue ones in the odd.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the pace: in quiet music fewer cars move in each step
 *    audioAdvance -> the colours of the cars drift through the photo (integrated)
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float scaleP; ///< Scale knob.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 320 180 12 32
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
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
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
    return richOf( ( c - 0.5 * stateRes ) / stateRes.y * 0.8 + 0.5, lod );
}
/**  Whether the car at a cell may move this step: a number 0..1 per cell and step, the same wherever it is asked (the
 * car's own cell and the cell it would move into ask for the same car).
 *
 * @param cell  The car's cell, anywhere (wrapped into the field). (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float carGo( ivec2 cell )
{
    uvec2 c = uvec2( stWrap( cell ) );
    return float( stHashU( c.x + stHashU( c.y + stHashU( uint( stateFrame ) * 8u + 5u ) ) ) >> 8u ) / 16777216.0;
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
        float l = luma( phAt( vec2( ip ) + 0.5, 1.2 ) );
        float rho = 0.22 + 0.22 * l;
        float r = stRand( 0 );
        float t = r < rho ? ( stRand( 1 ) < 0.5 ? 1.0 : 2.0 ) : 0.0;
        return vec4( t, float( ip.x ), float( ip.y ), 1.0 );
    }
    // Each car moves with a chance that the swell sets; the step itself always runs.  Until 03.12.2026 quiet music
    // skipped whole steps: the whole field stood for a twelfth of a second and drove on, at random, a stop-and-go of
    // all the cars at once (56 jumps in 21 s on the recheck of the catalogue bench).
    float go = 0.5 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    vec4  c = stAt( ip );
    bool  red_phase = ( int( stateFrame ) & 1 ) == 0;
    if ( red_phase )
    {
        vec4 left = stAt( ip - ivec2( 1, 0 ) );
        vec4 right = stAt( ip + ivec2( 1, 0 ) );
        if ( abs( c.r - 1.0 ) < 0.5 && right.r < 0.5 && carGo( ip ) < go )
            return vec4( 0.0, c.gb, 1.0 );
        if ( c.r < 0.5 && abs( left.r - 1.0 ) < 0.5 && carGo( ip - ivec2( 1, 0 ) ) < go )
            return left;
        return c;
    }
    vec4 below = stAt( ip - ivec2( 0, 1 ) );
    vec4 above = stAt( ip + ivec2( 0, 1 ) );
    if ( abs( c.r - 2.0 ) < 0.5 && above.r < 0.5 && carGo( ip ) < go )
        return vec4( 0.0, c.gb, 1.0 );
    if ( c.r < 0.5 && abs( below.r - 2.0 ) < 0.5 && carGo( ip - ivec2( 0, 1 ) ) < go )
        return below;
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
    float zoom = 0.5 - 0.2 * clamp( scaleP, 0.0, 1.0 );
    vec2  cc = stView( p, zoom );
    // the cell as the step before and as now, blended by the step under way: the cars hop a cell 30 times a second,
    // and the newest step alone made the picture step (the jump screening of 02.12.2026)
    ivec2 ic = stWrap( ivec2( floor( cc ) ) );
    vec3  ph = phAt( cc, 1.0 );
    vec3  col = vec3( 0.0 );
    for ( int k = 0; k < 2; ++k )
    {
        vec4 s = k == 0 ? texelFetch( texStatePrev, ic, 0 ) : texelFetch( texState, ic, 0 );
        vec3 car = phAt( s.gb + 6.0 * vec2( sin( 0.02 * audioAdvance ), cos( 0.017 * audioAdvance ) ), 3.0 );
        car = mix( vec3( luma( car ) ), car, 1.3 );
        vec3 c = ph * 0.6; // the picture under the traffic (almost black until 28.12.2026: the cars alone were noise)
        if ( abs( s.r - 1.0 ) < 0.5 )
            c = mix( ph, car, 0.6 ) * vec3( 1.5, 0.85, 0.6 );
        else if ( abs( s.r - 2.0 ) < 0.5 )
            c = mix( ph, car, 0.6 ) * vec3( 0.6, 0.95, 1.5 );
        col += c * ( k == 0 ? 1.0 - clamp( stateFrac, 0.0, 1.0 ) : clamp( stateFrac, 0.0, 1.0 ) );
    }
    finish( col * 1.1 );
}
