#version 330 core
/*****************************************************************************\
 *                              PixelBinningMosaic.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PIXEL BINNING MOSAIC: pixel binning: the sensor gathers 2x2, 4x4, 8x8 pixels into one, and the photo passes
 *  steadily through the mosaic sizes; in every size the blocks show their own mean, and the two grids of
 *  neighbouring sizes blend into each other, so the picture goes from fine to coarse and back without a jump.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the block size wanders through the powers of two (integrated)
 *    audioSwell   -> the contrast of the blocks
 *
 *  Knobs: sizeP (the smallest block), hueP.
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

/**  The mean colour of the block of the given size that contains the pixel.
 *
 * @param fc  The pixel coordinate. (in)
 * @param Bb  The block size per 270 lines. (in)
 *
 * @return
 *   The colour.
 **/
vec3 binned( vec2 fc, float Bb )
{
    float B = Bb * resolution.y / 270.0;
    vec2  cell = floor( fc / B );
    vec2  c = ( cell + 0.5 ) * B;
    vec2  pc = ( c - 0.5 * resolution ) / resolution.y;
    return imgLod( pc * 0.8 + 0.5, log2( Bb ) - 0.6 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  fc = gl_FragCoord.xy;
    float e = 1.0 + 3.0 * ( 0.5 + 0.5 * sin( 0.06 * sceneTime + 0.05 * audioAdvance ) );
    e += 0.6 * clamp( sizeP, 0.0, 1.0 );
    float e0 = floor( e );
    float fr = e - e0;
    vec3  a = binned( fc, exp2( e0 ) );
    vec3  b = binned( fc, exp2( e0 + 1.0 ) );
    vec3  col = mix( a, b, smoothstep( 0.0, 1.0, fr ) );
    col = mix( vec3( luma( col ) ), col, 1.0 + 0.3 * clamp( audioSwell, 0.0, 1.0 ) );
    finish( col * 1.1 );
}
