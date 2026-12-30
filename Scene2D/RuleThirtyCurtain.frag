#version 330 core
/*****************************************************************************\
 *                              RuleThirtyCurtain.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RULE THIRTY CURTAIN: the automaton rule 30, started from a row of the photo's brightness: chaotic triangles fall
 *  as a curtain, and the photo colours their cells; the rule changes continuously between 30, 90 and 110 by mixing
 *  the look-up tables.
 *
 *  The newest row is at the top and the older rows move down one row per step, so the curtain hangs full of its own
 *  history.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the mixture of the rules 30, 90 and 110 (integrated)
 *    audioSwell       -> the pace (quiet music skips rows)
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

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float scaleP; ///< Scale knob.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 480 270 30 32 warm 270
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
/**  The bit of an elementary cellular automaton rule for a neighbourhood index.
 *
 * @param rule  The rule number. (in)
 * @param idx   The neighbourhood index 0..7. (in)
 *
 * @return
 *   0 or 1.
 **/
float ruleBit( int rule, int idx )
{
    return float( ( rule >> idx ) & 1 );
}
/**  The state pass: the next state of this cell from the last one (the rule of the scene).
 *
 * @return
 *   The cell's new state.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    int   H = int( stateRes.y );
    if ( stateFrame < 0.5 )
    {
        float l = luma( phAt( vec2( ip ) + 0.5, 1.0 ) );
        return vec4( ip.y == H - 1 && l > 0.5 ? 1.0 : 0.0, 0.0, 0.0, 1.0 );
    }
    if ( ip.y < H - 1 )
        return stAt( ip + ivec2( 0, 1 ) );
    float l = stAt( ip + ivec2( -1, 0 ) ).r;
    float c = stAt( ip ).r;
    float r = stAt( ip + ivec2( 1, 0 ) ).r;
    int   idx = int( step( 0.5, l ) ) * 4 + int( step( 0.5, c ) ) * 2 + int( step( 0.5, r ) );
    float ph = 0.04 * audioHarmAdvance + 0.01 * stateFrame * 0.0;
    float i0 = floor( ph );
    float f = smoothstep( 0.0, 1.0, fract( ph ) );
    vec3  w = vec3( 0.0 );
    int   a = int( mod( i0, 3.0 ) );
    int   b = int( mod( i0 + 1.0, 3.0 ) );
    w[a] += 1.0 - f;
    w[b] += f;
    float nv = w.x * ruleBit( 30, idx ) + w.y * ruleBit( 90, idx ) + w.z * ruleBit( 110, idx );
    if ( stRand( 1 ) < 0.0005 )
        nv = 1.0 - nv;
    return vec4( nv, 0.0, 0.0, 1.0 );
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
    float zoom = 1.0 - 0.5 * clamp( scaleP, 0.0, 1.0 );
    vec2  cc = stView( p, zoom );
    // the curtain falls a row every step: shown a step's fraction further on, it glides instead of dropping a row
    // at a time -- and it falls every step (a random hold per step made it jerk; the jump screening of 02.12.2026)
    vec4 s = texelFetch(
        texState,
        stWrap( ivec2( floor( cc.x ), min( floor( cc.y + clamp( stateFrac, 0.0, 1.0 ) ), stateRes.y - 1.0 ) ) ), 0 );
    vec3  ph = phAt( cc, 0.8 );
    float fall = smoothstep( 0.0, 0.8, 1.0 - cc.y / stateRes.y );
    vec3  col = ph * ( 0.06 + 1.15 * s.r * ( 0.75 + 0.35 * fall ) );
    finish( col );
}
