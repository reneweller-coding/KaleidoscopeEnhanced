#version 330 core
/*****************************************************************************\
 *                              MackayRaysPhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MACKAY RAYS PHOTO: Mackay's rays: two sets of thin rays out of two centres that drift across each other, and
 *  where the rays cross the picture flickers with moire flowers that are not drawn.
 *
 *  The rays are lines in the photo's dark colour on a bright ground cut from the photo.  The number of rays follows
 *  the key (crossing over from a count to the next), the two centres drift apart and together with the drive of the
 *  music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the number of rays (crossing over)
 *    audioAdvance    -> the centres drift (integrated)
 *
 *  Knobs: lineP (how thick the rays are), hueP.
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

uniform float lineP; ///< Line knob: how thick the rays are, 0..1.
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

/**  Two sets of rays with a given count.
 *
 * @param p  The pixel. (in)
 * @param n  The rays in each set. (in)
 *
 * @return
 *   The darkening, 0..1.
 **/
float mackayLines( vec2 p, float n )
{
    float t = 0.02 * sceneTime + 0.06 * audioAdvance;
    vec2  c1 = 0.12 * vec2( cos( t ), sin( 0.7 * t ) ) + vec2( -0.1, 0.0 );
    vec2  c2 = 0.12 * vec2( cos( 0.8 * t + 2.0 ), sin( t + 1.0 ) ) + vec2( 0.1, 0.0 );
    float a1 = atan( p.y - c1.y, p.x - c1.x ), a2 = atan( p.y - c2.y, p.x - c2.x );
    float th = 0.1 + 0.25 * clamp( lineP, 0.0, 1.0 );
    float l1 = smoothstep( 1.0 - th - 0.12, 1.0 - th, abs( fract( n * a1 / 6.2831853 ) - 0.5 ) * 2.0 );
    float l2 = smoothstep( 1.0 - th - 0.12, 1.0 - th, abs( fract( n * a2 / 6.2831853 + 0.5 ) - 0.5 ) * 2.0 );
    return clamp( l1 + l2 - l1 * l2, 0.0, 1.0 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float n = 50.0 + 30.0 * ( 0.5 + 0.5 * sin( 0.45 * audioHarmAdvance ) );
    float n0 = floor( n );
    float l = mix( mackayLines( p, n0 ), mackayLines( p, n0 + 1.0 ), smoothstep( 0.0, 1.0, fract( n ) ) );
    vec3  c = imgLod( p * 0.8 + 0.5, 1.5 );
    vec3  bg = mix( c, vec3( 1.0 ), 0.55 );
    finish( mix( bg, c * 0.12, l ) );
}
