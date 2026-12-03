#version 330 core
/*****************************************************************************\
 *                              BrightnessCartogram.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BRIGHTNESS CARTOGRAM: a cartogram: the bright regions of the photo swell, the dark ones shrink, as on a map
 *  drawn by population: the photo is read at a place moved up the slope of its own softened brightness, so that the
 *  bright places take more room and the dark less.
 *
 *  The inflation follows a threshold that wanders, so that now the very bright, now the middle tones are the ones
 *  that swell.  The strength follows the swell of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the strength of the inflation
 *    audioAdvance    -> the threshold wanders (integrated)
 *
 *  Knobs: softP (how soft the map is), hueP.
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

uniform float softP; ///< Soft knob: how soft the map is, 0..1.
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
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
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

/**  The weight of a place: the brightness of the photo softened, passed through the wandering threshold.
 *
 * @param p    The place. (in)
 * @param lod  The softening. (in)
 * @param thr  The threshold. (in)
 *
 * @return
 *   The weight, 0..1.
 **/
float cartW( vec2 p, float lod, float thr )
{
    return smoothstep( thr - 0.3, thr + 0.3, luma( imgLod( p * 0.8 + 0.5, lod ) ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float lod = 4.0 + 1.5 * clamp( softP, 0.0, 1.0 );
    float thr = 0.5 + 0.3 * sin( 0.05 * audioAdvance + 0.03 * sceneTime );
    float e = 0.03;
    vec2  g = vec2( cartW( p + vec2( e, 0.0 ), lod, thr ) - cartW( p - vec2( e, 0.0 ), lod, thr ),
                    cartW( p + vec2( 0.0, e ), lod, thr ) - cartW( p - vec2( 0.0, e ), lod, thr ) )
              / ( 2.0 * e );
    float k = 0.006 + 0.016 * clamp( audioSwell, 0.0, 1.0 );
    finish( imgLod( ( p + k * g ) * 0.8 + 0.5, 0.7 ) * 1.08 );
}
