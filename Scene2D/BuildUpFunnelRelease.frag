#version 330 core
/*****************************************************************************\
 *                              BuildUpFunnelRelease.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BUILD UP FUNNEL RELEASE: as the tension of a build-up rises the photo is drawn into a funnel that winds tighter
 *  and tighter, the centre dark and deep; at the drop the funnel opens softly into a flower whose petals spread
 *  outward and fade back to the plain photo.
 *
 *  Only the slow tension curve and the drop's own decay drive it, no raw signal.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBuildUp    -> the funnel: how deep, how tightly wound
 *    audioDrop       -> the release: the flower of petals that opens and fades
 *    audioAdvance    -> the winding turns (integrated)
 *
 *  Knobs: petalP (the number of petals of the release), hueP.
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
uniform float audioBuildUp;   ///< Build-up toward a drop, 0..1.
uniform float audioDrop;      ///< Drop envelope: high after a detected drop, decaying.

uniform float petalP; ///< Petal knob: the number of petals of the release, 0..1.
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
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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
    float r = length( p ) + 0.0005, a = atan( p.y, p.x );
    float T = clamp( audioBuildUp, 0.0, 1.0 ), D = clamp( audioDrop, 0.0, 1.0 );
    float k = floor( 4.0 + 4.0 * clamp( petalP, 0.0, 1.0 ) );
    float suck = 1.0 + 2.4 * T * exp( -2.2 * r );
    float swirl = 3.0 * T * exp( -3.0 * r ) + 0.4 * T + 0.05 * audioAdvance * T;
    float bloom = 1.0 - 0.45 * D * ( 0.5 + 0.5 * cos( k * a + 0.5 * audioAdvance ) ) * exp( -1.6 * r );
    vec2  q = rot2( swirl ) * p * suck * bloom;
    vec3  c = imgLod( q * 0.8 + 0.5, 0.6 + 1.2 * T * exp( -4.0 * r ) );
    float depth = 1.0 - 0.7 * T * exp( -14.0 * r * r );
    float flash = 1.0 + 0.35 * D * exp( -2.0 * r );
    finish( c * depth * flash * 1.08 );
}
