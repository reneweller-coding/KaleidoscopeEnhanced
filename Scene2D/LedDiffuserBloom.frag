#version 330 core
/*****************************************************************************\
 *                              LedDiffuserBloom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LED DIFFUSER BLOOM: an LED wall behind a diffusing sheet: the photo lies in a coarse resolution, every LED
 *  shines softly into its neighbours, and the thickness of the sheet glides, so the picture breathes between a
 *  lattice of points and a soft blur.
 *
 *  With a thin sheet the single lamps stand out, with a thick one they melt into each other.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the sheet's thickness (more swell, softer)
 *    audioAdvance -> the lamp grid slides over the picture (integrated)
 *
 *  Knobs: sizeP (the lamp pitch), hueP.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  fc = gl_FragCoord.xy;
    float pb = 12.0 + 22.0 * clamp( sizeP, 0.0, 1.0 );
    float P = pb * resolution.y / 270.0;
    vec2  o = P * vec2( sin( 0.01 * audioAdvance + 0.02 * sceneTime ), cos( 0.008 * audioAdvance ) ) * 2.0;
    vec2  g = ( fc + o ) / P;
    vec2  ci = floor( g );
    float sg = P * ( 0.2 + 0.35 * ( 0.5 + 0.5 * sin( 0.07 * sceneTime ) ) + 0.25 * clamp( audioSwell, 0.0, 1.0 ) );
    vec3  sum = vec3( 0.0 );
    float ws = 0.0;
    for ( int dy = -2; dy <= 2; ++dy )
        for ( int dx = -2; dx <= 2; ++dx )
        {
            vec2  cj = ci + vec2( float( dx ), float( dy ) );
            vec2  pc = ( cj + 0.5 ) * P - o;
            vec2  d = fc - pc;
            float w = exp( -dot( d, d ) / ( 2.0 * sg * sg ) );
            vec3  c = imgLod( ( pc - 0.5 * resolution ) / resolution.y * 0.8 + 0.5, log2( pb ) - 0.3 );
            sum += c * w;
            ws += w;
        }
    vec3 col = sum / max( 1.0, ws );
    finish( col * 1.0 );
}
