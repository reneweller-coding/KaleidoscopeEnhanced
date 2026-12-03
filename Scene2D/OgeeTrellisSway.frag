#version 330 core
/*****************************************************************************\
 *                              OgeeTrellisSway.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  OGEE TRELLIS SWAY: an ogee lattice: onion arches in a grid, as in mashrabiya and wallpaper; the arches sway
 *  slightly as if in the wind, and the photo shines through the spaces between.
 *
 *  The lattice is the union of four circles per cell, sheared sideways by a slow wave, drawn as a gold bar, with
 *  the photo glowing in the openings.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the swaying of the lattice
 *    audioAdvance -> the sway's wave runs on (integrated)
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

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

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
    float S = 0.2 + 0.14 * clamp( sizeP, 0.0, 1.0 );
    float sw = ( 0.08 + 0.2 * clamp( audioSwell, 0.0, 1.0 ) )
               * sin( 1.6 * p.y + 0.06 * audioAdvance + 0.1 * sceneTime );
    vec2  q = vec2( p.x + sw * p.y * 0.0 + sw * 0.5, p.y ) / S;
    vec2  f = fract( q ) - 0.5;
    float d = 1e3;
    for ( int i = 0; i < 4; ++i )
    {
        vec2 c = vec2( ( i & 1 ) == 0 ? -0.5 : 0.5, ( i & 2 ) == 0 ? -0.5 : 0.5 );
        d = min( d, abs( length( f - c ) - 0.5 ) );
    }
    float bar = 1.0 - smoothstep( 0.025, 0.05, d );
    float hl = 1.0 - smoothstep( 0.0, 0.015, abs( d - 0.02 ) );
    vec3  c = imgLod( p * 0.85 + 0.5, 0.5 );
    vec3  gold = vec3( 1.0, 0.8, 0.4 ) * ( 0.7 + 0.4 * luma( imgLod( p * 0.85 + 0.5, 2.0 ) ) );
    vec3  col = c * ( 0.85 + 0.3 * smoothstep( 0.1, 0.5, d ) ) * ( 1.0 - bar );
    col = mix( col, gold, bar ) + hl * vec3( 1.0, 0.95, 0.8 ) * 0.2;
    finish( col * 1.1 );
}
