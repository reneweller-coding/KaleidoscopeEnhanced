#version 330 core
/*****************************************************************************\
 *                              AxelrodCultureDomains.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  AXELROD CULTURE DOMAINS: the Axelrod model: cells with feature vectors that grow alike when they are already
 *  similar; cultural domains form with sharp borders.
 *
 *  Each cell has three features (red, green and blue traits of four values each); the photo's channels set the
 *  first traits, and neighbours that share some traits copy a further one, until the picture falls into domains of
 *  uniform colour mixed from the traits.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the rate of interaction
 *    audioSpread  -> the random drift of single traits (noise that keeps the borders moving)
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
uniform float audioSpread;    ///< Spectral spread, 0..1.

uniform float scaleP; ///< Scale knob.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 320 180 24 32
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
        vec3 c = phAt( vec2( ip ) + 0.5, 1.2 );
        return vec4( floor( clamp( c, 0.0, 0.999 ) * 4.0 ), 1.0 );
    }
    vec4  c = stAt( ip );
    float rate = 0.25 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    if ( stRand( 2 ) > rate )
        return c;
    int   dir = int( stRand( 0 ) * 4.0 );
    ivec2 o = dir == 0 ? ivec2( 1, 0 ) : ( dir == 1 ? ivec2( -1, 0 ) : ( dir == 2 ? ivec2( 0, 1 ) : ivec2( 0, -1 ) ) );
    vec4  n = stAt( ip + o );
    vec3  eq = vec3( abs( c.r - n.r ) < 0.5 ? 1.0 : 0.0, abs( c.g - n.g ) < 0.5 ? 1.0 : 0.0,
                     abs( c.b - n.b ) < 0.5 ? 1.0 : 0.0 );
    float sim = ( eq.x + eq.y + eq.z ) / 3.0;
    vec4  o2 = c;
    if ( sim > 0.0 && sim < 1.0 && stRand( 1 ) < sim )
    {
        float pick = stRand( 3 ) * ( 3.0 - ( eq.x + eq.y + eq.z ) );
        float acc = 0.0;
        if ( eq.x < 0.5 )
        {
            acc += 1.0;
            if ( pick < acc )
                o2.r = n.r;
        }
        if ( eq.y < 0.5 && !( pick < acc ) )
        {
            acc += 1.0;
            if ( pick < acc )
                o2.g = n.g;
        }
        if ( eq.z < 0.5 && !( pick < acc ) )
        {
            acc += 1.0;
            if ( pick < acc )
                o2.b = n.b;
        }
    }
    if ( stRand( 4 ) < 0.0004 * ( 0.2 + clamp( audioSpread, 0.0, 1.0 ) ) )
        o2.r = floor( stRand( 5 ) * 4.0 );
    return o2;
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
    float edge = ( length( sr.rgb - s.rgb ) > 0.5 || length( su.rgb - s.rgb ) > 0.5 ) ? 1.0 : 0.0;
    vec3  tr = ( s.rgb + 0.5 ) / 4.0;
    vec3  ph = phAt( cc, 1.0 );
    vec3  col = mix( tr * 1.25, ph, 0.25 ) * ( 0.75 + 0.4 * luma( ph ) );
    finish( col * ( 1.1 - 0.4 * edge ) );
}
