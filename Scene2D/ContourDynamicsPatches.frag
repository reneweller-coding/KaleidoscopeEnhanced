#version 330 core
/*****************************************************************************\
 *                              ContourDynamicsPatches.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CONTOUR DYNAMICS PATCHES: patches of uniform vorticity with sharp edges -- elliptical vortices that spin like
 *  Kirchhoff's ellipse and orbit each other, while the fluid at their rims, sheared by the neighbours, is peeled
 *  off into long filaments that wind round them.
 *
 *  Each patch is filled with the photo (a cut of its own); the filaments trail it into the background.  Slowly the
 *  patches gather themselves again.  An endless, periodic field.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioOnset      -> a patch is spun up (structure: it sheds more)
 *    audioSwell      -> the patches' strength
 *    audioAdvance    -> their orbits move on (integrated)
 *    audioKick       -> the rims flash (light)
 *
 *  Knobs: patchesP (how many patches), aspectP (how elongated they are), gatherP (how fast they re-form), hueP.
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

uniform float patchesP; ///< Patches knob: how many patches, 0..1.
uniform float aspectP;  ///< Aspect knob: how elongated they are, 0..1.
uniform float gatherP;  ///< Gather knob: how fast they re-form, 0..1.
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

/**  A patch's centre, axes and spin angle at this moment: the patches orbit their neighbours slowly.
 *
 * @param i  The patch, 0..5. (in)
 *
 * @return
 *   Centre (xy, field units), the spin angle (z) and the strength (w).
 **/
vec4 patchAt( int i )
{
    float fi = float( i );
    float t = 0.03 * sceneTime + 0.01 * audioAdvance;
    vec2  c = vec2( 0.3 + 0.28 * fi, 0.25 + 0.5 * mod( fi, 2.0 ) );
    c += 0.12 * vec2( cos( t * ( 1.0 + 0.2 * fi ) + fi ), sin( t * ( 0.8 + 0.3 * fi ) + 2.0 * fi ) );
    float strength = ( 0.7 + 0.6 * hash11( fi * 3.3 ) ) * ( mod( fi, 3.0 ) < 0.5 ? -1.0 : 1.0 );
    float spin = 0.5 * sceneTime * strength + fi;
    return vec4( c, spin, strength );
}
/**  The flow of all patches at a point: rigid rotation inside an elliptical patch, a decaying swirl outside.
 *
 * @param x  The point in field units. (in)
 *
 * @return
 *   The velocity in field units per unit time.
 **/
vec2 patchFlow( vec2 x )
{
    int   n = 3 + int( 3.0 * clamp( patchesP, 0.0, 0.999 ) );
    float asp = 1.0 + 1.5 * clamp( aspectP, 0.0, 1.0 );
    vec2  v = vec2( 0.0 );
    for ( int i = 0; i < 6; ++i )
    {
        if ( i >= n )
            break;
        vec4 pa = patchAt( i );
        vec2 d = x - pa.xy;
        d -= vec2( 1.7777778, 1.0 ) * floor( d / vec2( 1.7777778, 1.0 ) + 0.5 );
        vec2  q = rot2( -pa.z ) * d * vec2( 1.0, asp ); // the ellipse's own frame: a circle of radius R
        float R = 0.09, r = length( q );
        float w = pa.w * ( 0.6 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) );
        // rigid rotation inside, a point vortex's 1/r outside
        float mag = r < R ? r / R : R / r;
        v += w * mag * vec2( -d.y, d.x ) / max( length( d ), 1e-4 ) * 0.5;
    }
    return v;
}

/**  One step of the photo and the patch marker carried by the flow for this cell (the state pass): the marker is
 * drawn back toward the ideal patches slowly, so they gather themselves while their filaments trail away.
 *
 * @return
 *   The photo displacement (rg), the marker (b), 1.
 **/
vec4 stateStep()
{
    vec2  x = ( vec2( stCell() ) + 0.5 ) / stateRes.y;
    int   n = 3 + int( 3.0 * clamp( patchesP, 0.0, 0.999 ) );
    float asp = 1.0 + 1.5 * clamp( aspectP, 0.0, 1.0 );
    float ideal = 0.0;
    for ( int i = 0; i < 6; ++i )
    {
        if ( i >= n )
            break;
        vec4 pa = patchAt( i );
        vec2 d = x - pa.xy;
        d -= vec2( 1.7777778, 1.0 ) * floor( d / vec2( 1.7777778, 1.0 ) + 0.5 );
        vec2 q = rot2( -pa.z ) * d * vec2( 1.0, asp );
        ideal = max( ideal, smoothstep( 0.095, 0.085, length( q ) ) * ( float( i ) + 1.0 ) / 6.0 );
    }
    if ( stateFrame < 0.5 )
        return vec4( 0.0, 0.0, ideal, 1.0 );
    vec2 v = patchFlow( x );
    // an onset spins up the flow near a patch: a short kick on the whole field's swirl
    float kick = clamp( audioOnset, 0.0, 1.0 ) > 0.6 ? 1.6 : 1.0;
    vec4  c = stCarry( v * 0.004 * stateRes.y * kick, 0.0008 );
    c.b = mix( c.b, ideal, 0.002 + 0.01 * clamp( gatherP, 0.0, 1.0 ) );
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
    vec3  back = imgLod( uv * 0.85 + 0.08, lod ) * 0.35;
    float m = s.b;
    float id = floor( m * 6.0 + 0.5 );
    vec3  inner = imgLod( uv * 1.3 + vec2( 0.17, 0.31 ) * id, lod );
    vec3  tone = imgPalette( id / 6.0 + 0.03 * audioPhase );
    float w = smoothstep( 0.05, 0.12, m );
    vec3  col = mix( back, mix( inner, inner * tone * 1.6, 0.3 ) * 1.1, w );
    float rim = smoothstep( 0.02, 0.08, m ) * ( 1.0 - smoothstep( 0.1, 0.16, m ) );
    col += mix( tone, vec3( 1.0 ), 0.5 ) * rim * ( 0.2 + 0.6 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
