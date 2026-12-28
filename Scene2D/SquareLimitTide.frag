#version 330 core
/*****************************************************************************\
 *                              SquareLimitTide.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SQUARE LIMIT TIDE: tiles that grow smaller by halves toward a line, in rows without end, as if the plane were
 *  infinitely long there.
 *
 *  Here the lines are waves that wander across the picture, one behind the other, and between every two of them the
 *  tiles are born in the middle, as a seam that opens; they drift toward the line on their side, and each time they
 *  have come half the way they split in two, a crack that opens along the middle: so the rows go on for ever and
 *  never arrive.  The tiles' sides are curved so that they hold on to each other.  After a split the two halves
 *  still carry one picture; on their way each takes on a colour and a piece of the photo's world of its own.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance  -> the drift toward the lines (integrated)
 *    audioPhase    -> the lines' waves run (integrated)
 *    audioBassSlow -> how far the tiles' sides bulge into each other
 *    audioSwell    -> how high the tiles stand
 *
 *  Knobs: sizeP (the size of the largest tiles), jointP (the joints), waveP (how high the lines' waves go), hueP.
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
uniform float jointP; ///< Joint knob: the joints.
uniform float waveP;  ///< Wave knob.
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

uniform vec3 startSeed; ///< Three random numbers of this appearance.
/**  One of the lines.
 *
 * @param n  Which. (in)
 * @param x  The place along it. (in)
 *
 * @return
 *   Its height.
 **/
float lineAt( float n, float x )
{
    float high = 0.06 + 0.1 * clamp( waveP, 0.0, 1.0 ), t = 0.11 * sceneTime + 0.1 * audioPhase;
    return 1.12 * n
           + high
                 * ( sin( 2.3 * x + t + 2.1 * n )
                     + 0.7 * sin( 3.7 * x - 0.8 * t + 4.3 * n + 6.2831853 * startSeed.x ) );
}

/**  A tile's colour and picture.
 *
 * @param row   The row's number. (in)
 * @param deep  How often it has been halved. (in)
 * @param j     The tile's number in its row. (in)
 * @param s     The place in the tile, 0 to 1 both ways. (in)
 * @param lod   The picture's level. (in)
 * @param fh    The family's hue. (in)
 *
 * @return
 *   The colour.
 **/
