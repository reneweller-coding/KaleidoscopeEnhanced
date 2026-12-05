#version 330 core
/*****************************************************************************\
 *                              WilliamsDomainsElectroconvection.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WILLIAMS DOMAINS: electroconvection in a nematic liquid crystal -- rolls aligned by the director, an anisotropic
 *  Swift-Hohenberg pattern.
 *
 *  The director turns slowly, so the rolls must follow: they buckle into zigzags, split into domains of two tilts
 *  and heal again.  Seen as through crossed polarisers: the rolls' birefringence paints interference colours over
 *  the photo, banded like an oil film.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBassSlow   -> the voltage (the control parameter): deeper rolls, sharper colours
 *    audioHarmAdvance -> each change of harmony turns the director a little further (the rolls reorient)
 *    audioPhase      -> the polarisers turn (integrated): the colours shift
 *    audioKick       -> the roll crests flash (light)
 *
 *  Knobs: aniP (how strongly the director orders the rolls), tiltP (the base turning speed), filmP (the colour
 *  order: thin film or thick), hueP.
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
uniform float audioBassSlow;    ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float aniP;  ///< Ani knob: how strongly the director orders the rolls, 0..1.
uniform float tiltP; ///< Tilt knob, 0..1.
uniform float filmP; ///< Film knob: the colour order: thin film or thick, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 320 180 1800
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
/**  The directional operator D = d_nn + eta d_tt of one channel of the field at a cell (cells 0.75 apart).
 *
 * @param ip   The cell. (in)
 * @param ch   The channel: 0 the pattern u, 1 the last step's D u. (in)
 * @param n    The director (unit). (in)
 * @param eta  The weight across the director. (in)
 *
 * @return
 *   D of the channel.
 **/
float dirOp( ivec2 ip, int ch, vec2 n, float eta )
{
    float h2 = 0.5625;
    float c = stAt( ip )[ch];
    float uxx = ( stAt( ip + ivec2( 1, 0 ) )[ch] + stAt( ip - ivec2( 1, 0 ) )[ch] - 2.0 * c ) / h2;
    float uyy = ( stAt( ip + ivec2( 0, 1 ) )[ch] + stAt( ip - ivec2( 0, 1 ) )[ch] - 2.0 * c ) / h2;
    float uxy = ( stAt( ip + ivec2( 1, 1 ) )[ch] - stAt( ip + ivec2( -1, 1 ) )[ch] - stAt( ip + ivec2( 1, -1 ) )[ch]
                  + stAt( ip - ivec2( 1, 1 ) )[ch] )
                / ( 4.0 * h2 );
    float dnn = n.x * n.x * uxx + 2.0 * n.x * n.y * uxy + n.y * n.y * uyy;
    return dnn + eta * ( uxx + uyy - dnn );
}

/**  One explicit step of an anisotropic Swift-Hohenberg equation for this cell (the state pass): u_t = r u - (1 +
 * D)^2 u - u^3 with D = d_nn + eta d_tt along the director n.
 *
 * @return
 *   u, D u, 0, 1.
 *
 * D u is kept in the second channel, so D^2 u is D of the last step's D u (one step behind, which the small step
 * allows).
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    if ( stateFrame < 0.5 )
        return vec4( 0.2 * ( stRand( 0 ) - 0.5 ), 0.0, 0.0, 1.0 );
    // The step 0.004 at 1800 steps a second (0.008 at 900 until 05.12.2026, the same pace): D^2 u is taken one step
    // behind, and for the grid's checkerboard (D = -7.1 (1 + eta) at these cells) that lag makes the step's growth
    // sqrt( dt D^2 ) -- 1.27 at dt 0.008 with eta 1 (aniP 0): the checkerboard grew, flipped every step and filled the
    // field with dots that turned over every frame (shimmer 0.98 on the catalogue bench whenever a low aniP was
    // rolled).  At 0.004 it is 0.90 at worst and dies away.
    float dt = 0.004;
    float ang = ( 0.02 + 0.05 * clamp( tiltP, 0.0, 1.0 ) ) * sceneTime + 0.35 * audioHarmAdvance;
    vec2  n = vec2( cos( ang ), sin( ang ) );
    float eta = 1.0 - 0.8 * clamp( aniP, 0.0, 1.0 );
    float u = stAt( ip ).r;
    float Du = dirOp( ip, 0, n, eta );
    float d_du = dirOp( ip, 1, n, eta );
    // the control parameter, on the bass over about a second: on the bass itself the drive rose eightfold with a
    // note, thirty steps a frame, and the rolls re-formed across the whole frame within a third of a second (the
    // catalogue bench, 03.12.2026)
    float voltage = 0.05 + 0.4 * clamp( audioBassSlow, 0.0, 1.0 );
    float du = voltage * u - ( u + 2.0 * Du + d_du ) - u * u * u;
    return vec4( clamp( u + dt * du, -2.0, 2.0 ), Du, 0.0, 1.0 );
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
    // crossed polarisers: the rolls' retardation as interference colours (a thin-film palette), over the photo
    float order = 0.6 + 1.6 * clamp( filmP, 0.0, 1.0 );
    float ret = order * ( 1.0 + 1.5 * u ) + 0.05 * audioPhase;
    vec3  film = 0.5 + 0.5 * cos( 6.2831853 * ( ret * vec3( 1.0, 1.15, 1.32 ) + vec3( 0.0, 0.1, 0.2 ) ) );
    vec2  uv = p * 0.7 + 0.5 + 0.004 * sceneTime * vec2( 1.0, 0.3 );
    vec3  photo = imgLod( uv, 0.5 );
    vec3  tone = imgPalette( 0.4 + 0.03 * audioPhase );
    vec3  col = mix( photo * 0.5, photo * film * 2.0, 0.8 ) * ( 0.6 + 0.5 * abs( u ) );
    // (the kick at 40 %)
    col += mix( tone, vec3( 1.0 ), 0.5 ) * smoothstep( 0.5, 1.0, u ) * ( 0.15 + 0.16 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
