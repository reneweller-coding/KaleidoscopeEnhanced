#version 330 core
/*****************************************************************************\
 *                              FlangerSweepFringes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FLANGER SWEEP FRINGES: a flanger: the photo is mixed with a copy delayed by fractions of a pixel that swings
 *  slowly to and fro, so that stripes appear in the edges that open and close; the three colours have slightly
 *  different delays, and so the stripes are in colour.
 *
 *  The delay sweeps from nothing to a few pixels in a smooth wave, and the sign of the copy changes slowly.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the sweep's phase (integrated)
 *    audioSwell   -> the sweep's width
 *
 *  Knobs: sizeP (the greatest delay), hueP.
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
    vec2  uv = p * 0.85 + 0.5 + 0.02 * vec2( sin( 0.04 * sceneTime ), cos( 0.03 * sceneTime ) );
    float lfo = 0.5 + 0.5 * sin( 0.12 * sceneTime + 0.08 * audioAdvance );
    float dmax = ( 0.004 + 0.012 * clamp( sizeP, 0.0, 1.0 ) ) * ( 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    float d = dmax * lfo * lfo;
    float sg = tanh( 3.0 * sin( 0.05 * sceneTime + 0.03 * audioAdvance ) );
    vec2  dir = vec2( 0.8, 0.6 );
    vec3  col;
    for ( int k = 0; k < 3; ++k )
    {
        float dk = d * ( 1.0 + 0.35 * ( float( k ) - 1.0 ) );
        float a = imgLod( uv, 0.3 )[k];
        float b = imgLod( uv + dir * dk, 0.3 )[k];
        float b2 = imgLod( uv - dir * dk, 0.3 )[k];
        col[k] = a + sg * 0.9 * ( 0.5 * ( b + b2 ) - a ) * 2.2 + 0.0;
    }
    finish( clamp( col, 0.0, 1.4 ) * 1.1 );
}
