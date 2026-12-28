#version 330 core
/*****************************************************************************\
 *                              DinRectangleBisection.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DIN RECTANGLE BISECTION: the paper sizes: a sheet of ratio the square root of two cut in two, each half again a
 *  sheet of the same shape turned a quarter, and so on without end; every sheet shows the photo in a window of its
 *  own, and the depth of the cutting flows with the phrase: one more halving fades in and the finest one fades out,
 *  so the sheets seem to stream through the picture.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos  -> the depth of the cutting flows with the phrase (cross-faded, continuous)
 *    audioAdvance    -> the whole picture turns slowly (integrated)
 *    audioSwell      -> the windows' zoom
 *
 *  Knobs: baseP (the depth the cutting oscillates around), hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float baseP; ///< Base knob: the depth the cutting oscillates around, 0..1.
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

/**  The sheet of the bisection that holds a place, to a given depth, and the photo in it.
 *
 * @param q      The place in the first sheet (width 1.414, height 1). (in)
 * @param depth  The number of halvings. (in)
 * @param seed   A number that sets the windows. (in)
 *
 * @return
 *   The colour.
 **/
vec3 dinSheet( vec2 q, int depth, float seed )
{
    vec2  size = vec2( 1.4142136, 1.0 );
    vec2  o = vec2( 0.0 );
    float path = 0.0;
    for ( int i = 0; i < 10; ++i )
    {
        if ( i >= depth )
            break;
        bool wide = size.x > size.y;
        if ( wide )
        {
            size.x *= 0.5;
            if ( q.x >= o.x + size.x )
            {
                o.x += size.x;
                path = path * 2.0 + 1.0;
            }
            else
                path = path * 2.0;
        }
        else
        {
            size.y *= 0.5;
            if ( q.y >= o.y + size.y )
            {
                o.y += size.y;
                path = path * 2.0 + 1.0;
            }
            else
                path = path * 2.0;
        }
    }
    vec2 l = ( q - o ) / size;
    vec2 win = ( hash22( vec2( mod( path, 997.0 ), seed ) ) - 0.5 ) * 0.3;
    vec3 col = imgLod( ( l - 0.5 ) * 0.8 + 0.5 + win, 0.3 + 0.55 * float( depth ) )
               * ( 0.82 + 0.25 * hash21( vec2( mod( path, 991.0 ), seed + 1.0 ) ) );
    col *= 0.85 + 0.2 * smoothstep( 0.0, 0.03, min( min( l.x, l.y ), min( 1.0 - l.x, 1.0 - l.y ) ) );
    return col;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float t = 0.03 * sceneTime + 0.2 * audioAdvance;
    vec2  q = rot2( t ) * p * 1.1;
    q = abs( fract( q * 0.5 / vec2( 1.4142136, 1.0 ) + 0.5 ) * 2.0 - 1.0 ) * vec2( 1.4142136, 1.0 );
    float d = 1.3 + 2.2 * clamp( baseP, 0.0, 1.0 ) + 1.0 * sin( 6.2831853 * clamp( audioPhrasePos, 0.0, 1.0 ) );
    int   di = int( floor( d ) );
    float f = smoothstep( 0.55, 1.0, fract( d ) );
    vec3  col = mix( dinSheet( q, di, 1.0 ), dinSheet( q, di + 1, 1.0 ), f );
    finish( col * ( 0.95 + 0.15 * clamp( audioSwell, 0.0, 1.0 ) ) );
}
