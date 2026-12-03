#version 330 core
/*****************************************************************************\
 *                              WateredSilkPhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WATERED SILK PHOTO: moire silk: the photo lies on a cloth whose ribs are crossed by two wavy line sets, so the
 *  beating of the lines throws watery bands of light and dark over the picture and a gloss band wanders across the
 *  folds.
 *
 *  Stuff and colour are the photo's own.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> the number of waves in the ribs
 *    audioPhase      -> the gloss band's travel and the waves' drift (integrated)
 *
 *  Knobs: ribsP (the ribs' fineness), glossP (the gloss's strength), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.

uniform float ribsP;  ///< Ribs knob: the ribs' fineness, 0..1.
uniform float glossP; ///< Gloss knob: the gloss's strength, 0..1.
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
    vec2  uv = p * 0.8 + 0.5;
    float t = sceneTime * 0.3 + 2.0 * audioPhase;
    float N = 40.0 + 60.0 * clamp( ribsP, 0.0, 1.0 );
    float k = 5.0 + 5.0 * clamp( audioSpread, 0.0, 1.0 );
    float w1 = p.y + 0.02 * sin( k * p.x + t ) + 0.01 * sin( 2.3 * k * p.x - 0.5 * t );
    float w2 = p.y + 0.02 * sin( 1.3 * k * p.x - 0.7 * t + 1.0 ) + 0.01 * sin( 3.1 * k * p.x + 0.3 * t );
    float pat = 0.5 + 0.5 * cos( 6.2831853 * N * ( w1 - w2 ) );
    float band = ( p.x * 0.4 + p.y ) - 0.5 * sin( 0.15 * t );
    float gloss = exp( -pow( band / 0.22, 2.0 ) ) * ( 0.2 + 0.8 * clamp( glossP, 0.0, 1.0 ) );
    vec3  col = imgLod( uv, 0.5 ) * ( 0.5 + 0.55 * pat ) + gloss * ( 0.12 + 0.3 * pat ) * vec3( 1.0, 0.97, 0.9 );
    finish( col );
}
