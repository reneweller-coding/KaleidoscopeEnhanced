#version 330 core
/*****************************************************************************\
 *                              IceRayLattice.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ICE RAY LATTICE: the windows with cracked-ice lattices, as a window that never comes to rest.
 *
 *  A pane is split by a slanted lead bar, each part by another across it, and once more, down to a handful of
 *  corners.  The bars glide: in every pane they come out of one side, cross it and go into the other, so on one
 *  side the glass is pressed to a splinter and gone while on the other a new piece opens, at all three sizes at
 *  once and in every pane its own way.  A bar's two ends run at slightly different times, which gives the slant,
 *  the triangles and the kites.  Every piece of glass keeps its colour and its piece of the photo's world for life;
 *  a light stands behind the window.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance   -> the bars' glide (integrated)
 *    audioSwell     -> how strongly the bars slant
 *    audioBassSlow  -> how thick the lead is
 *
 *  Knobs: sizeP (the panes' size), manyP (how many pieces a pane has), pairP (how far the glasses' colours lie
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

uniform float sizeP; ///< Size knob, 0..1.
uniform float manyP; ///< Many knob: how many pieces a pane has.
uniform float pairP; ///< Pair knob: how far the glasses' colours lie apart.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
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

/**  A corner of the great panes: it wanders on a small orbit.
 *
 * @param c  The corner's place in the lattice. (in)
 *
 * @return
 *   Where it is now.
 **/
vec2 cornerAt( vec2 c )
{
    vec2 h = hash22( c + 71.0 ) * 6.2831853;
    return c + 0.27 * vec2( cos( 0.13 * sceneTime + h.x ), sin( 0.11 * sceneTime + h.y ) );
}

/**  On which side of a line a place lies, and how far.
 *
 * @param q  The place. (in)
 * @param a  The line's one point. (in)
 * @param b  The line's other point. (in)
 *
 * @return
 *   The distance, above zero to the left of the way from a to b.
 **/
float sideOf( vec2 q, vec2 a, vec2 b )
{
    vec2 e = b - a;
    return ( e.x * ( q.y - a.y ) - e.y * ( q.x - a.x ) ) / max( length( e ), 1e-4 );
}

/**  How far along its two rails a gliding bar stands.
 *
 * @param k     The bar's number. (in)
 * @param name  The pane's name. (in)
 * @param run   The pane's clock, in bars. (in)
 * @param many  How many bars the pane holds. (in)
 *
 * @return
 *   The places on the one rail and on the other, 0..1.
 **/
