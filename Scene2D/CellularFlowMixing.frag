#version 330 core
/*****************************************************************************\
 *                              CellularFlowMixing.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CELLULAR FLOW MIXING: a lattice of counter-rotating vortex cells whose whole pattern slides back and forth --
 *  the classic cellular flow made chaotic by its oscillation.
 *
 *  The frame starts as a checkerboard of photo tiles (each cell its own cut, turned); the rolls wind every tile
 *  into its cell, and the sliding lets the tiles bleed into their neighbours along the separatrices, until the
 *  board is a woven carpet; slowly the tiles come back.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBeatPhase  -> the lattice slides back and forth once a beat (continuous)
 *    audioSwell      -> how far it slides (more chaos in loud passages)
 *    audioSectionId  -> each section changes the cell size (the velocity fields crossfade)
 *    audioKick       -> the separatrices flash (light)
 *
 *  Knobs: cellsP (the first cell size), rollP (how fast the cells turn), freshP (how fast the tiles return), hueP.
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
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionAge;  ///< Seconds since the current song section began.
uniform float audioSectionPrev; ///< Slot of the previous song section.

uniform float cellsP; ///< Cells knob: the first cell size, 0..1.
uniform float rollP;  ///< Roll knob: how fast the cells turn, 0..1.
uniform float freshP; ///< Fresh knob: how fast the tiles return, 0..1.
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

/**  The oscillating cellular flow: psi = sin(k (x - s)) sin(k y), with whole cells across the field.
 *
 * @param x  The point in cells. (in)
 * @param n  Cells on the field's height. (in)
 *
 * @return
 *   The velocity in cells per unit time (amplitude about 1).
 **/
vec2 cellular( vec2 x, float n )
{
    float nx = 2.0 * floor( 0.5 * n * stateRes.x / stateRes.y + 0.5 );
    vec2  k = 3.14159265 * vec2( nx, n ) / stateRes;
    float slide = ( 0.3 + 0.9 * clamp( audioSwell, 0.0, 1.0 ) ) * sin( 6.2831853 * audioBeatPhase ) / k.x;
    float sx = sin( k.x * ( x.x - slide ) ), cx = cos( k.x * ( x.x - slide ) );
    float sy = sin( k.y * x.y ), cy = cos( k.y * x.y );
    return vec2( sx * cy, -cx * sy );
}

/**  One step of the photo carried by the cells for this cell (the state pass).
 *
 * @return
 *   The photo displacement (rg), 0, 1.
 **/
vec4 stateStep()
{
    if ( stateFrame < 0.5 )
        return vec4( 0.0, 0.0, 0.0, 1.0 );
    vec2  x = vec2( stCell() ) + 0.5;
    float s = floor( clamp( cellsP, 0.0, 0.999 ) * 3.0 ) + max( audioSectionId, 0.0 );
    // The section before is audioSectionPrev: the ids are slots of the analyser's store, not a count, so "the id
    // minus one" was another look than the one on screen and the picture jumped at the change (03.12.2026).
    float n_now = 4.0 + 2.0 * mod( s, 3.0 ),
          n_before = 4.0 + 2.0 * mod( s - max( audioSectionId, 0.0 ) + max( audioSectionPrev, 0.0 ), 3.0 );
    float w = smoothstep( 0.0, 4.0, audioSectionAge );
    vec2  v = mix( cellular( x, n_before ), cellular( x, n_now ), w );
    return stCarry( v * ( 0.2 + 0.5 * clamp( rollP, 0.0, 1.0 ) ), 0.0008 + 0.003 * clamp( freshP, 0.0, 1.0 ) );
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
    // the tiles: the plain coordinate's checkerboard cell decides which cut of the photo a point carries
    vec2  tile = floor( uv * 4.0 );
    vec2  in_tile = fract( uv * 4.0 );
    float h = hash21( mod( tile, 8.0 ) );
    vec2  tuv = ( h < 0.25 ? in_tile : h < 0.5 ? vec2( 1.0 - in_tile.y, in_tile.x )
                                   : h < 0.75  ? 1.0 - in_tile
                                               : vec2( in_tile.y, 1.0 - in_tile.x ) );
    vec3  photo = imgLod( tuv * 0.5 + 0.25 * hash22( mod( tile, 8.0 ) ) + 0.1, lod + 1.0 );
    vec3  tone = imgPalette( h + 0.03 * audioPhase );
    vec3  col = mix( photo, photo * tone * 1.7, 0.25 );
    float sep = smoothstep( 1.5, 4.0, lod );
    col += mix( tone, vec3( 1.0 ), 0.5 ) * sep * 0.15 * ( 0.5 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