vec3 tileColour( float row, float deep, float j, vec2 s, float lod, float fh )
{
    float who = hash21( vec2( j + 0.5 + 131.0 * deep, row + 0.5 ) ), t = fract( who * 7.0 );
    vec3  photo = richOf( vec2( who, fract( who * 43.7 ) ) + 0.3 * ( s - 0.5 ), lod );
    photo *= 1.4 / ( 0.45 + luma( photo ) ); // its lights stay below white
    vec3 tint = t < 0.36 ? famCol( fh, 2.0 * who ) * 0.8 : t < 0.7 ? famCol( fract( fh + 0.45 ), 2.0 * who - 0.5 )
                                                                   : famLight( fh, 0.6, 0.8 );
    return mix( photo, tint * ( 0.2 + 1.2 * luma( photo ) ), 0.6 ) * ( t < 0.36 ? 0.72 : 1.05 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 p = rot2( 0.35 * sin( 0.019 * sceneTime + 6.2831853 * startSeed.y ) + 1.2 * startSeed.z - 0.6 ) * screenP();
    p += vec2( 0.02 * sceneTime, 0.031 * sceneTime + 3.0 * startSeed.x );
    float n = floor( p.y / 1.12 );
    float lo = lineAt( n, p.x ), hi = lineAt( float( int( n ) + 1 ), p.x );
    if ( p.y < lo )
    {
        hi = lo;
        n = float( int( n ) - 1 );
        lo = lineAt( n, p.x );
    }
    else if ( p.y > hi )
    {
        lo = hi;
        n = float( int( n ) + 1 );
        hi = lineAt( float( int( n ) + 1 ), p.x );
    }
    float gap = hi - lo, s = ( p.y - lo ) / gap, up = s < 0.5 ? 0.0 : 1.0;
    float d = max( min( s, 1.0 - s ), 1e-5 ); // the way still to go to the line, as a part of the gap
    float v = -log2( 2.0 * d );               // rows: one more for each time that way is halved
    float clock = 0.13 * sceneTime + 0.34 * audioAdvance + 0.37 * n + 0.25 * sin( 1.1 * p.x + n );
    float f = fract( clock ), whole = floor( clock );
    float wide = 0.52 + 0.2 * clamp( sizeP, 0.0, 1.0 ); // the width of an unsplit tile
    float m = floor( v - f );                           // the row: -1 is the one being born in the middle
    // the rows' borders are waved, with a wave to every tile that stands on them, and two after the split
    float bulge = 0.05 + 0.09 * clamp( audioBassSlow, 0.0, 1.0 );
    float edge0 = 0.0, edge1 = 0.0;
    for ( int i = 0; i < 2; ++i )
    {
        float w0 = wide * exp2( -( m + 1.0 ) );
        edge0 = m + f;
        edge1 = edge0 + 1.0;
        float a0 = 6.2831853 * p.x / w0;
        float wave0 = mix( sin( a0 ), sin( 2.0 * a0 ), f ), wave1 = mix( sin( 2.0 * a0 ), sin( 4.0 * a0 ), f );
        edge0 = m < -0.5 ? 0.0 : edge0 + bulge * smoothstep( 0.0, 0.8, edge0 ) * wave0;
        edge1 = edge1 + bulge * smoothstep( 0.0, 0.8, edge1 ) * wave1;
        if ( v < edge0 )
            m -= 1.0;
        else if ( v > edge1 )
            m += 1.0;
        else
            break;
    }
    float w = wide * exp2( -( m + 1.0 ) ), now = exp2( -f );
    float fv = clamp( ( v - edge0 ) / max( edge1 - edge0, 1e-3 ), 0.0, 1.0 );
    float row = m - whole;
    float bow = ( 0.07 + 0.1 * clamp( audioBassSlow, 0.0, 1.0 ) ) * now * ( mod( row, 2.0 ) < 0.5 ? 1.0 : -1.0 );
    float x = p.x / w + ( m < -0.5 ? 0.0 : bow * sin( 6.2831853 * fv ) );
    float j = floor( x ), fx = x - j;
    float jw = 0.022 + 0.03 * clamp( jointP, 0.0, 1.0 );
    float joint = jw * w * now; // half a joint's width; it shrinks as the tile does
    float opened = smoothstep( 0.0, 1.0, f );
    // distances to the tile's sides in the plane; the crack along its middle opens while it goes its way
    float tall = max( d * 0.6931472, 1e-5 ) * gap; // so much plane to one row there
    float d_side = min( fx, 1.0 - fx ) * w - joint;
    float d_crack = abs( fx - 0.5 ) * w - joint * opened + 0.02 * w * ( 1.0 - opened ) * step( f, 0.999 );
    float d0 = m < -0.5 ? abs( s - 0.5 ) * gap - joint * opened + 0.02 * w * ( 1.0 - opened )
                        : ( v - edge0 ) * tall - joint;
    float d1 = ( edge1 - v ) * tall - joint;
    float in_x = min( d_side, d_crack ), in_y = min( d0, d1 ), in1 = min( in_x, in_y );
    float px = 1.0 / resolution.y, fh = famHue();
    float fine = smoothstep( 0.007, 0.022, w * now ); // a tile of a few pixels goes over into the line's light
    float lod = clamp( log2( 0.3 * 1024.0 * px / ( w * now ) ) + 0.3, 1.8, 7.0 );
    float side = row * 2.0 + up + 37.0 * n, deep = m + 1.0;
    vec2  at = vec2( fx, up < 0.5 ? 1.0 - fv : fv );
    if ( m < -0.5 )
        at.y = up < 0.5 ? 0.5 - 0.5 * fv : 0.5 + 0.5 * fv;
    vec3 col = tileColour( m < -0.5 ? row * 2.0 + 37.0 * n : side, deep, j, at, lod, fh );
    if ( f < 0.7 )
    {
        // still partly in the picture of the tile it was split from
        float j2 = floor( 0.5 * j );
        vec2  old = vec2( 0.5 * ( j - 2.0 * j2 + fx ), at.y );
        if ( m > -0.5 )
        {
            if ( m < 0.5 )
                old.y = up < 0.5 ? 0.5 - 0.5 * fv : 0.5 + 0.5 * fv;
            vec3 was = tileColour( m < 0.5 ? row * 2.0 + 37.0 * n : side, deep - 1.0, j2, old, lod, fh );
            col = mix( was, col, smoothstep( 0.1, 0.7, f ) );
        }
    }
    // body: raised, lit from the upper left
    float high = 0.45 + 0.5 * clamp( audioSwell, 0.0, 1.0 ), soft = 0.09 * w * now;
    float left = ( f > 0.0 && fx > 0.5 ? mix( fx, fx - 0.5, opened ) : fx ) * w,
          right = ( fx < 0.5 ? mix( 1.0 - fx, 0.5 - fx, opened ) : 1.0 - fx ) * w;
    float to_line = max( d1, 0.0 ), to_mid = max( d0, 0.0 );
    float above = up > 0.5 ? to_line : to_mid, under = up > 0.5 ? to_mid : to_line;
    float lean = 0.6 * ( exp( -left / soft ) - exp( -right / soft ) )
                 + 0.8 * ( exp( -above / soft ) - exp( -under / soft ) );
    col *= clamp( 1.0 + high * lean, 0.2, 2.0 );
    vec3 dark = famCol( fh, 0.3 ) * 0.05;
    col = mix( dark, col, smoothstep( -px, px, in1 ) );
    vec3 glow = famLight( fract( fh + 0.45 ), 0.5, 0.35 + 0.4 * smoothstep( 0.012, 0.0, d * gap ) )
                * ( 0.25 + 0.95 * smoothstep( 0.022, 0.0, d * gap ) );
    col = mix( glow, col, fine );
    finish( col );
}
