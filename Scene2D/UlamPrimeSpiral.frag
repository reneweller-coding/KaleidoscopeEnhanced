#version 330 core
/*****************************************************************************\
 *                              UlamPrimeSpiral.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ULAM PRIME SPIRAL: the integers wound into a square spiral, the primes lit -- and the diagonals they
 *  mysteriously favour.
 *
 *  The spiral zooms out steadily on the scene clock (log-periodic, so it never wraps), the primes are round dots
 *  coloured by their residue class mod 12 (a chroma class each), the diagonals glow with the bass, the kick lights
 *  the newest ring, the photo is the paper.  Camera still.
 *
 *  Audio Reactivity:
 *    sceneAdvance    -> zoom (continuous, periodic)
 *    audioChroma[12] -> prime colour by residue class (light)
 *    audioBass       -> diagonal glow (light)
 *    audioKick       -> outer-ring flash (light)
 *    audioLevel      -> brightness
 *
 *  Per-activation variety: zoomP, sizeP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;    ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;       ///< Seconds since this scene was activated.
uniform float audioAdvance;    ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                               ///< backwards).
uniform float audioChroma[12]; ///< Pitch-class energies (12 values).
uniform float audioBass;       ///< Bass band level, 0..1.
uniform float audioKick;       ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;      ///< Overall loudness, 0..1.
uniform float audioChromaHue;  ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;    ///< Mood valence: 0 dark .. 1 bright.

uniform float zoomP; ///< Zoom knob, 0..1.
uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
}

/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3 col = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float g = dot( col, vec3( 0.333 ) );
    return mix( vec3( g ), col, 0.55 + 0.45 * audioValence );
}

/**  The integer at square-spiral cell (x, y).
 *
 * @param c  The cell (x, y). (in)
 *
 * @return
 *   The integer.
 **/
float ulam( vec2 c )
{
    float x = c.x, y = c.y;
    float k = max( abs( x ), abs( y ) );
    float m = ( 2.0 * k - 1.0 ) * ( 2.0 * k - 1.0 ); // largest number of the previous ring... (2k-1)^2
    if ( k == 0.0 )
        return 1.0;
    if ( x == k && y > -k )
        return m + ( y + k ); // right side, going up
    if ( y == k )
        return m + 2.0 * k + ( k - x ); // top, going left
    if ( x == -k )
        return m + 4.0 * k + ( k - y ); // left, going down
    return m + 6.0 * k + ( x + k );     // bottom, going right
}

/**  Primality by trial division (numbers stay below ~1e5 at these zooms).
 *
 * @param n  The number. (in)
 *
 * @return
 *   True if n is prime.
 **/
bool isPrime( float n )
{
    if ( n < 2.0 )
        return false;
    if ( n < 4.0 )
        return true;
    if ( mod( n, 2.0 ) == 0.0 )
        return false;
    float lim = sqrt( n );
    for ( float d = 3.0; d <= 320.0; d += 2.0 )
    {
        if ( d > lim )
            break;
        if ( mod( n, d ) == 0.0 )
            return false;
    }
    return true;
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
    return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
}

/**  The photo's picture with its light and shade drawn apart and its colours further from grey (the generated scenes'
 * richOf()), about 1 on the mean.
 *
 * @param uv   The coordinate, 0..1. (in)
 * @param lod  The mip level: 0 full detail, ~4 broad fields. (in)
 *
 * @return
 *   The colour.
 **/
vec3 richOf( vec2 uv, float lod )
{
    uv = 1.0 - abs( fract( uv * 0.5 ) * 2.0 - 1.0 );
    vec3  c = mix( textureLod( tex1, uv, lod ).rgb, textureLod( tex0, uv, lod ).rgb, interpolation );
    vec3  m = mix( textureLod( tex1, vec2( 0.5 ), 9.0 ).rgb, textureLod( tex0, vec2( 0.5 ), 9.0 ).rgb, interpolation );
    vec3  w = vec3( 0.299, 0.587, 0.114 );
    float l = max( dot( c, w ), 0.004 ), x = log2( l / max( dot( m, w ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( dot( c, w ) ), c, 1.4 ), 0.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float rate = 0.08 * ( 0.7 + 0.6 * clamp( zoomP, 0.0, 1.0 ) );
    // Zoom: cells per unit grows; log-periodic in the cell size doubling
    // is not needed -- the spiral is self-similar enough that a slow
    // continuous zoom out reads as endless.  Cell size shrinks from 1/16
    // toward 1/100 over a long period, then eases back (a slow breath).
    float z = 0.5 + 0.5 * sin( sceneAdvance * rate + sceneTime * 0.01 );
    float cells = mix( 12.0, 40.0, z ) * ( 0.85 + 0.3 * clamp( sizeP, 0.0, 1.0 ) );
    vec2  g = p * cells;
    vec2  cell = floor( g + 0.5 );
    vec2  f = g - cell; // -0.5..0.5 within the cell
    float n = ulam( cell );
    bool  prime = isPrime( n );
    float k = max( abs( cell.x ), abs( cell.y ) );

    // Paper: the photo faint, warm.
    vec3 col = richOf( gl_FragCoord.xy / resolution, 2.5 ) * 0.22;
    // The diagonals glow with the bass (where the primes line up).
    float diag = min( abs( abs( cell.x ) - abs( cell.y ) ), 1.0 );
    float diag_glow = ( 1.0 - diag ) * ( 0.08 + 0.25 * clamp( audioBass, 0.0, 1.0 ) );
    col += imgPalette( hue * 0.159 + 0.6 ) * diag_glow;
    // The prime: a round dot, coloured by n mod 12 (a chroma class).
    if ( prime )
    {
        int   cls = int( mod( n, 12.0 ) );
        float e = clamp( audioChroma[cls] * 1.5, 0.0, 1.0 );
        vec3  pc = mix( imgPalette( hue * 0.159 + float( cls ) / 12.0 ) * 1.6 + 0.2,
                        richOf( cell / cells * vec2( 1.0 / aspect, 1.0 ) + 0.5, 1.5 ) * 1.2, 0.6 );
        float r = 0.32 + 0.1 * e;
        float d = length( f );
        float dot_ = smoothstep( r, r * 0.6, d );
        col = mix( col, pc * ( 1.1 + 0.8 * e ), dot_ );
        col += pc * exp( -d * 4.0 ) * e * 0.3;
    }
    // Cell grid faint; the outermost visible ring flashes on the kick.
    float grid = smoothstep( 0.02, 0.0, 0.5 - max( abs( f.x ), abs( f.y ) ) - 0.0 ) * 0.05;
    col += vec3( grid );
    float ring_k = floor( 0.5 * cells ) - 1.0;
    col += imgPalette( hue * 0.159 + 0.9 ) * step( abs( k - ring_k ), 0.5 ) * audioKick * 0.5;
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
