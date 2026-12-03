#version 330 core
/*****************************************************************************\
 *                              HilbertTraceSingleLine.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HILBERT TRACE SINGLE LINE: a single line that traces the photo: it follows the Hilbert curve but draws itself
 *  apart at light places and together at dark ones; the resolution of the curve glides from coarse to fine.
 *
 *  Every pixel finds its cell on the curve, takes the line through the cell's centre and its two neighbours on the
 *  curve, and draws it with a width that follows the darkness; two levels of the curve are cross-faded.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the resolution of the curve (coarse to fine) glides
 *    audioSpread  -> the line width (smoothed)
 *
 *  Knobs: sizeP (the base resolution), hueP.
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
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioSpread;    ///< Spectral spread, 0..1.

uniform float sizeP; ///< Size knob, 0..1.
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
/**  Distance from a point to a line segment.
 *
 * @param p  The point. (in)
 * @param a  One end of the segment. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float sdSeg( vec2 p, vec2 a, vec2 b )
{
    vec2  pa = p - a, ba = b - a;
    float h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 );
    return length( pa - ba * h );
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

/**  The cell of the Hilbert curve at a distance along the curve (level n).
 *
 * @param n  The level. (in)
 * @param d  The distance along the curve. (in)
 *
 * @return
 *   The cell's integer coordinate.
 **/
vec2 d2xy( int n, float d )
{
    vec2  xy = vec2( 0.0 );
    float t = d;
    float s = 1.0;
    for ( int i = 0; i < 7; ++i )
    {
        if ( i >= n )
            break;
        float rx = mod( floor( t / 2.0 ), 2.0 );
        float ry = mod( t + rx, 2.0 );
        if ( ry < 0.5 )
        {
            if ( rx > 0.5 )
            {
                xy = vec2( s - 1.0 - xy.x, s - 1.0 - xy.y );
            }
            xy = xy.yx;
        }
        xy += s * vec2( rx, ry );
        t = floor( t / 4.0 );
        s *= 2.0;
    }
    return xy;
}
/**  The distance along the Hilbert curve of a cell (level n).
 *
 * @param n   The count. (in)
 * @param xy  The cell. (in)
 *
 * @return
 *   The distance.
 **/
float xy2d( int n, vec2 xy )
{
    float N = exp2( float( n ) );
    vec2  p = xy;
    float d = 0.0;
    for ( int i = 0; i < 7; ++i )
    {
        if ( i >= n )
            break;
        float s = N * 0.5 / exp2( float( i ) );
        float rx = mod( floor( p.x / s ), 2.0 ) > 0.5 ? 1.0 : 0.0;
        float ry = mod( floor( p.y / s ), 2.0 ) > 0.5 ? 1.0 : 0.0;
        float v = rx > 0.5 ? ( ry > 0.5 ? 2.0 : 3.0 ) : ( ry > 0.5 ? 1.0 : 0.0 );
        d += s * s * v;
        if ( ry < 0.5 )
        {
            if ( rx > 0.5 )
                p = vec2( N - 1.0 - p.x, N - 1.0 - p.y );
            p = p.yx;
        }
    }
    return d;
}
/**  The line of one level of the Hilbert curve at a point: its strength and the darkness there.
 *
 * @param p   The point. (in)
 * @param n   The level of the curve. (in)
 * @param lw  The line strength. (in)
 *
 * @return
 *   The line value and the darkness.
 **/
vec4 hilbertLine( vec2 p, int n, float lw )
{
    float N = exp2( float( n ) );
    vec2  q = ( p / 1.0 + vec2( 0.89, 0.5 ) ) / vec2( 1.78, 1.0 );
    vec2  cell = floor( q * N );
    if ( cell.x < 0.0 || cell.y < 0.0 || cell.x >= N || cell.y >= N )
        return vec4( 0.0 );
    float d = xy2d( n, cell );
    vec2  c0 = ( d2xy( n, d ) + 0.5 ) / N;
    vec2  cm = d > 0.5 ? ( d2xy( n, d - 1.0 ) + 0.5 ) / N : c0;
    vec2  cp = d < N * N - 1.5 ? ( d2xy( n, d + 1.0 ) + 0.5 ) / N : c0;
    vec2  qq = q;
    float dist = min( sdSeg( qq, 0.5 * ( cm + c0 ), c0 ), sdSeg( qq, c0, 0.5 * ( cp + c0 ) ) );
    float cs = 1.0 / N;
    float dark = 1.0 - luma( imgLod( ( qq - 0.5 ) * vec2( 1.78, 1.0 ) * 0.85 + 0.5, 1.0 + log2( cs * 270.0 * 0.5 ) ) );
    float w = cs * ( 0.06 + lw * ( 0.15 + 0.7 * dark ) );
    float line = 1.0 - smoothstep( w * 0.7, w * 1.1, dist );
    return vec4( line, dark, 0.0, 1.0 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float lf = 4.0 + 1.6 * ( 0.5 + 0.5 * sin( 0.05 * sceneTime ) ) + 1.0 * clamp( audioSwell, 0.0, 1.0 )
               + 0.5 * clamp( sizeP, 0.0, 1.0 );
    int   l0 = int( floor( lf ) );
    float f = smoothstep( 0.0, 1.0, fract( lf ) );
    float lw = 0.4 + 0.6 * clamp( audioSpread, 0.0, 1.0 );
    vec4  a = hilbertLine( p, l0, lw );
    vec4  b = hilbertLine( p, l0 + 1, lw );
    float line = mix( a.x, b.x, f );
    vec3  c = imgLod( p * 0.85 + 0.5, 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.4 );
    vec3 paper = vec3( 0.95, 0.93, 0.88 );
    vec3 ink = mix( vec3( 0.05 ), c * 0.6, 0.4 );
    finish( mix( paper, ink, line ) );
}
