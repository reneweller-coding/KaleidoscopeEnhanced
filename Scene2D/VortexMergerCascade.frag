#version 330 core
/*****************************************************************************\
 *                              VortexMergerCascade.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  VORTEX MERGER CASCADE: two-dimensional turbulence's inverse cascade -- thirty-two vortices of one sign each, set
 *  out in a jittered hierarchy, pair off, spiral into each other and merge, again and again, until two great
 *  whirlpools are left; then a fresh generation is sown and the cascade begins anew.
 *
 *  The photo is carried by their flow: it is wound into spirals around every vortex and drawn out into filaments
 *  between them.  An endless, periodic field.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioOnset      -> a short-lived vortex pair (a dipole) shoots across a wandering place (structure)
 *    audioSwell      -> the circulation: loud passages wind the photo faster
 *    audioPhase      -> the palette of the cores turns (integrated)
 *    audioKick       -> the cores flash (light)
 *
 *  Knobs: cycleP (how long one cascade takes), windP (the base circulation), freshP (how fast the photo returns),
 *  hueP.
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
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.

uniform float cycleP; ///< Cycle knob: how long one cascade takes, 0..1.
uniform float windP;  ///< Wind knob: the base circulation, 0..1.
uniform float freshP; ///< Fresh knob: how fast the photo returns, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 384 216 120 32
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

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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
/**  The photo carried by a flow, one step (state pass).
 *
 * @param vel    The fluid's displacement at this cell this step, in cells. (in)
 * @param fresh  The share pulled back toward the plain photo this step. (in)
 *
 * @return
 *   The new displacement (rg) and the carried b, a.
 *
 * The field's rg hold the displacement D = uv - x / H of the photo coordinate each cell shows: periodic where uv itself
 * is not, so the torus has no seam.  Moving the fluid by vel gives D_new(x) = D(x - vel) - vel / H (traced back,
 * linearly filtered); fresh pulls it back toward the plain photo.  b and a travel along with the fluid.
 **/
vec4 stCarry( vec2 vel, float fresh )
{
    vec4 c = stLin( vec2( stCell() ) + 0.5 - vel );
    c.rg = ( c.rg - vel / stateRes.y ) * ( 1.0 - fresh );
    return c;
}
/**  The photo coordinate the frame shows at a field coordinate (a field carried by stCarry()).
 *
 * @param cc  The coordinate in cells. (in)
 *
 * @return
 *   The photo coordinate.
 **/
vec2 stUV( vec2 cc )
{
    return cc / stateRes.y + stLin( cc ).rg;
}
/**  The mip level for a carried photo: how much the map stretches one screen pixel (strands finer than a pixel are
 * averaged, not aliased).
 *
 * @param cc      The coordinate in cells. (in)
 * @param cellPx  Screen pixels per cell. (in)
 *
 * @return
 *   The mip level, 0..6.
 **/
float stLod( vec2 cc, float cellPx )
{
    vec2 d0 = stLin( cc ).rg;
    vec2 ux = stLin( cc + vec2( 1.0, 0.0 ) ).rg - d0 + vec2( 1.0 / stateRes.y, 0.0 );
    vec2 uy = stLin( cc + vec2( 0.0, 1.0 ) ).rg - d0 + vec2( 0.0, 1.0 / stateRes.y );
    return clamp( log2( max( max( length( ux ), length( uy ) ) * 1024.0 / max( cellPx, 1e-3 ), 1.0 ) ), 0.0, 6.0 );
}

/**  The position of a first-generation vortex: a jittered binary hierarchy over the field, so the vortices that merge
 * first sit next to each other.
 *
 * @param i    The vortex, 0..31. (in)
 * @param cyc  The cascade's number (a fresh jitter for each). (in)
 *
 * @return
 *   The position in field units (the field is 1.78 x 1).
 **/
vec2 leafPos( int i, float cyc )
{
    vec2 c = vec2( 0.89, 0.5 ), hs = vec2( 0.89, 0.5 );
    for ( int l = 0; l < 5; ++l )
    {
        int bit = ( i >> ( 4 - l ) ) & 1;
        if ( hs.x >= hs.y )
        {
            hs.x *= 0.5;
            c.x += ( bit == 1 ? 1.0 : -1.0 ) * hs.x;
        }
        else
        {
            hs.y *= 0.5;
            c.y += ( bit == 1 ? 1.0 : -1.0 ) * hs.y;
        }
    }
    return c + ( hash22( vec2( float( i ), cyc ) ) - 0.5 ) * hs * 0.8;
}

