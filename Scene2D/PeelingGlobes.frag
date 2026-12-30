#version 330 core
/*****************************************************************************\
 *                              PeelingGlobes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PEELING GLOBES: globes that are peeled like an orange, each in one long ribbon.
 *
 *  The ribbon loosens and stretches into an open helix, so that one looks through between its turns at its other
 *  side, at the smaller globe inside and at the globes behind; then it winds itself up again without a gap.  Two
 *  layers of globes, close together, every one in another state and with its axis another way, sliding past each
 *  other.  A ray meets a stretched globe twice; whether there is paper at either place is one number -- the turns
 *  counted from pole to pole minus the angle round the axis.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance  -> the peeling and winding up (integrated)
 *    audioPhase    -> the globes' turning (integrated)
 *    audioSwell    -> how far the helices stretch
 *    audioBassSlow -> how large the globes inside are
 *
 *  Knobs: sizeP (the globes' size), turnsP (how many turns a ribbon has), coreP (the inner globes' size), hueP.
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

uniform float sizeP;  ///< Size knob, 0..1.
uniform float turnsP; ///< Turns knob: how many turns a ribbon has, 0..1.
uniform float coreP;  ///< Fold core class knob of the 3D chain, 0..1.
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
const vec3   Lamp = vec3( -0.50, 0.60, 0.624 ); ///< The direction to the lamp.
const float  Pi = 3.14159265;                   ///< Pi.

/**  The ribbon on a globe: how far a place is from its middle line.
 *
 * @param h      The place on the unit globe, the third coordinate along its axis. (in)
 * @param turns  The ribbon's turns from pole to pole. (in)
 * @param spin   The globe's turn. (in)
 * @param share  How much of the surface the ribbon covers. (in)
 * @param along  How far along the ribbon the place is, in turns. (out)
 *
 * @return
 *   -1..1 on the ribbon from edge to edge; beyond that it is open.
 **/
