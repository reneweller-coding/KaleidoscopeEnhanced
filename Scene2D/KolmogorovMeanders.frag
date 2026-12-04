#version 330 core
/*****************************************************************************\
 *                              KolmogorovMeanders.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KOLMOGOROV MEANDERS: Kolmogorov flow -- bands of fluid driven back and forth by a sinusoidal force -- past its
 *  instability: the shear bands meander, the meanders travel and pinch off into eddies, and the photo carried in
 *  the bands is braided into interlocking ribbons.
 *
 *  An endless, periodic field.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBass       -> the driving amplitude (the bands' speed)
 *    audioSectionId  -> each section changes the number of bands (the velocity fields crossfade)
 *    audioAdvance    -> the meanders travel (integrated)
 *    audioKick       -> the shear lines flash (light)
 *
 *  Knobs: bandsP (the first band count), meanderP (how far the bands meander), freshP (how fast the photo returns),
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

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioBass;        ///< Bass band level, 0..1.
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionAge;  ///< Seconds since the current song section began.
uniform float audioSectionPrev; ///< Slot of the previous song section.

uniform float bandsP;   ///< Bands knob: the first band count, 0..1.
uniform float meanderP; ///< Meander knob: how far the bands meander, 0..1.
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

/**  The meandering jets' velocity: the stream function cos(k y + B sin(k2 x - w t)) for n bands across the field.
 *
 * @param x  The point in field units (the field is 1 high). (in)
 * @param n  The number of band pairs. (in)
 *
 * @return
 *   The velocity in field units per unit time.
 **/
vec2 jets( vec2 x, float n )
{
    float k = 6.2831853 * n, k2 = 6.2831853 * 2.0 / 1.7777778;
    float B = 0.4 + 1.2 * clamp( meanderP, 0.0, 1.0 );
    float ph = 0.04 * audioAdvance + 0.15 * sceneTime;
    float arg = k * x.y + B * sin( k2 * x.x - ph ) + 0.4 * sin( 2.0 * k2 * x.x + 0.7 * ph );
    float darg_dx = B * k2 * cos( k2 * x.x - ph ) + 0.8 * k2 * cos( 2.0 * k2 * x.x + 0.7 * ph );
    // psi = cos(arg) / k: u = d psi / dy, v = -d psi / dx
    return vec2( -sin( arg ), sin( arg ) * darg_dx / k );
}

/**  One step of the photo carried by the meandering bands for this cell (the state pass).
 *
 * @return
 *   The photo displacement (rg), 0, 1.
 **/
vec4 stateStep()
{
    if ( stateFrame < 0.5 )
        return vec4( 0.0, 0.0, 0.0, 1.0 );
    vec2  x = ( vec2( stCell() ) + 0.5 ) / stateRes.y;
    float s = floor( clamp( bandsP, 0.0, 0.999 ) * 3.0 ) + max( audioSectionId, 0.0 );
    // The section before is audioSectionPrev: the ids are slots of the analyser's store, not a count, so "the id
    // minus one" was another look than the one on screen and the picture jumped at the change (03.12.2026).
    float n_now = 2.0 + mod( s, 3.0 ),
          n_before = 2.0 + mod( s - max( audioSectionId, 0.0 ) + max( audioSectionPrev, 0.0 ), 3.0 );
    float m = smoothstep( 0.0, 4.0, audioSectionAge );
    vec2  v = mix( jets( x, n_before ), jets( x, n_now ), m );
    float speed = ( 0.0006 + 0.0014 * clamp( audioBass, 0.0, 1.0 ) ) * stateRes.y;
    return stCarry( v * speed, 0.0005 + 0.003 * clamp( freshP, 0.0, 1.0 ) );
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
    float shear = smoothstep( 1.0, 3.5, lod );
    vec3  tone = imgPalette( 0.15 + 0.03 * audioPhase );
    vec3  col = photo * ( 0.9 + 0.2 * shear )
                + mix( tone, vec3( 1.0 ), 0.5 ) * shear * 0.15 * ( 0.5 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
