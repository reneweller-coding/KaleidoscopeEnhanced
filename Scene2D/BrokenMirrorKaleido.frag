#version 330 core
/*****************************************************************************\
 *                              BrokenMirrorKaleido.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BROKEN MIRROR KALEIDO: a kaleidoscope in which one mirror after another turns transparent: where a mirror is
 *  missing an unfolded sector remains, with the whole photo as it is, and the symmetry breaks open, the folded and
 *  the free picture side by side in one rosette.
 *
 *  The missing mirror wanders round with the phase of the music, and how transparent it turns follows the swell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> how transparent the missing mirror is
 *    audioPhase      -> the missing mirror wanders round (integrated)
 *
 *  Knobs: sectorP (how many mirrors), hueP.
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

uniform float sectorP; ///< Sector knob: how many mirrors, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float n = 2.0 * floor( 3.0 + 4.0 * clamp( sectorP, 0.0, 1.0 ) );
    float r = length( p ), a = atan( p.y, p.x ) + 0.01 * sceneTime;
    float w = 6.2831853 / n;
    float k = floor( a / w );
    float fa = a - k * w;
    float fold = abs( fa - 0.5 * w );
    vec2  qf = r * vec2( cos( fold ), sin( fold ) ) * 1.3;
    vec3  folded = imgLod( qf * 0.8 + 0.5, 0.7 );
    vec3  free = imgLod( p * 0.8 + 0.5, 0.7 );
    float m = 0.05 * audioPhase + 0.015 * sceneTime;
    float dk = abs( mod( k - n * fract( m / n * 1.0 ) + 0.5 * n, n ) - 0.5 * n );
    float tr = smoothstep( 1.4, 0.2, dk ) * ( 0.55 + 0.45 * clamp( audioSwell, 0.0, 1.0 ) );
    finish( mix( folded, free, tr ) * 1.05 );
}
