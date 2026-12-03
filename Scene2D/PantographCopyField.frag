#version 330 core
/*****************************************************************************\
 *                              PantographCopyField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PANTOGRAPH COPY FIELD: pantograph joints that carry one movement to many scales at once: the photo appears as a
 *  copy in every joint, larger or smaller, and follows the same path -- a Lissajous curve traced by the pen of the
 *  master and by every copy in its own size, thin rods running from the master point to each copy.
 *
 *  The windows of the copies overlap in rounded squares.  The scale follows the swell of the music, the path the
 *  phase.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the scale of the copies
 *    audioPhase      -> the path is traced (integrated)
 *
 *  Knobs: pathP (the size of the path), hueP.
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

uniform float pathP; ///< Path knob: the size of the path, 0..1.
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

/**  The distance of a point to a segment.
 *
 * @param p  The point. (in)
 * @param a  One end. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float segD( vec2 p, vec2 a, vec2 b )
{
    vec2 pa = p - a, ba = b - a;
    return length( pa - ba * clamp( dot( pa, ba ) / max( dot( ba, ba ), 1e-6 ), 0.0, 1.0 ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    float t = 0.05 * sceneTime + 0.2 * audioPhase;
    vec2  path = ( 0.25 + 0.5 * clamp( pathP, 0.0, 1.0 ) ) * vec2( sin( 1.0 * t + 0.5 ), sin( 1.5 * t ) );
    float sc0 = 0.6 + 0.9 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col = imgLod( p * 0.8 + 0.5, 4.5 ) * 0.35;
    vec2  master = vec2( -0.75 * asp * 0.5, -0.3 );
    for ( int k = 0; k < 9; ++k )
    {
        float fk = float( k );
        vec2  cc = vec2( ( mod( fk, 3.0 ) - 1.0 ) * 0.55 * asp * 0.7, ( floor( fk / 3.0 ) - 1.0 ) * 0.33 );
        float sz = ( 0.14 + 0.08 * hash21( vec2( fk, 2.0 ) ) ) * sc0;
        vec2  q = ( p - cc ) / sz;
        vec2  win = abs( q ) - 0.9;
        float inside = smoothstep( 0.06, 0.0, max( win.x, win.y ) );
        if ( inside > 0.001 )
        {
            vec2 uv = vec2( 0.5 ) + ( q * 0.5 * 0.35 + path * 0.8 * 0.5 * ( 0.5 + hash21( vec2( fk, 7.0 ) ) ) ) * 0.8;
            vec3 c = imgLod( uv + 0.1 * vec2( hash21( vec2( fk, 1.0 ) ) - 0.5 ), 0.8 );
            col = mix( col, c * 1.15, inside );
        }
        vec2 pen = cc + path * sz * 0.5;
        col = mix( col, vec3( 1.0, 0.92, 0.7 ), smoothstep( 0.012, 0.004, segD( p, master, pen ) ) * 0.5 );
        col = mix( col, vec3( 1.0, 0.9, 0.6 ), smoothstep( 0.016, 0.006, length( p - pen ) ) );
    }
    finish( col );
}
