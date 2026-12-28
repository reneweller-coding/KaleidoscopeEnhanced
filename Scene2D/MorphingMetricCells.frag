#version 330 core
/*****************************************************************************\
 *                              MorphingMetricCells.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MORPHING METRIC CELLS: every place belongs to the nearest of some wandering points, but what "near" means keeps
 *  changing.
 *
 *  Measured by the way along streets a circle is a diamond, measured as the bird flies it is round, measured by the
 *  longer of two sides it is a square; here the measure glides from one to the other, and it differs from place to
 *  place.  And every point pulls with a weight of its own that comes and goes: borders bend into arcs, a strong
 *  cell bulges over its neighbours, and small ones open as a diamond, a disc or a square in the middle of a large
 *  one and are swallowed again.  Lines of equal distance stand as broad steps in every cell, so the measure itself
 *  can be seen.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance   -> the points' ways and the steps that run outward (integrated)
 *    audioSwell     -> how much the weights differ: from even cells to large ones with small ones in them
 *    audioBassSlow  -> how high the steps are
 *
 *  Knobs: sizeP (the cells' size), stepsP (how many steps a cell has), pairP (how far the colours lie apart), hueP.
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
uniform float stepsP; ///< Steps knob: how many steps a cell has.
uniform float pairP;  ///< Pair knob: how far the colours lie apart.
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

/**  The length of a way in the measure in force.
 *
 * @param v  The way. (in)
 * @param e  The measure: 1 along streets, 2 as the bird flies, above it nearer and nearer to the longer side. (in)
 *
 * @return
 *   The length.
 **/
float lengthIn( vec2 v, float e )
{
    vec2  a = abs( v );
    float m = max( max( a.x, a.y ), 1e-5 );
    a /= m;
    return m * pow( pow( max( a.x, 1e-4 ), e ) + pow( max( a.y, 1e-4 ), e ), 1.0 / e );
}

/**  The slope of that length.
 *
 * @param v  The way. (in)
 * @param e  The measure. (in)
 *
 * @return
 *   How the length grows along x and along y.
 **/
vec2 slopeIn( vec2 v, float e )
{
    float l = max( lengthIn( v, e ), 1e-5 );
    vec2  a = pow( max( abs( v ) / l, 1e-4 ), vec2( e - 1.0 ) );
    return vec2( v.x < 0.0 ? -a.x : a.x, v.y < 0.0 ? -a.y : a.y );
}

/**  One of the wandering points.
 *
 * @param c  Its home in the lattice. (in)
 *
 * @return
 *   xy its place, z how steeply distance counts from it, w its handicap.
 **/
