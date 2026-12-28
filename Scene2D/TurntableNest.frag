#version 330 core
/*****************************************************************************\
 *                              TurntableNest.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TURNTABLE NEST: turntables on turntables on turntables.
 *
 *  The plane is cut along circles and every disc turns with all that lies on it: large tables stand packed like
 *  honeycomb, small ones fill the gaps between them; on each table a ring of smaller tables turns the other way
 *  about one in the middle, and on each of those another ring.  One picture of broad stripes lay over the whole
 *  plane before the cuts were made; every piece of it still is where the turns of its tables have carried it (the
 *  point is turned back, table by table, and the picture read there).  All the tables turn at whole multiples of
 *  one slow pace, so again and again, for a moment, every stripe runs through from edge to edge and the plane is
 *  whole, before it breaks up once more.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance, audioPhase -> the tables' turning (integrated)
 *    audioSpectrumSlow        -> how wide the tables of each size open: the bass the large ones, the highs the
 *    smallest
 *    audioSwell               -> how high the tables stand
 *
 *  Knobs: ringP (three to six tables in the first ring), nestP (three to five in the next), sizeP (how large the
 *  largest are), stripeP (how broad
 *  the stripes are), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;             ///< Seconds since this scene was activated.
uniform float sceneAdvance;          ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;          ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                     ///< backwards).
uniform float audioLevel;            ///< Overall loudness, 0..1.
uniform float audioValence;          ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;            ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).

uniform float ringP;   ///< Ring knob, 0..1.
uniform float nestP;   ///< Nest knob: three to five in the next.
uniform float sizeP;   ///< Size knob, 0..1.
uniform float stripeP; ///< Stripe knob: how broad the stripes are.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

const vec2 Lamp = vec2( -0.55, 0.835 ); ///< Where the light comes from.

/**  A piece of the photo's world as a material: its lights held below white, mixed with a colour of the scene.
 *
 * @param uv    Where in the world. (in)
 * @param lod   The mip level. (in)
 * @param tint  The colour of the scene. (in)
 * @param k     How much of that colour, 0..1. (in)
 *
 * @return
 *   The material's colour.
 **/
vec3 skin( vec2 uv, float lod, vec3 tint, float k )
{
    vec3  c = richOf( uv, lod );
    float l = luma( c ), m = 1.4 * l / ( 0.45 + l );
    c = max( mix( vec3( m ), c * ( m / max( l, 0.004 ) ), 1.3 ), 0.0 );
    return mix( c, tint * ( 0.06 + 1.25 * m ), k );
}

/**  The nearest point of a triangular lattice with the distance 2.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The lattice point.
 **/
