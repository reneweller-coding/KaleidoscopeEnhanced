#version 330 core
/*****************************************************************************\
 *                              ZoetropeSlitStrips.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ZOETROPE SLIT STRIPS: the drum of a zoetrope seen from inside: rings of strips show the photo in successive
 *  shifts and stand in front of slits that scan the eye; the photo forms slowly sliding gear wheels of strips.
 *
 *  The rings move outwards, the slit gaps turn the other way, and where gap and ring cross the picture gets a
 *  tooth.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the rings run outwards and the slits turn (integrated)
 *    audioSwell   -> the shift between neighbouring rings
 *
 *  Knobs: sizeP (the width of the rings), hueP.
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

uniform float sizeP; ///< Size knob, 0..1.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float r = length( p );
    float a = atan( p.y, p.x );
    float w = 0.04 + 0.05 * clamp( sizeP, 0.0, 1.0 );
    float ph = 0.015 * audioAdvance + 0.012 * sceneTime;
    float rm = r / w - ph / w;
    float m = floor( rm );
    float fr = fract( rm );
    float sp = 0.012 + 0.02 * clamp( audioSwell, 0.0, 1.0 );
    vec2  sh = sp * m * vec2( 1.0, 0.4 );
    vec3  c = imgLod( p * 0.85 + 0.5 + sh, 0.5 );
    float ring = smoothstep( 0.0, 0.06, fr ) * ( 1.0 - smoothstep( 0.94, 1.0, fr ) );
    float rot = -0.06 * audioAdvance - 0.05 * sceneTime;
    float tooth = 0.5 + 0.5 * cos( 14.0 * ( a - rot ) + m * 0.7 );
    float gap = 0.4 + 0.6 * smoothstep( 0.25, 0.55, tooth );
    finish( c * ring * gap * 1.4 );
}
