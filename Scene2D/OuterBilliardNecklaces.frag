#version 330 core
/*****************************************************************************\
 *                              OuterBilliardNecklaces.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  OUTER BILLIARD NECKLACES: the billiard that is played round the table instead of on it.
 *
 *  A ball outside a table with five corners sees one of them on its far right; it jumps straight over that corner,
 *  as far again beyond it, and does the same from its new place, for ever.  Some places come back to where they
 *  were: round each of them lies a whole island that travels with it, and the islands of one journey stand round
 *  the table like the beads of a necklace.  The islands' borders are found by following every pixel for some jumps
 *  and noting how near it came to a place where the choice of the corner changes.  The table's corners wander, and
 *  with them all the islands: they grow, push each other aside, lose and win corners and close. Every island
 *  carries a piece of the photo's world, the islands of one necklace the same one.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance  -> the corners' wandering (integrated)
 *    audioBassSlow -> how wide the joints between the islands are
 *    audioSwell    -> how high the islands stand
 *
 *  Knobs: tableP (four or five corners), bendP (how far the corners wander), viewP (how much of the plane is seen),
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
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float tableP; ///< Table knob: four or five corners.
uniform float bendP;  ///< Bend knob: how far the corners wander.
uniform float viewP;  ///< View knob: how much of the plane is seen.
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

uniform vec3 startSeed;  ///< Three random numbers of this appearance.
const int    Jumps = 10; ///< So many jumps every place is followed at most.

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    int   n = tableP < 0.25 ? 4 : 5, jumps = n == 4 ? 7 : Jumps;
    float view = ( n == 4 ? 3.3 : 4.0 ) + 1.1 * clamp( viewP, 0.0, 1.0 ); // table sizes over the picture's height
    float turn = 0.027 * sceneTime + 6.2831853 * startSeed.x;
    vec2  look1 = vec2( 1.15 * cos( 0.019 * sceneTime + 6.2831853 * startSeed.y ),
                        0.8 * sin( 0.023 * sceneTime + 0.6 ) );
    vec2  x = rot2( turn ) * ( screenP() * view ) + look1;
    float run = 0.07 * sceneTime + 0.17 * audioAdvance;
    float far1 = ( n == 4 ? 0.2 : 0.12 ) + 0.16 * clamp( bendP, 0.0, 1.0 );
    vec2  v[6];
    for ( int k = 0; k < 6; ++k )
    {
        float f = float( k ), an = 6.2831853 * ( f + 0.5 ) / float( n );
        v[k] = ( 1.0 + far1 * sin( run * ( 0.8 + 0.13 * f ) + 2.4 * f * f + 6.2831853 * startSeed.z ) )
                   * vec2( cos( an ), sin( an ) )
               + 0.6 * far1
                     * vec2( cos( run * ( 0.61 + 0.09 * f ) + 1.9 * f ), sin( run * ( 0.73 - 0.07 * f ) + 3.1 * f ) );
    }
    v[n] = v[0];
    vec2 side[5];
    for ( int k = 0; k < n; ++k )
        side[k] = normalize( v[k + 1] - v[k] );
    float inside = 1e3, edge = 1e3, sum = 0.0, weight = 0.0;
    for ( int k = 0; k < n; ++k )
        inside = min( inside, side[k].x * ( x.y - v[k].y ) - side[k].y * ( x.x - v[k].x ) );
    vec2  y = x, lean = vec2( 0.0 ), slope = vec2( 0.0 );
    float flip = 1.0;
    if ( inside < 0.0 )
    {
        for ( int i = 0; i < Jumps; ++i )
        {
            if ( i >= jumps )
                break;
            // the corner on the right: the side behind it is seen from outside, the side before it is not
            float a = 0.0, b = 0.0, before = 0.0;
            int   c = 0;
            vec2  e = side[n - 1], d = y - v[n - 1];
            before = e.x * d.y - e.y * d.x;
            for ( int k = 0; k < n; ++k )
            {
                e = side[k];
                d = y - v[k];
                float s = e.x * d.y - e.y * d.x; // above zero: on the table's side of this edge
                if ( s < 0.0 && before >= 0.0 )
                {
                    c = k;
                    a = -s;
                    b = before;
                }
                before = s;
            }
            vec2  na = vec2( side[c].y, -side[c].x ),
                  nb = -vec2( side[( c + n - 1 ) % n].y, -side[( c + n - 1 ) % n].x );
            float s1 = min( a, b );
            vec2  n1 = flip * ( a < b ? na : nb ); // the border's direction, carried back to where it began
            lean += n1 * exp( -s1 / 0.13 );
            edge = min( edge, s1 );
            y = 2.0 * v[c] - y;
            flip = -flip;
            float w = sin( 3.14159265 * float( i + 1 ) / float( jumps + 1 ) );
            w *= w;
            sum += w * length( y );
            weight += w;
            slope += w * flip * y / max( length( y ), 1e-3 ); // how the sum changes over the plane
        }
    }
    float fh = famHue(), px = view / resolution.y;
    float ring = sum / max( weight, 1e-3 ); // how far out this journey lies, on the whole
    vec3  col;
    vec2  lamp = rot2( turn ) * vec2( -0.6, 0.8 );
    if ( inside < 0.0 )
    {
        vec2 own = 0.5 + 0.45 * vec2( sin( 3.7 * ring ), cos( 5.3 * ring + 1.0 ) );
        // the picture is sheared where the journeys' lengths differ: so much finer it is, so much softer it is read
        float shear = 0.2 + length( slope ) / max( weight, 1e-3 ) * ( 2.2 + 0.4 * length( x ) );
        float lod = clamp( log2( px * shear * 1024.0 ) - 0.8, 1.8, 6.0 );
        vec3  photo = richOf(
            own
                + 0.2
                      * ( rot2( 2.0 * ring ) * x
                          + 0.12 * vec2( cos( 0.21 * sceneTime + 3.0 * ring ), sin( 0.17 * sceneTime + 5.0 * ring ) ) ),
            lod );
        float l = luma( photo ), way1 = 0.5 + 0.5 * sin( 4.3 * ring + 0.6 ), way2 = 0.5 + 0.5 * sin( 2.9 * ring + 2.0 );
        vec3  tint = mix( famCol( fract( fh + 0.45 ), way2 ), famCol( fh, way2 ), smoothstep( 0.35, 0.65, way1 ) );
        tint = mix( tint, famLight( fh, 0.5, 0.8 ), smoothstep( 0.7, 0.95, way2 ) * 0.8 );
        col = mix( photo, tint * ( 0.2 + 1.2 * l ), 0.5 ) * ( 0.75 + 0.45 * way2 );
        float high = 0.55 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
        col *= clamp( 1.0 - high * dot( lean, lamp ), 0.25, 1.9 );
        float joint = 0.02 + 0.022 * clamp( audioBassSlow, 0.0, 1.0 );
        col *= 0.55 + 0.45 * smoothstep( joint, joint + 0.16, edge );
        col = mix( famCol( fh, 0.3 ) * 0.05, col, smoothstep( joint - px, joint + px, edge ) );
    }
    else
    {
        vec3 photo = richOf( 0.5 + 0.3 * x, 1.6 );
        col = mix( photo, famLight( fh, 0.4, 0.6 ) * ( 0.3 + 0.9 * luma( photo ) ), 0.35 );
        float bevel = smoothstep( 0.0, 0.2, inside );
        col *= 0.35 + 0.85 * bevel;
    }
    float jag = abs( inside );
    col = mix( famLight( fh, 0.5, 0.5 ) * 0.9, col, smoothstep( 0.03 - px, 0.03 + px, jag ) );
    finish( col );
}
