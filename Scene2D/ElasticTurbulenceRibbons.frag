#version 330 core
/*****************************************************************************\
 *                              ElasticTurbulenceRibbons.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ELASTIC TURBULENCE RIBBONS: a polymer solution at a tiny Reynolds number -- no inertia, yet the elastic stresses
 *  drive a slow, smooth, unpredictable flow that stretches the fluid into long ribbons which wind round each other
 *  and never repeat.
 *
 *  The photo is carried by this flow: it is drawn into silky ribbons, each lit along its length.  An endless,
 *  periodic field.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioMelodyPitch -> the shear rate follows the melody's contour (high notes stretch faster)
 *    audioSwell      -> the flow's strength
 *    audioPhase      -> the flow pattern drifts (integrated)
 *    audioKick       -> the ribbons' sheen flashes (light)
 *
 *  Knobs: scaleP (the flow's eddy size), stretchP (the base shear rate), freshP (how fast the photo returns), hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 over the tracked range.

uniform float scaleP;   ///< Scale knob.
uniform float stretchP; ///< Stretch knob: the base shear rate, 0..1.
uniform float freshP;   ///< Fresh knob: how fast the photo returns, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 384 216 120 32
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

/**  The slow flow: the curl of a smooth, periodic stream function that changes its shape over time.
 *
 * @param x  The point in cells. (in)
 *
 * @return
 *   The velocity in cells per unit time (amplitude about 1).
 **/
vec2 slowFlow( vec2 x )
{
    float n = 2.0 + floor( 3.0 * clamp( scaleP, 0.0, 0.999 ) );
    vec2  k = 6.2831853 * vec2( floor( n * stateRes.x / stateRes.y + 0.5 ), n ) / stateRes;
    float t = 0.04 * sceneTime + 0.02 * audioPhase;
    // psi: a handful of periodic modes with slowly turning phases
    vec2 v = vec2( 0.0 );
    for ( int i = 0; i < 4; ++i )
    {
        float fi = float( i );
        vec2  kk = k * vec2( 1.0 + mod( fi, 2.0 ), 1.0 + floor( fi / 2.0 ) );
        vec2  ph = vec2( sin( t * ( 0.7 + 0.3 * fi ) + fi ), cos( t * ( 0.5 + 0.2 * fi ) + 2.0 * fi ) ) * 3.0;
        float a = 1.0 / ( 1.0 + fi );
        // psi_i = a sin(kx x + ph.x) sin(ky y + ph.y)
        v += a
             * vec2( sin( kk.x * x.x + ph.x ) * kk.y * cos( kk.y * x.y + ph.y ),
                     -kk.x * cos( kk.x * x.x + ph.x ) * sin( kk.y * x.y + ph.y ) )
             / length( k );
    }
    return v;
}

/**  One step of the photo carried by the slow flow for this cell (the state pass).
 *
 * @return
 *   The photo displacement (rg), 0, 1.
 **/
vec4 stateStep()
{
    if ( stateFrame < 0.5 )
        return vec4( 0.0, 0.0, 0.0, 1.0 );
    vec2  x = vec2( stCell() ) + 0.5;
    float shear = ( 0.15 + 0.35 * clamp( stretchP, 0.0, 1.0 ) ) * ( 0.5 + 0.7 * clamp( audioSwell, 0.0, 1.0 ) )
                  * ( 0.7 + 0.6 * clamp( audioMelodyPitch, 0.0, 1.0 ) );
    return stCarry( slowFlow( x ) * shear * 0.15, 0.0005 + 0.003 * clamp( freshP, 0.0, 1.0 ) ); // <= 0.35 cells a step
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
    // the ribbons' sheen: lit where the map is stretched in one direction (the ribbon's length)
    vec2  d0 = stLin( cc ).rg;
    vec2  ux = stLin( cc + vec2( 1.0, 0.0 ) ).rg - d0, uy = stLin( cc + vec2( 0.0, 1.0 ) ).rg - d0;
    float aniso = abs( length( ux ) - length( uy ) ) / max( length( ux ) + length( uy ), 1e-5 );
    vec3  tone = imgPalette( 0.35 + 0.03 * audioPhase );
    vec3  col = photo * ( 0.85 + 0.3 * aniso )
                + mix( tone, vec3( 1.0 ), 0.5 ) * aniso * smoothstep( 1.0, 3.0, lod ) * 0.2
                      * ( 0.5 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
