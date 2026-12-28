#version 330 core
/*****************************************************************************\
 *                              WalshCarpet.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WALSH CARPET: the square brothers of the sine waves.
 *
 *  A Walsh function is plus or minus one and nothing between; the first changes its sign once, the second twice,
 *  and so on, the changes at halves, quarters and eighths.  Here three sheets lie over each other, each cut out
 *  where the product of one such function across and one down is minus (the topmost where either of them is), and
 *  each walks from one function to the next: its borders glide to their new places, a new one comes in from the
 *  edge of the repeat, two lie down on each other and are gone.  So large rectangles slide, open, divide and join
 *  over the whole plane. Where both functions are plus a sheet has its one colour, where both are minus its other;
 *  it is cut from one piece of the photo's world, which moves with it, and throws its shadow on the sheets below.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance  -> the walk from function to function, for every sheet at its own pace (integrated)
 *    audioSwell    -> how high the sheets float above each other
 *    audioMidSlow  -> the rectangles grow over their borders
 *
 *  Knobs: sizeP (the size of the repeat), highP (the shadows' length), paleP (how much of the colours is laid over
 *  the world), hueP.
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

uniform float sizeP; ///< Size knob, 0..1.
uniform float highP; ///< High knob: the shadows' length.
uniform float paleP; ///< Pale knob: how much of the colours is laid over the world.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

uniform vec3 startSeed; ///< Three random numbers of this appearance.
/// Where the Walsh functions 1 to 7 change their signs, in eighths of the repeat (8: not at all, it waits at the edge).
const float Changes[56] = float[56]( 8.0, 8.0, 8.0, 8.0, 8.0, 8.0, 8.0, 4.0, 8.0, 8.0, 8.0, 8.0, 8.0, 8.0, 2.0, 6.0,
                                     8.0, 8.0, 8.0, 8.0, 8.0, 2.0, 4.0, 6.0, 8.0, 8.0, 8.0, 8.0, 1.0, 3.0, 5.0, 7.0,
                                     8.0, 8.0, 8.0, 1.0, 3.0, 4.0, 5.0, 7.0, 8.0, 8.0, 1.0, 2.0, 3.0, 5.0, 6.0, 7.0,
                                     8.0, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0 );

/**  One gliding Walsh function.
 *
 * @param x     The place. (in)
 * @param walk  Which function: 1 to 7, whole numbers are the functions themselves. (in)
 *
 * @return
 *   The distance to the next border, with the function's sign.
 **/
float walshAt( float x, float walk )
{
    float n = floor( walk ), f = walk - n;
    f = f - 0.7 * sin( 6.2831853 * f ) / 6.2831853;
    int   a = 7 * int( n ), b = 7 * min( int( n ) + 1, 7 );
    float y = x - 8.0 * floor( x / 8.0 ), s = 1.0, near1 = 8.0, last = 0.0;
    for ( int k = 0; k < 7; ++k )
    {
        float at = mix( Changes[a + k], Changes[b + k], f );
        if ( at >= 7.9999 )
            break;
        if ( y >= at )
            s = -s;
        near1 = min( near1, min( abs( y - at ), 8.0 - abs( y - at ) ) );
        last = at;
    }
    // over the repeat's edge a border stands while the function before the next one has an even number
    if ( mod( n, 2.0 ) < 0.5 && f > 1e-5 )
        near1 = min( near1, min( y, 8.0 - y ) );
    return s * near1;
}

/**  A sheet at a place.
 *
 * @param x     The place. (in)
 * @param walk  The functions across and down. (in)
 * @param top   Whether it is the topmost sheet, cut out where either function is minus. (in)
 *
 * @return
 *   How far inside the sheet the place is (below zero: in a hole), and which of its colours it has there.
 **/
vec2 sheetAt( vec2 x, vec2 walk, bool top )
{
    float a = walshAt( x.x, walk.x ), b = walshAt( x.y, walk.y );
    float in1 = top ? min( a, b ) : ( a * b > 0.0 ? 1.0 : -1.0 ) * min( abs( a ), abs( b ) );
    return vec2( in1, a > 0.0 ? 0.0 : 1.0 );
}

