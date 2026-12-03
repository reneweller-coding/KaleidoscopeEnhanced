#version 330 core
/*****************************************************************************\
 *                              LensBlurGhostBokeh.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LENS BLUR GHOST BOKEH: the photo through an objective with aperture blades whose shape turns: every bright point
 *  becomes a polygon (a bokeh disc), and the number of blades glides continuously (the polygon's corners round or
 *  sharpen) while the photo's dark parts stay soft.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the number of blades glides from three to nine with the harmony (integrated)
 *    audioSwell      -> the size of the discs
 *    audioPhase      -> the polygon turns (integrated)
 *
 *  Knobs: sizeP (the base size of the discs), hueP.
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
    float t = 0.3 * sceneTime + 2.0 * audioPhase;
    float n = 3.5 + 5.0 * ( 0.5 - 0.5 * cos( 0.25 * audioHarmAdvance ) );
    float R = ( 0.012 + 0.035 * clamp( sizeP, 0.0, 1.0 ) ) * ( 0.6 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) );
    vec3  sum = vec3( 0.0 );
    float ws = 0.0;
    for ( int i = 0; i < 28; ++i )
    {
        float fi = float( i );
        float rr = sqrt( ( fi + 0.5 ) / 28.0 );
        float a = 2.399963 * fi + 0.1 * t;
        float sec = 6.2831853 / n;
        float edge = cos( 3.14159265 / n ) / cos( mod( a, sec ) - 0.5 * sec );
        vec2  off = rr * edge * R * vec2( cos( a ), sin( a ) ) * 1.0;
        vec3  c = imgLod( uv + off, 1.0 );
        float w = 0.3 + 4.0 * pow( luma( c ), 3.0 );
        sum += c * w;
        ws += w;
    }
    finish( sum / ws * 1.05 );
}
