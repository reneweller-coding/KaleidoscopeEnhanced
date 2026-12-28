#version 330 core
/*****************************************************************************\
 *                              WallArcs.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WALL ARCS: a wall of large squares, and in every square bands of arcs about two of its corners.
 *
 *  The corners of the wall take turns: from every second one the bands run outwards, into the others they run back.
 *  On the side between two corners both say the same -- a band that has left the one by so much is as much short of
 *  the other -- so whatever corners a square draws about, its bands meet its neighbours' band to band and colour to
 *  colour, at every moment. Therefore a square may change its rule at any time: arcs about the two other corners
 *  open over the old ones, and nothing breaks at its sides.  Where the arcs of both corners overlap, the two bands
 *  together name a third colour.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance  -> the bands run on (integrated)
 *    audioMidSlow  -> the arcs' rule itself: from almost straight cuts through circles to squares with round
 *    corners (the
 *                     sides of the squares do not feel it, so all still meets)
 *    audioBassSlow -> every second band swells, the others give way
 *    audioSwell    -> how high the bands lie over each other
 *
 *  Knobs: sizeP (the squares), bandsP (how many bands to a square), changeP (how often a square changes its rule),
 *  hueP.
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
uniform float audioMidSlow;   ///< The middle band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float sizeP;   ///< Size knob, 0..1.
uniform float bandsP;  ///< Bands knob: how many bands to a square.
uniform float changeP; ///< Change knob: how often a square changes its rule.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float own = 6.2831853 * fract( 7.3 * sizeP ) + 0.35 * sin( hueP );
    float pull = interpolation * smoothstep( 0.03, 0.3, satOf( a ) ) * sin( 6.2831853 * hueOf( a ) - own )
                 + ( 1.0 - interpolation ) * smoothstep( 0.03, 0.3, satOf( b ) ) * sin( 6.2831853 * hueOf( b ) - own );
    return fract( ( own + 0.7 * pull ) / 6.2831853 + 2.0 );
}

/**  A flat colour of the wall.
 *
 * @param h  The family's hue. (in)
 * @param k  Which one, counted round in six. (in)
 *
 * @return
 *   The colour.
 **/
vec3 wallPaint( float h, float k )
{
    k = mod( k + 0.5, 6.0 );
    if ( k < 1.0 )
        return hsv2rgb( vec3( fract( h ), 0.85, 0.95 ) );
    if ( k < 2.0 )
        return hsv2rgb( vec3( fract( h + 0.53 ), 0.8, 0.3 ) );
    if ( k < 3.0 )
        return mix( vec3( 1.0, 0.95, 0.86 ), hsv2rgb( vec3( fract( h + 0.05 ), 0.5, 1.0 ) ), 0.3 );
    if ( k < 4.0 )
        return hsv2rgb( vec3( fract( h + 0.45 ), 0.75, 0.85 ) );
    if ( k < 5.0 )
        return hsv2rgb( vec3( fract( h - 0.07 ), 0.9, 0.62 ) );
    return hsv2rgb( vec3( fract( h + 0.12 ), 0.75, 1.0 ) );
}

/**  The band at a place on the way between two corners.
 *
 * @param u     The way, in bands. (in)
 * @param swap  How much of a pair of bands the first takes from the second. (in)
 *
 * @return
 *   The band's number, the place across it (0..1) and the way to its nearer side, in bands.
 **/
vec3 bandAt( float u, float swap )
{
    float j = floor( 0.5 * u ), h = u - 2.0 * j, cut = 1.0 + swap;
    bool  second = h > cut;
    float from = second ? cut : 0.0, to = second ? 2.0 : cut;
    return vec3( 2.0 * j + ( second ? 1.0 : 0.0 ), ( h - from ) / ( to - from ), min( h - from, to - h ) );
}

/**  The arcs about two opposite corners of a square.
 *
 * @param f      The place in the square, 0..1. (in)
 * @param even   True: the corners whose bands run outwards. (in)
 * @param base   The square's own parity: true if its lower left corner is one of those. (in)
 * @param open   How far the arcs have opened, 0..1. (in)
 * @param bend   The rule: 1 straight cuts, 2 circles, more: squares with round corners. (in)
 * @param many   Bands to a side. (in)
 * @param run    How far the bands have run. (in)
 * @param swap   How much every first band takes from the second. (in)
 * @param px     A pixel in units of the square. (in)
 * @param h      The family's hue. (in)
 * @param under  What lies there already. (in)
 *
 * @return
 *   The colour.
 **/
