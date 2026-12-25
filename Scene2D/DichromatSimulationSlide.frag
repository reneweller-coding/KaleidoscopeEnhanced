#version 330 core
/*****************************************************************************\
 *                              DichromatSimulationSlide.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DICHROMAT SIMULATION SLIDE: simulation of colour deficiency: the photo glides between normal vision and the
 *  three forms (protanopia, deuteranopia, tritanopia); the surface shows the shifts as bands.
 *
 *  Four bands, each in the matrix of one kind of vision, slide through the picture; the borders between them are
 *  soft and the bands change their order.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the form (the order of the bands) follows the key (integrated)
 *    audioAdvance     -> the bands slide (integrated)
 *
 *  Knobs: sizeP (the number of bands), hueP.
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
    vec3  c = imgLod( p * 0.85 + 0.5, 0.6 );
    mat3  P = mat3( 0.567, 0.558, 0.0, 0.433, 0.442, 0.242, 0.0, 0.0, 0.758 );
    mat3  D = mat3( 0.625, 0.7, 0.0, 0.375, 0.3, 0.3, 0.0, 0.0, 0.7 );
    mat3  T = mat3( 0.95, 0.0, 0.0, 0.05, 0.433, 0.475, 0.0, 0.567, 0.525 );
    vec3  n = c;
    vec3  pr = P * c;
    vec3  de = D * c;
    vec3  tr = T * c;
    float N = 3.0 + 3.0 * clamp( sizeP, 0.0, 1.0 );
    float s = p.y * N + 0.03 * audioAdvance + 0.05 * sceneTime + 0.4 * sin( 2.0 * p.x + 0.1 * audioHarmAdvance );
    float k = floor( s );
    float f = smoothstep( 0.7, 1.0, fract( s ) );
    float o = 0.05 * audioHarmAdvance;
    // the slides move on by one with the harmony, each melting into the next (all of them changed at once)
    vec3  kinds[4] = vec3[4]( n, pr, de, tr );
    int   i0 = int( mod( k + floor( o ), 4.0 ) + 0.5 );
    vec3  a = kinds[i0 & 3], b = kinds[( i0 + 1 ) & 3], c2 = kinds[( i0 + 2 ) & 3];
    float on = smoothstep( 0.7, 1.0, fract( o ) );
    float gap = smoothstep( 0.0, 0.03, fract( s ) ) * ( 1.0 - smoothstep( 0.97, 1.0, fract( s ) ) );
    vec3  col = mix( mix( a, b, f ), mix( b, c2, f ), on );
    finish( col * ( 0.8 + 0.2 * gap ) * 1.1 );
}
