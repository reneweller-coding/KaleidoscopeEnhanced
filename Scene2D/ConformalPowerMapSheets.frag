#version 330 core
/*****************************************************************************\
 *                              ConformalPowerMapSheets.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CONFORMAL POWER MAP SHEETS: the conformal power maps z -> z^n and z -> 1/z, whose sheets lie on top of each
 *  other; the picture shows n sheets of the photo that join at the origin.
 *
 *  The point under every pixel is raised to the power n (an integer that changes by cross-fading neighbouring
 *  integers) and the photo is read there; the sheets meet in a branch point.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the number of sheets follows the key (the integers are cross-faded) (integrated)
 *    audioAdvance     -> the whole turns (integrated)
 *
 *  Knobs: sizeP (the zoom), hueP.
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
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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

/**  A complex number raised to a real power (the principal branch).
 *
 * @param z  The complex number. (in)
 * @param n  The exponent. (in)
 *
 * @return
 *   z to the power n.
 **/
vec2 cpow( vec2 z, float n )
{
    float r = length( z );
    float a = atan( z.y, z.x );
    return pow( r, n ) * vec2( cos( n * a ), sin( n * a ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP() * ( 1.2 + 1.2 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) ) );
    float rot = 0.012 * audioAdvance + 0.02 * sceneTime;
    vec2  z = rot2( rot ) * p;
    float nf = 2.0 + 3.0 * ( 0.5 + 0.5 * sin( 0.05 * audioHarmAdvance + 0.015 * sceneTime ) );
    float n0 = floor( nf );
    float f = smoothstep( 0.0, 1.0, fract( nf ) );
    vec2  w0 = cpow( z, n0 );
    vec2  w1 = cpow( z, n0 + 1.0 );
    vec3  a = imgLod( w0 * 0.5 + 0.5, 0.6 );
    vec3  b = imgLod( w1 * 0.5 + 0.5, 0.6 );
    float rr = length( p );
    finish( mix( a, b, f ) * 1.1 * ( 0.5 + 0.5 * smoothstep( 0.0, 0.08, rr ) ) );
}