vec3 arcsOver( vec2 f, bool even, bool base, float open, float bend, float many, float run, float swap, float px,
               float h, vec3 under )
{
    vec2  a = even == base ? f : vec2( 1.0 - f.x, f.y ), b = 1.0 - a; // from the one corner, from the other
    float ra = pow( pow( max( a.x, 1e-4 ), bend ) + pow( max( a.y, 1e-4 ), bend ), 1.0 / bend );
    float rb = pow( pow( max( b.x, 1e-4 ), bend ) + pow( max( b.y, 1e-4 ), bend ), 1.0 / bend );
    bool  first = ra < rb;
    float ro = first ? ra : rb, rx = first ? rb : ra;
    vec2  o = first ? a : b;
    vec3  mine = bandAt( ( even ? ro * many : many - ro * many ) - run, swap );
    vec3  other = bandAt( ( even ? rx * many : many - rx * many ) - run, swap );
    float ang = atan( o.y, o.x );
    float id = mod( mine.x, 24.0 );
    vec2  uv = vec2( hash11( id + 0.3 ), hash11( id + 9.1 ) )
               + vec2( 0.5 * min( ang, 1.5707963 - ang ), 0.75 * mine.y / many * 2.0 );
    vec3  photo = richOf( uv, 2.4 );
    float both = smoothstep( open + px, open - px, rx ); // here the other corner's arcs lie as well
    vec3  one = wallPaint( h, mine.x ), two = wallPaint( h, mine.x + 2.0 * other.x + 3.0 );
    vec3  flat_one = mix( one, two, both );
    vec3  c = mix( photo, flat_one * ( 0.72 + 0.5 * min( luma( photo ), 2.0 ) ), 0.82 );
    float deep = 0.3 + 0.35 * clamp( audioSwell, 0.0, 1.0 );
    c *= 1.0 - deep * exp( -mine.y * 4.5 ) - 0.8 * deep * both * exp( -other.y * 4.5 ); // each band lies under the last
                                                                                        // one
    c *= 0.5 + 0.5 * smoothstep( 0.0, 1.8 * px * many, mine.z );
    c *= mix( 1.0, 0.5 + 0.5 * smoothstep( 0.0, 1.8 * px * many, other.z ), both );
    c *= 1.0 - 0.45 * ( 1.0 - both ) * exp( -( rx - open ) * 22.0 ) * step( open, rx ); // the shadow of the other
                                                                                        // disc's rim
    float in1 = smoothstep( open + px, open - px, ro );
    return mix( under * ( 1.0 - 0.55 * exp( -max( ro - open, 0.0 ) * 16.0 ) * smoothstep( 0.0, 0.08, open ) ), c, in1 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float size = 0.5 + 0.24 * clamp( sizeP, 0.0, 1.0 );
    float many = 5.0 + floor( 3.99 * clamp( bandsP, 0.0, 1.0 ) );
    float turn = 0.35 + 0.011 * sceneTime + 3.7 * sizeP;
    vec2  q = rot2( turn ) * screenP() / size + vec2( 0.031, 0.021 ) * sceneTime + 7.3;
    vec2  c = floor( q ), f = q - c;
    bool  base = mod( c.x + c.y, 2.0 ) < 0.5;
    float run = 0.24 * sceneTime + 0.7 * audioAdvance;
    float swap = 0.6 * clamp( audioBassSlow, 0.0, 1.0 ) - 0.15;
    float bend = 1.35 + 2.2 * clamp( audioMidSlow, 0.0, 1.0 );
    float px = 1.0 / ( resolution.y * size );
    float fh = steadyHue();
    // the square's own clock: at every step the arcs about the other two corners open over the old ones
    float beat = ( 0.05 + 0.06 * clamp( changeP, 0.0, 1.0 ) ) * sceneTime + 0.05 * audioAdvance
                 + 2.0 * hash21( c + 0.5 );
    float k = floor( beat ), g = beat - k;
    bool  even = mod( k, 2.0 ) < 0.5;
    vec3  col = arcsOver( f, !even, base, 1.02, bend, many, run, swap, px, fh, vec3( 0.0 ) );
    col = arcsOver( f, even, base, 1.02 * smoothstep( 0.0, 0.8, g ), bend, many, run, swap, px, fh, col );
    finish( col );
}
