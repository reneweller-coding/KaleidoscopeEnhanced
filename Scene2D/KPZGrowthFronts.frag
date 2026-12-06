#version 330 core
/*****************************************************************************\
 *                              KPZGrowthFronts.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KPZ GROWTH FRONTS: ballistic deposition -- grains rain onto every column and stick at the first contact, so the
 *  surface grows with overhangs into a rough front of the Kardar-Parisi-Zhang kind, ragged on every scale.
 *
 *  Shown in polar form, folded six ways: rough rings grow outward from the centre in endless succession, each layer
 *  laid down in its own cut of the photo, the strata between them as fine lines.  The field is periodic: a front
 *  that leaves the frame is born again at the centre.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the deposition rate: loud passages grow faster
 *    audioRoughness  -> the share of grains that stick sideways (rough music, rougher fronts)
 *    audioPhase      -> the palette turns through the photo (integrated)
 *    audioKick       -> the newest layer flashes (light)
 *
 *  Knobs: stickP (how many grains stick sideways at rest), layerP (layer thickness), sectorsP (the fold: 4..8
 *  sectors), hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.

uniform float stickP;   ///< Stick knob: how many grains stick sideways at rest, 0..1.
uniform float layerP;   ///< Layer knob, 0..1.
uniform float sectorsP; ///< Sectors knob: the fold: 4..8 sectors.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 360 300 30 32
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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
/**  A random number for this column and step, the same in every cell of the column.
 *
 * @param x  The column. (in)
 * @param k  Which of the column's random streams. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float colRand( int x, int k )
{
    return float( stHashU( uint( x ) + stHashU( uint( stateFrame ) * 4u + uint( k ) ) ) >> 8u ) / 16777216.0;
}

/**  One deposition step for this cell (the state pass): every cell carries its column's height, so the column grows
 * alike in all of them; a cell the growth passes takes the step as its arrival time.
 *
 * @return
 *   Arrival step, the column's height (unwrapped), 0, 1.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    float hgt = stateRes.y;
    if ( stateFrame < 0.5 ) // earlier laps' strata, a little rough already
        return vec4( -( hgt - float( ip.y ) + 6.0 * valueNoise2( vec2( float( ip.x ) * 0.15, 0.3 ) ) ) * 1.6, 0.0, 0.0,
                     1.0 );
    vec4  c = stAt( ip );
    float h = c.g, hl = stAt( ip - ivec2( 1, 0 ) ).g, hr = stAt( ip + ivec2( 1, 0 ) ).g;
    float rate = 0.35 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float stick = clamp( 0.3 + 0.6 * clamp( stickP, 0.0, 1.0 ) + 0.3 * ( clamp( audioRoughness, 0.0, 1.0 ) - 0.5 ), 0.0,
                         1.0 );
    float h2 = h;
    if ( colRand( ip.x, 0 ) < rate )
        h2 = colRand( ip.x, 1 ) < stick ? max( h + 1.0, max( hl, hr ) ) : h + 1.0;
    h2 = min( h2, h + hgt - 1.0 ); // never a whole lap at once
    float arrive = c.r;
    if ( mod( float( ip.y ) - h, hgt ) < h2 - h )
        arrive = stateFrame;
    return vec4( arrive, h2, 0.0, 1.0 );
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
    float sectors = floor( 4.0 + 4.99 * clamp( sectorsP, 0.0, 1.0 ) );
    float a = atan( p.y, p.x ) + 0.01 * sceneTime;
    float sec = 3.14159265 / sectors;
    float fa = abs( mod( a, 2.0 * sec ) - sec ) / sec; // 0..1 across a mirrored sector
    float r = length( p );
    vec2  cc = vec2( fa * 0.5 * stateRes.x, r * stateRes.y / 1.05 );
    vec4  c = texelFetch( texState, ivec2( clamp( cc, vec2( 0.0 ), stateRes - 1.0 ) ), 0 );
    float layer = 30.0 + 90.0 * clamp( layerP, 0.0, 1.0 );
    float t = c.r;
    float age = stateFrame - t;
    float L = floor( t / layer );
    vec2  uv = p * 0.8 + 0.5;
    vec3  photo = imgLod( uv + vec2( 0.29, 0.47 ) * mod( L, 7.0 ), 0.7 );
    vec3  tone = imgPalette( mod( L, 7.0 ) / 7.0 + 0.03 * audioPhase );
    float strata = smoothstep( 0.0, 0.08, fract( t / layer ) ) * smoothstep( 1.0, 0.92, fract( t / layer ) );
    vec3  col = mix( photo, tone, 0.35 ) * ( 0.35 + 0.65 * strata );
    col += mix( tone, vec3( 1.0 ), 0.5 ) * exp( -age * 0.15 ) * ( 0.6 + 0.9 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
