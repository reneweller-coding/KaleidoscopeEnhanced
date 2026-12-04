#version 330 core
/*****************************************************************************\
 *                              SpiralHalftoneLine.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SPIRAL HALFTONE LINE: a single spiral whose line width follows the photo (spiral halftone); the spiral turns,
 *  and its pitch sways slowly.
 *
 *  An Archimedean spiral wound out of the middle of the picture, drawn in dark ink with a width that grows where
 *  the photo is dark; the pitch sways slowly, so the turns draw nearer and farther.
 *
 *  Audio Reactivity (structure, not only light):
 *    (the pitch no longer follows the spread: 04.12.2026)
 *    audioAdvance -> the spiral turns (integrated)
 *
 *  Knobs: sizeP (the line's strength), hueP.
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
    float r = length( p ) + 1e-4;
    float th = atan( p.y, p.x );
    // A fixed pitch with a slow sway: on the spectrum's spread the spiral -- a hundred turns to the edge -- ran by
    // whole turns at the edge from frame to frame (r / pitch; a jump on the catalogue bench with the event piece,
    // 04.12.2026).
    float pitch = 0.018 + 0.002 * sin( 0.04 * sceneTime );
    float s = r / pitch - th / 6.2831853 - 0.02 * audioAdvance - 0.03 * sceneTime;
    float fr = abs( fract( s ) - 0.5 ) * 2.0;
    vec3  c = imgLod( p * 0.85 + 0.5, 1.0 );
    float dark = clamp( 1.0 - luma( c ) * 1.1, 0.0, 1.0 );
    float w = ( 0.05 + 0.9 * dark ) * ( 0.6 + 0.6 * clamp( sizeP, 0.0, 1.0 ) );
    float line = 1.0 - smoothstep( w - 0.1, w, fr );
    vec3  paper = vec3( 0.95, 0.93, 0.88 );
    vec3  ink = mix( vec3( 0.04, 0.04, 0.06 ), c * 0.3, 0.35 );
    finish( mix( paper, ink, line ) );
}
