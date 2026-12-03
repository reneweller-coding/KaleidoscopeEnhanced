#version 330 core
/*****************************************************************************\
 *                              EnigmaRingsPhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ENIGMA RINGS PHOTO: Leviant's Enigma: rays of black and bright run out from the middle and across them lie a few
 *  rings painted in the photo's colour at the same brightness as the grey of the rays: in the rings the eye sees a
 *  shimmer circling round.
 *
 *  The rays are the photo's own dark and light tones; the number of rays follows the key (crossing over from a
 *  count to the next), the width of the rings the swell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the number of rays, with the chords (crossing over)
 *    audioSwell      -> the width of the rings
 *
 *  Knobs: ringP (the number of rings), hueP.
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

uniform float ringP; ///< Ring knob, 0..1.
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

/**  The picture with a given number of rays.
 *
 * @param p  The pixel. (in)
 * @param n  The number of rays (even). (in)
 * @param w  The width of the rings, 0..1 of the ring spacing. (in)
 *
 * @return
 *   The colour.
 **/
vec3 enigmaRays( vec2 p, float n, float w )
{
    float r = length( p ), a = atan( p.y, p.x );
    float ray = smoothstep( -0.06, 0.06, sin( n * a ) );
    vec3  c = imgLod( p * 0.8 + 0.5, 1.2 );
    vec3  col = mix( c * 0.12, c * 1.2, ray );
    float N = 3.0 + 5.0 * clamp( ringP, 0.0, 1.0 );
    float fr = fract( r * N * 1.6 );
    float band = smoothstep( 0.0, 0.08, fr ) * smoothstep( w, w - 0.08, fr );
    vec3  ringc = imgLod( vec2( 0.5 ), 7.0 );
    ringc = mix( vec3( luma( ringc ) ), ringc, 2.0 );
    ringc *= 0.55 / max( luma( ringc ), 0.05 );
    return mix( col, mix( ringc, col, 0.25 ), band * 0.8 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float n = 2.0 * ( 14.0 + 14.0 * ( 0.5 + 0.5 * sin( 0.45 * audioHarmAdvance ) ) );
    float n0 = 2.0 * floor( 0.5 * n );
    float w = 0.3 + 0.35 * clamp( audioSwell, 0.0, 1.0 );
    finish( mix( enigmaRays( p, n0, w ), enigmaRays( p, n0 + 2.0, w ), smoothstep( 0.0, 1.0, fract( 0.5 * n ) ) ) );
}
