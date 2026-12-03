#version 330 core
/*****************************************************************************\
 *                              MoireReveal.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MOIRE REVEAL: the photo is hidden in the phase of a family of lines (the lines waver by the brightness) and a
 *  second, wandering grating decodes it: the photo shows only in narrow strips that glide over the picture, each
 *  strip reading one band of the brightness, under a fine line texture.
 *
 *  Elsewhere the lines stay a veil of the photo's own colours.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the decoding grating's angle (integrated)
 *    audioSwell      -> the strips' width (the decoder opens as the music swells)
 *    audioAdvance    -> the strips glide (integrated)
 *
 *  Knobs: linesP (the lines' density), bandP (how much brightness range one strip reads), hueP.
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

uniform float linesP; ///< Lines knob: the lines' density, 0..1.
uniform float bandP;  ///< Band knob, 0..1.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  uv = p * 0.8 + 0.5;
    float t = sceneTime * 0.25 + 12.0 * sceneAdvance;
    float ang = 0.35 + 0.25 * sin( 0.05 * ( sceneTime + 6.0 * audioPhase ) );
    float across = dot( p, vec2( cos( ang ), sin( ang ) ) );
    vec3  c = imgLod( uv, 0.5 );
    float L = luma( imgLod( uv, 2.0 ) );
    float K = 1.5 + 2.5 * clamp( bandP, 0.0, 1.0 );
    float width = 3.0 + 6.0 * ( 1.0 - clamp( audioSwell, 0.0, 1.0 ) );
    float bump = pow( 0.5 + 0.5 * cos( 6.2831853 * ( L * K - 0.08 * t - across * 1.3 ) ), width );
    float lines = 0.72 + 0.28 * cos( 6.2831853 * ( 40.0 + 50.0 * clamp( linesP, 0.0, 1.0 ) ) * p.y + 8.0 * L );
    vec3  col = c * ( 0.2 + 1.05 * bump ) * lines + imgLod( uv, 4.5 ) * 0.12;
    finish( col );
}
