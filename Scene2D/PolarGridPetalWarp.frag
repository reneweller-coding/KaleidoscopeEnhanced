#version 330 core
/*****************************************************************************\
 *                              PolarGridPetalWarp.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  POLAR GRID PETAL WARP: a polar net whose rings turn against one another and draw petals into the photo: every
 *  ring is rotated a little differently, and the radius of the photo swells and shrinks by turns round the ring, so
 *  that the picture is a flower of petals with the rings sliding past each other.
 *
 *  The number of petals follows the key (crossing over from one count to the next), the turning of the rings the
 *  phase of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the number of petals (crossing over)
 *    audioPhase      -> the rings turn against each other (integrated)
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

/**  The picture with a given number of petals.
 *
 * @param p  The pixel. (in)
 * @param n  The petals. (in)
 *
 * @return
 *   The colour.
 **/
vec3 petalWarp( vec2 p, float n )
{
    float r = length( p ) + 0.0005, a = atan( p.y, p.x );
    float K = 3.0 + 5.0 * clamp( ringP, 0.0, 1.0 );
    float rho = 0.4 * sin( 6.2831853 * r * K * 0.5 + 0.3 * audioPhase ) * smoothstep( 0.0, 0.25, r );
    float pet = 1.0 + 0.2 * sin( n * ( a + rho ) );
    vec2  q = r * pet * vec2( cos( a + 0.5 * rho ), sin( a + 0.5 * rho ) );
    return imgLod( q * 0.8 + 0.5, 0.7 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float n = 5.0 + 5.0 * ( 0.5 + 0.5 * sin( 0.45 * audioHarmAdvance ) );
    float n0 = floor( n );
    finish( mix( petalWarp( p, n0 ), petalWarp( p, n0 + 1.0 ), smoothstep( 0.0, 1.0, fract( n ) ) ) * 1.08 );
}
