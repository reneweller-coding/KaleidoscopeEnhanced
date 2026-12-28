#version 330 core
/*****************************************************************************\
 *                              GerotorNest.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GEROTOR NEST: a gerotor pump in a gerotor pump in a gerotor pump.
 *
 *  A wheel with n lobes rolls inside a ring with n + 1 hollows; the ring's own outer rim has n + 1 lobes and rolls
 *  inside the next ring, and so on outwards without an end.  Every lobe of every wheel touches its ring all the
 *  time, so the room between two neighbours is always cut into n + 1 shut pockets, and these swell, wander round
 *  and are squeezed to nothing again.  Neighbouring rings turn opposite ways. The rims are true ones: the outer rim
 *  is a trochoid drawn inwards by the radius of a roller, the inner one a row of such rollers, and the line between
 *  two centres turns by (n + 1) times the ring's angle less n times the wheel's.  Every pocket holds a piece of the
 *  photo's world of its own, pressed together as the pocket closes; the rings carry the world round.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance, audioPhase -> the rolling (integrated)
 *    audioSpectrumSlow        -> how deep the lobes of each ring are: the inner rings follow the bass, the outer
 *    ones the highs
 *    audioSwell               -> how far the pockets' filling bulges
 *
 *  Knobs: lobesP (two to four lobes on the innermost wheel), stepP (how broad the rings are), rollP (how thick the
 *  rollers are), hueP.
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

uniform float lobesP; ///< Lobes knob: two to four lobes on the innermost wheel.
uniform float stepP;  ///< Step knob: how broad the rings are.
uniform float rollP;  ///< Roll knob: how thick the rollers are.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Smooth minimum of two distances (blend width k).
 *
 * @param a  One distance. (in)
 * @param b  The other distance. (in)
 * @param k  Blend width. (in)
 *
 * @return
 *   The smooth minimum.
 **/