/**  A walk up and down between two functions.
 *
 * @param t   The clock. (in)
 * @param lo  The first function. (in)
 * @param hi  Just below the last. (in)
 *
 * @return
 *   Where the walk is.
 **/
float walkOf( float t, float lo, float hi )
{
    return mix( lo, hi, 0.5 + 0.5 * cos( t ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float size = 8.0 / ( 1.15 + 0.5 * clamp( sizeP, 0.0, 1.0 ) ); // eighths of a repeat over the picture's height
    float tilt = 6.2831853 * startSeed.x + 0.019 * sceneTime;
    vec2  p = rot2( tilt ) * screenP() * size;
    float run = 0.075 * sceneTime + 0.17 * audioAdvance;
    float high = ( 0.24 + 0.22 * clamp( highP, 0.0, 1.0 ) ) * ( 0.7 + 0.9 * clamp( audioSwell, 0.0, 1.0 ) );
    vec2  lamp = rot2( tilt ) * normalize( vec2( -0.6, 0.8 ) );
    float grow = 0.03 + 0.07 * clamp( audioMidSlow, 0.0, 1.0 ), px = size / resolution.y;
    float fh = famHue(), pale = 0.55 + 0.2 * clamp( paleP, 0.0, 1.0 );
    vec3  ground = richOf( 0.5 + 0.09 * p + 0.03 * vec2( run, -run ), 1.8 );
    vec3  col = mix( ground, famCol( fh, 0.5 ) * ( 0.1 + 0.9 * luma( ground ) ), pale ) * 0.35;
    for ( int k = 0; k < 3; ++k )
    {
        float f = float( k ), lo = k == 0 ? 2.0 : 1.0, hi = k == 0 ? 5.99 : k == 1 ? 4.99
                                                                                   : 3.99;
        vec2  way = vec2( cos( 2.4 * f + 0.4 ), sin( 2.4 * f + 0.4 ) ) * ( 0.6 + 0.35 * f ) * run + 8.0 * startSeed.yz
                    + 3.7 * f;
        vec2  walk = vec2( walkOf( 0.5 * run * ( 1.0 - 0.17 * f ) + 1.7 * f + 6.0 * startSeed.y, lo, hi ),
                           walkOf( 0.43 * run * ( 1.0 + 0.13 * f ) + 2.9 * f + 6.0 * startSeed.z, lo, hi ) );
        // the sheet's shadow on what lies below it: longer the higher it floats
        float over = sheetAt( p + way + lamp * high * ( 1.0 + 0.4 * f ), walk, k == 2 ).x + grow;
        col *= 1.0 - 0.68 * smoothstep( -0.4 * high, 0.7 * high, over );
        vec2  d = sheetAt( p + way, walk, k == 2 );
        float in1 = d.x + grow;
        vec3  photo = richOf( 0.31 * f + 0.075 * ( rot2( 1.3 * f ) * ( p + way ) ), 1.8 );
        photo *= 1.35 / ( 0.45 + luma( photo ) ); // its lights stay below white
        vec3 tint = k == 0 ? ( d.y < 0.5 ? famCol( fract( fh + 0.5 ), 0.3 ) * 0.75 : famCol( fract( fh + 0.42 ), 0.8 ) )
                    : k == 1 ? ( d.y < 0.5 ? famCol( fh, 0.4 ) : famCol( fract( fh + 0.08 ), 0.8 ) * 0.35 )
                             : famLight( fract( fh + 0.5 ), 0.5, 0.5 ) * 0.9;
        vec3 c = mix( photo, tint * ( 0.25 + 0.8 * luma( photo ) ), pale );
        c *= 1.0 + 0.55 * smoothstep( 0.09, 0.0, in1 ); // the cut edge
        col = mix( col, c, smoothstep( -px, px, in1 ) );
    }
    finish( col );
}
