#version 330 core
/*****************************************************************************\
 *                              PeyoteBeadwork.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PEYOTE BEADWORK: beadwork in peyote stitch: the photo made of beads, every second row shifted by half a bead,
 *  every bead a small shaded oval in its own colour with a bright glint, the beads shimmering and the whole fabric
 *  sliding slowly sideways.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the fabric slides (integrated)
 *    audioSwell      -> the shimmer's strength
 *
 *  Knobs: beadsP (how many beads), hueP.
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

uniform float beadsP; ///< Beads knob: how many beads, 0..1.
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
    float t = 0.05 * sceneTime + 0.4 * audioPhase;
    float R = 26.0 + 32.0 * clamp( beadsP, 0.0, 1.0 );
    float row = floor( p.y * R );
    float fy = fract( p.y * R ) - 0.5;
    float W = R * 0.62;
    float x = ( p.x + 0.05 * t ) * W + 0.5 * mod( row, 2.0 );
    float cx = floor( x );
    float fx = fract( x ) - 0.5;
    vec2  cp = vec2( ( cx + 0.5 - 0.5 * mod( row, 2.0 ) ) / W - 0.05 * t, ( row + 0.5 ) / R );
    vec3  c = imgLod( cp * 0.8 + 0.5, 1.5 );
    vec2  d = vec2( fx / 0.5, fy / 0.5 );
    float r2 = dot( d, d );
    float bead = smoothstep( 1.0, 0.85, r2 );
    float shade = 0.55 + 0.6 * sqrt( max( 1.0 - r2, 0.0 ) );
    float glint = smoothstep( 0.1, 0.0, length( d - vec2( -0.3, -0.35 ) ) )
                  * ( 0.4 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) );
    float shim = 0.9 + 0.2 * sin( 6.0 * hash21( vec2( cx, row ) ) + 2.0 * t * 6.0 );
    vec3  col = vec3( 0.04 ) + c * shade * shim * bead + glint * bead;
    finish( col * 1.1 );
}
