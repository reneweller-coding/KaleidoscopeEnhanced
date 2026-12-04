#version 330 core
/*****************************************************************************\
 *                              PolyominoFlow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  POLYOMINO FLOW: the photo as a sliding puzzle without a gap -- on every beat three rows (or three columns) of
 *  tiles slide along by one or two, gliding over the beat and wrapping round at the edge.
 *
 *  A round of moves scrambles the picture, then the same moves are undone in reverse order and the photo stands
 *  whole again, and the next round begins.  Every tile keeps a faint shade of its home square, so the scramble
 *  reads as a patchwork; the tiles' seams show as thin grooves.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBeatPhase  -> every beat three rows or columns slide (the slide glides over the beat); the beats are
 *    counted on
 *                       the state pass
 *    audioSwell      -> the grooves deepen
 *    audioKick       -> the sliding rows flash (light)
 *
 *  Knobs: tilesP (tiles across), lengthP (moves per round: 12 to 32), grooveP (groove width), hueP.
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
uniform float audioBeatPhase; ///< Position within the current beat, 0..1.

uniform float tilesP;  ///< Tiles knob: tiles across, 0..1.
uniform float lengthP; ///< Length knob: moves per round: 12 to 32, 0..1.
uniform float grooveP; ///< Groove knob: groove width, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 4 1 120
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


/**  The beat counter (the state pass): counts the wraps of the beat phase.
 *
 * @return
 *   The beats counted (r), the last beat phase seen (g), 0, 1.
 **/
vec4 stateStep()
{
    if ( stateFrame < 0.5 )
        return vec4( 0.0, audioBeatPhase, 0.0, 1.0 );
    vec4  c = texelFetch( texState, ivec2( 0, 0 ), 0 );
    float beats = c.r + ( audioBeatPhase < c.g - 0.5 ? 1.0 : 0.0 );
    return vec4( beats, audioBeatPhase, 0.0, 1.0 );
}
/**  One line of one step of a round: which axis, which line, how far and which way.
 *
 * @param rnd  The round. (in)
 * @param j    The step within the round (one per beat). (in)
 * @param k    Which of the step's three lines. (in)
 * @param nx   Tiles across. (in)
 * @param ny   Tiles down. (in)
 *
 * @return
 *   The axis (x: 0 a row, 1 a column), the line's index (y) and the signed shift in tiles (z).
 **/
vec3 moveOf( float rnd, float j, float k, float nx, float ny )
{
    float axis = hash11( rnd * 13.1 + j * 1.7 ) < 0.5 ? 0.0 : 1.0;
    float n = axis < 0.5 ? ny : nx;
    float base = floor( hash11( rnd * 7.3 + j * 3.9 ) * n );
    float idx = mod( base + k * floor( n / 3.0 ), n ); // three distinct lines: the step's moves commute
    float amt = ( hash11( rnd * 2.9 + j * 5.3 + k * 0.71 ) < 0.5 ? -1.0 : 1.0 )
                * ( hash11( rnd * 4.1 + j * 2.3 + k * 1.3 ) < 0.6 ? 1.0 : 2.0 );
    return vec3( axis, idx, amt );
}

/**  Undoes one step (its three line shifts, scaled) on a tile coordinate.
 *
 * @param g    The tile coordinate. (in)
 * @param rnd  The round. (in)
 * @param j    The step. (in)
 * @param amt  How much of the step to undo (0..1). (in)
 * @param nx   Tiles across. (in)
 * @param ny   Tiles down. (in)
 * @param hit  Set to 1 when the coordinate lies on one of the step's lines. (inout) (in,out)
 *
 * @return
 *   The coordinate before the step.
 **/
vec2 undoStep( vec2 g, float rnd, float j, float amt, float nx, float ny, inout float hit )
{
    for ( int k = 0; k < 3; ++k )
    {
        vec3 mv = moveOf( rnd, j, float( k ), nx, ny );
        if ( mv.x < 0.5 )
        {
            if ( floor( g.y ) == mv.y )
            {
                g.x = mod( g.x - mv.z * amt, nx );
                hit = 1.0;
            }
        }
        else
        {
            if ( floor( g.x ) == mv.y )
            {
                g.y = mod( g.y - mv.z * amt, ny );
                hit = 1.0;
            }
        }
    }
    return g;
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
    float nx = floor( 8.0 + 10.0 * clamp( tilesP, 0.0, 1.0 ) ), ny = floor( nx * 0.5625 + 0.5 );
    float L = floor( 12.0 + 20.0 * clamp( lengthP, 0.0, 1.0 ) );
    // The count and the phase it was taken with, both from the state: while the host holds the picture at a stop
    // of the music the state steps a twentieth as often, and with the live phase the picture stood a beat
    // back from the phase's wrap to the next step (03.12.2026).
    vec4  bs = texelFetch( texState, ivec2( 0, 0 ), 0 );
    float beats = bs.r;
    float frac = smoothstep( 0.0, 1.0, clamp( bs.g * 1.4, 0.0, 1.0 ) ); // the slide glides over the beat
    float rnd = floor( beats / ( 2.0 * L ) );
    float c = mod( beats, 2.0 * L );
    // how many of this round's steps stand done, and the step gliding now (forward, or being undone)
    float done = c < L ? c : 2.0 * L - c;
    bool  undoing = c >= L;
    vec2  g = ( p / vec2( 1.7777778, 1.0 ) + 0.5 ) * vec2( nx, ny ); // tile coordinates
    // the gliding step first (partly), then the done steps undone from the last to the first
    float moving = 0.0, dummy = 0.0;
    float jg = undoing ? done - 1.0 : done;
    if ( jg >= 0.0 && jg < L )
        g = undoStep( g, rnd, jg, undoing ? 1.0 - frac : frac, nx, ny, moving );
    float stop = undoing ? done - 1.0 : done;
    for ( int k = 31; k >= 0; --k )
    {
        float j = float( k );
        if ( j >= stop )
            continue;
        g = undoStep( g, rnd, j, 1.0, nx, ny, dummy );
    }
    vec2 uv = g / vec2( nx, ny );
    vec3 photo = imgLod( uv, 0.3 );
    vec2 home = floor( g );
    photo *= 0.85 + 0.3 * hash21( home + 0.5 ); // a faint shade of the home square
    vec2  f = fract( g );
    float gw = ( 0.02 + 0.05 * clamp( grooveP, 0.0, 1.0 ) ) * ( 0.7 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    float groove = 1.0 - smoothstep( 0.0, gw, min( min( f.x, 1.0 - f.x ), min( f.y, 1.0 - f.y ) ) );
    vec3  tone = imgPalette( 0.3 + 0.03 * audioPhase );
    vec3  col = photo * ( 1.0 - 0.6 * groove ) + mix( tone, vec3( 1.0 ), 0.5 ) * groove * 0.15;
    col += mix( tone, vec3( 1.0 ), 0.5 ) * moving * 0.12 * clamp( audioKick, 0.0, 1.0 ) * ( 1.0 - frac );
    finish( col );
}
