#version 330 core
/*****************************************************************************\
 *                              KinkFrontShift.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KINK FRONT SHIFT: a sine-Gordon kink: a front that shifts the photo by half the picture's width and yet stays
 *  continuous: it travels across the picture and behind it the photo lies shifted, until the next front -- an
 *  antikink -- brings it back; the pairs of fronts run on with the drive of the music, the photo sliding smoothly
 *  through the fronts as through a thin transition layer.
 *
 *  The fronts' width follows the swell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the fronts' width
 *    audioAdvance    -> the fronts run across (integrated)
 *
 *  Knobs: bandP (the distance between fronts), hueP.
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

uniform float bandP; ///< Band knob, 0..1.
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

/**  The kink profile: 0 far behind the front, 1 far ahead, passing through 0.5 at the front.
 *
 * @param x  The distance to the front, in units of its width. (in)
 *
 * @return
 *   The profile, 0..1.
 **/
float kinkS( float x )
{
    return atan( exp( clamp( x, -12.0, 12.0 ) ) ) * 0.63662;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    float P = ( 1.0 + 1.6 * clamp( bandP, 0.0, 1.0 ) ) * 1.0;
    float w = 0.02 + 0.07 * clamp( audioSwell, 0.0, 1.0 );
    float m = mod( p.x - 0.03 * audioAdvance - 0.02 * sceneTime + 0.25 * P, P ) - 0.25 * P;
    float u = kinkS( m / w ) - kinkS( ( m - 0.5 * P ) / w );
    float sh = u * 0.5 * asp;
    finish( imgLod( vec2( ( p.x - sh ) * 0.8 + 0.5, p.y * 0.8 + 0.5 ), 0.7 ) * 1.08 );
}
