#version 330 core
/*****************************************************************************\
 *                              KnitAndRavel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KNIT AND RAVEL: knitting as large as a hand.
 *
 *  Loops are pulled through loops, thick twisted yarn, correctly over and under: the legs of every loop lie before
 *  the heads of the row below, its feet behind them.  Long needles sweep slowly across the plane; behind a needle
 *  new fabric of another colour grows, loop by loop along the row, and in front of it the old fabric ravels, its
 *  loops slipping up and out one after the other.  Both edges are one number, the row minus the needle's place, so
 *  a loop is born, lives and goes without ever starting over.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance  -> the needles' way (integrated)
 *    audioSwell    -> how plump the yarn is
 *    audioMidSlow  -> how tightly the yarn is twisted
 *
 *  Knobs: sizeP (the loops' size), skewP (how steeply the needles lie), bandP (how many rows between two needles),
 *  hueP.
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
uniform float audioMidSlow;   ///< The middle band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float sizeP; ///< Size knob, 0..1.
uniform float skewP; ///< Skew knob: how steeply the needles lie.
uniform float bandP; ///< Band knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

uniform vec3 startSeed;                         ///< Three random numbers of this appearance.
const vec3   Lamp = vec3( -0.46, 0.60, 0.655 ); ///< The direction to the lamp.
const float  Pi = 3.14159265;                   ///< Pi.
const float  High = 5.0;                        ///< Half a loop's height; a loop is 2 pi wide.
const float  Row = 4.7;                         ///< From row to row.
const float  None = 0.15;                       ///< So many rows are open in front of a needle.
const int    Parts = 11;                        ///< Straight pieces per half loop.
float        gWay;                              ///< The needles' way, in rows.
float        gSkew;                             ///< How many rows a needle climbs per loop.
float        gBand;                             ///< Rows from needle to needle.

/**  A row's life at a place.
 *
 * @param j     The row. (in)
 * @param x     Along the row. (in)
 * @param born  0..1: how far its loops have been pulled up. (out)
 * @param gone  0..1: how much of them has not slipped out yet. (out)
 *
 * @return
 *   The number of the fabric it belongs to.
 **/
