#version 330 core
/*****************************************************************************\
 *                              FoldedStrataPhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FOLDED STRATA PHOTO: the rows of the photo as sedimentary layers, folded into saddles and troughs and tipped
 *  over into recumbent folds; the fold axes wander and the cross-section shows every layer in its own colour --
 *  each layer is one row of the photo, laid along the fold, with thin dark joints between the layers and a fault
 *  that slides the layers apart by a smooth step.
 *
 *  The amplitude of the folds follows the swell, their wavelength the spectral spread, and at a new section the
 *  fault glides to a new throw.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the folds' amplitude
 *    audioSpread     -> the folds' wavelength
 *    audioSectionId/Prev/Age -> the fault's throw glides to a new value at a section change
 *
 *  Knobs: layerP (how many layers), hueP.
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
uniform float audioSpread;      ///< Spectral spread, 0..1.
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.

uniform float layerP; ///< Layer knob, 0..1.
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
    float t = 0.02 * sceneTime + 0.1 * audioAdvance;
    float k = 3.0 + 4.0 * ( 1.0 - clamp( audioSpread, 0.0, 1.0 ) );
    float A = 0.07 + 0.13 * clamp( audioSwell, 0.0, 1.0 );
    float x2 = p.x + 0.12 * sin( 2.3 * p.y + 0.7 * t );
    float v = p.y + A * sin( k * x2 + t ) + 0.5 * A * sin( 1.7 * k * p.x - 0.8 * t + 2.0 * p.y );
    float blend = smoothstep( 0.0, 6.0, audioSectionAge );
    float th_a = 0.04 * ( mod( max( audioSectionPrev, 0.0 ), 3.0 ) - 1.0 ),
          th_b = 0.04 * ( mod( max( audioSectionId, 0.0 ), 3.0 ) - 1.0 );
    float fault = smoothstep( -0.03, 0.03, dot( p, normalize( vec2( 1.0, 0.45 ) ) ) - 0.12 * sin( 0.05 * sceneTime ) );
    v += mix( th_a, th_b, blend ) * fault;
    float N = 14.0 + 22.0 * clamp( layerP, 0.0, 1.0 );
    float lay = v * N;
    vec2  uv = vec2( 0.5 + 0.18 * sin( floor( lay ) * 1.3 ), v * 0.8 + 0.5 );
    vec3  c = imgLod( uv, 4.0 + 0.0 * fract( lay ) );
    vec3  c2 = imgLod( vec2( p.x * 0.5 + 0.5, v * 0.8 + 0.5 ), 2.5 );
    float joint = smoothstep( 0.0, 0.08, fract( lay ) ) * smoothstep( 1.0, 0.92, fract( lay ) );
    finish( mix( c, c2, 0.4 ) * ( 0.55 + 0.5 * joint ) * 1.15 );
}
