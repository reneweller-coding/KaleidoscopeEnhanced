#version 330 core
/*****************************************************************************\
 *                              BoustrophedonBelts.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BOUSTROPHEDON BELTS: conveyor belts that wind to and fro across the whole plane as an ox ploughs, several side
 *  by side without a gap, every one running against its neighbours, and plates of the photo's world riding on them
 *  that fan out in the bends and close up again on the straights.
 *
 *  Where one bundle turns back the bends of the next one nest between its own, like discs packed as closely as
 *  discs can be; small idlers turn in the gaps that are left.  Every place knows how far along its belt it lies
 *  (straights and quarter turns added up, measured on the belt's own middle line), so a plate keeps its length, its
 *  picture and its neighbours for ever, however many bends it goes through.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance, audioPhase -> the belts' run (integrated)
 *    audioSpectrumSlow        -> how long the plates are: every belt has a part of the sound of its own
 *    audioSwell               -> how high they stand
 *
 *  Knobs: lanesP (three to five belts side by side), runP (how long the straights are), sizeP (how broad a bundle
 *  is), hueP.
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

uniform float lanesP; ///< Lanes knob: three to five belts side by side.
uniform float runP;   ///< Run knob: how long the straights are.
uniform float sizeP;  ///< Size knob, 0..1.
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

const vec2  Lamp = vec2( -0.55, 0.835 ); ///< Where the light comes from.
const float Pi = 3.1415927;              ///< Half a turn.
const float Root3 = 1.7320508;           ///< From the pivots of one bundle to those of the next.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float broad = 0.36 + 0.12 * clamp( sizeP, 0.0, 1.0 ); // a bundle's breadth on the screen: the unit here
    float lean = 0.55 + 0.011 * sceneTime;
    vec2  p = ( rot2( lean ) * screenP() + vec2( 0.016, -0.012 ) * sceneTime ) / broad, lamp = rot2( lean ) * Lamp;
    float run = 0.2 * sceneTime + 0.18 * audioAdvance + 0.07 * audioPhase;
    float px = 1.0 / ( broad * resolution.y );
    float fh = famHue();
    float lanes = 3.0 + floor( 2.99 * clamp( lanesP, 0.0, 1.0 ) ), S = 0.35 + 0.55 * clamp( runP, 0.0, 1.0 );
    float wide = 2.0 * S + Root3, bundle = floor( p.x / wide + 0.5 ), x = p.x - wide * bundle,
          loop1 = 4.0 * S + 2.0 * Pi * 0.5;

    // on a straight, in a bend to the right or to the left, or in the gap between three bends
    float kind = 0.0, side = x < 0.0 ? -1.0 : 1.0;
    vec2  v = vec2( 0.0 ), pivot = vec2( 0.0 );
    if ( abs( x ) > S )
    {
        // the right-hand pivots lie on the odd lines between the rows, the left-hand ones on the even lines
        vec2 own = vec2( side * S, side > 0.0 ? 2.0 * floor( 0.5 * p.y ) + 1.0 : 2.0 * floor( 0.5 * p.y + 0.5 ) );
        vec2 other = vec2( side * ( S + Root3 ),
                           side > 0.0 ? 2.0 * floor( 0.5 * p.y + 0.5 ) : 2.0 * floor( 0.5 * p.y ) + 1.0 );
        vec2 a = vec2( x, p.y ) - own, b = vec2( x, p.y ) - other;
        if ( dot( a, a ) < 1.0 )
        {
            v = a;
            pivot = own;
            kind = side;
        }
        else if ( dot( b, b ) < 1.0 )
        {
            v = b;
            pivot = other;
            kind = -side;
            bundle += side;
        }
        else
            kind = 2.0;
    }
    vec3 col;
    if ( kind > 1.5 )
    {
        // the idler in the gap
        vec2  c1 = vec2( side * ( S + 0.5773503 ),
                         side > 0.0 ? 2.0 * floor( 0.5 * p.y + 0.5 ) : 2.0 * floor( 0.5 * p.y ) + 1.0 );
        vec2  c2 = vec2( side * ( S + 1.1547005 ),
                         side > 0.0 ? 2.0 * floor( 0.5 * p.y ) + 1.0 : 2.0 * floor( 0.5 * p.y + 0.5 ) );
        vec2  a = vec2( x, p.y ) - c1, b = vec2( x, p.y ) - c2, q = dot( a, a ) < dot( b, b ) ? a : b;
        float sgn = dot( a, a ) < dot( b, b ) ? 1.0 : -1.0, r = length( q ), d = 0.135 - r;
        col = skin( 0.2 * p, 2.4, famCol( fract( fh + 0.24 ), 0.3 ), 0.75 ) * 0.8;
        vec3 c = skin( vec2( 0.3, 0.7 ) + 0.5 * ( rot2( sgn * 5.0 * run ) * q ), 1.6, famLight( fh, 0.5, 0.7 ), 0.6 );
        c *= 1.0 + 0.9 * dot( q / max( r, 1e-3 ), lamp ) * smoothstep( 0.06, 0.13, r );
        c *= 1.0 - 0.7 * exp( -abs( r - 0.05 ) / 0.01 );
        col = mix( col, c * ( 0.15 + 0.85 * smoothstep( 0.0, 2.5 * px, d ) ), smoothstep( -px, px, d ) );
    }
    else
    {
        float off, way, r = 1.0, along; // beside the bundle's middle line (left of it +), and along it
        vec2  go;
        float row = floor( p.y ), odd = mod( row, 2.0 );
        if ( kind == 0.0 )
        {
            off = ( odd < 0.5 ? 1.0 : -1.0 ) * ( p.y - row - 0.5 );
            go = vec2( odd < 0.5 ? 1.0 : -1.0, 0.0 );
        }
        else
        {
            r = length( v );
            off = kind > 0.0 ? 0.5 - r : r - 0.5;
            go = kind > 0.0 ? vec2( -v.y, v.x ) / max( r, 1e-4 ) : vec2( v.y, -v.x ) / max( r, 1e-4 );
        }
        float lane = clamp( floor( ( off + 0.5 ) * lanes ), 0.0, lanes - 1.0 ), mid = ( lane + 0.5 ) / lanes - 0.5,
              rm = 1.0;
        if ( kind == 0.0 )
        {
            along = odd < 0.5 ? 0.5 * row * loop1 + x + S
                              : 0.5 * ( row - 1.0 ) * loop1 + 2.0 * S + Pi * ( 0.5 - mid ) + S - x;
        }
        else if ( kind > 0.0 )
        {
            rm = 0.5 - mid;
            along = 0.5 * ( pivot.y - 1.0 ) * loop1 + 2.0 * S + rm * ( atan( v.y, v.x ) + 0.5 * Pi );
        }
        else
        {
            rm = 0.5 + mid;
            along = 0.5 * ( pivot.y - 2.0 ) * loop1 + 4.0 * S + Pi * ( 0.5 - mid )
                    + rm * ( atan( v.y, -v.x ) + 0.5 * Pi );
        }
        float who = hash21( vec2( bundle, lane ) + 0.5 ), dir = mod( lane + bundle, 2.0 ) < 0.5 ? 1.0 : -1.0;
        way = dir * run * ( 0.8 + 0.5 * who );
        float       plate = loop1 / floor( loop1 / 0.62 + 0.5 ), u = ( along - way ) / plate, no = floor( u );
        float       a = ( u - no - 0.5 ) * plate * ( kind == 0.0 ? 1.0 : r / rm ), b = off - mid;
        float       loud = clamp( 1.5 * audioSpectrumSlow[int( 2.0 + 6.0 * lane )], 0.0, 1.0 );
        vec2 half1 = vec2( 0.5 * plate * ( kind == 0.0 ? 1.0 : r / rm ) * ( 0.84 + 0.13 * loud ), 0.5 / lanes - 0.011 );
        const float Round = 0.038;
        vec2        e = abs( vec2( a, b ) ) - half1 + Round;
        float       d = Round - length( max( e, 0.0 ) ) - min( max( e.x, e.y ), 0.0 );
        vec2        up = max( e, 0.0 ) + ( e.x > e.y ? vec2( 1e-3, 0.0 ) : vec2( 0.0, 1e-3 ) );
        up = up / length( up ) * vec2( a < 0.0 ? -1.0 : 1.0, b < 0.0 ? -1.0 : 1.0 );
        vec2  left = vec2( -go.y, go.x ), n = go * up.x + left * up.y;
        float id = hash21( vec2( no + 0.25, lane + 7.0 * bundle + 0.5 ) );
        // the belt itself, ribbed, in the plates' shadow
        float rib = 0.5 + 0.5 * cos( 2.0 * Pi * ( along - way ) * floor( 8.0 * loop1 ) / loop1 );
        col = famCol( fract( fh + ( dir > 0.0 ? 0.02 : 0.46 ) ), 0.4 ) * ( 0.42 + 0.28 * rib )
              * smoothstep( 0.0, 0.012, 0.5 / lanes - abs( b ) );
        // the plate
        vec3 tint = dir > 0.0
                        ? ( id < 0.55 ? famLight( fh, 0.5, 0.65 ) : famCol( fract( fh + 0.03 ), 0.6 ) * 0.85 )
                        : ( id < 0.55 ? famCol( fract( fh + 0.46 ), 0.4 ) : famCol( fract( fh + 0.55 ), 0.7 ) * 0.7 );
        vec3 c = skin( vec2( id, fract( id * 37.0 ) )
                           + rot2( 1.57 * floor( 4.0 * fract( id * 91.0 ) ) ) * vec2( a, b ) * 0.4,
                       2.5, tint, 0.68 );
        c *= 1.0 + ( 0.7 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) ) * dot( n, lamp ) * exp( -pow( d / 0.028, 2.0 ) );
        c *= 1.0 - 0.45 * exp( -abs( d - 0.045 ) / 0.006 );
        c *= 0.3 + 0.7 * smoothstep( 0.0, 2.2 * px, d );
        col = mix( col, c, smoothstep( -px, px, d ) );
        if ( kind != 0.0 )
            col *= 0.35 + 0.65 * smoothstep( 0.0, 0.05, 1.0 - r );
    }
    finish( col );
}
