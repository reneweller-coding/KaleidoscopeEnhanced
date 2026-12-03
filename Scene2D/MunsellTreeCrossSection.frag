#version 330 core
/*****************************************************************************\
 *                              MunsellTreeCrossSection.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MUNSELL TREE CROSS SECTION: the Munsell tree: cylinder coordinates of hue, value and chroma with an irregular
 *  edge; the picture shows cross sections on which the photo's colours look for their place.
 *
 *  Two pages of the colour tree (a hue and its complement) stand side by side: value upwards, chroma outwards, the
 *  gamut's edge is ragged and different for every hue, and the hue turns slowly; the photo gives a share of the
 *  colours.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the value of the page's lightest line (the brightness range)
 *    audioAdvance -> the hue turns (integrated)
 *
 *  Knobs: sizeP (the chroma range), hueP.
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
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 k = clamp( abs( mod( c.x * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
    return c.z * mix( vec3( 1.0 ), k, c.y );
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
    float asp = resolution.x / resolution.y;
    float hue = fract( 0.01 * audioAdvance + 0.02 * sceneTime );
    float side = p.x < 0.0 ? 1.0 : 0.0;
    float h = fract( hue + 0.5 * side );
    float cx = abs( p.x ) / ( 0.5 * asp ) * 1.0;
    float val = p.y + 0.5;
    float cmax = 0.95 * pow( max( sin( 3.1415927 * ( 0.15 + 0.7 * val ) ), 0.0 ), 0.7 )
                 * ( 0.7 + 0.3 * sin( 6.2831853 * h * 3.0 + 1.0 ) ) * ( 0.7 + 0.5 * clamp( sizeP, 0.0, 1.0 ) );
    float chroma = cx;
    float inside = 1.0 - smoothstep( cmax - 0.01, cmax, chroma );
    float sat = clamp( chroma / max( cmax, 0.05 ), 0.0, 1.0 );
    vec3  hs = hsv2rgb( vec3( h, sat * 0.95, val * ( 0.65 + 0.35 * clamp( audioSwell, 0.0, 1.0 ) ) + 0.1 ) );
    vec3  ph = imgLod( p * 0.85 + 0.5, 0.8 );
    vec3  col = mix( hs, hs * ( 0.4 + ph ), 0.35 ) * inside;
    float grid = ( 1.0 - smoothstep( 0.0, 0.004, abs( fract( val * 10.0 ) - 0.5 ) - 0.495 ) ) * 0.0;
    float axis = 1.0 - smoothstep( 0.0, 0.004, abs( p.x ) );
    vec3  bg = ph * 0.1 + vec3( 0.02 );
    finish( mix( bg, col * 1.15, inside ) + vec3( axis ) * 0.4 );
}
