#version 330 core
/*****************************************************************************\
 *                              StrataByways.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STRATA AND BYWAYS: the plane as a country of fields.
 *
 *  Upright ways of ever changing width stand side by side, each laid with cross strips, and each field is halved,
 *  quartered, cut in eighths -- some of them first in three.  A cut comes as a hair and opens, and the two halves
 *  take on their own colours while it does; so the counts change everywhere without a jump.  The ways lean to and
 *  fro in turn like the leaves of a folding screen, and run past each other, the one fast, the next one slowly the
 *  other way.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance  -> the ways run (integrated)
 *    audioSwell    -> how finely the fields are cut
 *    audioBassSlow -> how deep the screen is folded
 *
 *  Knobs: waysP (how broad the ways are), fieldP (how large the fields are), foldP (how far the leaves lean), hueP.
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

uniform float waysP;  ///< Ways knob: how broad the ways are.
uniform float fieldP; ///< Field knob: how large the fields are.
uniform float foldP;  ///< Fold knob, 0..1.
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
/**  Hue of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The hue, 0..1.
 **/
float hueOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) ), mn = min( c.r, min( c.g, c.b ) ), d = mx - mn + 1e-5;
    float h = ( mx == c.r ) ? ( c.g - c.b ) / d : ( mx == c.g ) ? 2.0 + ( c.b - c.r ) / d
                                                                : 4.0 + ( c.r - c.g ) / d;
    return fract( h / 6.0 );
}
/**  Saturation of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The saturation, 0..1.
 **/
float satOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) );
    return ( mx - min( c.r, min( c.g, c.b ) ) ) / max( mx, 1e-3 );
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

/**  The hue the scene's flat colours are built on: one rolled for each appearance, pulled toward the hue of the
 * picture's mean by no more than a ninth of the circle.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * The pull goes by the sine of the way between the two hues: nothing when they are the same or opposite, so it never
 * flips.  famHue() beside a mirror world works the same way about the hue knob; here the hue is the appearance's own
 * and the harmony moves it only a little, since every colour of the frame hangs on it.
 **/
float steadyHue()
{
    vec3  a = textureLod( tex0, vec2( 0.5 ), 9.0 ).rgb, b = textureLod( tex1, vec2( 0.5 ), 9.0 ).rgb;
    float own = 6.2831853 * fract( 7.3 * waysP ) + 0.35 * sin( hueP );
    float pull = interpolation * smoothstep( 0.03, 0.3, satOf( a ) ) * sin( 6.2831853 * hueOf( a ) - own )
                 + ( 1.0 - interpolation ) * smoothstep( 0.03, 0.3, satOf( b ) ) * sin( 6.2831853 * hueOf( b ) - own );
    return fract( ( own + 0.7 * pull ) / 6.2831853 + 2.0 );
}

/**  The side between two ways: wandering, never past its neighbours.
 *
 * @param i  Which side. (in)
 *
 * @return
 *   Its place, in ways.
 **/
float sideAt( int i )
{
    float f = float( i ), a = hash11( f * 0.77 + 0.3 );
    return f + 0.33 * sin( ( 0.13 + 0.12 * a ) * sceneTime + 6.2831853 * fract( a * 9.7 ) + 0.11 * audioAdvance );
}

/**  A field's colour.
 *
 * @param h      The family's hue. (in)
 * @param who    The field's random number, 0..1. (in)
 * @param level  How often it has been cut. (in)
 *
 * @return
 *   The colour.
 **/
