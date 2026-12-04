#version 330 core
/*****************************************************************************\
 *                              ChirpGratingPhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHIRP GRATING PHOTO: a grating whose frequency grows steadily across the picture lies in front of the photo,
 *  which appears as through a zone lens: the stripes crowd toward one side, bend the picture by their own slope,
 *  and the chirp rate wanders.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the chirp rate
 *    audioAdvance    -> the chirp's centre and the stripes' run (integrated)
 *
 *  Knobs: baseP (the lowest frequency), bendP (how strongly the stripes refract the picture), hueP.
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

uniform float baseP; ///< Base knob: the lowest frequency, 0..1.
uniform float bendP; ///< Bend knob: how strongly the stripes refract the picture, 0..1.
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
    float t = sceneTime * 0.2 + 1.5 * audioAdvance;
    float a = 0.5 + 0.2 * sin( 0.1 * t );
    vec2  dir = vec2( cos( a ), sin( a ) );
    float d = dot( p, dir ) + 0.3 * sin( 0.17 * t );
    float f0 = 6.0 + 14.0 * clamp( baseP, 0.0, 1.0 );
    // (the swell's share of the chirp 12 since 04.12.2026, it was 40: the phase moves by pi * chirp * d^2, and as the
    // swell fell at a quarter a second the stripes at the frame's edge ran 1.5 rad a frame -- a jump of 5.3 on the
    // catalogue bench with the event piece)
    float chirp = ( 14.0 + 12.0 * clamp( audioSwell, 0.0, 1.0 ) );
    float ph = 6.2831853 * ( f0 * d + 0.5 * chirp * d * d ) - 0.5 * t;
    float slope = 6.2831853 * ( f0 + chirp * d );
    vec2  uv = p * 0.8 + 0.5
               + dir * sin( ph ) * ( 0.01 + 0.03 * clamp( bendP, 0.0, 1.0 ) ) * 4.0 / ( 1.0 + 0.05 * slope );
    vec3  col = imgLod( uv, 0.5 ) * ( 0.55 + 0.5 * cos( ph ) );
    finish( col );
}
