#version 330 core
/*****************************************************************************\
 *                              WindowGrilleGlide.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WINDOW GRILLE GLIDE: the shadow of a window grille with rosettes glides over the photo: a lattice of bars with a
 *  rosette -- a ring of petals with an open heart -- at every crossing, so that at the crossings points of light
 *  remain in the shade; the shadow glides in a direction that turns slowly with the phase of the music, over the
 *  photo as the sun moves over the floor.
 *
 *  Light warm, shade cool, the edges softening as the shade moves away.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the direction in which the shadow glides (integrated)
 *    audioSwell      -> the density of the shade
 *
 *  Knobs: gridP (the size of the grille), hueP.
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

/**  The photo lit by a warm light and shaded by a soft shadow.
 *
 * @param c    The photo's colour. (in)
 * @param sh   The shadow, 0 lit .. 1 in shade. (in)
 * @param den  How dark the shade is, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 lightAndShade( vec3 c, float sh, float den )
{
    vec3 lit = c * vec3( 1.12, 1.03, 0.88 ) * 1.1;
    vec3 shade = c * vec3( 0.55, 0.66, 0.82 ) * ( 1.0 - 0.6 * den );
    return mix( lit, shade, clamp( sh, 0.0, 1.0 ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float gl = 0.1 * audioPhase + 0.02 * sceneTime;
    vec2  q = p + 0.35 * vec2( cos( gl ), sin( 0.7 * gl ) );
    float s = 0.42 - 0.2 * clamp( gridP, 0.0, 1.0 );
    vec2  f = ( q / s - floor( q / s + 0.5 ) );
    float bars = max( smoothstep( 0.045, 0.02, abs( f.x ) ), smoothstep( 0.045, 0.02, abs( f.y ) ) );
    float r = length( f ), a = atan( f.y, f.x );
    float petal = 0.2 + 0.05 * cos( 8.0 * a );
    float rose = smoothstep( 0.05, 0.02, abs( r - petal ) - 0.025 );
    float heart = smoothstep( 0.1, 0.12, r );
    float sh = max( bars * heart, rose );
    vec3  c = imgLod( p * 0.8 + 0.5, 0.7 );
    finish( lightAndShade( c, sh, 0.5 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) ) );
}
