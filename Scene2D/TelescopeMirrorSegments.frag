#version 330 core
/*****************************************************************************\
 *                              TelescopeMirrorSegments.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TELESCOPE MIRROR SEGMENTS: the hexagonal mirror segments of a great telescope, eighteen of them in two rings,
 *  each tilted a little: the photo breaks into as many images, and as the mirror is aligned they close into one
 *  single picture.
 *
 *  The tilt falls away in the loud passages and opens in the soft.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the tilt closes in the forte (the segments align) and opens in the piano
 *    audioAdvance    -> the segments' slow wander (integrated)
 *
 *  Knobs: tiltP (how wrong the segments start), hueP.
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

uniform float tiltP; ///< Tilt knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float t = 0.04 * sceneTime + 0.3 * audioAdvance;
    float N = 3.2;
    vec2  q = p * N;
    vec2  r = vec2( 1.0, 1.7320508 );
    vec2  h = r * 0.5;
    vec2  a = mod( q, r ) - h;
    vec2  b = mod( q - h, r ) - h;
    vec2  gv = dot( a, a ) < dot( b, b ) ? a : b;
    vec2  cid = floor( ( q - gv ) * 2.0 + 0.5 );
    float tilt = ( 1.0 - smoothstep( 0.25, 0.9, clamp( audioSwell, 0.0, 1.0 ) ) )
                 * ( 0.04 + 0.16 * clamp( tiltP, 0.0, 1.0 ) );
    vec2  off = ( hash22( cid ) - 0.5 ) * 2.0 * tilt
                + 0.01 * vec2( sin( t + cid.x ), cos( t + cid.y ) )
                      * ( 1.0 - 0.7 * smoothstep( 0.25, 0.9, clamp( audioSwell, 0.0, 1.0 ) ) );
    vec3  col = imgLod( p * 0.8 + 0.5 + off, 0.4 );
    float edge = smoothstep(
        0.0, 0.05,
        0.5 - max( abs( gv.x * 0.866 + gv.y * 0.5 ), max( abs( gv.y ), abs( gv.x * 0.866 - gv.y * 0.5 ) ) ) );
    col *= 0.85 + 0.2 * edge;
    finish( col * 1.05 );
}
