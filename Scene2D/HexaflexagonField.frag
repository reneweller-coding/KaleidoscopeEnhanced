#version 330 core
/*****************************************************************************\
 *                              HexaflexagonField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HEXAFLEXAGON FIELD: a plane of paper hexagons, each of them a hexaflexagon.
 *
 *  Its six triangles pinch together into a star of three wings, stand upright back to back, and open again out of
 *  the middle with another face.  The pinch is the true one: every triangle stays an equilateral triangle, three
 *  corners meet on the axis, three swing half way down, and seen from above only two radii change -- so the place
 *  on the paper follows from two lines of algebra.  Each face is an exact six-fold star of the photo's world, and
 *  three colours of paper take turns as in the real toy.  Under the sheet lies a second one that flexes in the
 *  pauses of the first.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flexing (integrated)
 *    audioBassSlow   -> how far the resting hexagons are already bent
 *    audioSwell      -> how wide the paper's bent facets catch the light
 *
 *  Knobs: sizeP (the hexagons' size), waveP (the direction and length of the waves), restP (how long a face lies
 *  flat), hueP.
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
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float sizeP; ///< Size knob, 0..1.
uniform float waveP; ///< Wave knob.
uniform float restP; ///< Rest knob: how long a face lies flat.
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

/**  How far a hexagon has pinched.
 *
 * @param id     The hexagon. (in)
 * @param shift  The sheet's own delay in rounds. (in)
 * @param face   The number of the face that lies up. (out)
 * @param up     1: the middle stands high, -1: it lies low. (out)
 *
 * @return
 *   The radius of the three corners that meet on the axis: 1 flat, 0 pinched.
 **/
float pinchOf( vec2 id, float shift, out float face, out float up )
{
    float w = 6.2831853 * clamp( waveP, 0.0, 1.0 );
    vec2  c = id * vec2( 1.5, 0.8660254 );
    float run = 0.125 * sceneTime + 0.13 * audioAdvance + 3.0 * startSeed.x + shift;
    run += 0.19 * dot( c, vec2( cos( w ), sin( w ) ) ) + 0.12 * sin( 0.9 * c.x - 0.4 * c.y )
           + 0.16 * hash21( id + 3.7 );
    float n = floor( run ), f = run - n;
    float rest = 0.06 + 0.22 * clamp( restP, 0.0, 1.0 );
    float s = clamp( ( f - rest ) / ( 1.0 - rest ), 0.0, 1.0 );
    s = mix( s, s * s * ( 3.0 - 2.0 * s ), 0.6 );
    bool second = s > 0.5;
    face = second ? float( int( n ) + 1 ) : n;
    up = second ? -1.0 : 1.0;
    float bent = 0.03 + 0.15 * clamp( audioBassSlow, 0.0, 1.0 ); // a face at rest is never quite flat
    float a = abs( cos( 3.14159265 * s ) );
    bent *= smoothstep( 0.0, 0.1, f ) * smoothstep( 1.0, 0.9, f ); // but it is where high and low change places
    return min( a, 1.0 - bent * smoothstep( 0.0, 0.5, a ) );
}

/**  The three-winged star at a place: where on the paper it is.
 *
 * @param q      The place from the hexagon's middle. (in)
 * @param a      The radius of the meeting corners. (in)
 * @param up     1: the middle stands high, -1: it lies low. (in)
 * @param n      The paper's normal there. (out)
 * @param flat2  The place on the flat paper, folded into one of its six triangles. (out)
 *
 * @return
 *   How far inside the paper's rim the place lies (negative: beside it).
 **/
float starAt( vec2 q, float a, float up, out vec3 n, out vec2 flat2 )
{
    a = max( a, 0.045 );
    // the three far corners' radius and depth from the triangles' sides, all of length 1
    float ha = sqrt( max( 1.0 - a * a, 0.0 ) );
    float tilt = atan( 2.0 * ha, a ) - acos( clamp( 1.0 / sqrt( 4.0 - 3.0 * a * a ), -1.0, 1.0 ) );
    float b = cos( tilt ), hb = sin( tilt );
    float ang = atan( q.y, q.x ), r = length( q );
    float k = floor( ang / 1.0471976 );
    float i = k - 2.0 * floor( 0.5 * k );
    float ang_a = 1.0471976 * ( i < 0.5 ? k : k + 1.0 ), ang_b = 1.0471976 * ( i < 0.5 ? k + 1.0 : k );
    vec2  ea = vec2( cos( ang_a ), sin( ang_a ) ), eb = vec2( cos( ang_b ), sin( ang_b ) );
    float away = abs( ang - ang_a );
    vec2  m = r * vec2( cos( away ), sin( away ) );
    float v = m.y / ( 0.8660254 * b ), u = ( m.x - 0.5 * b * v ) / a;
    flat2 = u * vec2( 1.0, 0.0 ) + v * vec2( 0.5, 0.8660254 );
    vec3 pa = vec3( a * ea, -up * ha ), pb = vec3( b * eb, -up * hb );
    n = normalize( cross( pa, pb ) );
    if ( n.z < 0.0 )
        n = -n;
    float reach = 0.8660254 * a * b / length( a * vec2( 1.0, 0.0 ) - b * vec2( 0.5, 0.8660254 ) );
    return ( 1.0 - u - v ) * reach;
}