float ribbonAt( vec3 h, float turns, float spin, float share, out float along )
{
    float lat = asin( clamp( h.z, -1.0, 1.0 ) ) / Pi + 0.5;
    float g = turns * lat - ( atan( h.y, h.x ) + spin ) / ( 2.0 * Pi );
    float f = g - floor( g );
    along = turns * lat - f;
    return ( 2.0 * f - 1.0 ) / share;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float R = 0.175 + 0.05 * clamp( sizeP, 0.0, 1.0 );
    float turns = 3.0 + floor( 2.99 * clamp( turnsP, 0.0, 1.0 ) );
    float run = 0.27 * sceneTime + 0.36 * audioAdvance + 6.28 * startSeed.x;
    float most = 0.75 + 0.25 * clamp( audioSwell, 0.0, 1.0 );
    float core = R * ( 0.40 + 0.12 * clamp( coreP, 0.0, 1.0 ) + 0.10 * clamp( audioBassSlow, 0.0, 1.0 ) );
    float apart = 2.02 * R;
    float best = -1e3, what = 0.0, best_across = 0.0, best_along = 0.0, best_who = 0.0, best_share = 1.0,
          best_spin = 0.0, best_z = 0.0;
    vec3  best_n = vec3( 0.0, 0.0, 1.0 ), best_h = vec3( 0.0 ), best_u = vec3( 0.0 ), best_v = vec3( 0.0 ),
          best_a = vec3( 0.0 );
    vec2  best_ab = vec2( 1.0 ), best_p = vec2( 0.0 );
    for ( int layer = 0; layer < 2; ++layer )
    {
        float lay = float( layer );
        vec2  drift = ( layer == 0 ? vec2( 0.034, 0.021 ) : vec2( -0.013, 0.018 ) ) * sceneTime + 9.0 * startSeed.yz
                      + vec2( 0.0, 0.9 * lay );
        vec2  x = rot2( 0.24 ) * p + drift;
        vec2  l = vec2( x.x - 0.57735027 * x.y, 1.1547005 * x.y ) / apart, c0 = floor( l + 0.5 );
        float zc = layer == 0 ? 0.0 : -1.75 * R;
        for ( int k = 0; k < 7; ++k )
        {
            vec2  j = c0 + ( k == 0 ? vec2( 0.0 ) : k == 1 ? vec2( 1.0, 0.0 )
                                                : k == 2   ? vec2( -1.0, 0.0 )
                                                : k == 3   ? vec2( 0.0, 1.0 )
                                                : k == 4   ? vec2( 0.0, -1.0 )
                                                : k == 5   ? vec2( 1.0, -1.0 )
                                                           : vec2( -1.0, 1.0 ) );
            vec2  q = rot2( -0.24 ) * ( x - apart * vec2( j.x + 0.5 * j.y, 0.8660254 * j.y ) );
            float who = hash21( j + vec2( 57.0 * lay, 13.0 * lay ) + 0.5 ), h2 = hash21( vec2( who, 57.31 ) ),
                  h3 = hash21( vec2( who, 211.7 ) );
            float open1 = 0.5 - 0.5 * cos( run * ( 0.85 + 0.3 * h2 ) + 6.2831853 * h3 );
            open1 = open1 * open1 * ( 3.0 - 2.0 * open1 ) * most;
            float a = R * ( 1.0 + 0.52 * open1 ), b = R * ( 1.0 - 0.17 * open1 );
            if ( dot( q, q ) > a * a )
                continue;
            // the globe's axis and two directions across it
            float az = 6.2831853 * who + ( h2 - 0.5 ) * 0.16 * sceneTime, el = 0.15 + 0.5 * h3;
            vec3  n = vec3( cos( az ) * cos( el ), sin( az ) * cos( el ), sin( el ) );
            vec3  u = normalize( vec3( n.y, -n.x, 0.0 ) ), v = cross( n, u );
            vec3  o = vec3( dot( q, u.xy ) / b, dot( q, v.xy ) / b, dot( q, n.xy ) / a ),
                  d = vec3( u.z / b, v.z / b, n.z / a );
            float dd = dot( d, d ), od = dot( o, d ), disc = od * od - dd * ( dot( o, o ) - 1.0 );
            float share = 1.0 - 0.58 * open1;
            float spin = ( h3 < 0.5 ? 1.0 : -1.0 ) * ( ( 0.10 + 0.12 * h2 ) * sceneTime + 0.14 * audioPhase )
                         + 2.4 * open1;
            if ( disc > 0.0 )
            {
                float s = sqrt( disc );
                for ( int side = 0; side < 2; ++side )
                { // the near wall, then the far one from inside
                    float z = ( -od + ( side == 0 ? s : -s ) ) / dd;
                    if ( z + zc < best )
                        continue;
                    vec3  h = o + z * d;
                    float along, across = ribbonAt( h, turns, spin, share, along );
                    if ( abs( across ) > 1.0 )
                        continue;
                    best = z + zc;
                    what = side == 0 ? 0.0 : 1.0;
                    best_across = across;
                    best_along = along;
                    best_who = who;
                    best_share = share;
                    best_spin = spin;
                    best_z = z;
                    best_n = normalize( h.x / b * u + h.y / b * v + h.z / a * n );
                    best_h = h;
                    best_u = u;
                    best_v = v;
                    best_a = n;
                    best_ab = vec2( a, b );
                    best_p = q;
                }
            }
            float in2 = core * core - dot( q, q ); // the smaller globe inside
            if ( in2 > 0.0 && sqrt( in2 ) + zc > best )
            {
                float z = sqrt( in2 );
                best = z + zc;
                what = 2.0;
                best_who = who;
                best_share = share;
                best_spin = spin;
                best_z = z;
                best_n = vec3( q, z ) / core;
                best_h = vec3( dot( best_n, u ), dot( best_n, v ), dot( best_n, n ) );
                best_u = u;
                best_v = v;
                best_a = n;
                best_ab = vec2( a, b );
                best_p = q;
            }
        }
    }
    float fh = famHue(), px = 1.0 / resolution.y;
    float lod = clamp( log2( 1024.0 * 0.62 / ( 2.0 * R * resolution.y ) ) + 0.6, 0.5, 5.0 );
    vec3  photo = richOf( 0.5 * p + vec2( 0.011, -0.017 ) * sceneTime, lod + 1.5 );
    vec3  col = famCol( fract( fh + 0.5 ), 0.5 ) * ( 0.05 + 0.10 * luma( photo ) ); // far behind
    if ( best > -1e2 )
    {
        vec2  own = vec2( hash21( vec2( best_who, 37.0 ) ), hash21( vec2( best_who, 83.0 ) ) );
        float two = floor( 3.0 * hash21( vec2( best_who, 7.7 ) ) ); // three kinds of globes
        vec3  tint, n = best_n;
        if ( what < 1.5 )
        {
            photo = richOf( own + vec2( 0.30 * best_along, 0.11 * best_share * best_across ), lod );
            vec3 outer = two < 0.5   ? famCol( fh, 0.5 )
                         : two < 1.5 ? famLight( fract( fh + 0.08 ), 0.5, 0.72 )
                                     : mix( famCol( fract( fh + 0.46 ), 0.5 ), vec3( 1.0, 0.9, 0.7 ), 0.12 );
            vec3 inner = two < 0.5   ? mix( famCol( fract( fh + 0.46 ), 0.5 ), vec3( 1.0, 0.9, 0.7 ), 0.25 )
                         : two < 1.5 ? famCol( fract( fh + 0.40 ), 0.4 )
                                     : famLight( fh, 0.4, 0.45 );
            tint = what < 0.5 ? outer : inner;
        }
        else
        {
            float al, ac = ribbonAt( vec3( best_h.xy, -best_h.z ), 3.0, -1.7 * best_spin, 1.0, al );
            photo = richOf( own.yx + vec2( 0.22 * al, 0.13 * ac ), lod );
            tint = abs( ac ) < 0.5 ? famCol( fract( fh + 0.46 ), 0.5 ) : famLight( fh, 0.5, 0.8 );
        }
        photo /= 1.0 + 0.3 * luma( photo );
        col = mix( photo, tint * ( 0.17 + 1.2 * luma( photo ) ), 0.60 );
        if ( what > 0.5 && what < 1.5 )
            n = -n; // one sees the far wall's inner side
        float lit = max( dot( n, Lamp ), 0.0 );
        // inside, the ribbon's own shadow falls in stripes
        if ( what > 0.5 )
        {
            vec3  at = vec3( best_p, best_z );
            float a = best_ab.x, b = best_ab.y;
            vec3  o = vec3( dot( at, best_u ) / b, dot( at, best_v ) / b, dot( at, best_a ) / a );
            vec3  d = vec3( dot( Lamp, best_u ) / b, dot( Lamp, best_v ) / b, dot( Lamp, best_a ) / a );
            float dd = dot( d, d ), od = dot( o, d ), disc = max( od * od - dd * ( dot( o, o ) - 1.0 ), 0.0 );
            vec3  h = o + ( -od + sqrt( disc ) ) / dd * d;
            float al, ac = abs( ribbonAt( h, turns, best_spin, best_share, al ) ) * best_share;
            lit *= smoothstep( -0.10, 0.10, ac - best_share );
        }
        vec3  half1 = normalize( Lamp + vec3( 0.0, 0.0, 1.0 ) );
        float base = what < 0.5 ? 0.26 : what < 1.5 ? 0.20
                                                    : 0.34;
        col *= base + ( what < 0.5 ? 1.05 : 1.0 ) * lit + 0.10 * n.z;
        if ( what < 0.5 )
        {
            col += tint * 0.30 * pow( max( dot( n, half1 ), 0.0 ), 30.0 );
            col *= 0.45 + 0.55 * smoothstep( 0.0, 0.09, ( 1.0 - abs( best_across ) ) * best_share ); // the cut
            col += tint * 0.30 * smoothstep( 0.16, 0.05, ( 1.0 - abs( best_across ) ) * best_share )
                   * ( 1.0 - best_share ) * lit;
        }
        else
        {
            col *= 0.7 + 0.3 * smoothstep( 0.0, 0.10, ( 1.0 - abs( best_across ) ) * best_share );
        }
        col *= smoothstep( -2.7 * R, 0.55 * R, best ) * 0.80 + 0.28; // the lower layer lies in the upper one's shade
    }
    finish( col * 1.1 );
}
