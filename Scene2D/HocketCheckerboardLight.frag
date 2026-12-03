#version 330 core
/*****************************************************************************\
 *                              HocketCheckerboardLight.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HOCKET CHECKERBOARD LIGHT: the hocket: a melody is divided between voices, each plays only single notes; the
 *  picture is a chessboard on which one half of the squares carries the photo and the other half waits, and the
 *  halves swap in time.
 *
 *  The waiting squares show only the photo's dark, blurred echo; the swap passes smoothly through the phrase.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos -> which half is lit; a smooth cross-fade over the phrase (periodic)
 *    audioAdvance   -> the board drifts slowly (integrated)
 *
 *  Knobs: sizeP (the size of the squares), hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.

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
    float S = 0.1 + 0.1 * clamp( sizeP, 0.0, 1.0 );
    vec2  off = 0.05 * vec2( sin( 0.02 * audioAdvance + 0.03 * sceneTime ), cos( 0.017 * audioAdvance ) );
    vec2  g = ( p + off ) / S;
    vec2  ci = floor( g );
    vec2  f = fract( g );
    float par = mod( ci.x + ci.y, 2.0 );
    float ph = 6.2831853 * audioPhrasePos;
    float a = smoothstep( -0.5, 0.5, sin( ph ) );
    float lit = par < 0.5 ? a : 1.0 - a;
    vec3  c = imgLod( p * 0.85 + 0.5, 0.5 );
    vec3  echo = imgLod( p * 0.85 + 0.5, 3.2 ) * 0.22;
    float edge = smoothstep( 0.0, 0.04, min( min( f.x, 1.0 - f.x ), min( f.y, 1.0 - f.y ) ) );
    vec3  col = mix( echo, c * 1.1, lit );
    finish( col * ( 0.5 + 0.5 * edge ) * 1.1 );
}
