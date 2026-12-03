#version 330 core
/*****************************************************************************\
 *                              AsanohaHempStar.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ASANOHA HEMP STAR: asanoha, the hemp-leaf star: a star of triangles with six axes (here eight triangles to a
 *  square); each triangle shows the photo in one of its mirror images, and the star opens and closes like a
 *  blossom.
 *
 *  The photo is folded into one triangle of each cell and mirrored into the others, thin lines run along the folds,
 *  and the zoom into the photo breathes.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the opening: the zoom into the folded photo breathes (integrated)
 *    audioSwell       -> the brightness of the fold lines
 *
 *  Knobs: sizeP (the size of the cells), hueP.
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
    float S = 0.2 + 0.16 * clamp( sizeP, 0.0, 1.0 );
    S *= 1.0 + 0.1 * sin( 0.04 * sceneTime );
    vec2  q = p / S;
    vec2  ci = floor( q + 0.5 );
    vec2  f = q - ci;
    vec2  a = abs( f );
    float mx = max( a.x, a.y );
    float mn = min( a.x, a.y );
    float z = 0.7 + 0.4 * ( 0.5 + 0.5 * sin( 0.08 * audioHarmAdvance + 0.03 * sceneTime ) );
    vec2  uv = vec2( mx, mn ) * z * 0.5 * ( 1.0 + 0.0 ) + 0.5
               + 0.03 * vec2( sin( 0.5 * ci.x + 0.02 * sceneTime ), cos( 0.5 * ci.y ) );
    vec3  c = imgLod( uv, 0.6 );
    float l1 = 1.0 - smoothstep( 0.0, 0.025, abs( mx - mn ) );
    float l2 = 1.0 - smoothstep( 0.0, 0.025, mn );
    float l3 = 1.0 - smoothstep( 0.0, 0.025, abs( mx - 0.5 ) );
    float l4 = 1.0 - smoothstep( 0.0, 0.03, abs( mx + mn - 0.5 ) * 0.8 );
    float lines = max( max( l1, l2 ), max( l3, l4 * 0.7 ) );
    float tri = mod( floor( mn / max( mx, 1e-3 ) * 2.0 ), 2.0 );
    vec3  col = c * ( 0.75 + 0.35 * tri );
    col = mix( col, vec3( 0.95, 0.93, 0.85 ), lines * ( 0.2 + 0.3 * clamp( audioSwell, 0.0, 1.0 ) ) );
    finish( col * 1.1 );
}
