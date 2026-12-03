#version 330 core
/*****************************************************************************\
 *                              SierpinskiCarpetBreathe.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SIERPINSKI CARPET BREATHE: the Sierpinski carpet -- a square cut into nine, the middle one removed, again and
 *  again in the eight that remain -- but every hole holds a carpet of its own, with holes of its own, and so on
 *  down, the nested carpets light and dark by turns.
 *
 *  The view sinks steadily into the middle hole, whose carpet grows until it fills the frame and its own middle
 *  hole opens ahead, so the flight never stops and never jumps.  The smaller holes breathe, each a little out of
 *  step with the others; every carpet is the photo, turned its own way.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> how many levels of holes are cut (fractional: the finest level opens)
 *    audioPhrasePos  -> the holes' breathing over a phrase (continuous)
 *    audioPhase      -> the flight into the carpet (integrated)
 *    audioKick       -> the hole rims flash (light)
 *
 *  Knobs: depthP (the base depth), breathP (how far the holes breathe), photoP (photo share), hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.

uniform float depthP;  ///< Depth knob, 0..1.
uniform float breathP; ///< Breath knob: how far the holes breathe, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float prog = audioPhrasePos;
    // the flight: each carpet's middle hole (fixed, not breathing) holds the next carpet, brc / 3 of its size; the
    // view grows by 3 / brc per generation, wrapped -- the same picture one generation on
    float brc = 0.8;
    float z = 0.05 * sceneTime + 0.007 * audioPhase;
    float fz = fract( z );
    float side = 2.2 * pow( 3.0 / brc, fz ) * 3.0 / brc; // the carpet one generation up, on screen
    float levels = 3.0 + 2.0 * clamp( depthP, 0.0, 1.0 ) + 1.0 * clamp( audioSwell, 0.0, 1.0 );
    vec2  l = p / side + 0.5;
    float log_s = log( side ) / log( 3.0 ); // the current square's side on screen, a power of three
    float gen = floor( z ) - 1.0, seed = 0.0, depth = 0.0;
    vec2  path = vec2( 0.0 ), hole_uv = l;
    float rim_d = 1e9, inset = 1.0;
    for ( int i = 0; i < 14; ++i )
    {
        float log_cell = log_s - 1.0;
        float fade = clamp( log_cell + levels - 0.63, 0.0, 1.0 ); // by the hole's size on screen: the finest opens
        if ( fade <= 0.0 )
            break;
        vec2 cell = floor( l * 3.0 ), fr = fract( l * 3.0 );
        path = path * 3.0 + cell;
        if ( cell.x == 1.0 && cell.y == 1.0 )
        {
            bool  main_hole = depth < 0.5; // a carpet's own middle hole: the flight's path
            float br = main_hole ? brc
                                 : min( 0.8
                                            + ( 0.06 + 0.14 * clamp( breathP, 0.0, 1.0 ) )
                                                  * sin( 6.2831853 * ( prog + hash21( path + seed ) ) ),
                                        0.98 );
            vec2  d = abs( fr - 0.5 );
            float m = max( d.x, d.y ), hs = 0.5 * br * fade;
            float cell_on = pow( 3.0, log_cell ); // the middle cell's side on screen
            rim_d = min( rim_d, abs( m - hs ) * cell_on );
            if ( m >= hs )
                break; // the solid ring round the hole
            // into the hole: a carpet of its own, filling it (the middle holes keep the seed: the wrap is unseen)
            gen += 1.0;
            if ( !main_hole )
                seed = floor( hash21( path + seed + 0.5 ) * 997.0 );
            l = ( fr - 0.5 ) / ( 2.0 * hs ) + 0.5;
            log_s = log_cell + log( 2.0 * hs ) / log( 3.0 );
            path = vec2( 0.0 );
            depth = 0.0;
            hole_uv = l;
            inset = ( hs - m ) * cell_on;
            continue;
        }
        l = fr;
        log_s = log_cell;
        depth += 1.0;
    }
    float odd = mod( gen, 2.0 ) > 0.5 ? 1.0 : 0.0;
    vec3  tone = imgPalette( 0.3 + 0.35 * odd + 0.03 * audioPhase );
    float hh = hash11( seed * 0.013 + 0.37 );
    vec2  uv = rot2( 6.2831853 * hh ) * ( hole_uv - 0.5 ) * 0.7 + 0.5;
    vec3  inner = imgLod( uv, 0.4 );
    vec3  col = mix( inner * tone * 1.6, inner, 0.4 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * ( odd > 0.5 ? 1.15 : 0.5 );
    col *= 0.55 + 0.45 * smoothstep( 0.0, 0.04, inset ); // a soft shadow under the hole's rim
    float rim = 1.0 - smoothstep( 0.0, 0.006, rim_d );
    col += mix( tone, vec3( 1.0 ), 0.6 ) * rim * 0.35 * ( 0.4 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
