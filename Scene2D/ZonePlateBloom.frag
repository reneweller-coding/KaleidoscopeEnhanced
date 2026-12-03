#version 330 core
/*****************************************************************************\
 *                              ZonePlateBloom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ZONE PLATE BLOOM: a Fresnel zone plate whose rings are modulated by the photo: the picture appears as the phase
 *  of the rings, which crowd closer toward the edge; where the photo is bright the rings shift forward, where it is
 *  dark back, so the picture is drawn in the bending of the rings, in its own colours.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the ring count glides to the next simple ratio with each harmonic change (integrated)
 *    audioAdvance    -> the rings run outward (integrated)
 *    audioSwell      -> how strongly the photo bends the rings
 *
 *  Knobs: ringsP (the base ring count), centreP (how far the plate's centre wanders), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float ringsP;  ///< Rings knob: the base ring count, 0..1.
uniform float centreP; ///< Centre knob: how far the plate's centre wanders, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    vec2  uv = p * 0.8 + 0.5;
    float t = sceneTime * 0.3 + 2.0 * audioAdvance;
    vec2  c0 = 0.12 * clamp( centreP, 0.0, 1.0 ) * vec2( sin( 0.13 * t ), cos( 0.11 * t ) );
    float r2 = dot( p - c0, p - c0 );
    float N = 14.0 + 30.0 * clamp( ringsP, 0.0, 1.0 ) + 4.0 * sin( 0.4 * audioHarmAdvance );
    vec3  c = imgLod( uv, 0.5 );
    float L = luma( imgLod( uv, 1.5 ) );
    float ph = 6.2831853 * ( N * r2 - 0.4 * t ) + 6.2831853 * ( 0.6 + 1.6 * clamp( audioSwell, 0.0, 1.0 ) ) * L;
    float ring = 0.5 + 0.5 * cos( ph );
    vec3  col = c * ( 0.25 + 1.0 * smoothstep( 0.1, 0.9, ring ) ) + 0.1 * imgLod( uv, 4.0 );
    finish( col );
}
