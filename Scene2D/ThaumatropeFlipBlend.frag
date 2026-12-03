#version 330 core
/*****************************************************************************\
 *                              ThaumatropeFlipBlend.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  THAUMATROPE FLIP BLEND: the thaumatrope: a disc printed differently on its two sides that flips so fast that
 *  both pictures fuse into one.
 *
 *  Here the photo and its colour-inverted mirror image fuse, and the fusing glides between the photo and its
 *  counter picture; at half the two lie on each other as a double exposure with bright, complementary colours.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos   -> the mixing glides once around the phrase (periodic)
 *    audioAdvance     -> the axis of the flip turns (integrated)
 *
 *  Knobs: sizeP (how far the back is moved), hueP.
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
    float ax = 0.4 + 0.02 * audioAdvance + 0.04 * sceneTime;
    vec2  n = vec2( -sin( ax ), cos( ax ) );
    vec2  pr = p - 2.0 * dot( p, n ) * n;
    pr += ( clamp( sizeP, 0.0, 1.0 ) - 0.5 ) * 0.15 * vec2( cos( ax ), sin( ax ) );
    vec3  f = imgLod( p * 0.85 + 0.5, 0.4 );
    vec3  b = vec3( 1.0 ) - imgLod( pr * 0.85 + 0.5, 0.4 );
    float m = smoothstep( 0.1, 0.9, 0.5 + 0.5 * sin( 6.2831853 * audioPhrasePos ) );
    vec3  col = mix( f, b, m );
    float both = sin( 3.1415927 * m );
    col = mix( col, 1.0 - ( 1.0 - f ) * ( 1.0 - b ), 0.45 * both );
    finish( col * 1.05 );
}
