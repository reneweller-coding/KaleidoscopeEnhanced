#version 330 core
/*****************************************************************************\
 *                              CrossProcessCurves.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CROSS PROCESS CURVES: cross processing: every colour channel has an S-curve of its own, and the curves drift
 *  slowly, so that the shadows tip towards green, the lights towards yellow and the mid-tones towards magenta and
 *  back; the picture stays sharp and drifts slowly, only its tone moves.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the curves drift with the harmony (integrated)
 *    audioSpread      -> the steepness of the curves
 *
 *  Knobs: sizeP (how far the curves part), hueP.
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
uniform float audioSpread;      ///< Spectral spread, 0..1.
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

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

/**  An S-shaped tone curve of one channel with a movable middle.
 *
 * @param x  The argument. (in)
 * @param k  The strength of the curve. (in)
 * @param m  The middle of the curve. (in)
 *
 * @return
 *   The curved value.
 **/
float sCurve( float x, float k, float m )
{
    float y = clamp( x, 0.0, 1.0 );
    float s = y + k * y * ( 1.0 - y ) * ( y - m ) * 4.0;
    return clamp( s, 0.0, 1.2 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  uv = p * 0.8 + 0.5 + 0.06 * vec2( sin( 0.06 * sceneTime ), cos( 0.045 * sceneTime ) );
    vec3  c = imgLod( uv, 0.3 );
    float part = 0.25 + 0.55 * clamp( sizeP, 0.0, 1.0 );
    float h = 0.35 * audioHarmAdvance + 0.05 * sceneTime;
    float st = 0.8 + 0.5 * clamp( audioSpread, 0.0, 1.0 );
    float kr = st * ( 0.9 + 0.5 * sin( h ) );
    float kg = st * ( 0.9 + 0.5 * sin( h + 2.1 ) );
    float kb = st * ( 0.9 + 0.5 * sin( h + 4.2 ) );
    vec3  o = vec3( sCurve( c.r, kr * part, 0.5 + 0.2 * sin( h * 0.7 ) ),
                    sCurve( c.g, kg * part, 0.5 + 0.2 * sin( h * 0.7 + 2.1 ) ),
                    sCurve( c.b, kb * part, 0.5 + 0.2 * sin( h * 0.7 + 4.2 ) ) );
    finish( o * 1.1 );
}
