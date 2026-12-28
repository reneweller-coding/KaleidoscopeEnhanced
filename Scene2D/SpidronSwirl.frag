#version 330 core
/*****************************************************************************\
 *                              SpidronSwirl.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SPIDRON SWIRL: hexagons made of six spidrons each -- arms of alternating equilateral and flat isosceles
 *  triangles that wind into the middle, every triangle 1.73 times smaller than the last but one.
 *
 *  A hexagon twists down like a whirlpool, comes up again and twists the other way, and its neighbours are always
 *  elsewhere in the same dance, so that the whole sheet breathes in relief.  One ring of twelve triangles is the
 *  whole figure: what lies inside it is the same ring again, turned and smaller, so a pixel peels rings off until
 *  it finds its own -- and a turn of a few degrees from ring to ring adds up to a whirl.  Two arms' colours
 *  alternate, and across a shared side they always change.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the twisting to and fro (integrated)
 *    audioSwell      -> how far the arms twist
 *    audioMidSlow    -> how deep the whirlpools reach
 *
 *  Knobs: sizeP (the hexagons' size), twistP (how far they twist), leanP (from how far aside one looks into them),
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

uniform float sizeP;  ///< Size knob, 0..1.
uniform float twistP; ///< Twist knob, 0..1.
uniform float leanP;  ///< Lean knob: from how far aside one looks into them, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
const vec3   Lamp = vec3( -0.46, 0.62, 0.635 ); ///< The direction to the lamp.
const float  Ring = 0.57735027;                 ///< From one ring of triangles to the next: 1 / sqrt(3).

/**  The hexagon a place belongs to: hexagons of radius 1 with corners to the left and right.
 *
 * @param p   The place. (in)
 * @param id  The hexagon's whole numbers. (out)
 *
 * @return
 *   The place seen from the hexagon's middle.
 **/
vec2 hexCell( vec2 p, out vec2 id )
{
    const vec2 S = vec2( 3.0, 1.7320508 );
    vec2       a = floor( p / S + 0.5 ), b = floor( p / S );
    vec2       da = p - a * S, db = p - ( b + 0.5 ) * S;
    bool       first = dot( da, da ) < dot( db, db );
    id = first ? 2.0 * a : 2.0 * b + 1.0;
    return first ? da : db;
}

/**  The cross product's height: which side of a line a place is on.
 *
 * @param a  The line's start. (in)
 * @param b  The line's end. (in)
 * @param p  The place. (in)
 *
 * @return
 *   The place's distance to the left of the line.
 **/
float leftOf( vec2 a, vec2 b, vec2 p )
{
    vec2 d = b - a;
    return ( d.x * ( p.y - a.y ) - d.y * ( p.x - a.x ) ) / length( d );
}

/**  A corner of a hexagon.
 *
 * @param k  Which corner. (in)
 * @param r  The hexagon's radius. (in)
 * @param a  Its turn. (in)
 *
 * @return
 *   The corner.
 **/
