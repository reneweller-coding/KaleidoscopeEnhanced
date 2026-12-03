#version 330 core
/*****************************************************************************\
 *                              JpegGenerationLoss.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  JPEG GENERATION LOSS: generation loss: the photo is saved again and again, each round with a small shift of the
 *  block grid; the block edges, rings and colour patches pile up and turn the picture into a repetition of its own
 *  mistakes.
 *
 *  Four grids of different offsets each keep the brightness in coarse steps and the colour in blocks of double
 *  size, and the number of rounds in force glides.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the number of generations in force (one to four)
 *    audioAdvance -> the grids shift (integrated)
 *
 *  Knobs: sizeP (the block size), hueP.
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

/**  One generation of the block coding: brightness in coarse steps per block, colour in blocks of double size.
 *
 * @param fc  The pixel coordinate. (in)
 * @param o   The offset of the block grid. (in)
 * @param Bb  The block size per 270 lines. (in)
 * @param px  The pixel scale (render height / 270). (in)
 * @param lv  The number of brightness steps. (in)
 *
 * @return
 *   The decoded colour.
 **/
vec3 jpegPass( vec2 fc, vec2 o, float Bb, float px, float lv )
{
    float B = Bb * px;
    vec2  cell = floor( ( fc + o ) / B );
    vec2  cp = ( cell + 0.5 ) * B - o;
    vec3  c = imgLod( ( cp - 0.5 * resolution ) / resolution.y * 0.8 + 0.5, log2( Bb ) - 0.4 );
    float y = luma( c );
    float yq = floor( y * lv + 0.5 ) / lv;
    vec2  o2 = o * 1.7;
    vec2  cell2 = floor( ( fc + o2 ) / ( 2.0 * B ) );
    vec2  cp2 = ( cell2 + 0.5 ) * 2.0 * B - o2;
    vec3  c2 = imgLod( ( cp2 - 0.5 * resolution ) / resolution.y * 0.8 + 0.5, log2( 2.0 * Bb ) - 0.4 );
    return vec3( yq ) + ( c2 - vec3( luma( c2 ) ) ) * 1.3;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  fc = gl_FragCoord.xy;
    float px = resolution.y / 270.0;
    float Bb = 8.0 + 10.0 * clamp( sizeP, 0.0, 1.0 );
    float G = 1.0 + 3.0 * ( 0.5 + 0.5 * sin( 0.06 * sceneTime + 1.5 * clamp( audioSwell, 0.0, 1.0 ) ) );
    float t = 0.01 * audioAdvance + 0.012 * sceneTime;
    vec3  sum = vec3( 0.0 );
    float ws = 0.0;
    for ( int g = 0; g < 4; ++g )
    {
        float fg = float( g );
        vec2  o = Bb * px * vec2( 0.37 * fg + 0.5 * sin( t + fg ), 0.21 * fg + 0.5 * cos( 1.3 * t + 2.0 * fg ) );
        float w = clamp( G - fg, 0.0, 1.0 );
        sum += w * jpegPass( fc, o, Bb, px, 6.0 + 2.0 * fg );
        ws += w;
    }
    vec3 col = sum / max( ws, 1e-3 );
    finish( col * 1.15 );
}
