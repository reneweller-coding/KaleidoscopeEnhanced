#version 330 core
/*****************************************************************************\
 *                              FibonacciRectangleMosaic.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FIBONACCI RECTANGLE MOSAIC: squares of the golden rectangle's spiral subdivision -- a square cut from a
 *  rectangle of ratio 1.618, then from what is left, again and again -- filling the picture in a spiral, each
 *  square showing the photo at its own scale; the picture is mirrored over the whole screen, the spiral turns
 *  slowly and the division follows the swell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the spiral turns (integrated)
 *    audioSwell      -> the squares' windows zoom and the division deepens
 *
 *  Knobs: depthP (how many squares), zoomP (how large the windows are), hueP.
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

uniform float depthP; ///< Depth knob, 0..1.
uniform float zoomP;  ///< Zoom knob, 0..1.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float t = sceneTime * 0.03 + 0.25 * audioAdvance;
    vec2  q = rot2( t ) * p * 1.35;
    q = abs( fract( q * 0.5 + 0.5 ) * 2.0 - 1.0 ) * vec2( 1.618034, 1.0 );
    vec4  r = vec4( 0.0, 0.0, 1.618034, 1.0 );
    float depth = 5.0 + 5.0 * clamp( depthP, 0.0, 1.0 );
    vec3  col = imgLod( q * 0.5 + 0.2, 3.0 );
    for ( int i = 0; i < 11; ++i )
    {
        if ( float( i ) >= depth )
            break;
        float s = min( r.z, r.w );
        int   k = i - 4 * ( i / 4 );
        vec2  corner;
        vec4  rest;
        if ( k == 0 )
        {
            corner = r.xy;
            rest = vec4( r.x + s, r.y, r.z - s, r.w );
        }
        else if ( k == 1 )
        {
            corner = vec2( r.x, r.y + r.w - s );
            rest = vec4( r.x, r.y, r.z, r.w - s );
        }
        else if ( k == 2 )
        {
            corner = vec2( r.x + r.z - s, r.y );
            rest = vec4( r.x, r.y, r.z - s, r.w );
        }
        else
        {
            corner = r.xy;
            rest = vec4( r.x, r.y + s, r.z, r.w - s );
        }
        vec2 l = ( q - corner ) / s;
        if ( l.x >= 0.0 && l.x < 1.0 && l.y >= 0.0 && l.y < 1.0 )
        {
            float fi = float( i );
            float z = 0.5 + 0.9 * clamp( zoomP, 0.0, 1.0 )
                      + 0.3 * clamp( audioSwell, 0.0, 1.0 ) * sin( 0.4 * t * 20.0 + fi );
            vec2  uv = ( l - 0.5 ) * z * 0.9 + 0.5 + 0.12 * ( hash22( vec2( fi, 3.0 ) ) - 0.5 );
            col = imgLod( uv, 0.5 ) * ( 0.85 + 0.2 * hash21( vec2( fi, 8.0 ) ) );
            col *= 0.82 + 0.25 * smoothstep( 0.0, 0.04, min( min( l.x, l.y ), min( 1.0 - l.x, 1.0 - l.y ) ) );
            break;
        }
        r = rest;
    }
    finish( col * 1.05 );
}