vec3 fieldPaint( float h, float who, float level )
{
    float a = fract( who * 17.31 ), b = fract( who * 53.7 );
    float turn = a < 0.5 ? 0.13 * ( b - 0.5 ) : 0.48 + 0.16 * ( b - 0.5 );
    turn += 0.04 * level;
    float value = 0.45 + 0.55 * fract( who * 91.3 ), sat = 0.88 - 0.13 * level - 0.25 * step( 0.8, b );
    return hsv2rgb( vec3( fract( h + turn ), sat, value ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float broad = 0.2 + 0.13 * clamp( waysP, 0.0, 1.0 ), tall = 0.44 + 0.2 * clamp( fieldP, 0.0, 1.0 );
    float turn = -0.22 + 0.16 * sin( 0.03 * sceneTime + 6.0 * fieldP ) + 1.5707963 * floor( 1.99 * waysP );
    vec2  q = rot2( turn ) * screenP();
    float u = q.x / broad + 0.05 * sceneTime + 20.0;
    int   c = int( floor( u ) );
    if ( u < sideAt( c ) )
        c -= 1;
    else if ( u > sideAt( c + 1 ) )
        c += 1;
    float lo = sideAt( c ), hi = sideAt( c + 1 ), wide = hi - lo, x = ( u - lo ) / wide; // 0..1 across the way
    float fc = float( c ), who1 = hash11( fc * 1.31 + 0.7 ), leaf_up = ( c & 1 ) == 0 ? 1.0 : -1.0;
    float pace = leaf_up * ( 0.035 + 0.075 * who1 );
    float lean = leaf_up * ( 0.12 + 0.3 * clamp( foldP, 0.0, 1.0 ) + 0.14 * clamp( audioSwell, 0.0, 1.0 ) );
    float v = ( q.y + lean * ( x - 0.5 ) * wide * broad ) / tall
              + pace * ( 0.9 * sceneTime + 1.7 * audioAdvance ) / tall + 7.7 * who1;
    float cell = floor( v ), f = v - cell;
    float who = hash21( vec2( fc, cell ) + 0.5 ), px = 1.0 / resolution.y, fh = steadyHue();
    float level = 1.75 + 1.35 * sin( 0.17 * sceneTime + 6.2831853 * who )
                  + 0.9 * ( clamp( audioSwell, 0.0, 1.0 ) - 0.4 );
    float size = tall, id = who;
    vec3  paint = fieldPaint( fh, id, 0.0 );
    float near1 = min( f, 1.0 - f ) * size;
    for ( int n = 0; n < 3; ++n )
    {
        float w = smoothstep( 0.0, 1.0, clamp( level - float( n ), 0.0, 1.0 ) );
        if ( w <= 0.0 )
            break;
        float parts = n == 0 && fract( who * 7.9 ) < 0.35 ? 3.0 : 2.0;
        f *= parts;
        float j = floor( f );
        f -= j;
        size /= parts;
        id = hash11( id * 31.7 + j * 1.93 + 0.11 * float( n ) + 0.37 );
        paint = mix( paint, fieldPaint( fh, id, float( n + 1 ) ), w );
        near1 = min( near1, min( f, 1.0 - f ) * size + ( 1.0 - w ) * 0.03 ); // the new cut, first no more than a hair
    }
    float across = min( x, 1.0 - x ) * wide * broad;
    vec2  own = vec2( fract( who * 37.1 ), fract( who * 71.9 ) );
    vec3  photo = richOf( own + vec2( 0.7 * ( x - 0.5 ) * wide * broad, 0.8 * ( v - cell ) * tall ), 2.9 );
    vec3  col = mix( photo, paint * ( 0.68 + 0.5 * min( luma( photo ), 2.0 ) ), 0.87 );
    float deep = 0.34 + 0.3 * clamp( audioBassSlow, 0.0, 1.0 );
    col *= 1.0 + leaf_up * deep * ( 1.0 - 1.1 * x * ( leaf_up > 0.0 ? 1.0 : 0.5 ) ); // the leaves turn to the light and
                                                                                     // from it
    col *= 1.0 - 0.6 * exp( -across * 26.0 );
    float d = min( near1, across );
    col *= 0.7 + 0.42 * smoothstep( 0.0, 0.03, d );
    col = mix( vec3( 0.02 ) + 0.05 * famCol( fh, 0.5 ), col, smoothstep( 0.0022, 0.0022 + 1.6 * px, d ) );
    finish( col );
}
