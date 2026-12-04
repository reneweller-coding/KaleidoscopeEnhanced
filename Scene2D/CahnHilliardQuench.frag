#version 330 core
/*****************************************************************************\
 *                              CahnHilliardQuench.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CAHN-HILLIARD QUENCH: spinodal decomposition -- a mixture quenched below its critical point separates into two
 *  phases by the Cahn-Hilliard equation, c_t = lap(c^3 - c - k lap c): first a fine labyrinth, then ever coarser
 *  domains that round off and merge.
 *
 *  The two phases are two cuts of the photo; their interface is a bright seam.  A change of harmony quenches anew:
 *  noise is faded back in and the labyrinth starts again at its finest.  An endless, periodic field.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmChange -> a new quench: the mixture is stirred back toward noise and separates again (structure)
 *    audioSectionId  -> each section shifts the mixing ratio (more of one phase: islands instead of labyrinths)
 *    audioPhase      -> the palette turns through the photo (integrated)
 *    audioKick       -> the seams flash (light)
 *
 *  Knobs: ratioP (the base mixing ratio), scaleP (domain size on screen), seamP (how bright the seams are), hueP.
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
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHarmChange;  ///< Harmonic change (chord change) envelope, 0..1.
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).

uniform float ratioP; ///< Ratio knob: the base mixing ratio, 0..1.
uniform float scaleP; ///< Scale knob.
uniform float seamP;  ///< Seam knob: how bright the seams are, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 320 180 600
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
/**  The mixing ratio this section aims for (the mean of c).
 *
 * @return
 *   The target mean, -0.45..0.45.
 **/
float ratioNow()
{
    float k = max( audioSectionId, 0.0 );
    return clamp( ( clamp( ratioP, 0.0, 1.0 ) - 0.5 ) * 0.6 + 0.3 * sin( 2.4 * k ), -0.45, 0.45 );
}
/**  The chemical potential's local part, c^3 - c, at a cell.
 *
 * @param ip  The cell. (in)
 *
 * @return
 *   c^3 - c.
 **/
float fAt( ivec2 ip )
{
    float c = stAt( ip ).r;
    return c * c * c - c;
}

/**  One explicit step of the Cahn-Hilliard equation for this cell (the state pass): the Laplacian of the local
 * potential and the biharmonic (13-point) of c.
 *
 * @return
 *   c, 0, 0, 1.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    if ( stateFrame < 0.5 )
        return vec4( ratioNow() + 0.2 * ( stRand( 0 ) - 0.5 ), 0.0, 0.0, 1.0 );
    float dt = 0.02, kappa = 1.0;
    float c = stAt( ip ).r;
    float lap_f = fAt( ip + ivec2( 1, 0 ) ) + fAt( ip - ivec2( 1, 0 ) ) + fAt( ip + ivec2( 0, 1 ) )
                  + fAt( ip - ivec2( 0, 1 ) ) - 4.0 * ( c * c * c - c );
    float s4 = stAt( ip + ivec2( 1, 0 ) ).r + stAt( ip - ivec2( 1, 0 ) ).r + stAt( ip + ivec2( 0, 1 ) ).r
               + stAt( ip - ivec2( 0, 1 ) ).r;
    float sd = stAt( ip + ivec2( 1, 1 ) ).r + stAt( ip - ivec2( 1, 1 ) ).r + stAt( ip + ivec2( 1, -1 ) ).r
               + stAt( ip + ivec2( -1, 1 ) ).r;
    float sf = stAt( ip + ivec2( 2, 0 ) ).r + stAt( ip - ivec2( 2, 0 ) ).r + stAt( ip + ivec2( 0, 2 ) ).r
               + stAt( ip - ivec2( 0, 2 ) ).r;
    float bih = 20.0 * c - 8.0 * s4 + 2.0 * sd + sf;
    float c2 = c + dt * ( lap_f - kappa * bih );
    c2 += 0.0004 * ( ratioNow() - c ); // a slow pull toward the section's ratio
    // A change of harmony: a new quench -- the field is stirred back toward the mixture (a noise of its own for
    // every harmony) while the change is heard, some thirds of a second, and separates again.  Until 03.12.2026 in
    // one step, once per 200: the whole picture another one from one frame to the next (the bench with the event
    // piece: two jumps of fifteen times the neighbourhood in twenty seconds).
    float stir = 0.006 * smoothstep( 0.4, 0.8, clamp( audioHarmChange, 0.0, 1.0 ) );
    c2 = mix( c2, ratioNow() + 0.3 * ( hash21( vec2( ip ) + 17.0 * floor( max( audioHarmAdvance, 0.0 ) ) ) - 0.5 ),
              stir );
    return vec4( clamp( c2, -1.5, 1.5 ), 0.0, 0.0, 1.0 );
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
    float zoom = 0.35 + 0.45 * clamp( scaleP, 0.0, 1.0 );
    vec2  cc = stView( p, zoom );
    float c = stLin( cc ).r;
    vec2  g = vec2( stLin( cc + vec2( 1.0, 0.0 ) ).r - stLin( cc - vec2( 1.0, 0.0 ) ).r,
                    stLin( cc + vec2( 0.0, 1.0 ) ).r - stLin( cc - vec2( 0.0, 1.0 ) ).r )
              * 0.5;
    vec2  uv = p * 0.7 + 0.5 + 0.005 * sceneTime * vec2( 1.0, 0.6 );
    vec3  a = imgLod( uv, 0.6 );
    vec3  b = imgLod( vec2( 1.0 - uv.y, uv.x ) * 1.1 + 0.3, 0.6 ); // the other phase: another cut, turned
    vec3  t_a = imgPalette( 0.1 + 0.03 * audioPhase ), t_b = imgPalette( 0.6 + 0.03 * audioPhase );
    float w = smoothstep( -0.35, 0.35, c );
    vec3  col = mix( mix( b, b * t_b * 1.6, 0.3 ) * 0.7, mix( a, a * t_a * 1.6, 0.3 ), w );
    float seam = exp( -c * c * 12.0 ) * min( length( g ) * 3.0, 1.0 );
    col += mix( mix( t_a, t_b, 0.5 ), vec3( 1.0 ), 0.5 ) * seam * ( 0.3 + 0.7 * clamp( seamP, 0.0, 1.0 ) )
           * ( 0.7 + 0.6 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
