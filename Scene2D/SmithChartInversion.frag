#version 330 core
/*****************************************************************************\
 *                              SmithChartInversion.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SMITH CHART INVERSION: a Smith chart: the plane is mapped onto a disc by z -> (z-1)/(z+1) and ruled by circles
 *  of resistance and reactance, with the photo as the filling; the disc wanders over the photo.
 *
 *  Inside the disc the photo is seen through the map (an inversion that pulls the far parts to the rim), and the
 *  circles are drawn over it in thin lines.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the reactance angle turns the disc's mapping (integrated)
 *    audioAdvance     -> the photo wanders through the map
 *
 *  Knobs: sizeP (the size of the disc), hueP.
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

/**  Complex division.
 *
 * @param a  The numerator. (in)
 * @param b  The denominator. (in)
 *
 * @return
 *   The quotient a / b.
 **/
vec2 cdiv( vec2 a, vec2 b )
{
    return vec2( a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y ) / dot( b, b );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float rd = 0.4 + 0.1 * clamp( sizeP, 0.0, 1.0 );
    vec2  w = p / rd;
    float rw = length( w );
    float psi = 0.1 * audioHarmAdvance + 0.04 * sceneTime;
    vec2  wr = rot2( psi ) * w;
    vec2  z = cdiv( vec2( 1.0, 0.0 ) + wr, vec2( 1.0, 0.0 ) - wr );
    vec2  off = 0.08 * vec2( sin( 0.02 * audioAdvance + 0.03 * sceneTime ), cos( 0.017 * audioAdvance ) );
    vec3  inside = imgLod( z * 0.12 + 0.5 + off, 1.5 + 0.8 * smoothstep( 0.7, 1.0, rw ) );
    vec3  outside = imgLod( p * 0.85 + 0.5, 1.2 ) * 0.35;
    float disc = 1.0 - smoothstep( 0.985, 1.0, rw );
    float lines = 0.0;
    float rr[5];
    rr[0] = 0.2;
    rr[1] = 0.5;
    rr[2] = 1.0;
    rr[3] = 2.0;
    rr[4] = 5.0;
    for ( int i = 0; i < 5; ++i )
    {
        float r = rr[i];
        vec2  c1 = vec2( r / ( 1.0 + r ), 0.0 );
        float R1 = 1.0 / ( 1.0 + r );
        lines += 1.0 - smoothstep( 0.0, 0.012, abs( length( wr - c1 ) - R1 ) );
        vec2  c2 = vec2( 1.0, 1.0 / r );
        float R2 = 1.0 / r;
        lines += 1.0 - smoothstep( 0.0, 0.012, abs( length( wr - c2 ) - R2 ) );
        vec2 c3 = vec2( 1.0, -1.0 / r );
        lines += 1.0 - smoothstep( 0.0, 0.012, abs( length( wr - c3 ) - R2 ) );
    }
    lines *= disc;
    vec3 col = mix( outside, inside * 1.1, disc );
    col = mix( col, vec3( 1.0, 0.92, 0.7 ), clamp( lines, 0.0, 1.0 ) * 0.55 );
    float rim = ( 1.0 - smoothstep( 0.0, 0.015, abs( rw - 1.0 ) ) );
    col = mix( col, vec3( 1.0 ), rim * 0.7 );
    finish( col );
}
