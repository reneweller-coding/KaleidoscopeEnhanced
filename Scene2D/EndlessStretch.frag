#version 330 core
/*****************************************************************************\
 *                              EndlessStretch.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ENDLESS STRETCH: a lattice of soft bodies is pulled in one direction and pressed in the other, without an end
 *  and without ever tearing.
 *
 *  That works at one slant only, the golden one: there the stretched lattice is after a while the same lattice
 *  again (the cat map takes whole numbers to whole numbers), and in between no two points ever come close. So the
 *  bodies draw out, let go of one neighbour, take hold of another and round off again, in waves that cross the
 *  plane, while each of them really does run on, in from two sides and out at the other two, faster the farther
 *  away.  How far they are drawn out is free: a cell is what lies nearest to its point, and nearness may be
 *  measured long or round.  Four colours, by whether a body's two numbers are odd or even; the map mixes three of
 *  them only among themselves, so two bodies of one colour never touch, and each keeps its colour and its picture
 *  of the photo's world.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance   -> the pull (integrated)
 *    audioSwell     -> how long the bodies are drawn before they round off
 *    audioBassSlow  -> how high they bulge
 *
 *  Knobs: sizeP (the bodies' size), softP (how round they are), pairP (how far the colours lie apart), hueP.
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
uniform float softP; ///< Soft knob: how round they are.
uniform float pairP; ///< Pair knob: how far the colours lie apart.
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

const vec2 Pull = vec2( 0.8506508, 0.5257311 );   ///< The golden slant: along it the lattice is pulled ...
const vec2 Press = vec2( -0.5257311, 0.8506508 ); ///< ... and along this pressed together.

/**  Where the pull has taken a point of the lattice.
 *
 * @param n      Its two whole numbers. (in)
 * @param grown  How much longer everything has become along the pull. (in)
 *
 * @return
 *   The place.
 **/
vec2 pulled( vec2 n, float grown )
{
    return dot( n, Pull ) * grown * Pull + dot( n, Press ) / grown * Press;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float many = 4.9 - 1.5 * clamp( sizeP, 0.0, 1.0 ); // bodies over the screen's height
    float turn = 0.7 + 0.013 * sceneTime;
    vec2  s = screenP();
    vec2  still = vec2( 0.36 * cos( 0.041 * sceneTime + 1.0 ), 0.2 * sin( 0.053 * sceneTime ) ); // the one place that
                                                                                                 // stands
    vec2  p = rot2( -turn ) * ( s - still ) * many;
    float way = 0.085 * sceneTime + 0.16 * audioAdvance + 0.3;
    // how far the bodies here are drawn out: they are the cells of the lattice as it was that much earlier, stretched
    float wave = sin( 2.6 * dot( s, vec2( 0.8, 0.6 ) ) - 0.31 * sceneTime - 0.35 * audioAdvance )
                 + 0.6 * sin( 3.4 * dot( s, vec2( -0.55, 0.83 ) ) + 0.23 * sceneTime );
    float drawn = 0.3 + ( 0.17 + 0.13 * clamp( audioSwell, 0.0, 1.0 ) ) * wave;
    float then = way - drawn;
    float lap = floor( then + 0.5 ), t = then - lap; // -0.5 .. 0.5: the lattice is never far from square
    float grown = exp( 0.9624237 * t );              // the logarithm of the golden section's square
    float longer = exp( 0.9624237 * drawn );
    p = pulled( p, 1.0 / longer );
    vec2  n0 = floor( pulled( p, 1.0 / grown ) + 0.5 ), n = n0, d = vec2( 0.0 );
    float best = 1e3;
    for ( int i = 0; i < 9; ++i )
    { // the body it belongs to: the nearest point
        vec2 c = n0 + vec2( float( i - i / 3 * 3 ), float( i / 3 ) ) - 1.0, v = p - pulled( c, grown );
        if ( dot( v, v ) < best )
        {
            best = dot( v, v );
            n = c;
            d = v;
        }
    }
    // its outline: all the walls toward the neighbours, smoothly joined
    float soft = 0.035 + 0.06 * clamp( softP, 0.0, 1.0 ), sum = 0.0;
    vec2  lean = vec2( 0.0 );
    for ( int i = 0; i < 25; ++i )
    {
        if ( i == 12 )
            continue;
        vec2  c = pulled( vec2( float( i - i / 5 * 5 ), float( i / 5 ) ) - 2.0, grown );
        float l = length( c );
        vec2  g = pulled( c / l, 1.0 / longer ); // the wall's direction on the screen
        float k = length( g ), h = ( 0.5 * l - dot( d, c ) / l ) / k, w = exp( -h / soft );
        sum += w;
        lean += w * g / k;
    }
    float deep = -soft * log( max( sum, 1e-9 ) );
    lean /= max( sum, 1e-9 );
    // its name for ever: the numbers it had before all the laps, by twos and by fives
    ivec2 two = ivec2( n - 2.0 * floor( n / 2.0 ) ), five = ivec2( n - 5.0 * floor( n / 5.0 ) );
    int   l3 = int( lap ) + 30, l10 = l3;
    l3 -= l3 / 3 * 3;
    l10 -= l10 / 10 * 10;
    for ( int i = 0; i < 2; ++i )
        if ( i < l3 )
        {
            two = ivec2( two.x + two.y, two.x );
            two -= two / 2 * 2;
        }
    for ( int i = 0; i < 9; ++i )
        if ( i < l10 )
        {
            five = ivec2( five.x + 4 * five.y, 4 * five.x + 2 * five.y );
            five -= five / 5 * 5;
        }
    float kind = float( two.x + 2 * two.y );
    float who = hash21( vec2( float( five.x ) + 5.0 * kind, float( five.y ) ) + 13.0 );
    float fh = famHue(), px = many / resolution.y, apart = 0.2 + 0.3 * clamp( pairP, 0.0, 1.0 );
    float uv_scale = 0.3, high = 0.55 + 0.55 * clamp( audioBassSlow, 0.0, 1.0 );
    // the picture lies on the bulge, drawn out with the body
    vec2  on = pulled( d, sqrt( longer ) );
    float dome = clamp( deep / 0.42, 0.0, 1.0 );
    vec3 photo = richOf( vec2( fract( who * 17.3 ), fract( who * 91.7 ) )
                             + rot2( 6.2831853 * fract( who * 41.3 ) ) * on * uv_scale * ( 1.0 + 0.5 * ( 1.0 - dome ) ),
                         clamp( log2( 1024.0 * uv_scale * px ) + 0.4, 0.4, 5.0 ) );
    float lum = luma( photo );
    vec3  tint = kind < 0.5 ? famLight( fh, 0.5, 0.75 ) : kind < 1.5 ? famCol( fh, 0.2 )
                                                      : kind < 2.5   ? famCol( fract( fh + apart ), 0.5 )
                                                                     : famCol( fract( fh + 0.5 * apart ), 0.7 ) * 0.42;
    vec3  col = mix( photo, tint * ( 0.22 + 1.25 * lum ), 0.6 );
    vec2  nw = rot2( turn ) * lean;
    float flank = 1.0 - smoothstep( 0.0, 0.34, deep );
    col *= clamp( 1.0 + high * dot( nw, vec2( -0.6, 0.8 ) ) * flank * 1.15, 0.2, 2.0 );
    col *= 0.6 + 0.4 * smoothstep( 0.0, 0.12, deep );
    float gap = 0.012;
    vec3  ground = famCol( fh, 0.4 ) * 0.05;
    col = mix( ground, col, smoothstep( gap - px, gap + px, deep ) );
    finish( col );
}
