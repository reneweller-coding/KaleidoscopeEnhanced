#version 330 core
/*****************************************************************************\
 *                              GranularGasCooling.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GRANULAR GAS COOLING: a gas of grains that lose a little energy at every collision -- an inelastic granular gas
 *  -- collapsing into clusters: where it is a little denser it collides more, cools faster, its pressure drops and
 *  more grains flow in.
 *
 *  On the state pass that instability is a density drawn toward its own blurred image (the same runaway as
 *  chemotactic collapse), held back by a pressure where the grains pack tight and spread again by the gas's warmth;
 *  round grains are scattered by the density and quiver with the flow.  Elastic, loud passages melt the clusters;
 *  inelastic, quiet ones let them form and merge.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the restitution: loud passages make the collisions elastic, the clusters melt
 *    audioAdvance    -> the grains' jitter (integrated)
 *    audioKick       -> the grains flash (light)
 *
 *  Knobs: lossP (the base loss), stirP (the stirring), photoP (photo share), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float lossP;  ///< Loss knob: the base loss, 0..1.
uniform float stirP;  ///< Stir knob: the stirring, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 192 108 120
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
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
/**  One step of the clustering gas (the state pass): the density flows up the gradient of its own blurred image,
 * against a packing pressure, and spreads by the gas's warmth; the blurred image follows the density.
 *
 * @return
 *   The flux's size (r), 0, the density (b), its blurred image (a).
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    if ( stateFrame < 0.5 )
    {
        float r0 = 1.0 + 0.3 * ( stRand( 0 ) - 0.5 );
        return vec4( 0.0, 0.0, r0, r0 );
    }
    vec4 s = stAt( ip );
    vec4 n[4];
    n[0] = stAt( ip + ivec2( 1, 0 ) );
    n[1] = stAt( ip - ivec2( 1, 0 ) );
    n[2] = stAt( ip + ivec2( 0, 1 ) );
    n[3] = stAt( ip - ivec2( 0, 1 ) );
    float e = clamp( 0.35 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) - 0.3 * clamp( lossP, 0.0, 1.0 ), 0.0, 1.0 );
    float warm = 0.02 + 0.12 * e;             // elastic collisions keep the gas warm and spread
    float draw_in = 0.3 * ( 1.0 - e ) + 0.04; // inelastic ones let it fall in on itself
    float rho = s.b, flux = 0.0, lap_r = 0.0, lap_c = 0.0;
    for ( int k = 0; k < 4; ++k )
    {
        float rm = 0.5 * ( rho + n[k].b );
        float pack = max( 1.0 - rm / 3.0, 0.0 ); // a packing pressure: no more than about three
        float f = draw_in * rm * pack * ( n[k].a - s.a );
        flux -= f;
        lap_r += n[k].b - rho;
        lap_c += n[k].a - s.a;
    }
    float stir = 0.01 + 0.03 * clamp( stirP, 0.0, 1.0 );
    float rho2 = rho + flux + warm * lap_r + stir * ( stRand( 1 ) - 0.5 );
    float c2 = s.a + 0.2 * lap_c + 0.08 * ( rho - s.a );
    return vec4( abs( flux ) * 20.0, 0.0, clamp( rho2, 0.0, 4.0 ), c2 );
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
    float sp = 0.032;
    vec2  cell = floor( p / sp );
    float tw = 0.5 * sceneTime + 1.2 * audioAdvance;
    vec3  tone = imgPalette( 0.25 + 0.03 * audioPhase );
    vec3  col = richOf( p * 0.62 + 0.5, 3.5 ) * 0.22;
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  cc = cell + vec2( float( i ), float( j ) );
            vec2  site = ( cc + 0.5 + 0.7 * ( hash22( cc + 5.1 ) - 0.5 ) ) * sp;
            vec4  s = stLin( stView( site, 1.0 ) );
            vec2  h = hash22( cc );
            float exist = smoothstep( h.x * 2.0 - 0.1, h.x * 2.0 + 0.1, s.b ); // the denser, the more grains
            if ( exist < 0.001 )
                continue;
            float jit = 0.3 * sp * min( s.r + 0.2, 1.0 );
            vec2  pos = site
                        + jit * vec2( sin( tw * ( 1.0 + h.y ) + 6.28 * h.x ), cos( tw * ( 0.8 + h.x ) + 6.28 * h.y ) );
            float d = length( p - pos ), r = sp * 0.38;
            float dg = smoothstep( r, r * 0.45, d ) * exist;
            if ( dg > 0.001 )
            {
                vec3 photo = richOf( site * 0.55 + 0.5, 3.6 ); // the mean over a grain: a finer level blinked with
                                                               // every detail that wandered under it
                vec3 cg = mix( tone * 1.3, photo * 1.6, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) )
                          * ( 0.6 + 0.25 * min( s.b, 2.0 ) ) * ( 1.0 + 0.4 * clamp( audioKick, 0.0, 1.0 ) );
                col = mix( col, cg, dg );
            }
        }
    finish( col * 1.4 );
}
