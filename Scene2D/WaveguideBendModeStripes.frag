#version 330 core
/*****************************************************************************\
 *                              WaveguideBendModeStripes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WAVEGUIDE BEND MODE STRIPES: a waveguide with a bend: the modes shift to the outer side; the picture shows
 *  stripes of the photo that crowd into the curves.
 *
 *  A ring-shaped guide carries three modes whose profiles are sines across the width, squeezed to the outside; they
 *  beat along the guide, so bright knots run round, and the photo fills the guide.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the mixture of the modes glides with the key (integrated)
 *    audioAdvance     -> the beat runs round the ring (integrated)
 *
 *  Knobs: sizeP (the radius of the ring), hueP.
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
    float R0 = 0.3 + 0.16 * clamp( sizeP, 0.0, 1.0 );
    float W = 0.2;
    float r = length( p );
    float a = atan( p.y, p.x );
    float n = ( r - R0 ) / W + 0.5;
    float inside = smoothstep( 0.0, 0.04, n ) * smoothstep( 1.0, 0.96, n );
    float ne = pow( clamp( n, 0.0, 1.0 ), 0.72 );
    float t = 0.05 * audioAdvance + 0.08 * sceneTime;
    float mix_ = 0.5 + 0.5 * sin( 0.05 * audioHarmAdvance + 0.02 * sceneTime );
    float re = 0.0;
    float im = 0.0;
    for ( int m = 1; m <= 3; ++m )
    {
        float fm = float( m );
        float amp = m == 1 ? 1.0 : ( m == 2 ? mix_ : 0.6 * ( 1.0 - mix_ ) + 0.2 );
        float prof = sin( 3.1415927 * fm * ne );
        float beta = floor( 6.5 + 1.2 * fm * fm ); // whole waves round the ring: 7, 11, 17
        float ph = beta * a - 6.2831853 * t * 0.3 * fm;
        re += amp * prof * cos( ph );
        im += amp * prof * sin( ph );
    }
    float I = re * re + im * im;
    vec3  c = imgLod( vec2( cos( a ), sin( a ) ) * r * 0.85 + 0.5, 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.35 );
    vec3  col = c * ( 0.1 + 1.4 * smoothstep( 0.0, 1.3, I ) ) * inside + imgLod( p * 0.85 + 0.5, 2.5 ) * 0.1;
    float wall = ( 1.0 - smoothstep( 0.0, 0.006, abs( n ) ) ) + ( 1.0 - smoothstep( 0.0, 0.006, abs( n - 1.0 ) ) );
    col += vec3( 0.7, 0.8, 1.0 ) * wall * 0.25;
    finish( col );
}
