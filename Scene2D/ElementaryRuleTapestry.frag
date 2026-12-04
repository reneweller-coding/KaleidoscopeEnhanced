#version 330 core
/*****************************************************************************\
 *                              ElementaryRuleTapestry.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ELEMENTARY RULE TAPESTRY: Wolfram's one-dimensional automata (rules 30, 110, 90, 150, 54, 73 ...) woven as a
 *  tapestry: every step a new row is born on the centre line from the row before, and the rows stream outward,
 *  mirrored four ways, so the whole frame is the automaton's history.
 *
 *  Living cells show the photo cut into strips along the rows; a change of rule runs outward as a seam between two
 *  weaves.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> each change of harmony moves on to the next rule (it spreads outward: no jump)
 *    audioOnset       -> sprinkles defects into the newest row (new gliders and triangles)
 *    audioPhase       -> the palette turns through the photo (integrated)
 *    audioKick        -> the newest rows flash (light)
 *
 *  Knobs: ruleP (the first rule), scaleP (cell size), driftP (how fast the weave slides sideways), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioOnset;       ///< Onset envelope (any instrument), 0..1.
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float ruleP;  ///< Rule knob: the first rule, 0..1.
uniform float scaleP; ///< Scale knob.
uniform float driftP; ///< Drift knob: how fast the weave slides sideways, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 320 160 24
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
/**  One of the elementary rules worth watching.
 *
 * @param k  The rule's place in the list, 0..9. (in)
 *
 * @return
 *   Wolfram's rule number.
 **/
int ruleOf( int k )
{
    if ( k == 0 )
        return 30;
    if ( k == 1 )
        return 110;
    if ( k == 2 )
        return 90;
    if ( k == 3 )
        return 150;
    if ( k == 4 )
        return 54;
    if ( k == 5 )
        return 73;
    if ( k == 6 )
        return 105;
    if ( k == 7 )
        return 18;
    if ( k == 8 )
        return 45;
    return 126;
}
/**  The rule in force: the knob's, moved on by each change of harmony.
 *
 * @return
 *   The rule's place in the list, 0..9.
 **/
int ruleNow()
{
    int k0 = int( floor( clamp( ruleP, 0.0, 0.999 ) * 10.0 ) );
    return ( k0 + int( max( audioHarmAdvance, 0.0 ) ) ) % 10;
}

/**  One step for this cell (the state pass): the ring buffer's next row is computed from the row before it; every
 * other row keeps its generation.
 *
 * @return
 *   Cell (0 or 1), the rule's place it was made with, 0, 1.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    int   h = int( stateRes.y );
    if ( stateFrame < 0.5 )
        return vec4( ip.y == 0 && stRand( 0 ) < 0.5 ? 1.0 : 0.0, float( ruleNow() ), 0.0, 1.0 );
    int row = int( mod( stateFrame, float( h ) ) );
    if ( ip.y != row )
        return stAt( ip );
    int   prev = ( row + h - 1 ) % h;
    int   l = int( stAt( ivec2( ip.x - 1, prev ) ).r + 0.5 );
    int   c = int( stAt( ivec2( ip.x, prev ) ).r + 0.5 );
    int   r = int( stAt( ivec2( ip.x + 1, prev ) ).r + 0.5 );
    int   k = ruleNow();
    float v = float( ( ruleOf( k ) >> ( l * 4 + c * 2 + r ) ) & 1 );
    // defects: a few always (rules that die out come back), many on an onset
    if ( stRand( 1 ) < 0.0015 + 0.03 * clamp( audioOnset, 0.0, 1.0 ) * clamp( audioOnset, 0.0, 1.0 ) )
        v = 1.0 - v;
    return vec4( v, float( k ), 0.0, 1.0 );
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
    vec2  q = abs( p );                                   // mirrored four ways around the centre
    float rows = 60.0 + 70.0 * clamp( scaleP, 0.0, 1.0 ); // rows on a screen height
    float age = q.y * rows;
    float gen_f = stateFrame - 1.0 + stateFrac - age; // the newest row moves out continuously
    float g = floor( gen_f );
    float xs = q.x * rows + ( 0.3 + 3.0 * clamp( driftP, 0.0, 1.0 ) ) * sceneTime;
    int   w = int( stateRes.x ), h = int( stateRes.y );
    ivec2 cell = ivec2( int( mod( floor( xs ), float( w ) ) ), int( mod( g, float( h ) ) ) );
    vec4  c = texelFetch( texState, cell, 0 );
    vec2  f = abs( fract( vec2( xs, gen_f ) ) - 0.5 );
    float bevel = 1.0 - 0.45 * smoothstep( 0.3, 0.5, max( f.x, f.y ) );
    // the photo cut into strips along the rows: each generation reads its own shifted strip
    vec2  uv = vec2( xs / rows * 0.5, q.y * 0.9 ) + vec2( 0.23 * hash11( g * 0.173 ), 0.0 );
    vec3  photo = imgLod( uv, 0.8 );
    vec3  tone = imgPalette( c.g / 10.0 + 0.03 * audioPhase );
    vec3  col = c.r > 0.5 ? mix( photo, tone, 0.3 ) * bevel : photo * 0.1;
    float fresh = exp( -age * 0.25 );
    col += tone * fresh * c.r * ( 0.4 + 0.8 * clamp( audioKick, 0.0, 1.0 ) );
    col *= g < 0.0 ? 0.0 : 1.0;
    finish( col );
}
