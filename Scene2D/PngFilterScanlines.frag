#version 330 core
/*****************************************************************************\
 *                              PngFilterScanlines.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PNG FILTER SCANLINES: the line filters of PNG: every line of the photo is coded with one of five filters (none,
 *  sub, up, average, paeth), and the picture shows the result with deliberately mixed-up filters, so every line
 *  carries its own distortion of the neighbour.
 *
 *  The filters' weights per line move slowly, so the stripes of filters flow through the picture.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the filters' weights move from line to line (integrated)
 *    audioSwell       -> the amplification of the residuals
 *
 *  Knobs: sizeP (the height of a line), hueP.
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
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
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
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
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

/**  The Paeth predictor of PNG, per channel.
 *
 * @param a  The left neighbour. (in)
 * @param b  The upper neighbour. (in)
 * @param c  The upper-left neighbour. (in)
 *
 * @return
 *   The predicted colour.
 **/
vec3 paeth( vec3 a, vec3 b, vec3 c )
{
    vec3 p = a + b - c;
    vec3 pa = abs( p - a );
    vec3 pb = abs( p - b );
    vec3 pc = abs( p - c );
    vec3 ra = step( pa, pb ) * step( pa, pc );
    vec3 rb = ( 1.0 - ra ) * step( pb, pc );
    return ra * a + rb * b + ( 1.0 - ra - rb ) * c;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float px = resolution.y / 270.0;
    vec2  uv = p * 0.85 + 0.5 + 0.03 * vec2( sin( 0.05 * sceneTime ), cos( 0.04 * sceneTime ) );
    float e = 0.005;
    vec3  c = imgLod( uv, 0.4 );
    vec3  l = imgLod( uv - vec2( e, 0.0 ), 0.4 );
    vec3  u = imgLod( uv - vec2( 0.0, e ), 0.4 );
    vec3  ul = imgLod( uv - vec2( e, e ), 0.4 );
    float h = ( 2.0 + 4.0 * clamp( sizeP, 0.0, 1.0 ) ) * px;
    float row = floor( gl_FragCoord.y / h );
    float k = 2.0 + 2.5 * clamp( audioSwell, 0.0, 1.0 );
    float a = 0.12 * audioHarmAdvance + 0.03 * sceneTime;
    float w0 = exp( 2.2 * sin( 0.37 * row + a * 1.0 + 0.0 ) );
    float w1 = exp( 2.2 * sin( 0.53 * row + a * 1.3 + 1.3 ) );
    float w2 = exp( 2.2 * sin( 0.29 * row + a * 0.7 + 2.6 ) );
    float w3 = exp( 2.2 * sin( 0.61 * row + a * 1.1 + 3.9 ) );
    float w4 = exp( 2.2 * sin( 0.43 * row + a * 0.9 + 5.2 ) );
    float ws = w0 + w1 + w2 + w3 + w4;
    vec3  r1 = 0.5 + k * ( c - l );
    vec3  r2 = 0.5 + k * ( c - u );
    vec3  r3 = 0.5 + k * ( c - 0.5 * ( l + u ) );
    vec3  r4 = 0.5 + k * ( c - paeth( l, u, ul ) );
    vec3  col = ( w0 * c + w1 * r1 + w2 * r2 + w3 * r3 + w4 * r4 ) / ws;
    // The filtered rows as relief on the picture: as grey residuals alone they were one tone from edge to edge.
    finish( richOf( uv, 0.4 ) * ( 0.2 + 1.7 * clamp( luma( col ), 0.0, 1.0 ) ) );
}
