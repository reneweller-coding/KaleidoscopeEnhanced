#version 330 core
/*****************************************************************************\
 *                              PinnaTwistRings.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PINNA TWIST RINGS: the Pinna-Brelstaff illusion: rings of black and bright parallelograms, the slant of every
 *  ring opposite to its neighbours'; as the picture is carried toward the eye the rings seem to turn.
 *
 *  The picture flies on: the rings are laid out on a logarithmic scale, so the drive of the music zooms it
 *  endlessly inward without a seam.  The parallelograms are the photo's dark and light tones; the number of
 *  elements round a ring follows the key, crossing over from one count to the next.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the zoom (integrated; the pattern repeats from ring to ring, so it never jumps)
 *    audioHarmAdvance -> the number of elements in a ring (crossing over)
 *
 *  Knobs: ringP (how dense the rings are), hueP.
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
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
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

/**  The picture with a given number of elements round the rings.
 *
 * @param p   The pixel. (in)
 * @param nb  The elements in a ring. (in)
 * @param K   The rings to the e-fold of the radius. (in)
 *
 * @return
 *   The colour.
 **/
vec3 pinnaRings( vec2 p, float nb, float K )
{
    float r = length( p ) + 0.001, a = atan( p.y, p.x );
    float lr = ( log( r ) - 0.01 * audioAdvance - 0.004 * sceneTime ) * K;
    float j = floor( lr );
    float fr = fract( lr );
    float u = ( a / 6.2831853 + 0.5 ) * nb;
    float fa = fract( u );
    float par = mod( floor( u ) + j, 2.0 );
    float sg = mod( j, 2.0 ) < 0.5 ? 1.0 : -1.0;
    vec2  lc = vec2( fa - 0.5 + sg * 0.55 * ( fr - 0.5 ), fr - 0.5 );
    float inside = smoothstep( 0.5, 0.42, abs( lc.x ) * 1.0 ) * smoothstep( 0.5, 0.42, abs( lc.y ) );
    vec3  c = imgLod( p * 0.8 + 0.5, 1.2 );
    return mix( c * 0.5, par < 0.5 ? c * 0.1 : c * 1.25, inside );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float K = 3.0 + 3.5 * clamp( ringP, 0.0, 1.0 );
    float nb = 18.0 + 10.0 * ( 0.5 + 0.5 * sin( 0.45 * audioHarmAdvance ) );
    // an even number of tiles round every ring: with an odd one two dark ones or two light ones meet
    float n0 = 2.0 * floor( 0.5 * nb );
    finish( mix( pinnaRings( p, n0, K ), pinnaRings( p, n0 + 2.0, K ), smoothstep( 0.0, 1.0, fract( 0.5 * nb ) ) ) );
}
