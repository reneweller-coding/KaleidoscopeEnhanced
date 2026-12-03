#version 330 core
/*****************************************************************************\
 *                              ParabolicDishField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PARABOLIC DISH FIELD: a field of parabolic mirrors that gather the photo's light into focal points: every dish
 *  shows its piece of the picture only as a bright spot and rings at its focus, so the picture is made of points
 *  and circles of light; the focal length follows the swell and the dish count the spectrum.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the focal length
 *    audioSpread     -> the number of dishes
 *    audioAdvance    -> the dishes drift (integrated)
 *
 *  Knobs: cellsP (the base count), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.

uniform float cellsP; ///< Cells knob: the base count, 0..1.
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
    float t = 0.03 * sceneTime + 0.4 * audioAdvance;
    float N = ( 6.0 + 8.0 * clamp( cellsP, 0.0, 1.0 ) ) * ( 0.85 + 0.3 * clamp( audioSpread, 0.0, 1.0 ) );
    vec2  q = p * N + vec2( sin( t ), cos( 0.8 * t ) );
    vec2  cell = floor( q );
    vec2  f = fract( q ) - 0.5;
    vec3  c = imgLod( ( cell + 0.5 - vec2( sin( t ), cos( 0.8 * t ) ) ) / N * 0.8 + 0.5, 1.5 );
    float r = length( f );
    float focal = 0.1 + 0.3 * clamp( audioSwell, 0.0, 1.0 );
    float spot = exp( -pow( r / ( 0.04 + 0.4 * ( focal - 0.1 ) ), 2.0 ) );
    float ring = exp( -pow( ( r - focal ) / 0.035, 2.0 ) ) * 0.7
                 + exp( -pow( ( r - 2.0 * focal ) / 0.04, 2.0 ) ) * 0.35;
    float dish = smoothstep( 0.48, 0.42, r ) * 0.4;
    vec3  col = c * ( dish + 1.6 * spot + 0.9 * ring );
    finish( col );
}
