#version 330 core
/*****************************************************************************\
 *                              CepstrumRahmonicStripes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CEPSTRUM RAHMONIC STRIPES: the cepstrum: the periodicities in the spectrum of each row show up as stripes
 *  ("rahmonics"); the photo turns into rows of stripes that correspond to its row structure.
 *
 *  For every row the self-similarity along the row is shown against the offset, which is the horizontal axis; the
 *  rows run through the photo and the stripes' brightness is the match.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the stripe frequency glides (integrated)
 *    audioAdvance     -> the rows run through the photo
 *
 *  Knobs: sizeP (the height of a row), hueP.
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
    vec2  q = gl_FragCoord.xy / resolution;
    float rows = 14.0 + 22.0 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) );
    float row = floor( q.y * rows );
    float fy = fract( q.y * rows );
    float yph = ( row + 0.5 ) / rows;
    float ry = 0.5 + ( yph - 0.5 ) * 0.8 + 0.05 * sin( 0.02 * audioAdvance + 0.04 * sceneTime + 0.3 * row );
    float lagmax = 0.25 * ( 1.0 + 0.4 * sin( 0.04 * audioHarmAdvance + 0.03 * sceneTime ) );
    float lag = q.x * lagmax;
    float acc = 0.0;
    float e0 = 0.0;
    float e1 = 0.0;
    vec3  cs = vec3( 0.0 );
    for ( int k = 0; k < 14; ++k )
    {
        float x = 0.1 + 0.8 * ( float( k ) + 0.5 ) / 14.0 * 0.75;
        vec3  a = imgLod( vec2( x, ry ), 1.2 );
        vec3  b = imgLod( vec2( x + lag, ry ), 1.2 );
        float la = luma( a ) - 0.5;
        float lb = luma( b ) - 0.5;
        acc += la * lb;
        e0 += la * la;
        e1 += lb * lb;
        cs += b;
    }
    float r = acc / sqrt( max( e0 * e1, 1e-4 ) );
    cs /= 14.0;
    float v = smoothstep( -0.2, 0.9, r );
    vec3  col = mix( vec3( 0.03 ), cs * 1.4, v )
                + hsv2rgb( vec3( fract( 0.55 + 0.4 * r ), 0.7, 0.4 ) ) * smoothstep( 0.5, 1.0, r ) * 0.5;
    float edge = smoothstep( 0.0, 0.08, fy ) * ( 1.0 - smoothstep( 0.92, 1.0, fy ) );
    finish( col * ( 0.5 + 0.5 * edge ) * 1.1 );
}
