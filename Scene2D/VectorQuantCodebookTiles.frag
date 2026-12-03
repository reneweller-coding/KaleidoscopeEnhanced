#version 330 core
/*****************************************************************************\
 *                              VectorQuantCodebookTiles.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  VECTOR QUANT CODEBOOK TILES: vector quantisation: the photo consists of tiles that all come from a codebook of
 *  simple patterns (a mean colour and a ramp of some direction and strength), and every tile takes the most similar
 *  pattern.
 *
 *  The codebook's size glides, so the pictures snaps into fewer and fewer, then more and more directions, softly
 *  mixed between neighbouring sizes.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the size of the codebook glides (integrated)
 *    audioSwell       -> the strength of the ramps
 *
 *  Knobs: sizeP (the tile size), hueP.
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

/**  A tile of the codebook: a mean colour and a ramp whose direction and strength are snapped to the codebook.
 *
 * @param f     The position in the cell. (in)
 * @param m     The tile's mean colour. (in)
 * @param grad  The tile's brightness gradient. (in)
 * @param N     The number of directions in the codebook. (in)
 * @param Nc    The number of colour levels. (in)
 * @param gain  The strength of the ramps. (in)
 *
 * @return
 *   The tile's colour at the point.
 **/
vec3 codeTile( vec2 f, vec3 m, vec2 grad, float N, float Nc, float gain )
{
    float th = atan( grad.y, grad.x );
    float dth = 6.2831853 / N;
    float t = th / dth;
    float i0 = floor( t );
    float w = smoothstep( 0.35, 0.65, fract( t ) );
    float thq = ( i0 + w ) * dth;
    float mag = length( grad ) * gain;
    float magq = floor( mag * 3.0 ) / 3.0 + smoothstep( 0.35, 0.65, fract( mag * 3.0 ) ) / 3.0;
    vec3  x = m * Nc;
    vec3  mq = ( floor( x ) + smoothstep( 0.3, 0.7, fract( x ) ) ) / Nc;
    return mq + magq * dot( f - 0.5, vec2( cos( thq ), sin( thq ) ) ) * 2.0;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  fc = gl_FragCoord.xy;
    float px = resolution.y / 270.0;
    float T = ( 11.0 + 12.0 * clamp( sizeP, 0.0, 1.0 ) ) * px;
    vec2  cell = floor( fc / T );
    vec2  f = fract( fc / T );
    vec2  org = cell * T;
    vec3  a = imgLod( ( ( org + vec2( 0.25, 0.25 ) * T ) - 0.5 * resolution ) / resolution.y * 0.8 + 0.5,
                      log2( T / px / 2.0 ) );
    vec3  b = imgLod( ( ( org + vec2( 0.75, 0.25 ) * T ) - 0.5 * resolution ) / resolution.y * 0.8 + 0.5,
                      log2( T / px / 2.0 ) );
    vec3  c = imgLod( ( ( org + vec2( 0.25, 0.75 ) * T ) - 0.5 * resolution ) / resolution.y * 0.8 + 0.5,
                      log2( T / px / 2.0 ) );
    vec3  d = imgLod( ( ( org + vec2( 0.75, 0.75 ) * T ) - 0.5 * resolution ) / resolution.y * 0.8 + 0.5,
                      log2( T / px / 2.0 ) );
    vec3  m = 0.25 * ( a + b + c + d );
    vec2  grad = vec2( luma( ( b + d ) - ( a + c ) ), luma( ( c + d ) - ( a + b ) ) ) * 0.5;
    float e = 5.0 * ( 0.5 + 0.5 * sin( 0.08 * audioHarmAdvance + 0.03 * sceneTime ) );
    float N0 = 3.0 + floor( e );
    float fe = smoothstep( 0.0, 1.0, fract( e ) );
    float gain = 1.4 + 1.2 * clamp( audioSwell, 0.0, 1.0 );
    float Nc = 3.0 + floor( e ) * 0.5;
    vec3  c0 = codeTile( f, m, grad, N0, Nc, gain );
    vec3  c1 = codeTile( f, m, grad, N0 + 1.0, Nc + 0.5, gain );
    vec3  col = mix( c0, c1, fe );
    float edge = smoothstep( 0.0, 0.04, f.x ) * smoothstep( 0.0, 0.04, f.y );
    finish( max( col, vec3( 0.0 ) ) * ( 0.88 + 0.12 * edge ) * 1.1 );
}
