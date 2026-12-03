#version 330 core
/*****************************************************************************\
 *                              HexToTriMorph.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HEX TO TRI MORPH: three families of parallel lines, sixty degrees apart, sliding against each other -- when they
 *  meet in common points they cut the plane into triangles; when each family is shifted by half a spacing they cut
 *  it into the kagome pattern of hexagons and triangles; drop the triangles' outlines and hexagons remain.
 *
 *  The families slide continuously between these, so the tiling morphs from triangles through kagome to hexagons
 *  and back.  The cells hold the photo, the triangles and hexagons in two cuts.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSectionId  -> each section moves to the next stage (triangles, kagome, hexagons; gliding over four
 *    seconds)
 *    audioPhase      -> the pattern turns (integrated)
 *    audioKick       -> the lines flash (light)
 *
 *  Knobs: sizeP (cell size), lineP (line width), photoP (photo share), hueP.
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
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionAge;  ///< Seconds since the current song section began.
uniform float audioSectionPrev; ///< Slot of the previous song section.

uniform float sizeP;  ///< Size knob, 0..1.
uniform float lineP;  ///< Line knob: line width, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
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
    vec2  p = rot2( 0.02 * audioPhase + 0.004 * sceneTime ) * screenP();
    float sz = 0.08 + 0.1 * clamp( sizeP, 0.0, 1.0 );
    vec2  x = p / sz;
    // the stage: 0 triangles, 1 kagome, 2 hexagons, gliding
    float k = max( audioSectionId, 0.0 );
    // The section before is audioSectionPrev: the ids are slots of the analyser's store, not a count, so "the id
    // minus one" was another look than the one on screen and the picture jumped at the change (03.12.2026).
    float now = mod( k, 3.0 ), before = mod( max( audioSectionPrev, 0.0 ), 3.0 );
    float m = smoothstep( 0.0, 4.0, audioSectionAge );
    float stage = mix( before, now, m );
    float shift = 0.5 * clamp( stage, 0.0, 1.0 ); // the families' offset: 0 triangles, 1/2 kagome
    float hide_tri = clamp( stage - 1.0, 0.0, 1.0 ) * ( stage < 2.5 ? 1.0 : 3.0 - stage );
    float sum_k = 0.0, dmin = 1e9;
    for ( int i = 0; i < 3; ++i )
    {
        float a = 2.0943951 * float( i );
        float s = dot( x, vec2( cos( a ), sin( a ) ) ) + shift;
        sum_k += floor( s );
        dmin = min( dmin, min( fract( s ), 1.0 - fract( s ) ) );
    }
    // in the kagome stage the small triangles are the cells whose indices sum to an odd count
    float is_tri = mod( sum_k, 2.0 ) > 0.5 ? 1.0 : 0.0;
    vec2  uv = p * 0.7 + 0.5;
    vec3  hex_col = imgLod( uv, 0.5 ), tri_col = imgLod( uv * 1.3 + vec2( 0.3, 0.2 ), 0.5 );
    vec3  tone = imgPalette( 0.2 + 0.4 * is_tri + 0.03 * audioPhase );
    vec3  col = mix( hex_col, mix( tri_col, tri_col * tone * 1.5, 0.3 ), is_tri * ( 1.0 - hide_tri ) );
    col = mix( col, col * tone * 1.6, 0.2 * ( 1.0 - clamp( photoP, 0.0, 1.0 ) ) );
    float lw = 0.03 + 0.05 * clamp( lineP, 0.0, 1.0 );
    float line = ( 1.0 - smoothstep( lw * 0.5, lw, dmin ) ) * ( 1.0 - hide_tri * is_tri );
    col = mix( col, mix( tone, vec3( 1.0 ), 0.5 ) * ( 0.5 + 0.7 * clamp( audioKick, 0.0, 1.0 ) ), line * 0.8 );
    finish( col );
}
