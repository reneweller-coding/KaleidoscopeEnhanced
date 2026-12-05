#version 330 core
/*****************************************************************************\
 *                              ArnoldCatRecurrence.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ARNOLD CAT RECURRENCE: the photo, cut into N x N tiles on a torus, under Arnold's cat map (x, y) -> (2x + y, x +
 *  y) -- chaos in its purest form: within a few steps the picture is noise.
 *
 *  But on a finite grid the map is a permutation, so it must come back: after its recurrence period (12 steps for
 *  144 tiles, 22 for 89, 14 for 377) every tile is home again and the photo stands complete (Poincare recurrence).
 *  Between the steps the tiles slide in the map's two shears, continuously.  The period is one musical phrase: on
 *  the phrase's one the photo is whole.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos  -> the progress through the period: scrambled mid-phrase, whole on the one (continuous)
 *    audioSwell      -> how much of the tile grout shows
 *    audioKick       -> the grout flashes (light)
 *
 *  Knobs: gridP (the grid: 89, 144 or 377 tiles a side), tilesP (how many tori across the screen), hueP.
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

uniform float gridP;  ///< Grid knob, 0..1.
uniform float tilesP; ///< Tiles knob: how many tori across the screen, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  A coordinate wrapped into 0..n.
 *
 * @param v  The coordinate. (in)
 * @param n  The period. (in)
 *
 * @return
 *   v modulo n, never negative.
 **/
float wrapN( float v, float n )
{
    return v - n * floor( v / n );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    int   g = int( floor( clamp( gridP, 0.0, 0.999 ) * 3.0 ) );
    float n = g == 0 ? 89.0 : ( g == 1 ? 144.0 : 377.0 );
    float period = g == 0 ? 22.0 : ( g == 1 ? 12.0 : 14.0 );
    // the progress through the period: the phrase position, or a 16-second clock when the music gives none
    float prog = audioPhrasePos;
    float t = prog * period;
    float steps = floor( t ), f = fract( t );
    // the screen shows the torus (one unit high) a few times across
    float tor = 1.0 + floor( clamp( tilesP, 0.0, 0.999 ) * 2.0 );
    vec2  q = ( p * tor + vec2( 0.5 ) ) * n; // in tiles
    // undo the partial step: the step is a shear y += x, then a shear x += y (the cat map is their product);
    // whole rows and columns of tiles slide, so at the step's end every tile sits exactly where the map puts it
    float s1 = clamp( 2.0 * f, 0.0, 1.0 ), s2 = clamp( 2.0 * f - 1.0, 0.0, 1.0 );
    q.x = wrapN( q.x - s2 * floor( q.y ), n );
    q.y = wrapN( q.y - s1 * floor( q.x ), n );
    vec2 cell = floor( q ), sub = q - cell;
    // undo the full steps exactly on the integer grid: the inverse map (x, y) -> (x - y, 2y - x)
    for ( int i = 0; i < 22; ++i )
    {
        if ( float( i ) >= steps )
            break;
        cell = vec2( wrapN( cell.x - cell.y, n ), wrapN( 2.0 * cell.y - cell.x, n ) );
    }
    vec2 uv = ( cell + sub ) / n;
    vec3 photo = imgLod( uv, 0.0 );
    // the grout between the tiles: none when the photo is whole, more while it is scrambled
    float scr = sin( 3.14159265 * prog );
    vec2  e = min( sub, 1.0 - sub );
    float grout = 1.0 - smoothstep( 0.0, 0.08 + 0.1 * clamp( audioSwell, 0.0, 1.0 ), min( e.x, e.y ) );
    vec3  tone = imgPalette( 0.4 + 0.03 * audioPhase );
    // (the kick on the grout at 40 % since 05.12.2026, 0.5 + 1.0 kick until then)
    vec3 col = mix( photo, photo * 0.45 + tone * 0.2 * ( 0.5 + 0.2 * clamp( audioKick, 0.0, 1.0 ) ),
                    grout * scr * 0.8 );
    finish( col );
}