float smin( float a, float b, float k )
{
    float h = clamp( 0.5 + 0.5 * ( b - a ) / k, 0.0, 1.0 );
    return mix( b, a, h ) - k * h * ( 1.0 - h );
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

const int  Rings = 11;                  ///< So many rings are drawn: beyond the corners of the screen.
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

/**  How far a point is outside a wheel's rim: a trochoid drawn inwards by the radius of the rollers it runs on.
 *
 * @param q      The point in the wheel's own frame. (in)
 * @param lobes  The wheel's number of lobes. (in)
 * @param big    The radius of the circle the rollers stand on. (in)
 * @param ecc    The distance of the wheel's middle from the ring's. (in)
 * @param rol    The rollers' radius. (in)
 * @param n      The rim's outward direction there. (out)
 *
 * @return
 *   The distance, negative inside.
 **/
float rimAway( vec2 q, float lobes, float big, float ecc, float rol, out vec2 n )
{
    // the rim repeats itself, mirrored, from lobe to lobe: the nearest point lies in the same half of a lobe, found by
    // halving
    float part = 6.2831853 / lobes, th = atan( q.y, q.x ), j = floor( th / part + 0.5 ), many = lobes + 1.0;
    float a = th - part * j, side = a < 0.0 ? -1.0 : 1.0, lo = 0.0, hi = 0.5 * part;
    vec2  w = length( q ) * vec2( cos( a ), abs( sin( a ) ) ), at, go;
    for ( int i = 0; i < 9; ++i )
    {
        float s = 0.5 * ( lo + hi );
        at = big * vec2( cos( s ), sin( s ) ) - ecc * vec2( cos( many * s ), sin( many * s ) );
        go = big * vec2( -sin( s ), cos( s ) ) - ecc * many * vec2( -sin( many * s ), cos( many * s ) );
        if ( dot( w - at, go ) > 0.0 )
            lo = s;
        else
            hi = s;
    }
    vec2  e = vec2( go.y, -go.x ) / max( length( go ), 1e-4 );
    float d = dot( w - at, e );
    n = rot2( -part * j ) * vec2( e.x, side * e.y );
    return d + rol;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP() - vec2( 0.3 * cos( 0.031 * sceneTime + 1.0 ), 0.17 * sin( 0.023 * sceneTime + 4.0 ) );
    float first = 2.0 + floor( 2.99 * clamp( lobesP, 0.0, 1.0 ) );
    float broad = 0.135 + 0.03 * clamp( stepP, 0.0, 1.0 ); // from one ring to the next
    float most = broad / 4.3;                              // the deepest lobes: thinner, and the rings would break
    float rol = most * ( 2.2 + 0.6 * clamp( rollP, 0.0, 1.0 ) );
    float inner = 0.037 * first + 0.115;
    float run = 0.36 * sceneTime + 0.5 * audioAdvance + 0.22 * audioPhase;
    float px = 1.0 / resolution.y;
    float fh = famHue();

    vec2  c = vec2( 0.0 ), n_rim = vec2( 0.0 ), n_wall = vec2( 0.0 ), n_before = vec2( 0.0 ), q = p;
    float a = 0.0, a_before = 0.0, d_rim = 1.0, d_before = 1.0, d_wall = 1.0, lobes = first, e_before = most,
          big_before = inner;
    float pocket = 0.0, along = 0.0, turn_it = 0.0;
    int   hit = Rings;
    for ( int k = 0; k < Rings; ++k )
    {
        float fk = float( k );
        lobes = first + fk;
        float way = ( k & 1 ) == 0 ? 1.35 : -0.75; // neighbours turn opposite ways
        a = ( way * run + 2.4 * fk + 1.7 * sin( 5.0 * fk ) ) / lobes;
        float big = inner + broad * fk;
        float ecc = most * ( 0.62 + 0.38 * clamp( 1.5 * audioSpectrumSlow[1 + 2 * k], 0.0, 1.0 ) );
        if ( k > 0 )
        { // the wheel before lies off this ring's middle, in this direction
            turn_it = lobes * a - ( lobes - 1.0 ) * a_before;
            c -= e_before * vec2( cos( turn_it ), sin( turn_it ) );
        }
        q = p - c;
        float r = length( q );
        if ( r < big + ecc + 0.09 )
        { // near enough to its rim, or inside
            vec2  own = rot2( a ) * q, n;
            float root = big - ecc - rol; // so far in, there is no need to look for the rim's nearest point
            if ( r < 0.75 * root )
            {
                d_rim = r - root;
                n = own / max( r, 1e-4 );
            }
            else
                d_rim = rimAway( own, lobes, big, ecc, rol, n );
            n_rim = rot2( -a ) * n;
            if ( d_rim < 0.0 )
            {
                hit = k;
                if ( k > 0 )
                { // its hollow: a round wall with rollers standing out of it
                    float part = 6.2831853 / lobes, th = atan( own.y, own.x );
                    float j = floor( th / part + 0.5 );
                    vec2  mid = big_before * vec2( cos( j * part ), sin( j * part ) );
                    float d_rol = length( own - mid ) - rol, d_out = big_before + 2.0 * e_before - rol - r;
                    d_wall = smin( d_out, d_rol, 0.012 );
                    vec2 nr = d_rol < d_out ? ( own - mid ) / max( length( own - mid ), 1e-4 ) : -own / max( r, 1e-4 );
                    n_wall = rot2( -a ) * nr;
                    // a pocket ends where a roller touches the wheel: on the line from the roller to the rolling point
                    vec2  roll = rot2( a ) * ( lobes * e_before * vec2( cos( turn_it ), sin( turn_it ) ) );
                    vec2  s1 = mid - roll, s2 = own - roll;
                    float side = s1.x * s2.y - s1.y * s2.x > 0.0 ? 0.0 : -1.0;
                    pocket = j + side;
                    along = th / part - pocket - 0.5;
                    pocket = mod( pocket + lobes, lobes );
                }
                break;
            }
        }
        d_before = d_rim;
        n_before = n_rim;
        a_before = a;
        e_before = ecc;
        big_before = big;
        d_rim = 1.0;
    }
    vec3  col = vec3( 0.0 );
    float fk = float( hit ), warm = ( hit & 1 ) == 0 ? 0.0 : 1.0;
    if ( hit > 0 && d_wall > 0.0 )
    {
        // a pocket: its filling is pressed together between the two rims
        float who = pocket + 13.0 * fk, room = max( d_wall + d_before, 1e-4 ), v = d_wall / room;
        vec2  own = vec2( hash11( who + 0.31 ), hash11( 1.7 * who + 5.1 ) );
        float len = 6.2831853 * big_before / lobes;
        vec3  tint = hash11( 3.1 * who + 0.7 ) < 0.5 ? famCol( fract( fh + 0.5 ), hash11( who + 2.0 ) )
                                                     : famCol( fract( fh + 0.36 ), hash11( who + 4.0 ) );
        col = skin( own + vec2( 0.9 * along * len, 0.2 * ( v - 0.5 ) ), 1.8, tint, 0.68 ) * 1.12;
        float bulge = 4.0 * v * ( 1.0 - v );
        col *= 0.35 + ( 0.8 + 0.4 * clamp( audioSwell, 0.0, 1.0 ) ) * sqrt( max( bulge, 0.0 ) );
        vec2 up = mix( n_before, -n_wall, v );
        col *= 1.0 + 0.45 * dot( -up, Lamp ) * ( 2.0 * v - 1.0 );
        col *= 0.3 + 0.7 * smoothstep( 0.0, 0.035, room );
        col *= 0.4 + 0.6 * smoothstep( 0.0, 0.02, d_wall + 0.004 ) * smoothstep( 0.0, 0.02, d_before + 0.004 );
    }
    else
    {
        // a ring, or the wheel in the middle: the world turns with it
        vec2 own = rot2( a ) * q;
        vec3 tint = warm < 0.5 ? famLight( fh, 0.3, 0.5 ) : famCol( fract( fh + 0.03 ), 0.6 ) * 0.62;
        col = skin( vec2( hash11( fk + 0.2 ), hash11( fk + 7.7 ) ) + 0.85 * own, 1.7, tint, 0.62 )
              * ( warm < 0.5 ? 1.05 : 0.85 );
        float in1 = -d_rim, in2 = hit > 0 ? -d_wall : 1.0, wide = 0.0095;
        col *= 1.0 + 0.95 * dot( n_rim, Lamp ) * exp( -pow( in1 / wide, 2.0 ) )
               + 0.95 * dot( n_wall, Lamp ) * exp( -pow( in2 / wide, 2.0 ) );
        col *= 0.12 + 0.88 * smoothstep( 0.0, 2.2 * px, min( in1, in2 ) );
        if ( hit == 0 )
        {
            float hub = length( own ) - 0.4 * inner;
            col *= 1.0 - 0.7 * exp( -abs( hub ) / 0.005 );
        }
    }
    finish( col );
}
