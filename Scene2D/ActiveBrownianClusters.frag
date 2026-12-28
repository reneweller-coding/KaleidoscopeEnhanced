#version 330 core
/*****************************************************************************\
 *                              ActiveBrownianClusters.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ACTIVE BROWNIAN CLUSTERS: self-propelled particles separating into clusters by their own motion
 *  (motility-induced phase separation) -- where they crowd they slow down, where they slow down they crowd, so
 *  dense clusters condense out of a running gas.
 *
 *  The crowding is a field on the state pass (Cahn-Hilliard with Oono's long-range term, which keeps the clusters
 *  from growing for ever, and noise that breaks them up again); on it run the round particles: in the gas they dash
 *  about, in the clusters they sit jammed and only quiver.  The photo colours them.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the particles' own motion (integrated: the music's drive)
 *    audioSwell      -> the stirring: loud passages break the clusters up
 *    audioKick       -> the particles flash (light)
 *
 *  Knobs: densityP (how many particles), sizeP (the clusters' size), photoP (photo share), hueP.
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

uniform float densityP; ///< Density knob, 0..1.
uniform float sizeP;    ///< Size knob, 0..1.
uniform float photoP;   ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 192 108 480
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
/**  The local part of the chemical potential, c^3 - c, at a cell.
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

/**  One step of the Cahn-Hilliard-Oono equation with noise (the state pass).
 *
 * @return
 *   c, 0, 0, 1.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    float mean = -0.2 + 0.4 * clamp( densityP, 0.0, 1.0 );
    if ( stateFrame < 0.5 )
        return vec4( mean + 0.3 * ( stRand( 0 ) - 0.5 ), 0.0, 0.0, 1.0 );
    float dt = 0.02;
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
    float eps = 0.002 + 0.01 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) ); // Oono's term: the clusters' size stays finite
    float stir = 0.03 + 0.12 * clamp( audioSwell, 0.0, 1.0 );
    float c2 = c + dt * ( lap_f - bih - eps * ( c - mean ) ) + stir * sqrt( dt ) * ( stRand( 1 ) - 0.5 );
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
    float sp = 0.040; // the particles' lattice
    vec2  g = p / sp;
    vec2  cell = floor( g );
    float tw = 0.3 * sceneTime + 1.5 * audioAdvance;
    vec3  tone = imgPalette( 0.3 + 0.03 * audioPhase );
    vec3  col = richOf( p * 0.62 + 0.5, 3.5 ) * 0.22;
    for ( int j = -2; j <= 2; ++j )
        for ( int i = -2; i <= 2; ++i )
        {
            vec2  cc = cell + vec2( float( i ), float( j ) );
            vec2  site = ( cc + 0.5 ) * sp;
            float rho = 0.5 + 0.5 * stLin( stView( site, 1.0 ) ).r; // the crowding there
            vec2  h = hash22( cc );
            float exist = smoothstep( h.x - 0.06, h.x + 0.06, mix( 0.08, 0.97, clamp( rho, 0.0, 1.0 ) ) ); // fading,
                                                                                                           // never
                                                                                                           // popping
            if ( exist < 0.001 )
                continue;
            // its own motion: a heading that turns slowly; it runs far in the gas and only quivers in a cluster
            float th = 6.2831853 * h.y + ( h.x - 0.5 ) * 2.0 * tw;
            float run = ( 1.6 * ( 1.0 - clamp( rho, 0.0, 1.0 ) ) + 0.15 ) * sp;
            vec2  pos = site + run * vec2( cos( th ), sin( th ) ) * sin( tw * ( 0.7 + h.x ) + 6.2831853 * h.y );
            float d = length( p - pos );
            float r = sp * 0.36;
            float dot1 = smoothstep( r, r * 0.45, d ) * exist;
            if ( dot1 > 0.001 )
            {
                vec3 photo = richOf( site * 0.45 + 0.5, 3.6 ); // the mean over a grain: a finer level blinked with
                                                               // every detail that wandered under it
                vec3 cd = mix( tone * 1.3, photo * 1.6, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) )
                          * ( 0.6 + 0.6 * clamp( rho, 0.0, 1.0 ) ) * ( 1.0 + 0.4 * clamp( audioKick, 0.0, 1.0 ) );
                col = mix( col, cd, dot1 );
            }
        }
    finish( col * 1.4 );
}
