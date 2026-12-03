#version 330 core
/*****************************************************************************\
 *                              BeatFrequencyDrift.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BEAT FREQUENCY DRIFT: two band-pass copies of the photo (the middle scales only) glide past each other at a
 *  ratio of speeds and the picture shows only what they have in common -- the product of the two bands, which
 *  swells into beating moire where the copies are out of step, and shows the photo's own fine structure where they
 *  agree -- laid over its coarse colour.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the ratio of the two speeds glides with each harmonic change (integrated)
 *    audioAdvance    -> the copies' motion (integrated)
 *    audioSwell      -> the strength of the beating
 *
 *  Knobs: bandP (which scales the copies hold), ratioP (the base ratio of the speeds), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float bandP;  ///< Band knob, 0..1.
uniform float ratioP; ///< Ratio knob: the base ratio of the speeds, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float t = sceneTime * 0.4 + 2.0 * audioAdvance;
    float lo = 0.8 + 1.5 * clamp( bandP, 0.0, 1.0 );
    float ratio = 1.15 + 0.5 * clamp( ratioP, 0.0, 1.0 ) + 0.2 * sin( 0.5 * audioHarmAdvance );
    vec2  d1 = 0.07 * t * vec2( cos( 0.2 ), sin( 0.2 ) ) * 0.5;
    vec2  d2 = ratio * d1;
    vec2  a = uv + d1, b = uv + d2;
    float band1 = luma( imgLod( a, lo ) ) - luma( imgLod( a, lo + 1.5 ) );
    float band2 = luma( imgLod( b, lo ) ) - luma( imgLod( b, lo + 1.5 ) );
    float beat = band1 * band2 * 90.0 * ( 0.5 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) );
    vec3  base = imgLod( uv, 4.0 );
    vec3  c = imgLod( uv, 0.5 );
    vec3  col = base * ( 0.75 + 0.5 * clamp( beat, -0.6, 1.2 ) ) + 0.55 * ( c - base );
    finish( col * 1.1 );
}
