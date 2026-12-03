#version 330 core
/*****************************************************************************\
 *                              EvanescentFrustratedReflectionRings.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  EVANESCENT FRUSTRATED REFLECTION RINGS: frustrated total reflection: where a second body comes near enough,
 *  light tunnels through the gap and shows up as a ring; the picture shows rings of the photo that light up where
 *  two surfaces approach.
 *
 *  A lens lies on a plate at a tilt: the gap grows with the square of the distance from the contact point; where it
 *  is small the photo shines through, beyond it Newton rings run and the rest mirrors a dark, blurred copy.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the gap: the pressure of the lens (the size of the contact patch)
 *    audioAdvance -> the contact point wanders (integrated)
 *
 *  Knobs: sizeP (the radius of curvature), hueP.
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
    vec2 cen = 0.25
               * vec2( sin( 0.012 * audioAdvance + 0.02 * sceneTime ), cos( 0.01 * audioAdvance + 0.015 * sceneTime ) );
    vec2  d = p - cen;
    float r2 = dot( d, d );
    float curv = 3.0 + 6.0 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) );
    float gap = ( r2 * curv ) * ( 1.0 - 0.7 * clamp( audioSwell, 0.0, 1.0 ) ) + 0.002
                + 0.03 * dot( d, vec2( 0.5, 0.2 ) );
    float contact = exp( -gap * 40.0 );
    float ring = 0.5 + 0.5 * cos( 6.2831853 * gap * 30.0 );
    vec3  c = imgLod( p * 0.85 + 0.5, 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.3 );
    vec3 mirror = imgLod( p * 0.85 + 0.5, 3.0 ) * 0.28 + vec3( 0.02, 0.03, 0.06 );
    vec3 rings = mix( vec3( 0.0 ), c, 0.5 + 0.5 * ring ) * exp( -gap * 6.0 );
    vec3 col = mirror + c * 1.4 * contact + rings * 0.9;
    finish( col );
}
