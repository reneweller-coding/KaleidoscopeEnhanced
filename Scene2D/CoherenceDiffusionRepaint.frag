#version 330 core
/*****************************************************************************\
 *                              CoherenceDiffusionRepaint.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COHERENCE DIFFUSION REPAINT: the photo painted anew without end by coherence-enhancing diffusion: the colours
 *  flow along the edges and leave the lines standing, smearing into long brush-like streaks that follow the
 *  picture's contours but never cross them; a source term pulls the colours back toward the photo, and small blots
 *  of colour from other places of the photo are dropped into the field and spread along the edges, so the picture
 *  stays alive.
 *
 *  The colour field is a small field of the scene's own.  The strength of diffusion follows the swell of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the strength of the diffusion and the rain of blots
 *
 *  Knobs: pullP (how strongly the photo pulls the colours back), hueP.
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

uniform float pullP; ///< Pull knob: how strongly the photo pulls the colours back, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 320 180 120 32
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
/**  One step of coherence-enhancing diffusion of the colour field (the state pass).
 *
 * @return
 *   The colour field, 1.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    vec2  uv = photoUV( vec2( ip ) + 0.5 );
    vec3  ph = imgLod( uv, 0.9 );
    if ( stateFrame < 0.5 )
        return vec4( ph, 1.0 );
    vec3  c = stAt( ip ).rgb;
    vec3  e = stAt( ip + ivec2( 1, 0 ) ).rgb, w = stAt( ip - ivec2( 1, 0 ) ).rgb, n = stAt( ip + ivec2( 0, 1 ) ).rgb,
          s = stAt( ip - ivec2( 0, 1 ) ).rgb;
    vec3  ne = stAt( ip + ivec2( 1, 1 ) ).rgb, nw = stAt( ip + ivec2( -1, 1 ) ).rgb,
          se = stAt( ip + ivec2( 1, -1 ) ).rgb, sw = stAt( ip - ivec2( 1, 1 ) ).rgb;
    vec3  uxx = e + w - 2.0 * c, uyy = n + s - 2.0 * c, uxy = 0.25 * ( ne - nw - se + sw );
    float ee = 0.006;
    vec2  gr = vec2( luma( imgLod( uv + vec2( ee, 0.0 ), 2.5 ) ) - luma( imgLod( uv - vec2( ee, 0.0 ), 2.5 ) ),
                     luma( imgLod( uv + vec2( 0.0, ee ), 2.5 ) ) - luma( imgLod( uv - vec2( 0.0, ee ), 2.5 ) ) );
    float edge = smoothstep( 0.003, 0.05, length( gr ) );
    vec2  t = length( gr ) > 1e-5 ? normalize( vec2( -gr.y, gr.x ) ) : vec2( 1.0, 0.0 );
    vec3  dtt = t.x * t.x * uxx + 2.0 * t.x * t.y * uxy + t.y * t.y * uyy;
    float sw0 = 0.5 + 0.9 * clamp( audioSwell, 0.0, 1.0 );
    float dac = 0.01, dal = 0.24 * sw0;
    vec3  diff = mix( 0.12 * sw0 * ( uxx + uyy ), dac * ( uxx + uyy ) + ( dal - dac ) * dtt, edge );
    vec3  cn = c + diff + ( 0.006 + 0.018 * clamp( pullP, 0.0, 1.0 ) ) * ( ph - c );
    if ( stRand( 4 ) < 0.00007 * ( 0.3 + 1.4 * clamp( audioSwell, 0.0, 1.0 ) ) )
    {
        vec2 at = vec2( stRand( 5 ), stRand( 6 ) ) * 1.0;
        cn = mix( cn, imgLod( at * 0.7 + 0.15, 1.0 ), 0.85 );
    }
    return vec4( clamp( cn, 0.0, 1.5 ), 1.0 );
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
    vec3  c = stLin( cc ).rgb;
    vec3  ph = imgLod( p * 0.8 + 0.5, 0.8 );
    finish( mix( c, ph, 0.12 ) * 1.08 );
}