/**  The flow of all vortices of the current stage at a point.
 *
 * @param x  The point in field units. (in)
 *
 * @return
 *   The velocity (field units per second, before the circulation's scale).
 *
 * In each of the five stages of a cascade the groups of 2^stage vortices merge pairwise: the two halves of every pair
 * spiral into their common centre (the mean of their first-generation vortices, so a merged group starts the next stage
 * exactly where the pair ended).
 **/
vec2 flowAt( vec2 x )
{
    float span = 40.0 + 60.0 * clamp( cycleP, 0.0, 1.0 );
    float tt = sceneTime / span;
    float cyc = floor( tt ), ph = fract( tt ) * 5.0;
    int   level = int( floor( ph ) );
    float f = fract( ph );
    float grow = smoothstep( 0.0, 0.1, fract( tt ) ); // a fresh generation spins up
    vec2  leaf[32];
    for ( int i = 0; i < 32; ++i )
        leaf[i] = leafPos( i, cyc );
    int  hn = 1 << level;
    vec2 v = vec2( 0.0 );
    for ( int g = 0; g < 32; g += 2 * hn )
    {
        vec2 ca = vec2( 0.0 ), cb = vec2( 0.0 );
        for ( int k = 0; k < 16; ++k )
        {
            if ( k >= hn )
                break;
            ca += leaf[g + k];
            cb += leaf[g + hn + k];
        }
        ca /= float( hn );
        cb /= float( hn );
        vec2  mid = 0.5 * ( ca + cb );
        float sep = 1.0 - smoothstep( 0.0, 1.0, f );
        float turn = 6.0 * f;
        vec2  pa = mid + rot2( turn ) * ( ca - mid ) * sep, pb = mid + rot2( turn ) * ( cb - mid ) * sep;
        // one sign for each half of the field's hierarchy, the same in every stage: a merge never flips a vortex
        float sgn = hash11( float( g >> 4 ) * 1.7 + cyc * 7.0 ) < 0.5 ? -1.0 : 1.0;
        float gam = sgn * float( hn ) * grow;
        float core = 0.012 * sqrt( float( hn ) );
        for ( int j = 0; j < 2; ++j )
        {
            vec2 d = x - ( j == 0 ? pa : pb );
            d -= vec2( 1.7777778, 1.0 ) * floor( d / vec2( 1.7777778, 1.0 ) + 0.5 );
            v += gam * vec2( -d.y, d.x ) / ( dot( d, d ) + core * core );
        }
    }
    return v;
}

/**  One step of the photo carried by the vortices for this cell (the state pass).
 *
 * @return
 *   The photo displacement (rg), 0, 1.
 **/
vec4 stateStep()
{
    if ( stateFrame < 0.5 )
        return vec4( 0.0, 0.0, 0.0, 1.0 );
    vec2 x = ( vec2( stCell() ) + 0.5 ) / stateRes.y;
    vec2 v = flowAt( x );
    // an onset: a dipole shooting across a wandering place
    float slot = floor( stateFrame / 120.0 );
    vec2  at = vec2( hash11( slot * 2.1 + 0.3 ) * 1.7777778, hash11( slot * 4.7 + 0.1 ) );
    float on = clamp( audioOnset, 0.0, 1.0 ) > 0.6 ? 1.0 : 0.0;
    vec2  dd = x - at;
    dd -= vec2( 1.7777778, 1.0 ) * floor( dd / vec2( 1.7777778, 1.0 ) + 0.5 );
    v += on * 4.0 * vec2( 1.0, 0.3 ) * exp( -dot( dd, dd ) / 0.004 );
    float circ = ( 0.00002 + 0.00005 * clamp( windP, 0.0, 1.0 ) ) * ( 0.5 + clamp( audioSwell, 0.0, 1.0 ) );
    vec2  step = clamp( v * circ * stateRes.y, vec2( -1.5 ), vec2( 1.5 ) );
    return stCarry( step, 0.0005 + 0.003 * clamp( freshP, 0.0, 1.0 ) );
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
    vec2  cc = stView( p, 1.0 );
    vec2  uv = stUV( cc );
    float lod = stLod( cc, resolution.y / stateRes.y );
    vec3  photo = imgLod( uv * 0.85 + 0.08, lod );
    float swirl = smoothstep( 1.5, 4.5, lod ); // where the photo is wound finest: the cores
    vec3  tone = imgPalette( 0.5 + 0.03 * audioPhase );
    vec3  col = photo * ( 1.0 + 0.1 * swirl )
                + mix( tone, vec3( 1.0 ), 0.5 ) * swirl * 0.2 * ( 0.4 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
