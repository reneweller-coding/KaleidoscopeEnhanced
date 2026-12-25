#version 330 core
/*****************************************************************************\
 *                              LangtonTurmiteHighways.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LANGTON TURMITE HIGHWAYS: hundreds of generalised Langton ants on one field.
 *
 *  Each turns by the colour of its cell (a rule word such as RL, LLRR or LRRRRRLLR), advances the colour and steps
 *  on: chaos, symmetric growths, filled squares and diagonal highways that cross the frame, collide and break up.
 *  Every colour lays bare its own cut of the photo; the ants leave glowing trails.  An endless, periodic field (a
 *  torus).
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSectionId  -> a new section moves on to the next rule word (the ants keep walking)
 *    audioOnset      -> new ants hatch (structure)
 *    audioPhase      -> the palette turns through the photo (integrated)
 *    audioKick       -> the trails flash (light)
 *
 *  Knobs: ruleP (the first rule word), antsP (how many ants at the start), scaleP (cell size), hueP.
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
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).

uniform float ruleP;  ///< Rule knob: the first rule word, 0..1.
uniform float antsP;  ///< Ants knob: how many ants at the start, 0..1.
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
/**  One of the rule words: bit i set means "turn right on colour i".
 *
 * @param k  The rule, 0..5. (in)
 *
 * @return
 *   The bit mask and the word's length (the number of colours).
 **/
ivec2 ruleOf( int k )
{
    if ( k == 0 )
        return ivec2( 1, 2 ); // RL: Langton's ant
    if ( k == 1 )
        return ivec2( 12, 4 ); // LLRR: symmetric growth
    if ( k == 2 )
        return ivec2( 318, 9 ); // LRRRRRLLR: fills a square
    if ( k == 3 )
        return ivec2( 3619, 12 ); // RRLLLRLLLRRR: a growing triangle
    if ( k == 4 )
        return ivec2( 5, 3 ); // RLR: chaos
    return ivec2( 2396, 12 ); // LLRRRLRLRLLR: winding highways
}
/**  The rule word in force: the knob's, moved on by each new section.
 *
 * @return
 *   The rule, 0..5.
 **/
int ruleNow()
{
    int k0 = int( floor( clamp( ruleP, 0.0, 0.999 ) * 6.0 ) );
    return ( k0 + int( max( audioSectionId, 0.0 ) ) ) % 6;
}
/**  A step in one of the four directions.
 *
 * @param d  The direction: 0 east, 1 north, 2 west, 3 south. (in)
 *
 * @return
 *   The step in cells.
 **/
ivec2 stepOf( int d )
{
    return d == 0 ? ivec2( 1, 0 ) : d == 1 ? ivec2( 0, 1 )
                                : d == 2   ? ivec2( -1, 0 )
                                           : ivec2( 0, -1 );
}

/**  One step of all ants for this cell (the state pass): gathered -- the cell asks its four neighbours whose ant
 * steps onto it.
 *
 * @return
 *   Colour, ant (0 none, else direction + 1), trail glow, photo reveal.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    ivec2 rule = ruleOf( ruleNow() );
    float m = float( rule.y );
    if ( stateFrame < 0.5 )
    {
        float ant = stRand( 0 ) < 0.0005 + 0.0012 * clamp( antsP, 0.0, 1.0 ) ? 1.0 + floor( stRand( 1 ) * 4.0 ) : 0.0;
        return vec4( 0.0, ant, 0.0, 0.0 );
    }
    vec4  c = stAt( ip );
    float col = mod( c.r, m );
    // the ant on this cell advances its colour and leaves
    // (a cell nobody visits keeps its colour when a new part brings another rule: all of them changed at once)
    float col2 = c.g > 0.5 ? mod( col + 1.0, m ) : c.r;
    float ant2 = 0.0;
    for ( int j = 0; j < 4; ++j )
    {
        ivec2 q = ip + stepOf( j );
        vec4  nb = stAt( q );
        if ( nb.g < 0.5 )
            continue;
        int  dn = int( nb.g - 0.5 );
        int  cn = int( mod( nb.r, m ) );
        bool right = ( ( rule.x >> cn ) & 1 ) == 1;
        int  d2 = ( dn + ( right ? 3 : 1 ) ) % 4;
        if ( q + stepOf( d2 ) == ip )
        {
            ant2 = float( d2 ) + 1.0;
            break;
        }
    }
    // hatching: a few ants always, many on an onset
    if ( ant2 < 0.5 && stRand( 2 ) < 2.0e-7 + ( audioOnset > 0.6 ? 4.0e-6 : 0.0 ) )
        ant2 = 1.0 + floor( stRand( 3 ) * 4.0 );
    if ( stRand( 4 ) < 4.0e-5 )
        col2 = 0.0; // the oldest tracks slowly fade from the field
    float trail = ant2 > 0.5 ? 1.0 : c.b * 0.93;
    float reveal = max( c.a * 0.999, col2 > 0.5 ? 1.0 : 0.0 );
    return vec4( col2, ant2, trail, reveal );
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
    float zoom = 0.3 + 0.25 * clamp( scaleP, 0.0, 1.0 );
    vec2  cc = stView( p + 0.03 * vec2( sin( 0.031 * sceneTime ), cos( 0.023 * sceneTime ) ), zoom );
    vec4  c = texelFetch( texState, stWrap( ivec2( floor( cc ) ) ), 0 );
    vec4  s = stLin( cc );                  // the soft trails and reveal
    float k = c.r, share = k / ( k + 1.0 ); // its place among the colours, the same under every rule
    vec2  uv = cc / stateRes.y * 0.7;
    vec3  photo = imgLod( uv + vec2( 0.37, 0.61 ) * k, 0.5 ); // every colour its own cut of the photo
    vec3  tone = imgPalette( share + 0.03 * audioPhase );
    vec2  f = abs( fract( cc ) - 0.5 );
    float tile = 1.0 - 0.35 * smoothstep( 0.38, 0.5, max( f.x, f.y ) ); // a faint grout between the cells
    vec3  col = k > 0.5 ? mix( photo, tone, 0.35 ) * ( 0.45 + 0.5 * share ) * tile : imgLod( uv, 2.0 ) * 0.18;
    col *= 0.6 + 0.4 * s.a;
    vec3 glow = mix( imgPalette( 0.5 + 0.03 * audioPhase ), vec3( 1.0 ), 0.5 );
    col += glow * s.b * s.b * ( 0.8 + 0.8 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
