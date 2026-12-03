#version 330 core
/*****************************************************************************\
 *                              SlitArrayFringes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SLIT ARRAY FRINGES: the photo through a field of slits of changing width: behind every slit lies a diffraction
 *  pattern, the bright central band with fading side bands, in the photo's own colours; the slits' widths follow a
 *  slow wave across the field.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the slits' width (the pattern narrows as the slits open)
 *    audioHarmAdvance -> the number of slits steps to the next simple count (cross-faded, integrated)
 *    audioAdvance    -> the wave of widths runs (integrated)
 *
 *  Knobs: slitsP (the base count), hueP.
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

uniform float slitsP; ///< Slits knob: the base count, 0..1.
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
    float t = sceneTime * 0.3 + 2.0 * audioAdvance;
    float N = 8.0 + 10.0 * clamp( slitsP, 0.0, 1.0 ) + 2.0 * sin( 0.4 * audioHarmAdvance );
    float X = p.x / 1.7778 + 0.5;
    float g = X * N;
    float i = floor( g );
    float u = ( fract( g ) - 0.5 );
    float wd = 0.12 + 0.3 * clamp( audioSwell, 0.0, 1.0 );
    float a = wd * ( 0.5 + 0.5 * sin( 0.7 * i + 0.4 * t ) );
    float xx = 3.14159265 * u * ( 1.0 + 6.0 * a );
    float sinc = abs( xx ) < 1e-3 ? 1.0 : sin( xx * 3.0 ) / ( xx * 3.0 );
    float I = sinc * sinc;
    vec3  c = imgLod( uv, 0.5 );
    float slit = smoothstep( 0.5 * a + 0.02, 0.5 * a - 0.02, abs( u ) * 0.5 );
    vec3  col = c * ( 0.1 + 1.2 * I + 0.3 * slit );
    finish( col );
}
