#version 330 core
/*****************************************************************************\
 *                              PhotoSandpileSlides.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHOTO SANDPILE SLIDES: a sandpile whose grain heights are the brightness of the photo: new grains rain onto it,
 *  and where a column reaches four grains it slides, giving one to each neighbour; avalanches run through the
 *  picture and change it into rills and cones, while the photo stays in the colours of the grains and slowly builds
 *  itself again where the sand has been swept away.
 *
 *  The rain of grains follows the swell of the music.  The sand lies in a small field of the scene's own.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the rain of grains
 *
 *  Knobs: restoreP (how fast the photo builds itself again), hueP.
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

uniform float restoreP; ///< Restore knob: how fast the photo builds itself again, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 320 180 30 32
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
/**  One parallel toppling step of the sandpile (the state pass).
 *
 * @return
 *   The height, the flash of a slide, 0, 1.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    float target = floor( luma( imgLod( photoUV( vec2( ip ) + 0.5 ), 1.5 ) ) * 3.99 + stRand( 1 ) * 0.6 );
    if ( stateFrame < 0.5 )
        return vec4( clamp( target, 0.0, 3.0 ), 0.0, 0.0, 1.0 );
    vec4  c = stAt( ip );
    float h = c.r;
    float topple = h >= 4.0 ? 1.0 : 0.0;
    float inc = ( stAt( ip + ivec2( 1, 0 ) ).r >= 4.0 ? 1.0 : 0.0 )
                + ( stAt( ip - ivec2( 1, 0 ) ).r >= 4.0 ? 1.0 : 0.0 )
                + ( stAt( ip + ivec2( 0, 1 ) ).r >= 4.0 ? 1.0 : 0.0 )
                + ( stAt( ip - ivec2( 0, 1 ) ).r >= 4.0 ? 1.0 : 0.0 );
    float hn = h - 4.0 * topple + inc;
    if ( stRand( 2 ) < 0.00035 * ( 0.2 + 1.8 * clamp( audioSwell, 0.0, 1.0 ) ) )
        hn += 1.0;
    if ( stRand( 3 ) < 0.0015 * ( 0.3 + 1.4 * clamp( restoreP, 0.0, 1.0 ) ) )
        hn = clamp( target, 0.0, 3.0 );
    vec2 q = ( vec2( ip ) + 0.5 ) / stateRes;
    if ( min( min( q.x, 1.0 - q.x ), min( q.y, 1.0 - q.y ) ) < 1.5 / stateRes.y )
        hn = 0.0;
    return vec4( min( hn, 12.0 ), max( topple, c.g * 0.88 ), 0.0, 1.0 );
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
    vec4  s = texelFetch( texState, ivec2( clamp( cc, vec2( 0.0 ), stateRes - 1.0 ) ), 0 );
    vec3  c = imgLod( p * 0.8 + 0.5, 0.7 );
    float h = s.r;
    float shade = 0.4 + 0.2 * min( h, 3.0 );
    vec2  f = fract( cc ) - 0.5;
    float grain = 0.9 + 0.1 * smoothstep( 0.5, 0.2, length( f ) );
    finish( c * shade * grain * 1.1 + 0.5 * s.g * mix( c, vec3( 1.0 ), 0.5 ) );
}
