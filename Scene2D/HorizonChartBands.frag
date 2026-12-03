#version 330 core
/*****************************************************************************\
 *                              HorizonChartBands.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HORIZON CHART BANDS: a horizon chart: the photo is shown as a series of time series in folded, coloured bands
 *  that lie on top of each other; where a value rises beyond a band, it is folded back and drawn again in a darker
 *  tone.
 *
 *  Twelve rows each follow one line of the photo, and the depth of the folding glides steadily.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the fold depth (the number of bands)
 *    audioAdvance -> the series run through the rows (integrated)
 *
 *  Knobs: sizeP (the number of rows), hueP.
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

/**  One horizon-chart colour: the photo's brightness of the row folded into nb bands.
 *
 * @param q     The position in the picture 0..1. (in)
 * @param rows  The number of rows. (in)
 * @param nb    The number of bands. (in)
 * @param t     The time. (in)
 *
 * @return
 *   The colour.
 **/
vec3 horizon( vec2 q, float rows, float nb, float t )
{
    float row = floor( q.y * rows );
    float fy = fract( q.y * rows );
    vec2  uv = vec2( q.x * 0.85 + 0.075 + 0.0 * t, ( row + 0.5 ) / rows * 0.85 + 0.075 );
    vec3  c = imgLod( uv + vec2( 0.04 * sin( 0.05 * t + row ), 0.0 ), 2.0 + 0.2 * log2( rows ) );
    float v = clamp( luma( c ) * 0.95, 0.0, 0.999 ) * nb;
    float jt = floor( v );
    float fr = fract( v );
    float j = fy < fr ? jt : jt - 1.0;
    float inten = ( j + 1.0 ) / nb;
    vec3  tint = mix( vec3( luma( c ) ), c, 1.5 );
    float edge = smoothstep( 0.0, 0.06, fy ) * ( 1.0 - smoothstep( 0.94, 1.0, fy ) );
    return tint * ( 0.15 + 0.95 * inten ) * ( 0.8 + 0.2 * edge );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  q = gl_FragCoord.xy / resolution;
    float rows = 8.0 + 8.0 * clamp( sizeP, 0.0, 1.0 );
    float nbf = 2.0 + 4.0 * ( 0.5 + 0.5 * sin( 0.05 * sceneTime + 1.5 * clamp( audioSwell, 0.0, 1.0 ) ) );
    float t = sceneTime + 4.0 * audioAdvance;
    float n0 = floor( nbf );
    float f = smoothstep( 0.0, 1.0, fract( nbf ) );
    vec3  col = mix( horizon( q, rows, n0, t ), horizon( q, rows, n0 + 1.0, t ), f );
    finish( col * 1.1 );
}
