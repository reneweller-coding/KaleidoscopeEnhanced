#version 330 core
/*****************************************************************************\
 *                              ViolinBowStickSlip.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  VIOLIN BOW STICK SLIP: the violin bow: sticking and slipping of the string produces the Helmholtz motion, a
 *  sawtooth wave; the photo is pushed over the surface in strips that stick and slip, without anything jolting (the
 *  teeth are soft).
 *
 *  Each strip follows a smooth sawtooth built from six harmonics, with its own phase, and the photo is drawn along
 *  with it.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the bow speed: the sawtooth's phase runs (integrated)
 *    audioSwell   -> the bow pressure: the amplitude of the sticking
 *
 *  Knobs: sizeP (the number of strips), hueP.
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

uniform float sizeP; ///< Size knob, 0..1.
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

/**  The Helmholtz motion of the bowed string: a smooth sawtooth from six harmonics.
 *
 * @param ph  The phase in cycles. (in)
 *
 * @return
 *   The displacement 0..1.
 **/
float helm( float ph )
{
    float s = 0.0;
    for ( int n = 1; n <= 6; ++n )
        s += sin( 6.2831853 * float( n ) * ph ) / float( n );
    return 0.5 - s / 3.1415927;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  q = gl_FragCoord.xy / resolution;
    float N = 14.0 + 30.0 * clamp( sizeP, 0.0, 1.0 );
    float row = floor( q.y * N );
    float fy = fract( q.y * N );
    float h = hash21( vec2( row, 3.0 ) );
    float ph = 0.015 * audioAdvance + 0.02 * sceneTime + h;
    float A = 0.05 + 0.1 * clamp( audioSwell, 0.0, 1.0 );
    float off = A * ( helm( ph ) - 0.5 ) * 2.0;
    vec2  p = vec2( ( q.x - 0.5 ) * resolution.x / resolution.y + off, ( q.y - 0.5 ) );
    vec3  c = imgLod( p * 0.85 + 0.5, 0.5 );
    float edge = smoothstep( 0.0, 0.08, fy ) * ( 1.0 - smoothstep( 0.92, 1.0, fy ) );
    float sheen = 0.9 + 0.2 * ( 1.0 - abs( 2.0 * fy - 1.0 ) );
    finish( c * ( 0.5 + 0.5 * edge ) * sheen * 1.1 );
}