vec2 corner( float k, float r, float a )
{
    return r * vec2( cos( a + 1.0471976 * k ), sin( a + 1.0471976 * k ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float many = 1.0 / ( 0.31 + 0.12 * clamp( sizeP, 0.0, 1.0 ) ); // hexagon radii over the screen's height
    vec2  x = rot2( 0.17 ) * p * many + vec2( 0.075, -0.041 ) * sceneTime + 9.0 * startSeed.xy;
    vec2  id;
    vec2  q = hexCell( x, id );
    float third = 0.5 * ( id.x + id.y ) + id.y; // three kinds of hexagons, no two of a kind touch
    third -= 3.0 * floor( third / 3.0 );
    float run = 0.33 * sceneTime + 0.40 * audioAdvance + 2.0943951 * third + 0.55 * sin( 0.8 * id.x + 0.5 * id.y );
    float way = sin( run );
    float reach = 0.34 + 0.14 * clamp( twistP, 0.0, 1.0 ) + 0.08 * clamp( audioSwell, 0.0, 1.0 );
    float tau = reach * way; // the turn from ring to ring, beyond the flat figure's
    float deep = ( 0.21 + 0.16 * clamp( audioMidSlow, 0.0, 1.0 ) ) * way; // how far a ring sinks (or rises), in its own
                                                                          // size
    float t = 0.05 * sceneTime + 6.28 * startSeed.z;
    vec2  lean = ( 0.20 + 0.24 * clamp( leanP, 0.0, 1.0 ) ) * vec2( cos( t ), sin( t ) );
    float turn = 0.5235988 + tau, spun = 0.0, size = 1.0;
    float ring = 0.0;
    vec2  off = lean * deep;
    for ( int i = 0; i < 8; ++i )
    { // peel off the rings that lie outside
        vec2  m = rot2( turn ) * ( q - off ) / Ring;
        float d = max( abs( m.y ), abs( m.x ) * 0.8660254 + abs( m.y ) * 0.5 );
        if ( d > 0.8660254 )
            break;
        q = m;
        spun += turn;
        lean = rot2( turn ) * lean;
        off = lean * deep;
        size *= Ring;
        ring += 1.0;
    }
    // the twelve triangles between the hexagon and the next one inside it
    float arm = 0.0, kind = 0.0, rim = -1e3;
    vec2  A = vec2( 1.0, 0.0 ), B = A, C = A;
    for ( int i = 0; i < 6; ++i )
    {
        float k = float( i ), next = float( i + 1 );
        vec2  v0 = corner( k, 1.0, 0.0 ), v1 = corner( next, 1.0, 0.0 );
        vec2  w0 = off + corner( k, Ring, turn ), w1 = off + corner( next, Ring, turn );
        float s = min( min( leftOf( v0, v1, q ), leftOf( v1, w0, q ) ), leftOf( w0, v0, q ) );
        if ( s > rim )
        {
            rim = s;
            arm = k;
            kind = 0.0;
            A = v0;
            B = v1;
            C = w0;
        }
        s = min( min( leftOf( v1, w1, q ), leftOf( w1, w0, q ) ), leftOf( w0, v1, q ) );
        if ( s > rim )
        {
            rim = s;
            arm = k;
            kind = 1.0;
            A = w0;
            B = v1;
            C = w1;
        }
    }
    // the place on the unfolded paper, from its share of the three corners
    vec2  e1 = B - A, e2 = C - A, g = q - A;
    float det = e1.x * e2.y - e1.y * e2.x;
    float u = ( g.x * e2.y - g.y * e2.x ) / det, v = ( e1.x * g.y - e1.y * g.x ) / det;
    vec2  sheet = kind < 0.5 ? vec2( u + 0.5 * v, 0.28867513 * v )
                             : vec2( 0.5, -0.2 ) + Ring * vec2( 0.5 * u + v, -0.8660254 * u );
    // its tilt: the inner corners lie deeper
    vec3 a3 = vec3( A, kind < 0.5 ? 0.0 : -deep ), b3 = vec3( B, 0.0 ), c3 = vec3( C, -deep );
    vec3 n = normalize( cross( b3 - a3, c3 - a3 ) );
    if ( n.z < 0.0 )
        n = -n;
    n.xy = rot2( -spun - 0.17 ) * n.xy;
    float fh = famHue();
    float odd = arm - 2.0 * floor( 0.5 * arm );
    // two rolls and not fract(who * 37.1): the engine lets such factors wander, and every triangle would run through
    // the world
    vec2  key = vec2( arm + 7.0 * third, 3.0 * kind + 2.0 * mod( ring, 5.0 ) ) + 0.5;
    vec2  own = vec2( hash21( key ), hash21( key.yx + 31.0 ) ) + 0.013 * sceneTime * vec2( 1.0, 0.6 );
    float lod = clamp( log2( 1024.0 * 0.46 * many / ( size * resolution.y ) ) + 0.7, 0.5, 7.0 );
    vec3  photo = richOf( own + 0.46 * sheet, lod );
    photo /= 1.0 + 0.3 * luma( photo );
    float l = luma( photo );
    vec3  tint = odd < 0.5 ? famCol( fh, 0.3 + 0.4 * kind )
                           : mix( famCol( fract( fh + 0.45 ), 0.5 ), vec3( 1.0, 0.92, 0.8 ), 0.40 );
    vec3  col = mix( photo, tint * ( 0.24 + 1.1 * l ), 0.80 ) * ( odd < 0.5 ? 0.66 : 1.14 )
                * ( kind < 0.5 ? 0.88 : 1.08 );
    float lit = dot( n, Lamp ) / Lamp.z;
    col *= clamp( 0.42 + 0.58 * lit, 0.30, 1.6 );
    float fall = 1.0 - pow( Ring, ring ); // how far down (or up) the ring lies
    col *= 1.0 - 0.42 * fall * max( way, 0.0 ) + 0.28 * fall * max( -way, 0.0 );
    float px = many / ( resolution.y * size );
    col *= 0.60 + 0.40 * smoothstep( 0.0, 0.014 + 1.2 * px, rim );
    col += famLight( fh, 0.5, 0.7 ) * 0.10 * smoothstep( 0.055 + px, 0.028, rim ) * smoothstep( 0.012, 0.03, rim )
           * max( lit, 0.0 );
    finish( col * 1.08 );
}
