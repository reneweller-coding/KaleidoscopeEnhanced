#version 330 core
/*****************************************************************************\
 *                              HermannGridPhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HERMANN GRID PHOTO: Hermann's grid: dark blocks cut from the photo with bright lanes between them; at the
 *  crossings of the lanes grey ghosts show that are not there, and run away from the eye.
 *
 *  The lanes sway very gently through the picture in a slow wave so that the ghosts are never still, and their
 *  width follows the swell of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the width of the lanes
 *    audioAdvance    -> the slow sway of the lattice (integrated)
 *
 *  Knobs: gridP (the size of the blocks), hueP.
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

uniform float gridP; ///< Grid knob, 0..1.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float s = 0.34 - 0.18 * clamp( gridP, 0.0, 1.0 );
    float t = 0.02 * sceneTime + 0.1 * audioAdvance;
    vec2  q = p + 0.02 * vec2( sin( 3.0 * p.y + t * 3.0 ), cos( 3.0 * p.x - t * 2.0 ) );
    vec2  f = abs( fract( q / s + 0.5 ) - 0.5 ) * s;
    float lane = 0.016 + 0.024 * clamp( audioSwell, 0.0, 1.0 );
    float in_lane = max( smoothstep( lane + 0.004, lane - 0.004, f.x ), smoothstep( lane + 0.004, lane - 0.004, f.y ) );
    vec3  c = imgLod( p * 0.8 + 0.5, 0.8 );
    finish( mix( c * 0.4, vec3( 0.97 ), in_lane ) );
}