vec2 barAt( int k, float name, float run, float many )
{
    float lean = 0.62 + 0.3 * clamp( audioSwell, 0.0, 1.0 );
    vec2  h = hash22( vec2( float( k ) * 1.37 + 0.5, 97.0 * name + 3.0 ) ) - 0.5;
    return clamp( ( float( k ) + 0.5 + lean * h - run ) / many, 0.0, 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float big = 1.95 - 0.5 * clamp( sizeP, 0.0, 1.0 ); // great panes over the window's height
    float lean = 0.25 + 0.011 * sceneTime;
    vec2  q = rot2( -lean ) * screenP() * big + vec2( 0.03, 0.02 ) * sceneTime + vec2( 0.06, -0.05 ) * audioAdvance;
    float px = big / resolution.y;
    // the great pane round this place
    vec2 base = floor( q ), a, b, c, d, cell = base;
    for ( int i = 0; i < 9; ++i )
    {
        vec2 t = base + vec2( float( i - i / 3 * 3 ), float( i / 3 ) ) - 1.0;
        a = cornerAt( t );
        b = cornerAt( t + vec2( 1.0, 0.0 ) );
        c = cornerAt( t + vec2( 1.0, 1.0 ) );
        d = cornerAt( t + vec2( 0.0, 1.0 ) );
        if ( sideOf( q, a, b ) >= 0.0 && sideOf( q, b, c ) >= 0.0 && sideOf( q, c, d ) >= 0.0
             && sideOf( q, d, a ) >= 0.0 )
        {
            cell = t;
            break;
        }
    }
    float name = hash21( cell + 7.0 );
    float lead = 0.021 + 0.017 * clamp( audioBassSlow, 0.0, 1.0 );
    // the nearest bar: how far beyond its edge, how thick it is, and the way from it
    float near1 = 1e3, thick = lead, over = 0.0;
    vec2  from = vec2( 0.0, 1.0 );
    vec2  v0 = a, v1 = b;
    for ( int i = 0; i < 4; ++i )
    {
        vec2  s = i == 0 ? a : i == 1 ? b
                           : i == 2   ? c
                                      : d,
              e = i == 0 ? b : i == 1 ? c
                           : i == 2   ? d
                                      : a;
        float w = sideOf( q, s, e );
        if ( w - lead < near1 )
        {
            near1 = w - lead;
            thick = lead;
            over = w;
            from = normalize( vec2( s.y - e.y, e.x - s.x ) + 1e-6 );
        }
    }
    vec2 mid = 0.25 * ( a + b + c + d );
    for ( int l = 0; l < 3; ++l )
    {
        float many = ( l == 0 ? 1.35 : l == 1 ? 1.2
                                              : 0.95 )
                     + 0.5 * clamp( manyP, 0.0, 1.0 ) + 0.3 * fract( name * 53.0 );
        float own = lead * ( l == 0 ? 0.8 : l == 1 ? 0.62
                                                   : 0.48 );
        float run = ( 0.10 - 0.012 * float( l ) ) * sceneTime + 0.17 * audioAdvance + 19.0 * fract( name * 31.7 );
        int   k = int( floor( run ) ) - 1;
        vec2  t0 = vec2( 0.0 ), t1 = vec2( 1.0 );
        int   piece = k;
        for ( int i = 0; i < 6; ++i )
        { // between which two bars?
            vec2 t = barAt( k + i, name, run, many );
            if ( sideOf( q, mix( a, b, t.x ), mix( d, c, t.y ) ) > 0.0 )
            {
                t1 = t;
                break;
            }
            t0 = t;
            piece = k + i + 1;
        }
        vec2  p0 = mix( a, b, t0.x ), p1 = mix( a, b, t1.x ), p2 = mix( d, c, t1.y ), p3 = mix( d, c, t0.y );
        float w0 = -sideOf( q, p0, p3 ), w1 = sideOf( q, p1, p2 );
        // a bar swells as it leaves the pane's side, and thins again before the other
        vec2  m0 = min( t0, 1.0 - t0 ), m1 = min( t1, 1.0 - t1 );
        float own0 = own * smoothstep( 0.0, 0.2, max( m0.x, m0.y ) ) + 1e-4,
              own1 = own * smoothstep( 0.0, 0.2, max( m1.x, m1.y ) ) + 1e-4;
        if ( w0 - own0 < near1 )
        {
            near1 = w0 - own0;
            thick = own0;
            over = w0;
            from = normalize( vec2( p3.y - p0.y, p0.x - p3.x ) + 1e-6 );
        }
        if ( w1 - own1 < near1 )
        {
            near1 = w1 - own1;
            thick = own1;
            over = w1;
            from = normalize( vec2( p1.y - p2.y, p2.x - p1.x ) + 1e-6 );
        }
        name = hash21( vec2( float( piece ) * 0.73 + 0.5, 61.0 * name + 1.7 ) );
        // the piece, a quarter turned: the next bars cross it the other way
        a = p1;
        b = p2;
        c = p3;
        d = p0;
        mid = 0.25 * ( a + b + c + d );
    }
    float fh = famHue(), apart = 0.16 + 0.3 * clamp( pairP, 0.0, 1.0 );
    float uv_scale = 0.42;
    vec3  photo = richOf( vec2( fract( name * 17.3 ), fract( name * 91.7 ) )
                              + rot2( 6.2831853 * fract( name * 41.3 ) ) * ( q - mid ) * uv_scale,
                          clamp( log2( 1024.0 * uv_scale * px ) + 0.5, 0.5, 5.0 ) );
    float lum = luma( photo ), pick = fract( name * 7.31 );
    vec3  tint = pick < 0.34 ? famCol( fh, 0.2 ) : pick < 0.6 ? famCol( fract( fh + apart ), 0.5 )
                                               : pick < 0.8   ? famLight( fh, 0.6, 0.7 )
                                                              : famCol( fract( fh + 0.5 * apart ), 0.8 ) * 0.42;
    // the light behind: broad and slow, brighter where the photo's world is
    float back = luma( imgLod( 0.35 * screenP() + 0.5 + vec2( 0.013, 0.009 ) * sceneTime, 6.0 ) );
    vec3  col = mix( photo, tint * ( 0.25 + 1.25 * lum ), 0.62 ) * ( 0.75 + 0.7 * back );
    col *= 0.62 + 0.5 * smoothstep( 0.0, 0.16, near1 ); // the glass is darker at the lead
    float edge = 1.0 - smoothstep( 0.0, 0.02, near1 );
    vec2  lamp = vec2( -0.6, 0.8 );
    col *= 1.0 + 0.55 * edge * -dot( rot2( lean ) * from, lamp );
    // the lead: round, and lit from the upper left
    float round1 = clamp( 1.0 - over / thick, 0.0, 1.0 );
    vec3  bar = famLight( fh, 0.5, 0.6 )
                * ( 0.12 + 0.3 * round1 + 0.75 * max( dot( rot2( lean ) * from, lamp ), 0.0 ) * ( 1.0 - round1 ) );
    col = mix( bar, col, smoothstep( -px, px, near1 ) );
    finish( col );
}
