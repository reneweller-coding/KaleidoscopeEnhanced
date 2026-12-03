#version 330 core
/*****************************************************************************\
 *                              FlipbookPageCascade.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FLIPBOOK PAGE CASCADE: a flip book that pages through the photo: the pages fall as a wave across the picture,
 *  each page showing the photo in another deformation (zoom, turn, colour cast), and every page edge throws a soft
 *  shadow.
 *
 *  The wave runs steadily; the page boundaries glide, and the photo behind each page stays in place.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the wave of pages runs on (integrated)
 *    audioSwell   -> the depth of the deformations
 *
 *  Knobs: sizeP (the number of pages in view), hueP.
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
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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
    float N = 6.0 + 8.0 * clamp( sizeP, 0.0, 1.0 );
    float ph = 0.05 * audioAdvance + 0.04 * sceneTime;
    float xn = ( p.x / 1.78 + 0.5 ) * N + ph * N * 0.5 + 0.25 * sin( 1.7 * p.y );
    float i = floor( xn );
    float fr = fract( xn );
    float dep = 0.5 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    float zi = 1.0 + 0.2 * dep * sin( i * 0.9 );
    float ri = 0.18 * dep * sin( i * 1.3 + 0.5 );
    vec2  sh = 0.06 * dep * vec2( cos( i * 2.1 ), sin( i * 1.7 ) );
    vec3  c = imgLod( rot2( ri ) * p / zi * 0.85 + 0.5 + sh, 0.5 );
    float h = 0.07 * i;
    c = mix( c, c.gbr, 0.18 * ( 0.5 + 0.5 * sin( i * 1.1 ) ) );
    c *= 0.9 + 0.1 * cos( h * 20.0 );
    float curl = 0.78 + 0.28 * smoothstep( 0.0, 0.7, fr );
    float edge = 1.0 - 0.5 * smoothstep( 0.05, 0.0, fr );
    finish( c * curl * edge * 1.15 );
}
