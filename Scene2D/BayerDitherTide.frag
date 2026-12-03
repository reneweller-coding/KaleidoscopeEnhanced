#version 330 core
/*****************************************************************************\
 *                              BayerDitherTide.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BAYER DITHER TIDE: ordered dithering with Bayer matrices that glide in size between 2x2 and 16x16: the threshold
 *  rises and falls like a tide and the photo emerges as a pattern of dots and dissolves again; every colour channel
 *  is cut to a few levels by the same threshold pattern, so the dots are the photo's own colours.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> the matrix size (it glides, the larger one fading in)
 *    audioSwell      -> the threshold's tide
 *
 *  Knobs: levelsP (the number of colour levels), grainP (the dots' size), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float levelsP; ///< Levels knob: the number of colour levels, 0..1.
uniform float grainP;  ///< Grain knob: the dots' size, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The Bayer threshold of a pixel for a matrix of 2^n by 2^n.
 *
 * @param q  The pixel. (in)
 * @param n  The number of levels of the matrix, 1..4. (in)
 *
 * @return
 *   The threshold, 0..1.
 **/
float bayerAt( ivec2 q, int n )
{
    int v = 0;
    for ( int i = 0; i < 4; ++i )
    {
        if ( i >= n )
            break;
        int xb = ( q.x >> i ) & 1, yb = ( q.y >> i ) & 1;
        int sh = 2 * ( n - 1 - i );
        v |= ( yb << ( sh + 1 ) ) | ( ( xb ^ yb ) << sh );
    }
    return ( float( v ) + 0.5 ) / float( 1 << ( 2 * n ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  uv = p * 0.8 + 0.5;
    float t = sceneTime * 0.2 + 1.5 * audioAdvance;
    float nsz = 1.0
                + 3.0 * clamp( 0.6 * clamp( audioSpread, 0.0, 1.0 ) + 0.4 * ( 0.5 + 0.5 * sin( 0.3 * t ) ), 0.0, 1.0 );
    int   n0 = int( floor( nsz ) );
    float fr = fract( nsz );
    float cellsz = 1.0 + 3.0 * clamp( grainP, 0.0, 1.0 );
    ivec2 q = ivec2( floor( gl_FragCoord.xy / cellsz ) );
    float th = mix( bayerAt( q, n0 ), bayerAt( q, min( n0 + 1, 4 ) ), smoothstep( 0.3, 0.7, fr ) );
    float tide = 0.5 * sin( 0.5 * t ) * ( 0.4 + clamp( audioSwell, 0.0, 1.0 ) );
    float lv = 2.0 + 3.0 * clamp( levelsP, 0.0, 1.0 );
    vec3  c = imgLod( uv, 1.0 );
    vec3  col = floor( c * ( lv - 1.0 ) + th + tide * 0.5 ) / ( lv - 1.0 );
    finish( clamp( col, 0.0, 1.0 ) * 1.05 );
}
