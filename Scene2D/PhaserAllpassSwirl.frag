#version 330 core
/*****************************************************************************\
 *                              PhaserAllpassSwirl.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHASER ALLPASS SWIRL: a phaser: allpass stages turn the phase depending on the frequency of the picture, and the
 *  mixing with the original makes notches that wander; the photo appears with swirls in its fine structures while
 *  the coarse tones stay as they are.
 *
 *  The fine structure is turned by an angle that varies in waves across the picture, using a quadrature copy made
 *  of two shifted samples.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the notches wander (integrated)
 *    audioRoughness -> how much of the detail the phaser turns (more when rough)
 *
 *  Knobs: sizeP (the scale of the fine structure), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.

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
    vec2  uv = p * 0.85 + 0.5;
    float lod = 2.0 + 2.0 * clamp( sizeP, 0.0, 1.0 );
    vec3  low = imgLod( uv, lod );
    vec3  c = imgLod( uv, 1.2 );
    vec3  hi = c - low;
    float e = 0.007;
    vec3  hx = ( imgLod( uv + vec2( e, 0.0 ), 0.3 ) - imgLod( uv - vec2( e, 0.0 ), 0.3 ) );
    vec3  hy = ( imgLod( uv + vec2( 0.0, e ), 0.3 ) - imgLod( uv - vec2( 0.0, e ), 0.3 ) );
    vec3  hq = ( hx + hy ) * 4.0;
    float k = 6.0;
    float phi = 3.0 * ( 0.5 + 0.5 * sin( k * 0.5 * ( p.x + 0.6 * p.y ) - 0.15 * audioAdvance - 0.1 * sceneTime ) )
                + 2.0 * sin( 2.0 * length( p ) - 0.05 * audioAdvance );
    vec3  rotd = hi * cos( phi ) + hq * sin( phi );
    vec3  col = low + ( 0.9 + 0.5 * clamp( audioRoughness, 0.0, 1.0 ) ) * rotd;
    finish( col * 1.1 );
}
