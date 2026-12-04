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
 *    audioDrop       -> the release: the flower of petals lights up and fades (light; a twentieth of it shape)
 *    audioAdvance    -> the winding rocks to and fro while the tension holds (integrated)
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
    // The winding follows the tension through an S (no pace at its start: the tension itself rises at once where
    // a build-up begins) and goes half as far as it did: at 2.4 and 3.0 the whole frame wound by three radians
    // within half a second of a snare roll's start -- six jumps on the bench with the event piece, 03.12.2026.
    // And it stays in the middle: the whole frame no longer turns with the tension (the tension rises by a tenth
    // within a third of a second where a snare roll begins; on a picture that otherwise stands still the middle's
    // winding, its pull and its blur still made seven jumps of eight times the neighbourhood on the bench, the
    // second look run of 03.12.2026) -- pull and winding fall off twice as fast with the radius and go a third
    // less far.
    float te = T * T * ( 3.0 - 2.0 * T );
    float suck = 1.0 + 0.9 * te * exp( -4.4 * r );
    // The winding rocks with the music's advance while the tension holds.  (As 0.05 * audioAdvance * T the whole
    // frame turned by the advance -- hundreds after some minutes of music -- times every change of the tension: a
    // third of a radian a frame where a snare roll began, five jumps on the bench with the event piece, 03.12.2026.)
    float swirl = ( 1.1 + 0.2 * sin( 0.05 * audioAdvance ) ) * te * exp( -6.0 * r );
    // The release: the petals as light, and a twentieth of them as shape -- the drop's pulse stands at full within
    // three frames, and at 0.45 the middle of the frame jumped outward with it.
    float petal = D * ( 0.5 + 0.5 * cos( k * a + 0.5 * audioAdvance ) ) * exp( -1.6 * r );
    float bloom = 1.0 - 0.05 * petal;
    vec2  q = rot2( swirl ) * p * suck * bloom;
    vec3  c = imgLod( q * 0.8 + 0.5, 0.6 + 0.8 * te * exp( -6.0 * r ) );
    float depth = 1.0 - 0.7 * T * exp( -14.0 * r * r );
    float flash = 1.0 + 0.35 * D * exp( -2.0 * r ) + 0.3 * petal;
    finish( c * depth * flash * 1.08 );
}
