#version 330 core
/*****************************************************************************\
 *                              DctBlockBasisMosaic.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DCT BLOCK BASIS MOSAIC: the photo in blocks of the discrete cosine transform: every block shows only its most
 *  important basis pictures, and their number glides steadily from one (a flat tile) up to the full set; the
 *  picture builds itself from checkerboard waves and dissolves into them again.
 *
 *  Every block takes sixteen samples, transforms them and rebuilds the block from the first few coefficients along
 *  the zig-zag.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the number of coefficients (build up to the photo, break down to blocks)
 *    audioAdvance -> the block grid slides over the photo (integrated)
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

/**  The four cosine basis functions of the 4-point transform at a position in the block.
 *
 * @param x  The position in the block 0..1. (in)
 *
 * @return
 *   The four basis values.
 **/
vec4 dctBasis( float x )
{
    return vec4( 1.0, cos( 3.1415927 * x ), cos( 6.2831853 * x ), cos( 9.4247780 * x ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  fc = gl_FragCoord.xy;
    float px = resolution.y / 270.0;
    float bb = 12.0 + 12.0 * clamp( sizeP, 0.0, 1.0 );
    float B = bb * px;
    vec2  o = B * vec2( sin( 0.01 * audioAdvance + 0.015 * sceneTime ), cos( 0.012 * audioAdvance ) ) * 3.0;
    vec2  g = ( fc + o ) / B;
    vec2  cell = floor( g );
    vec2  f = fract( g );
    vec3  s[16];
    for ( int j = 0; j < 4; ++j )
        for ( int i = 0; i < 4; ++i )
        {
            vec2 pc = ( cell + ( vec2( float( i ), float( j ) ) + 0.5 ) / 4.0 ) * B - o;
            s[j * 4 + i] = imgLod( ( pc - 0.5 * resolution ) / resolution.y * 0.8 + 0.5, log2( bb / 4.0 ) + 0.4 );
        }
    vec3 C[16];
    for ( int k = 0; k < 16; ++k )
        C[k] = vec3( 0.0 );
    for ( int j = 0; j < 4; ++j )
    {
        vec4 bj = dctBasis( ( float( j ) + 0.5 ) / 4.0 );
        vec3 T[4];
        for ( int u = 0; u < 4; ++u )
            T[u] = vec3( 0.0 );
        for ( int i = 0; i < 4; ++i )
        {
            vec4 bi = dctBasis( ( float( i ) + 0.5 ) / 4.0 );
            for ( int u = 0; u < 4; ++u )
                T[u] += s[j * 4 + i] * bi[u];
        }
        for ( int v = 0; v < 4; ++v )
            for ( int u = 0; u < 4; ++u )
                C[v * 4 + u] += T[u] * bj[v];
    }
    float n = 0.2
              + 6.4
                    * ( 0.5
                        + 0.5 * sin( 0.05 * sceneTime + 0.03 * audioAdvance + 2.0 * clamp( audioSwell, 0.0, 1.0 ) ) );
    vec4  bx = dctBasis( f.x );
    vec4  by = dctBasis( f.y );
    vec3  col = vec3( 0.0 );
    for ( int v = 0; v < 4; ++v )
        for ( int u = 0; u < 4; ++u )
        {
            float w = clamp( n - float( u + v ), 0.0, 1.0 );
            float a2 = ( u == 0 ? 0.25 : 0.5 ) * ( v == 0 ? 0.25 : 0.5 ) * 4.0;
            col += w * a2 * C[v * 4 + u] * bx[u] * by[v] * 0.25;
        }
    float edge = smoothstep( 0.0, 0.05, f.x ) * smoothstep( 0.0, 0.05, f.y );
    finish( max( col, vec3( 0.0 ) ) * ( 0.85 + 0.15 * edge ) * 1.1 );
}
