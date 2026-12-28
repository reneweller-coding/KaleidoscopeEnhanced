#version 330 core
/*****************************************************************************\
 *                              HankinStarBreath.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HANKIN STAR BREATH: Islamic star patterns made by Hankin's method, breathing: from the midpoint of every edge of
 *  a tiling two rays leave at the contact angle and run until they meet their neighbours' rays, and as that angle
 *  opens and closes the pattern glides through whole families of stars -- flat crosses, sharp stars, wide rosettes
 *  -- drawn as glowing interlaced bands on two levels, the fields between them filled with the photo.
 *
 *  In a regular n-gon of the tiling the ray from an edge's midpoint meets its neighbour's on the line to the
 *  vertex; folding the tile into a mirrored sector leaves one ray segment to measure.  The tiling changes from
 *  section to section (squares or hexagons, cross-faded).  The bands are shades of one colour family from the
 *  photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell         -> the contact angle: the stars open and close as the music swells
 *    audioSectionId/Age -> every new section changes the underlying tiling (cross-faded over six seconds)
 *    audioAdvance       -> the pattern drifts slowly (integrated)
 *
 *  Knobs: tileP (the tiles' size), bandP (the bands' width), hueP.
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
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began (starts over at every change).

uniform float tileP; ///< Tile knob: the tiles' size, 0..1.
uniform float bandP; ///< Band knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The photo's colour calmed toward the colour family.
 *
 * @param photo  The photo's colour. (in)
 * @param fh     The family's hue. (in)
 *
 * @return
 *   The colour.
 **/
vec3 tone( vec3 photo, float fh )
{
    float l = luma( photo );
    return mix( photo * 1.1, famCol( fh, 0.15 + 0.7 * l ) * ( 0.25 + 1.2 * l ), 0.45 );
}

/**  The distance to Hankin's rays in one regular n-gon of a tiling.
 *
 * @param q   The point, the polygon's centre at 0 (edge midpoints at angle 0 and every 2 pi / n). (in)
 * @param n   The number of sides. (in)
 * @param a   The apothem (the distance to the edges' midpoints). (in)
 * @param th  The contact angle between ray and edge. (in)
 *
 * @return
 *   The distance to the nearest ray segment.
 **/
float hankin( vec2 q, float n, float a, float th )
{
    float sec = 6.2831853 / n;
    float ang = abs( mod( atan( q.y, q.x ) + 0.5 * sec, sec ) - 0.5 * sec );
    vec2  f = length( q ) * vec2( cos( ang ), sin( ang ) );
    float tn = tan( 3.14159265 / n );
    float t = a * tn / ( cos( th ) + sin( th ) * tn ); // where the ray meets the line to the vertex
    vec2  dir = vec2( -sin( th ), cos( th ) );
    vec2  pq = f - vec2( a, 0.0 );
    return length( pq - dir * clamp( dot( pq, dir ), 0.0, t ) );
}

/**  The pattern of one tiling: two levels of bands.
 *
 * @param p     The place (in tiles). (in)
 * @param kind  0 squares, 1 hexagons. (in)
 * @param th    The contact angle. (in)
 * @param bw    The bands' half width (in tiles). (in)
 *
 * @return
 *   x the upper band, y its outline, z the lower band.
 **/
vec3 pattern( vec2 p, float kind, float th, float bw )
{
    vec2  q;
    float n;
    if ( kind < 0.5 )
    {
        q = fract( p ) - 0.5;
        n = 4.0;
    }
    else
    {
        const vec2 R = vec2( 1.0, 1.7320508 );
        vec2       qa = mod( p, R ) - 0.5 * R, qb = mod( p - 0.5 * R, R ) - 0.5 * R;
        q = dot( qa, qa ) < dot( qb, qb ) ? qa : qb;
        n = 6.0;
    }
    float d1 = hankin( q, n, 0.5, th );
    float d2 = hankin( q, n, 0.5, clamp( th + 0.3, 0.05, 1.5 ) );
    float up = smoothstep( bw, bw * 0.6, d1 );
    float rim = exp( -pow( ( d1 - bw ) / 0.012, 2.0 ) );
    float low = smoothstep( bw * 0.7, bw * 0.4, d2 ) * ( 1.0 - up );
    return vec3( up, rim, low );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float S = 0.22 + 0.12 * clamp( tileP, 0.0, 1.0 );
    float bw = 0.03 + 0.03 * clamp( bandP, 0.0, 1.0 );
    float th = 0.35 + 0.75 * clamp( audioSwell, 0.0, 1.0 );
    float m = smoothstep( 0.0, 6.0, audioSectionAge );
    float k_a = mod( max( audioSectionPrev, 0.0 ), 2.0 ), k_b = mod( max( audioSectionId, 0.0 ), 2.0 );
    vec2  drift = vec2( 0.5, 0.2 ) * ( 0.01 * sceneTime + 0.04 * audioAdvance );
    vec2  g = p / S + drift;
    vec3  b = ( 1.0 - m ) * pattern( g, k_a, th, bw ) + m * pattern( g, k_b, th, bw );
    vec3  col = tone( imgLod( p * 0.5 + 0.5, 2.5 ), fh ) * 0.45;
    col = mix( col, famCol( fh, 0.35 ) * 0.6, b.z );
    col = mix( col, famLight( fh, 0.6, 0.5 ), b.x );
    col *= 1.0 - 0.5 * b.y;
    col += famLight( fh, 0.5, 0.8 ) * b.y * 0.15;
    finish( col );
}
