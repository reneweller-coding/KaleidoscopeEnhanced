#version 330 core
/*****************************************************************************\
 *                              AutostereogramDepthDrift.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  AUTOSTEREOGRAM DEPTH DRIFT: a random-dot stereogram, the "magic eye": the photo's brightness is the hidden
 *  depth, encoded in a repeating random pattern; with relaxed eyes the photo stands out as relief, and the random
 *  pattern itself drifts slowly sideways, so the relief stays while its dots flow.
 *
 *  Each pixel looks back by one pattern period, corrected by the depth, until it lands in the first strip.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell       -> the depth spread (how far the relief stands out)
 *    audioAdvance     -> the dot pattern drifts (integrated)
 *    audioHarmAdvance -> the colour of the noise follows the key
 *
 *  Knobs: sizeP (the period of the pattern), hueP.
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

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
}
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
    vec2  fc = gl_FragCoord.xy;
    float px = resolution.y / 270.0;
    float T = ( 22.0 + 25.0 * clamp( sizeP, 0.0, 1.0 ) ) * px;
    float k = T * ( 0.14 + 0.1 * clamp( audioSwell, 0.0, 1.0 ) );
    float pos = fc.x;
    for ( int i = 0; i < 40; ++i )
    {
        if ( pos < T )
            break;
        vec2  pc = vec2( pos, fc.y );
        float d = luma( imgLod( ( pc - 0.5 * resolution ) / resolution.y * 0.8 + 0.5, 3.0 ) );
        pos -= T - k * ( d - 0.5 );
    }
    float drift = 0.6 * sceneTime + 0.5 * audioAdvance;
    vec2  g = vec2( pos + drift, fc.y );
    float h = hash21( floor( g / ( 1.5 * px ) ) );
    float h2 = hash21( floor( g / ( 1.5 * px ) ) + 17.0 );
    vec3  pal = hsv2rgb( vec3( fract( 0.08 * audioHarmAdvance + 0.55 * h2 ), 0.55, 1.0 ) );
    vec3  col = pal * ( 0.25 + 0.9 * h );
    finish( col );
}
