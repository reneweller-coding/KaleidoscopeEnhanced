#version 330 core
/*****************************************************************************\
 *                              BeatBarPhraseGrid.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BEAT BAR PHRASE GRID: the picture is a sequencer: four columns (the beats of a bar) and eight rows (the bars of
 *  a phrase), every cell the photo under a mapping of its own, and a playhead walks through the 32 cells, lighting
 *  one after the other with a glow that fades behind it; the walk closes round at the end of the phrase without a
 *  jump.
 *
 *  A new section changes the family of mappings (quarter turns, growing windows, panned windows) and the two cross
 *  over in six seconds.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos  -> the playhead's place in the 32 cells (the beats of the phrase, counted)
 *    audioBarPhase   -> the column of the beat in the bar glows softly
 *    audioSectionId/Prev/Age -> the family of mappings changes, the old one crossing over
 *
 *  Knobs: gapP (the width of the joints), glowP (the playhead's glow), hueP.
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
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.
uniform float audioPhrasePos;   ///< Position within the current 8-bar phrase, 0..1.

uniform float gapP;  ///< Gap knob: the width of the joints, 0..1.
uniform float glowP; ///< Glow / afterglow knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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


/**  The position inside the bar (four beats), 0..1, continuous (it stands where the tempo is not known).
 *
 * @return
 *   The phase; it wraps once a bar.
 **/
float rhyBar()
{
    return audioBarPhase;
}
/**  The position inside the phrase (eight bars), 0..1, continuous (16 s a phrase where the tempo is not known).
 *
 * @return
 *   The phase; it wraps once a phrase.
 **/
float rhyPhrase()
{
    return audioPhrasePos;
}
/**  A smooth bump on a cycle: 1 at a position, 0 farther away than a width, the cycle closing round (no jump at its
 * end).
 *
 * @param x   The position on the cycle. (in)
 * @param at  The bump's centre. (in)
 * @param n   The cycle's length. (in)
 * @param w   The bump's half width. (in)
 *
 * @return
 *   The bump, 0..1.
 **/
float rhyBump( float x, float at, float n, float w )
{
    float d = abs( mod( x - at + 0.5 * n, n ) - 0.5 * n );
    return smoothstep( w, 0.0, d );
}
/**  How far a section change has been taken over: 0 right after it, 1 six seconds later.
 *
 * @return
 *   The blend, 0..1.
 **/
float rhySecBlend()
{
    return smoothstep( 0.0, 6.0, audioSectionAge );
}
/**  The previous section's number, folded into a count of choices.
 *
 * @param n  How many choices. (in)
 *
 * @return
 *   0 .. n-1.
 **/
float rhySecPrev( float n )
{
    return mod( max( audioSectionPrev, 0.0 ), n );
}
/**  The current section's number, folded into a count of choices.
 *
 * @param n  How many choices. (in)
 *
 * @return
 *   0 .. n-1.
 **/
float rhySecCur( float n )
{
    return mod( max( audioSectionId, 0.0 ), n );
}

/**  The photo in a cell under the mapping of one family.
 *
 * @param f     The place in the cell, 0..1. (in)
 * @param cell  The cell's column and row. (in)
 * @param fam   The family, 0 (quarter turns), 1 (growing windows) or 2 (panned windows). (in)
 *
 * @return
 *   The colour.
 **/
vec3 gridCell( vec2 f, vec2 cell, float fam )
{
    float idx = cell.y * 4.0 + cell.x;
    float h = hash21( cell + 3.7 );
    vec2  q = ( f - 0.5 ) * vec2( 0.444, 0.125 );
    vec2  c = vec2( 0.5 );
    float a = 0.0, z = 2.0;
    if ( fam < 0.5 )
    {
        a = 1.5707963 * floor( 4.0 * h );
        z = 1.4 + 1.6 * fract( h * 7.3 );
    }
    else if ( fam < 1.5 )
    {
        z = 1.0 + 3.0 * idx / 31.0;
    }
    else
    {
        c = 0.2 + 0.6 * hash22( cell * 1.7 + 5.0 );
        z = 2.5;
        a = 0.25 * ( h - 0.5 );
    }
    return imgLod( c + rot2( a ) * q * z, clamp( log2( z * 0.9 ), 0.0, 3.0 ) + 0.3 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    vec2  g = vec2( ( p.x / asp + 0.5 ) * 4.0, ( 0.5 - p.y ) * 8.0 );
    vec2  cell = floor( g );
    vec2  f = fract( g );
    float idx = cell.y * 4.0 + cell.x;
    float dl = mod( rhyPhrase() * 32.0 - idx - 0.5 + 16.0, 32.0 ) - 16.0;
    float glow = exp( -max( dl, 0.0 ) * 0.45 + min( dl, 0.0 ) * 2.5 );
    float col_glow = rhyBump( cell.x + 0.5, rhyBar() * 4.0, 4.0, 0.9 );
    vec3  a = gridCell( f, cell, rhySecPrev( 3.0 ) );
    vec3  b = gridCell( f, cell, rhySecCur( 3.0 ) );
    vec3  col = mix( a, b, rhySecBlend() );
    float gap = 0.02 + 0.05 * clamp( gapP, 0.0, 1.0 );
    float joint = smoothstep( 0.0, gap, min( f.x, 1.0 - f.x ) ) * smoothstep( 0.0, gap * 3.5, min( f.y, 1.0 - f.y ) );
    float lit = 0.62 + ( 0.4 + 0.8 * clamp( glowP, 0.0, 1.0 ) ) * glow + 0.18 * col_glow
                + 0.2 * clamp( audioSwell, 0.0, 1.0 );
    finish( col * lit * joint * 1.1 );
}
