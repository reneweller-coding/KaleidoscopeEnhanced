#version 330 core
/*****************************************************************************\
 *                              ChainLinkFenceShadow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHAIN LINK FENCE SHADOW: a chain-link fence throws its diamond mesh onto the photo: thin wires that cross at the
 *  fence's knots, soft-edged shadows that distort in perspective as the light moves round, the mesh stretched out
 *  in the direction of the light.
 *
 *  The mesh is a pattern of two sets of diagonal lines; the light wanders with the phase of the music, the width of
 *  the mesh with the spectral spread.  Light is warm, shade cool.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the direction of the light (integrated): the mesh stretches and shifts
 *    audioSpread     -> the width of the mesh
 *
 *  Knobs: wireP (the thickness of the wires), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.

uniform float wireP; ///< Wire knob: the thickness of the wires, 0..1.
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

/**  The photo lit by a warm light and shaded by a soft shadow.
 *
 * @param c    The photo's colour. (in)
 * @param sh   The shadow, 0 lit .. 1 in shade. (in)
 * @param den  How dark the shade is, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 lightAndShade( vec3 c, float sh, float den )
{
    vec3 lit = c * vec3( 1.12, 1.03, 0.88 ) * 1.1;
    vec3 shade = c * vec3( 0.55, 0.66, 0.82 ) * ( 1.0 - 0.6 * den );
    return mix( lit, shade, clamp( sh, 0.0, 1.0 ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float ph = 0.1 * audioPhase + 0.015 * sceneTime;
    vec2  L = 0.35 * vec2( cos( ph ), sin( 0.8 * ph + 1.0 ) );
    vec2  q = p * ( 1.0 + 0.6 * dot( p, L ) ) + 0.3 * L * ( 1.0 + length( p ) );
    // A fixed mesh: scaled by the spectral spread, the fence moved its far wires by whole cells from frame to frame
    // (04.12.2026).
    float s = 0.15;
    float u = ( q.x + q.y ) / s, v = ( q.x - q.y ) / s;
    float wr = 0.05 + 0.07 * clamp( wireP, 0.0, 1.0 );
    float soft = 0.02 + 0.03 * length( p );
    float l1 = smoothstep( wr + soft, wr - soft * 0.5, 0.5 - abs( fract( u ) - 0.5 ) );
    float l2 = smoothstep( wr + soft, wr - soft * 0.5, 0.5 - abs( fract( v ) - 0.5 ) );
    float sh = max( l1, l2 );
    vec3  c = imgLod( p * 0.8 + 0.5, 0.7 );
    finish( lightAndShade( c, sh, 0.7 ) );
}
