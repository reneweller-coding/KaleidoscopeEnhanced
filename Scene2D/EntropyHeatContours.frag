#version 330 core
/*****************************************************************************\
 *                              EntropyHeatContours.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ENTROPY HEAT CONTOURS: the local information density of the photo as a height map with contour lines: where the
 *  picture is rich in detail the surface is high, where it is smooth it is low; the photo lies underneath in
 *  subdued colours, and the contour lines glide with the width of the window through the picture, cool where it is
 *  low and hot where it is high.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos -> the window's width breathes once a phrase (periodic)
 *    audioSwell     -> the density of the contour lines
 *
 *  Knobs: sizeP (the base width of the window), hueP.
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
    vec2  uv = p * 0.85 + 0.5 + 0.02 * vec2( sin( 0.05 * sceneTime ), cos( 0.04 * sceneTime ) );
    float rho = ( 0.008 + 0.02 * clamp( sizeP, 0.0, 1.0 ) ) * ( 1.0 + 0.35 * sin( 6.2831853 * audioPhrasePos ) );
    float m = 0.0;
    float m2 = 0.0;
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            float l = luma( imgLod( uv + rho * vec2( float( i ), float( j ) ), 0.6 ) );
            m += l;
            m2 += l * l;
        }
    m /= 9.0;
    m2 /= 9.0;
    float h = sqrt( max( m2 - m * m, 0.0 ) ) * 5.0;
    float K = 6.0 + 8.0 * clamp( audioSwell, 0.0, 1.0 );
    float x = h * K;
    float aa = fwidth( x ) + 1e-4;
    float line = 1.0 - smoothstep( 0.0, aa * 1.8 + 0.06, abs( fract( x - 0.5 ) - 0.5 ) );
    vec3  hot = hsv2rgb( vec3( fract( 0.6 - 0.5 * clamp( h, 0.0, 1.0 ) ), 0.8, 1.0 ) );
    vec3  ph = imgLod( uv, 0.5 );
    vec3  base = mix( vec3( luma( ph ) ), ph, 0.5 ) * 0.55;
    vec3  col = mix( base, hot, line * 0.85 );
    finish( col * 1.2 );
}
