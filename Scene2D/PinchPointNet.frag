#version 330 core
/*****************************************************************************\
 *                              PinchPointNet.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PINCH POINT NET: a dozen Gaussian pin points that gather the photo like pins stuck into cloth, wandering on
 *  Lissajous paths; between the pins folds form where the pulls oppose.
 *
 *  Near each pin the photo is drawn in toward it and shrunk, so the picture looks like a smocked fabric with moving
 *  pleats.  The pull follows the swell, the paths' frequency the chords of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the strength of the pull
 *    audioHarmAdvance -> the paths' frequency ratio drifts with the chords
 *
 *  Knobs: pinP (the size of the pins' reach), hueP.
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

uniform float pinP; ///< Pin knob: the size of the pins' reach, 0..1.
uniform float hueP; ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float t = 0.03 * sceneTime + 0.1 * audioAdvance;
    float fr = 1.0 + 0.25 * sin( 0.45 * audioHarmAdvance );
    float sg = 0.18 + 0.12 * clamp( pinP, 0.0, 1.0 );
    float pull = 0.5 + 1.3 * clamp( audioSwell, 0.0, 1.0 );
    vec2  uvp = p;
    for ( int i = 0; i < 12; ++i )
    {
        float fi = float( i );
        vec2  c = vec2( 0.8 * sin( t * ( 1.0 + 0.13 * fi ) * fr + 2.1 * fi ),
                        0.4 * sin( t * ( 1.3 + 0.11 * fi ) + 1.7 * fi ) );
        vec2  d = p - c;
        float g = exp( -dot( d, d ) / ( sg * sg ) );
        uvp += d * g * pull * 1.2;
    }
    finish( imgLod( uvp * 0.8 + 0.5, 0.7 ) * 1.08 );
}