vec4 pointAt( vec2 c )
{
    vec2  h = hash22( c + 11.0 ), g = hash22( c + 53.0 );
    float t = 0.17 * sceneTime + 0.3 * audioAdvance;
    vec2  at = c + 0.5
               + 0.34
                     * vec2( cos( t * ( 0.6 + 0.5 * h.x ) + 6.2831853 * h.y ),
                             sin( t * ( 0.6 + 0.5 * g.x ) + 6.2831853 * g.y ) );
    float wide = 0.6 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    float w = sin( 0.8 * t + 6.2831853 * fract( 17.0 * h.x ) );
    return vec4( at, 1.0 + 0.3 * wide * ( g.x - 0.5 ), wide * ( 0.42 + 0.42 * w ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float many = 3.4 - 0.9 * clamp( sizeP, 0.0, 1.0 ); // points over the screen's height
    float turn = 0.3 + 0.012 * sceneTime;
    vec2  s = screenP();
    vec2  q = rot2( -turn ) * s * many + vec2( 0.05, 0.03 ) * sceneTime + vec2( 0.05, -0.07 ) * audioAdvance;
    // the measure here and now
    float m = 0.5
              + 0.5
                    * sin( 1.7 * dot( s, vec2( 0.8, 0.6 ) ) - 0.16 * sceneTime - 0.21 * audioAdvance
                           + 0.7 * sin( 2.1 * s.y + 0.07 * sceneTime ) );
    float e = m < 0.5 ? mix( 1.0, 2.0, smoothstep( 0.08, 0.5, m ) )
                      : mix( 2.0, 9.0, pow( smoothstep( 0.5, 0.95, m ), 2.0 ) );
    vec2  base = floor( q ), n = base;
    float first = 1e3, second = 1e3;
    vec4  a = vec4( 0.0 ), b = vec4( 0.0 );
    for ( int i = 0; i < 25; ++i )
    {
        vec2  c = base + vec2( float( i - i / 5 * 5 ), float( i / 5 ) ) - 2.0;
        vec4  w = pointAt( c );
        float d = lengthIn( q - w.xy, e ) * w.z + w.w;
        if ( d < first )
        {
            second = first;
            b = a;
            first = d;
            a = w;
            n = c;
        }
        else if ( d < second )
        {
            second = d;
            b = w;
        }
    }
    vec2  va = q - a.xy, vb = q - b.xy, ga = slopeIn( va, e ) * a.z, gb = slopeIn( vb, e ) * b.z;
    vec2  to_wall = ga - gb;
    float deep = ( second - first ) / max( length( to_wall ), 0.35 );
    float far = lengthIn( va, e );
    float who = hash21( n + 5.0 ), kind = floor( 3.99 * fract( who * 29.0 ) );
    float fh = famHue(), px = many / resolution.y, apart = 0.2 + 0.3 * clamp( pairP, 0.0, 1.0 );
    // the steps: broad rings in the measure, running outward
    float broad = 0.27 - 0.1 * clamp( stepsP, 0.0, 1.0 );
    float run = far / broad - 0.16 * sceneTime - 0.3 * audioAdvance + 5.0 * fract( who * 13.0 );
    float part = fract( run ), two = mod( run, 2.0 );
    float blur = min( px * length( ga ) / broad, 0.3 ); // the rings' borders, a pixel broad
    float off = abs( two - 1.5 ), odd = smoothstep( 0.5 + blur, 0.5 - blur, min( off, 2.0 - off ) );
    float uv_scale = 0.2;
    vec3  photo = richOf( vec2( fract( who * 17.3 ), fract( who * 91.7 ) )
                              + rot2( 6.2831853 * fract( who * 41.3 ) ) * va * uv_scale,
                          clamp( log2( 1024.0 * uv_scale * px ) + 0.4, 0.4, 5.0 ) );
    float lum = luma( photo );
    vec3  tint = kind < 0.5 ? famLight( fh, 0.5, 0.7 ) : kind < 1.5 ? famCol( fh, 0.2 )
                                                     : kind < 2.5   ? famCol( fract( fh + apart ), 0.5 )
                                                                    : famCol( fract( fh + 0.5 * apart ), 0.8 ) * 0.8;
    vec3  deep_tint = kind < 0.5 ? famCol( fract( fh + apart ), 0.4 ) : kind < 1.5 ? famLight( fh, 0.4, 0.6 )
                                                                    : kind < 2.5   ? famCol( fh, 0.1 )
                                                                                   : famCol( fract( fh + apart ), 0.7 );
    vec3  col = mix( mix( photo, tint * ( 0.22 + 1.25 * lum ), 0.6 ),
                     mix( photo, deep_tint * ( 0.22 + 1.25 * lum ), 0.75 ) * 0.42, odd );
    vec2  lamp = vec2( -0.6, 0.8 );
    vec2  up = rot2( turn ) * ga / max( length( ga ), 1e-3 );
    float high = 0.5 + 0.6 * clamp( audioBassSlow, 0.0, 1.0 );
    float w1 = 0.13;
    float lip = ( 1.0 - smoothstep( 0.0, w1, part ) ) + smoothstep( 1.0 - w1, 1.0, part );
    col *= 1.0 + high * dot( up, lamp ) * lip * ( 0.8 - 1.3 * odd );
    col *= 1.0 + 0.28 * dot( up, lamp );
    vec2  wn = rot2( turn ) * to_wall / max( length( to_wall ), 1e-3 );
    float bev = 1.0 - smoothstep( 0.03, 0.1, deep );
    col *= 1.0 + 0.5 * bev * dot( wn, lamp );
    col *= 0.55 + 0.45 * smoothstep( 0.0, 0.13, deep );
    float gap = 0.022;
    col = mix( famCol( fh, 0.4 ) * 0.04, col, smoothstep( gap - px, gap + px, deep ) );
    finish( col );
}
