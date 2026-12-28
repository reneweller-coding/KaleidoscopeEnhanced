#version 330 core
/*****************************************************************************\
 *                              SlippedRings.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SLIPPED RINGS: a disc of rings, cut in two through its middle; the halves glide along the cut.
 *
 *  When they have slipped by exactly one row, every ring meets the next one across the cut, and all the closed
 *  rings are one pair of spirals; one row further there are more arms, and back again.  The rows are belts of tiles
 *  that never stop running.  The trick is the tiles' length: a quarter of a turn of the innermost ring, pi / 2
 *  times the row's breadth.  Then every half ring holds a whole, odd number of them, they arrive at the cut all at
 *  the same moment, and in every slip by whole rows the belts run on across it without a fault: what circled a
 *  moment ago now winds its way out of the middle.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance   -> the belts and the slip (integrated)
 *    audioSwell     -> how sharply the tiles point forward
 *    audioBassSlow  -> how far each row bulges
 *
 *  Knobs: rowsP (how broad the rows are), arrowP (straight, slanted or pointed tiles), pairP (how far the two
 *  colours lie
 *  apart), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float rowsP;  ///< Rows knob: how broad the rows are, 0..1.
uniform float arrowP; ///< Arrow knob: straight, slanted or pointed tiles, 0..1.
uniform float pairP;  ///< Pair knob: how far the two colours lie apart, 0..1.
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
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
}
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 k = clamp( abs( mod( c.x * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
    return c.z * mix( vec3( 1.0 ), k, c.y );
}
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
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


// ---- the scene's colour family ----
float gFamSat = 1.0; ///< How far to trust famHue() (1, less where the two photos' hues are opposite): famCol()'s
                     ///< saturation follows it (04.12.2026).

/**  Which way a photo's mean colour lies from grey: its direction is the hue, its length the saturation.
 *
 * @param m  The mean colour. (in)
 *
 * @return
 *   The way, at most 1 long.
 *
 * Smooth in the colour everywhere, grey and black included, where a hue is noise.
 **/
vec2 famWay( vec3 m )
{
    return vec2( m.r - 0.5 * ( m.g + m.b ), 0.8660254 * ( m.g - m.b ) ) / max( max( m.r, max( m.g, m.b ) ), 0.1 );
}

/**  The hue the scene is built on, steady beside a running picture: the hue knob's, drawn toward the hue of the
 * picture's mean by at most a tenth of the circle.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * The pull grows with the part of the mean's colour that stands square to the knob's hue, so it is nothing at grey,
 * nothing where the two are opposite, and never changes sides in one frame.
 **/
float famHue()
{
    vec2  w = mix( famWay( textureLod( tex1, vec2( 0.5 ), 12.0 ).rgb ),
                   famWay( textureLod( tex0, vec2( 0.5 ), 12.0 ).rgb ), interpolation );
    float away = w.y * cos( hueP ) - w.x * sin( hueP );
    return fract( ( hueP + 0.9 * away / ( 0.45 + abs( away ) ) ) / 6.2831853 + 2.0 );
}

