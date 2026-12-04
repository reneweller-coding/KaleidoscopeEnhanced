#version 330 core
/*****************************************************************************\
 *                              SurfaceQGFronts.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SURFACE QG FRONTS: the look of surface quasi-geostrophic turbulence -- two water masses, warm and cold, stirred
 *  by a field of eddies that grow, drift and die, so the boundary between them is drawn into razor-sharp fronts and
 *  hair-thin filaments that roll up into spirals.
 *
 *  The two masses are two cuts of the photo; the front between them is a bright seam.  An endless, periodic field.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioRolloff    -> the fronts' sharpness (bright music: knife edges, dark music: soft blends)
 *    audioPhase      -> the eddy field drifts (integrated)
 *    audioSwell      -> the eddies' strength
 *    audioKick       -> the fronts flash (light)
 *
 *  Knobs: eddyP (eddy size), stirP (the base stirring), mixP (how fast the masses separate again), hueP.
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
uniform float audioRolloff;   ///< Spectral rolloff: how far the energy reaches into the highs, 0..1.

uniform float eddyP; ///< Eddy knob: eddy size, 0..1.
uniform float stirP; ///< Stir knob: the base stirring, 0..1.
uniform float mixP;  ///< Mix knob: how fast the masses separate again, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 384 216 120 32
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

/**  The eddy field's velocity: the curl of a drifting, slowly changing noise stream function, periodic on the field.
 *
 * @param x  The point in cells. (in)
 *
 * @return
 *   The velocity in cells per unit time.
 **/
vec2 eddies( vec2 x )
{
    float n = 4.0 + 4.0 * floor( clamp( eddyP, 0.0, 0.999 ) * 3.0 );
    vec2  per = vec2( floor( n * stateRes.x / stateRes.y ), n ); // whole noise cells across the field: periodic
    vec2  q = x / stateRes * per;
    float t = 0.05 * sceneTime + 0.03 * audioPhase;
    float e = 0.02;
    // psi from periodic value noise: two octaves, the second turned through time
    float p0 = 0.0, px = 0.0, py = 0.0;
    for ( int o = 0; o < 2; ++o )
    {
        float f = o == 0 ? 1.0 : 2.0;
        vec2  pp = per * f;
        vec2  qo = q * f + vec2( t * ( o == 0 ? 1.0 : -1.3 ), t * 0.7 );
        for ( int j = 0; j < 3; ++j )
        {
            vec2 qq = qo + ( j == 1 ? vec2( e, 0.0 ) : ( j == 2 ? vec2( 0.0, e ) : vec2( 0.0 ) ) );
            vec2 i = floor( qq ), fr = fract( qq );
            fr = fr * fr * ( 3.0 - 2.0 * fr );
            vec2  i0 = mod( i, pp ), i1 = mod( i + 1.0, pp );
            float v = mix( mix( hash21( i0 ), hash21( vec2( i1.x, i0.y ) ), fr.x ),
                           mix( hash21( vec2( i0.x, i1.y ) ), hash21( i1 ), fr.x ), fr.y )
                      / f;
            if ( j == 0 )
                p0 += v;
            else if ( j == 1 )
                px += v;
            else
                py += v;
        }
    }
    vec2 grad = vec2( px - p0, py - p0 ) / e * per / stateRes; // d psi / d cell
    return vec2( grad.y, -grad.x );
}

/**  One step of the two water masses carried by the eddies for this cell (the state pass): the photo displacement and
 * the masses' marker travel together; the marker is pulled back toward the plain split slowly.
 *
 * @return
 *   The photo displacement (rg), the marker (b: -1 cold .. 1 warm), 1.
 **/
vec4 stateStep()
{
    vec2  x = vec2( stCell() ) + 0.5;
    float plain = sin( 6.2831853 * x.y / stateRes.y ) + 0.5 * sin( 6.2831853 * 2.0 * x.x / stateRes.x );
    if ( stateFrame < 0.5 )
        return vec4( 0.0, 0.0, plain, 1.0 );
    float k = ( 6.0 + 14.0 * clamp( stirP, 0.0, 1.0 ) ) * ( 0.5 + clamp( audioSwell, 0.0, 1.0 ) ); // at most ~0.6 cells
                                                                                                   // a step
    vec4 c = stCarry( eddies( x ) * k, 0.0006 );
    c.b = mix( c.b, plain, 0.0004 + 0.002 * clamp( mixP, 0.0, 1.0 ) );
    return c;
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
    vec4  s = stLin( cc );
    vec2  uv = stUV( cc );
    float lod = stLod( cc, resolution.y / stateRes.y );
    vec3  warm = imgLod( uv * 0.85 + 0.08, lod );
    vec3  cold = imgLod( vec2( 1.0 - uv.y, uv.x ) * 0.9 + 0.1, lod );
    float sharp = 0.02 + 0.4 * ( 1.0 - clamp( audioRolloff, 0.0, 1.0 ) );
    float w = smoothstep( -sharp, sharp, s.b );
    vec3  t_w = imgPalette( 0.08 + 0.03 * audioPhase ), t_c = imgPalette( 0.58 + 0.03 * audioPhase );
    vec3  col = mix( mix( cold, cold * t_c * 1.7, 0.35 ) * 0.65, mix( warm, warm * t_w * 1.6, 0.25 ) * 1.05, w );
    float front = exp( -s.b * s.b / ( sharp * sharp * 0.5 + 1e-4 ) );
    col += mix( mix( t_w, t_c, 0.5 ), vec3( 1.0 ), 0.5 ) * front * ( 0.2 + 0.5 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