/**  The paper of one sheet.
 *
 * @param flat2  The place on the flat paper. (in)
 * @param face   The face's number. (in)
 * @param id     The hexagon. (in)
 * @param n      The paper's normal. (in)
 * @param fh     The family's hue. (in)
 * @param lod    The picture's mip level. (in)
 *
 * @return
 *   The lit paper.
 **/
vec3 paperOf( vec2 flat2, float face, vec2 id, vec3 n, float fh, float lod )
{
    float who = hash21( id + vec2( 7.3 * face, 1.1 * face ) + 0.5 );
    float kind = face + id.y; // three kinds, no two neighbours alike
    kind = kind - 3.0 * floor( kind / 3.0 );
    vec2 own = vec2( hash21( vec2( who, 23.7 ) ), hash21( vec2( who, 71.3 ) ) );
    vec3 photo = richOf( own + 0.42 * rot2( 6.2831853 * hash21( vec2( who, 5.9 ) ) ) * flat2, lod );
    photo /= 1.0 + 0.28 * luma( photo );
    float l = luma( photo );
    vec3  tint = kind < 0.5 ? famCol( fh, 0.4 ) : kind < 1.5 ? famCol( fract( fh + 0.46 ), 0.6 )
                                                             : famLight( fract( fh + 0.12 ), 0.5, 0.72 );
    vec3  c = mix( photo, tint * ( 0.16 + 1.25 * l ), 0.56 ) * ( kind < 0.5 ? 0.92 : kind < 1.5 ? 0.85
                                                                                                : 1.05 );
    float lit = dot( n, Lamp ) / Lamp.z;
    c *= clamp( 0.34 + 0.66 * lit + ( 0.25 + 0.35 * clamp( audioSwell, 0.0, 1.0 ) ) * ( lit - 1.0 ), 0.30, 1.75 );
    // the creases, and a white core at the paper's rim
    float px = 1.5 * exp2( lod ) / 1024.0;
    float crease = min( flat2.y, 0.8660254 * flat2.x - 0.5 * flat2.y );
    c *= 0.62 + 0.38 * smoothstep( 0.0, 0.03 + px, crease );
    return c;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float many = 1.0 / ( 0.205 + 0.085 * clamp( sizeP, 0.0, 1.0 ) ); // hexagon radii over the screen's height
    vec2  x = rot2( 0.21 + 0.05 * sin( 0.021 * sceneTime + 6.28 * startSeed.y ) ) * p * many
              + vec2( 0.055, 0.032 ) * sceneTime + 9.0 * startSeed.xy;
    float fh = famHue(), px = many / resolution.y;
    float lod = clamp( log2( 1024.0 * 0.42 * many / resolution.y ) + 0.4, 0.5, 5.0 );
    // the sheet below, half a round late, a little smaller
    vec2  id, f2;
    vec3  n;
    float face, up;
    vec2  xb = x + vec2( 0.05, -0.07 );
    vec2  q = hexCell( xb, id );
    float a = pinchOf( id, 0.5, face, up );
    float in2 = starAt( q / 0.97, a, up, n, f2 );
    vec3  low = paperOf( f2, float( int( face ) + 1 ), id + 31.0, n, fh, lod + 0.5 ) * 0.72;
    vec3  col = famCol( fract( fh + 0.5 ), 0.2 ) * 0.09;
    col = mix( col, low, smoothstep( -px, px, in2 ) );
    // the shadow the upper sheet throws on it
    vec2  id_s;
    vec2  qs = hexCell( x - rot2( 0.21 ) * vec2( 0.13, -0.17 ), id_s );
    float face_s, up_s;
    float a_s = pinchOf( id_s, 0.0, face_s, up_s );
    vec3  n_s;
    vec2  f_s;
    col *= 0.36 + 0.64 * smoothstep( 0.05, -0.16, starAt( qs, a_s, up_s, n_s, f_s ) );
    // the upper sheet
    q = hexCell( x, id );
    a = pinchOf( id, 0.0, face, up );
    float in1 = starAt( q, a, up, n, f2 );
    vec3  top = paperOf( f2, face, id, n, fh, lod );
    top = mix( top, famLight( fh, 0.5, 0.8 ) * ( 0.55 + 0.5 * dot( n, Lamp ) ),
               0.75 * smoothstep( 0.03 + px, 0.01, in1 ) );
    col = mix( col, top, smoothstep( -px, px, in1 ) );
    finish( col );
}