/**  A colour of the family: t walks the neighbouring hues (a tenth of the circle around the base), at a fixed
 * saturation and full value.
 *
 * @param h  The family's hue (famHue()). (in)
 * @param t  Where in the family, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famCol( float h, float t )
{
    return hsv2rgb( vec3( fract( h + 0.1 * ( t - 0.5 ) ), 0.7 * gFamSat, 1.0 ) );
}

/**  A family colour lifted toward warm white light: the highlights and cores of glowing things.
 *
 * @param h  The family's hue. (in)
 * @param t  Where in the family, 0..1. (in)
 * @param w  How far toward warm white, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famLight( float h, float t, float w )
{
    return mix( famCol( h, t ), vec3( 1.0, 0.93, 0.82 ), clamp( w, 0.0, 1.0 ) );
}

uniform vec3 startSeed; ///< Three random numbers of this appearance.
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float w = 0.105 + 0.06 * clamp( rowsP, 0.0, 1.0 ); // a row's breadth
    float clock = 0.085 * sceneTime + 0.13 * audioAdvance;
    float x = 0.5 + 2.5 * sin( clock + 6.2831853 * startSeed.x ); // the slip in rows: two one way .. three the other
    float slip = x - 0.8 * sin( 6.2831853 * x ) / 6.2831853;      // it lingers a little where the rings close
    float lean = 0.5 + 0.03 * sceneTime + 0.02 * audioPhase;
    vec2  p = screenP() - 0.12 * vec2( cos( 0.031 * sceneTime + 2.0 ), 0.6 * sin( 0.027 * sceneTime ) );
    vec2  q = rot2( -lean ) * p; // the cut is the axis x = 0
    float side = q.x < 0.0 ? -1.0 : 1.0;
    vec2  c = q + vec2( 0.0, 0.5 * side * slip * w ); // from this half's own middle
    float r = length( c ) / w, row = floor( r ), fy = r - row;
    // the way round, counted from the cut: half a turn is 2 row + 1 tiles
    float half1 = 2.0 * row + 1.0;
    float turn = atan( abs( c.x ), -side * c.y ) / 3.14159265;
    float run = 0.2 * sceneTime + 0.62 * audioAdvance;
    float kind = clamp( arrowP, 0.0, 1.0 ) * 3.0;
    float sharp = 0.35 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float y = fy - 0.5;
    float bent = kind < 1.0 ? sharp * 1.3 * ( 0.25 - y * y ) * 2.0 : kind < 2.0 ? sharp * ( 0.5 - abs( y ) ) * 1.5
                                                                                : sharp * 1.2 * y;
    float bent_slope = kind < 1.0 ? -sharp * 5.2 * y : kind < 2.0 ? -1.5 * sharp * sign( y )
                                                                  : 1.2 * sharp;
    float u = turn * half1 + ( side > 0.0 ? 1.0 : 0.0 ) - run - bent;
    float tile = floor( u ), fx = u - tile;
    float odd = tile - 2.0 * floor( 0.5 * tile );
    float len = 3.14159265 * max( r, 0.12 ) / half1; // a tile's length here, in rows
    // how far the tile's edges are, in rows
    float dx = min( fx, 1.0 - fx ) * len / sqrt( 1.0 + bent_slope * bent_slope * len * len );
    float dy = min( fy, 1.0 - fy );
    float open = sin( 3.14159265 * slip ); // the halves do not meet: the cut shows
    float cut = abs( q.x ) / w;
    float px = 1.0 / ( resolution.y * w );
    // every tile is a loupe over the world at its place: so its picture runs on across the cut
    vec2  dir = max( length( c ), 1e-4 ) > 0.0 ? c / max( length( c ), 1e-4 ) : vec2( 1.0, 0.0 );
    float back = ( fx - 0.5 ) * len * w;
    vec2  mid = q - dir * y * w + vec2( dir.y, -dir.x ) * back * 1.0;
    vec2  loc = vec2( back, y * w );
    float fh = famHue();
    float swell = 1.0 - ( 0.25 + 0.35 * clamp( audioBassSlow, 0.0, 1.0 ) ) * ( 1.0 - 4.0 * y * y );
    vec2  uv = 0.45 * mid + ( odd < 0.5 ? vec2( 0.1, 0.3 ) : vec2( 0.62, 0.77 ) )
               + rot2( odd * 1.5707963 ) * loc * 1.15 * swell;
    vec3  photo = richOf( uv, clamp( log2( 1024.0 * 1.2 / resolution.y ) + 0.4, 0.4, 5.0 ) );
    float l = luma( photo );
    float apart = 0.25 + 0.25 * clamp( pairP, 0.0, 1.0 );
    vec3  tint = odd < 0.5 ? famLight( fh, 0.5, 0.55 ) : famCol( fract( fh + apart ), 0.5 ) * 0.34;
    vec3  col = mix( photo * ( odd < 0.5 ? 1.15 : 0.45 ), tint * ( 0.3 + 1.2 * l ), 0.55 );
    // each row is a rounded belt; the tiles have broken edges
    vec2  lamp = rot2( -lean ) * vec2( -0.6, 0.8 );
    float bulge = 0.55 + 0.7 * clamp( audioBassSlow, 0.0, 1.0 );
    col *= 1.0 + 1.5 * bulge * y * dot( dir, lamp );
    vec2  ahead = vec2( -dir.y, dir.x );
    float lip_x = 1.0 - smoothstep( 0.02, 0.12, dx );
    col *= 1.0 + 0.45 * lip_x * ( fx < 0.5 ? -1.0 : 1.0 ) * dot( ahead, lamp );
    col *= 0.4 + 0.6 * smoothstep( 0.0, 0.16, dy );
    float seam = min( dx, dy );
    float gap = 0.028;
    col *= 0.1 + 0.9 * smoothstep( gap - px, gap + px, seam );
    float cut_wide = 0.05 * open * open;
    col *= 1.0 - 0.85 * open * open * exp( -cut / 0.09 );
    col *= mix( 1.0, smoothstep( cut_wide - px, cut_wide + px, cut ), smoothstep( 0.0, 0.2, open * open ) );
    finish( col );
}
