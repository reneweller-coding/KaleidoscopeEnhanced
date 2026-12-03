#version 330 core
/*****************************************************************************\
 *                              CrossBeddingStrata.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CROSS BEDDING STRATA: cross-bedding: diagonal laminae, each set of them cut off at the top by the surface of the
 *  next dune, so that one looks at a cut face of truncated sheaves; the sets lie one above the other with wavy
 *  erosion surfaces between, each set with its own slope of laminae, the colours taken from the photo along every
 *  lamina.
 *
 *  The slope follows the phase of the music, the number of sets the spectral spread.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the slope of the laminae (integrated, slow)
 *    audioSpread     -> the number of sets
 *
 *  Knobs: laminaP (how fine the laminae are), hueP.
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

uniform float laminaP; ///< Lamina knob: how fine the laminae are, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
}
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
    float ns = 3.0 + 4.0 * clamp( audioSpread, 0.0, 1.0 );
    float yy = ( 0.5 - p.y );
    float surf = yy * ns + 0.25 * sin( 3.0 * p.x + 0.4 * sin( 0.02 * sceneTime ) ) + 0.1 * sin( 7.0 * p.x + 1.0 );
    float k = floor( surf );
    float f = fract( surf );
    float ang = 0.4 + 0.5 * hash21( vec2( k, 2.0 ) ) + 0.1 * sin( 0.03 * audioPhase + k );
    vec2  n = vec2( -sin( ang ), cos( ang ) );
    float N = 30.0 + 50.0 * clamp( laminaP, 0.0, 1.0 );
    float lam = dot( p, n ) * N;
    float lb = floor( lam );
    vec3  band = imgLod( vec2( fract( lb * 0.0137 + k * 0.31 ), 0.3 + 0.4 * fract( lb * 0.071 ) ) * 0.8 + 0.1, 3.0 );
    vec3  pc = imgLod( p * 0.8 + 0.5, 1.5 );
    float lf = fract( lam );
    float lines = 0.7 + 0.3 * smoothstep( 0.0, 0.2, lf ) * smoothstep( 1.0, 0.8, lf );
    float trunc = smoothstep( 0.0, 0.05, f ) * smoothstep( 1.0, 0.97, f );
    finish( mix( band, pc, 0.5 ) * lines * ( 0.5 + 0.5 * trunc ) * 1.15 );
}