float lifeOf( float j, float x, out float born, out float gone )
{
    float a = ( j - gWay - gSkew * x / ( 2.0 * Pi ) ) / gBand, n = floor( a ), at = ( a - n ) * gBand;
    born = clamp( ( gBand - at ) / 1.3, 0.0, 1.0 );
    gone = clamp( ( at - None ) / 1.3, 0.0, 1.0 );
    born = born * born * ( 3.0 - 2.0 * born );
    gone = gone * gone * ( 3.0 - 2.0 * gone );
    return n;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float wide = 0.215 + 0.075 * clamp( sizeP, 0.0, 1.0 ); // a loop's width on the screen
    float unit = 2.0 * Pi / wide;
    gBand = 5.0 + floor( 2.99 * clamp( bandP, 0.0, 1.0 ) );
    gSkew = 0.22 + 0.30 * clamp( skewP, 0.0, 1.0 );
    gWay = 0.42 * sceneTime + 0.50 * audioAdvance + 30.0 * startSeed.x;
    float thick = 0.93 + 0.17 * clamp( audioSwell, 0.0, 1.0 );
    float slant = 0.24;
    vec2  x = ( rot2( slant ) * p + vec2( 0.021, 0.034 ) * sceneTime + 5.0 * startSeed.yz ) * unit;
    float c = floor( x.x / ( 2.0 * Pi ) + 0.5 ), side = x.x - 2.0 * Pi * c < 0.0 ? -1.0 : 1.0;
    vec2  q = vec2( abs( x.x - 2.0 * Pi * c ), x.y );
    float r0 = floor( x.y / Row + 0.5 );
    float top = -1e3, best_t = 0.0, best_n = 0.0, best_r = 1.0, best_z = -1.0;
    vec2  best_d = vec2( 0.0 );
    vec3  dist = vec3( 1e3 ), high = vec3( -1e3 );
    for ( int i = 0; i < 3; ++i )
    {
        float j = r0 + float( i - 1 ), d_min = 1e3, z_min = -1.0;
        vec2  before = vec2( 0.0 );
        float r_before = 0.0;
        for ( int k = 0; k <= Parts; ++k )
        {
            float t = Pi * float( k ) / float( Parts ), born, gone;
            float ax = t + 1.16 * sin( 2.0 * t );
            float n = lifeOf( j, 2.0 * Pi * c + side * ax, born, gone );
            float low_y = j * Row - High + 2.0 * High * ( 1.0 - gone ),
                  high_y = j * Row + High - 2.0 * High * ( 1.0 - born );
            vec2  at = vec2( ax, mix( low_y, high_y, 0.5 + 0.5 * cos( t ) ) );
            float rad = thick * smoothstep( 0.0, 0.30, min( born, gone ) );
            if ( k > 0 && rad + r_before > 0.0 )
            {
                vec2  s = at - before, w = q - before;
                float f = clamp( dot( w, s ) / max( dot( s, s ), 1e-4 ), 0.0, 1.0 ), rr = mix( r_before, rad, f );
                vec2  off = w - f * s;
                float d = length( off ), tt = t - Pi / float( Parts ) * ( 1.0 - f ), z = -0.95 * cos( 2.0 * tt );
                if ( d - rr < d_min )
                {
                    d_min = d - rr;
                    z_min = z;
                }
                if ( d < rr )
                {
                    float up = z + sqrt( rr * rr - d * d );
                    if ( up > top )
                    {
                        top = up;
                        best_t = tt;
                        best_n = n;
                        best_r = rr;
                        best_d = off;
                        best_z = z;
                    }
                }
            }
            before = at;
            r_before = rad;
        }
        dist[i] = d_min;
        high[i] = z_min;
    }
    float fh = famHue(), px = unit / resolution.y;
    float lod = clamp( log2( 1024.0 * 0.62 / resolution.y ) + 0.4, 0.5, 5.0 );
    // the needle that carries the newest heads
    float row_here = gWay + gSkew * x.x / ( 2.0 * Pi );
    float line_y = ( x.y - High + 1.9 ) / Row - row_here + 1.55;
    line_y -= gBand * floor( line_y / gBand + 0.5 );
    float steep = gSkew * Row / ( 2.0 * Pi );
    float d_n = line_y * Row / sqrt( 1.0 + steep * steep ), r_n = 0.92;
    vec3  col;
    vec3  photo = richOf( 0.5 * p + vec2( 0.017, -0.013 ) * sceneTime, lod + 1.0 );
    photo /= 1.0 + 0.3 * luma( photo );
    col = famCol( fract( fh + 0.5 ), 0.5 ) * ( 0.06 + 0.24 * luma( photo ) );
    float up_n = abs( d_n ) < r_n ? 0.05 + sqrt( r_n * r_n - d_n * d_n ) : -1e3;
    vec3  n = vec3( 0.0, 0.0, 1.0 );
    float z = -2.2, cover = 0.0;
    vec3  half1 = normalize( Lamp + vec3( 0.0, 0.0, 1.0 ) );
    if ( top > up_n && top > -1e2 )
    {
        // the yarn: round, twisted of three plies, its fabric's picture on it
        vec2 nd = best_d / max( best_r, 1e-3 );
        n = vec3( side * nd.x, nd.y, sqrt( max( 1.0 - dot( nd, nd ), 0.0 ) ) );
        vec2  way = normalize( vec2( 1.0 + 2.32 * cos( 2.0 * best_t ), -High * sin( best_t ) ) );
        float across = dot( nd, vec2( -way.y, way.x ) ), at = 4.2 * best_t;
        float ply = sin( ( 1.15 + 0.35 * clamp( audioMidSlow, 0.0, 1.0 ) ) * at
                         + 2.6 * asin( clamp( across, -1.0, 1.0 ) ) + 1.0 );
        float kind = best_n - 3.0 * floor( best_n / 3.0 ), who = hash11( best_n * 0.61 + 2.3 );
        photo = richOf( vec2( hash21( vec2( who, 19.0 ) ), hash21( vec2( who, 47.0 ) ) ) + 0.50 * x / unit, lod + 1.2 );
        photo /= 1.0 + 0.3 * luma( photo );
        vec3 tint = kind < 0.5   ? famCol( fh, 0.5 )
                    : kind < 1.5 ? mix( famCol( fract( fh + 0.46 ), 0.5 ), vec3( 1.0, 0.92, 0.78 ), 0.15 )
                                 : famLight( fract( fh + 0.07 ), 0.5, 0.68 );
        col = mix( photo, tint * ( 0.24 + 1.15 * luma( photo ) ), 0.66 ) * ( kind < 0.5 ? 0.9 : 1.0 );
        col *= 1.0 + 0.17 * ply;
        n = normalize( n + vec3( side * -way.y, way.x, 0.0 ) * 0.16 * ply );
        z = best_z;
        cover = smoothstep( 0.0, 2.5 * px, best_r - length( best_d ) );
        col *= 0.42 + 0.58 * smoothstep( -1.1, 0.7, z );
        for ( int i = 0; i < 3; ++i ) // whatever lies higher throws its shadow
            if ( high[i] > z + 0.5 )
                col *= 0.42 + 0.58 * smoothstep( 0.0, 0.85, dist[i] );
        if ( z < 0.0 )
            col *= 0.45 + 0.55 * smoothstep( r_n, r_n + 0.7, abs( d_n ) );
        col *= 0.24 + 0.98 * max( dot( n, Lamp ), 0.0 );
        col += tint * 0.10 * pow( max( dot( n, half1 ), 0.0 ), 16.0 );
        col *= 0.55 + 0.45 * cover;
    }
    else if ( up_n > -1e2 )
    {
        // the needle
        vec2  nn = normalize( vec2( -steep, 1.0 ) );
        float s = d_n / r_n;
        n = vec3( nn * s, sqrt( max( 1.0 - s * s, 0.0 ) ) );
        col = famLight( fract( fh + 0.03 ), 0.5, 0.75 ) * ( 0.18 + 0.72 * max( dot( n, Lamp ), 0.0 ) );
        col += vec3( 1.0, 0.97, 0.9 ) * 0.55 * pow( max( dot( n, half1 ), 0.0 ), 40.0 );
        for ( int i = 0; i < 3; ++i )
            if ( high[i] > 0.4 )
                col *= 0.45 + 0.55 * smoothstep( 0.0, 0.8, dist[i] );
    }
    else
    {
        col *= 0.35 + 0.65 * smoothstep( 0.0, 1.3, min( min( dist.x, dist.y ), min( dist.z, abs( d_n ) - r_n ) ) );
    }
    finish( col * 1.22 );
}
