#version 330 core
/*****************************************************************************\
 *                              IsohedralTileMorph.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ISOHEDRAL TILE MORPH: Escher-like tiles that flow between isohedral types -- a square tiling whose horizontal
 *  edges follow one curve and whose vertical edges follow another (the translation type TTTT), then one whose edges
 *  are turned copies of each other (the rotation type: four tiles meet at a turning point), then one on a brick
 *  lattice.
 *
 *  The curves move continuously, the interlocking creatures change their shapes, and on a new section the tiling
 *  passes to the next type.  Every tile holds the same motif from the photo, so the tiling reads as one creature
 *  repeated, brighter or darker tile by tile.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSectionId  -> each section passes to the next isohedral type (crossfaded over four seconds)
 *    audioPhase      -> the edge curves move (integrated)
 *    audioSwell      -> how far the edges bulge
 *    audioKick       -> the outlines flash (light)
 *
 *  Knobs: sizeP (tile size), bendP (the base bulge), outlineP (how strong the outlines are), hueP.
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
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionAge;  ///< Seconds since the current song section began.
uniform float audioSectionPrev; ///< Slot of the previous song section.

uniform float sizeP;    ///< Size knob, 0..1.
uniform float bendP;    ///< Bend knob: the base bulge, 0..1.
uniform float outlineP; ///< Outline knob: how strong the outlines are, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  An edge curve: a smooth periodic bulge (period one tile).
 *
 * @param s  The position along the edge. (in)
 * @param k  Which curve. (in)
 *
 * @return
 *   The bulge, about -1..1.
 **/
float edgeCurve( float s, float k )
{
    float t = 0.08 * audioPhase + 0.12 * sceneTime;
    return sin( 6.2831853 * s + t + k ) * 0.6 + sin( 12.566371 * s - 0.7 * t + 2.0 * k ) * 0.3
           + sin( 18.849556 * s + 0.4 * t + 3.0 * k ) * 0.15;
}
/**  The tile a point lies in, for one isohedral type.
 *
 * @param x     The point in tile units. (in)
 * @param type  0 translation (TTTT), 1 rotation about the corners, 2 brick lattice. (in)
 * @param amp   The bulge. (in)
 *
 * @return
 *   The tile's index (xy) and the distance to its outline (z).
 **/
vec3 tileOf( vec2 x, int type, float amp )
{
    float sh = type == 2 ? 0.5 * floor( x.y ) : 0.0;
    x.x += sh; // brick: every row shifted half a tile
    float fy = amp * edgeCurve( x.x, 1.0 );
    float fx = amp * edgeCurve( x.y, 2.0 );
    if ( type == 1 )
    {
        // rotation type: the curve along an edge is the turned copy of its neighbour's, so four tiles meet
        // at turning points; alternate the curves' signs by cell parity
        float cy = floor( x.y - fy ), cx = floor( x.x - fx );
        float sgn = mod( cx + cy, 2.0 ) < 0.5 ? 1.0 : -1.0;
        fy *= sgn;
        fx *= -sgn;
    }
    float j = floor( x.y - fy ), i = floor( x.x - fx );
    float dy = min( fract( x.y - fy ), 1.0 - fract( x.y - fy ) );
    float dx = min( fract( x.x - fx ), 1.0 - fract( x.x - fx ) );
    return vec3( i - sh, j, min( dx, dy ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float sz = 0.16 + 0.14 * clamp( sizeP, 0.0, 1.0 );
    vec2  x = p / sz;
    float amp = ( 0.08 + 0.12 * clamp( bendP, 0.0, 1.0 ) ) * ( 0.7 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    float k = max( audioSectionId, 0.0 );
    // The section before is audioSectionPrev: the ids are slots of the analyser's store, not a count, so "the id
    // minus one" was another look than the one on screen and the picture jumped at the change (03.12.2026).
    int   t_now = int( mod( k, 3.0 ) ), t_before = int( mod( max( audioSectionPrev, 0.0 ), 3.0 ) );
    float m = smoothstep( 0.0, 4.0, audioSectionAge );
    vec3  a = tileOf( x, t_now, amp ), b = tileOf( x, t_before, amp );
    float ha = hash21( a.xy + 0.3 ), hb = hash21( b.xy + 0.3 );
    // every tile shows the same motif, taken relative to its own (bent) cell, turned by parity in the rotation type
    vec2 la = x - a.xy - 0.5, lb = x - b.xy - 0.5;
    if ( t_now == 1 && mod( a.x + a.y, 2.0 ) > 0.5 )
        la = -la.yx;
    if ( t_before == 1 && mod( b.x + b.y, 2.0 ) > 0.5 )
        lb = -lb.yx;
    vec3  ca = imgLod( la * 0.45 + 0.5, 0.4 );
    vec3  cb = imgLod( lb * 0.45 + 0.5, 0.4 );
    vec3  col = mix( cb * ( 0.8 + 0.6 * hb ), ca * ( 0.8 + 0.6 * ha ), m );
    float line = mix( 1.0 - smoothstep( 0.0, 0.035, b.z ), 1.0 - smoothstep( 0.0, 0.035, a.z ), m );
    vec3  tone = imgPalette( mix( hb, ha, m ) + 0.03 * audioPhase );
    col = mix( col, mix( tone, vec3( 1.0 ), 0.4 ) * ( 0.3 + 0.7 * clamp( audioKick, 0.0, 1.0 ) ),
               line * ( 0.3 + 0.6 * clamp( outlineP, 0.0, 1.0 ) ) );
    finish( col );
}