vec2 hexNearest( vec2 p )
{
    vec2 s = vec2( 2.0, 3.4641016 ), a = s * floor( p / s + 0.5 ), b = s * ( floor( p / s ) + 0.5 );
    return dot( p - a, p - a ) < dot( p - b, p - b ) ? a : b;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float reach = 0.44 + 0.16 * clamp( sizeP, 0.0, 1.0 ); // a large table's radius on the screen
    float lean = 0.4 + 0.011 * sceneTime;
    vec2  p = ( rot2( lean ) * screenP() + vec2( 0.021, 0.013 ) * sceneTime ) / reach;
    float run = 0.11 * sceneTime + 0.16 * audioAdvance + 0.08 * audioPhase;
    float px = 1.0 / ( reach * resolution.y );
    float fh = famHue();
    vec2  lamp = rot2( lean ) * Lamp;
    float high = 0.6 + 0.4 * clamp( audioSwell, 0.0, 1.0 );

    // the table it lies on: a large one, or one of the small ones in the gaps
    vec2  mid = hexNearest( p );
    float size = 0.985, kind = 0.0;
    if ( length( p - mid ) > size )
    {
        vec2 up = hexNearest( p - vec2( 0.0, 1.1547005 ) ) + vec2( 0.0, 1.1547005 ),
             dn = hexNearest( p + vec2( 0.0, 1.1547005 ) ) - vec2( 0.0, 1.1547005 );
        mid = dot( p - up, p - up ) < dot( p - dn, p - dn ) ? up : dn;
        size = 0.145;
        kind = 1.0;
    }
    float who = hash21( floor( mid * 7.0 + 0.5 ) + 0.5 );
    float light = 1.0, edge = 1.0, level = -1.0;
    vec2  z = p - mid, from = mid; // the place on the table, and where the table's middle was in the picture
    float r = length( z );
    if ( r > size )
    { // the ground between them stands still
        edge = r - size;
        light = 0.4 + 0.5 * smoothstep( 0.0, 0.05, edge );
        from = mid;
    }
    else
    {
        float sgn = who < 0.5 ? 1.0 : -1.0;
        for ( int k = 0; k < 3; ++k )
        {
            float fk = float( k );
            // on this table: its edge catches the light, then the point is turned back
            float in1 = size - r, bev = 0.034 * sqrt( size );
            light *= 1.0 + 1.1 * high * dot( z / max( r, 1e-4 ), lamp ) * exp( -pow( in1 / bev, 2.0 ) );
            edge = min( edge, in1 );
            float a = sgn * ( 1.0 + fk + floor( 1.99 * fract( who * ( 17.0 + 6.0 * fk ) ) ) ) * run;
            z = rot2( a ) * z;
            lamp = rot2( a ) * lamp;
            level = fk;
            if ( k == 2 || kind > 0.5 )
                break;
            // the ring of smaller tables on it, and the one in the middle
            float n = 3.0 + floor( k == 0 ? 3.99 * clamp( ringP, 0.0, 1.0 ) : 2.99 * clamp( nestP, 0.0, 1.0 ) );
            float s = sin( 3.1415927 / n ), at = 0.96 * size / ( 1.0 + s ), q = at * s;
            float wide = q * ( 0.78 + 0.2 * clamp( 1.4 * audioSpectrumSlow[2 + 9 * k], 0.0, 1.0 ) );
            float hub_r = ( at - q ) * ( 0.7 + 0.27 * clamp( 1.4 * audioSpectrumSlow[5 + 9 * k], 0.0, 1.0 ) );
            float part = 6.2831853 / n, j = floor( atan( z.y, z.x ) / part + 0.5 );
            vec2  c = at * vec2( cos( j * part ), sin( j * part ) );
            float now = wide, dr = length( z - c );
            if ( r < hub_r )
            {
                c = vec2( 0.0 );
                now = hub_r;
                dr = r;
                j = -1.0;
            }
            if ( dr > now )
            { // between the smaller tables: their shadow falls on this one
                edge = min( edge, min( dr - now, abs( r - hub_r ) ) );
                float fall = min( length( z - c + 0.18 * now * lamp ) - now,
                                  length( z + 0.12 * hub_r * lamp ) - hub_r );
                light *= 0.5 + 0.5 * smoothstep( -0.03 * size, 0.09 * size, fall );
                break;
            }
            who = fract( who * 31.7 + 0.173 * ( j + 2.0 ) );
            from += c;
            z -= c;
            r = dr;
            size = now;
            sgn = -sgn;
        }
    }
    // the picture that was cut: broad stripes, each a strip of the world of its own
    vec2  whole = reach * ( from + z );
    float broad = 0.11 + 0.06 * clamp( stripeP, 0.0, 1.0 ), lie = whole.x / broad, no = floor( lie ),
          in2 = abs( lie - no - 0.5 );
    float turn_no = mod( no, 4.0 );
    vec3  tint = turn_no < 0.5   ? famCol( fract( fh + 0.02 ), 0.4 ) * 0.6
                 : turn_no < 1.5 ? famLight( fh, 0.5, 0.75 )
                 : turn_no < 2.5 ? famCol( fract( fh + 0.46 ), 0.4 )
                                 : famLight( fract( fh + 0.03 ), 0.6, 0.3 ) * 0.95;
    vec3  col = skin( vec2( 0.9 * whole.x + 0.31 * turn_no, 0.9 * whole.y ), 2.4, tint, 0.8 );
    col *= 1.0 - 0.35 * smoothstep( 0.5 - 0.004 / broad - px * reach / broad, 0.5, in2 );
    if ( level > -0.5 )
        col *= 0.88 + 0.1 * level;
    col *= clamp( light, 0.2, 2.0 );
    col *= 0.15 + 0.85 * smoothstep( 0.0, 2.2 * px, edge );
    finish( col );
}
