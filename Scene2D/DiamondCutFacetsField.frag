#version 330 core
/*****************************************************************************\
 *                              DiamondCutFacetsField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DIAMOND CUT FACETS FIELD: the photo seen from inside a brilliant cut: the table, star facets, crown and pavilion
 *  throw reflections as in a kaleidoscope of total internal reflection: zones of different fold from the middle
 *  outward, each facet showing the photo in its own turn and with its own brightness.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the number of facets steps with the key (cross-faded, integrated)
 *    audioPhase      -> the stone turns (integrated)
 *    audioSwell      -> the facets' brilliance
 *
 *  Knobs: facetsP (the base facet number), hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float facetsP; ///< Facets knob: the base facet number, 0..1.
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
/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float t = 0.05 * sceneTime + 0.4 * audioPhase;
    vec2  q = rot2( t ) * p;
    float r = length( q );
    float th = atan( q.y, q.x );
    float nf = 6.0 + 2.0 * floor( 3.0 * clamp( facetsP, 0.0, 1.0 ) );
    float mix8 = smoothstep( 0.3, 0.7, 0.5 - 0.5 * cos( 0.9424778 * audioHarmAdvance ) ); // there and back, never at a
                                                                                          // stroke
    float n1 = nf, n2 = nf + 2.0;
    float zone = r < 0.18 ? 0.0 : ( r < 0.45 ? 1.0 : ( r < 0.8 ? 2.0 : 3.0 ) );
    float zn = zone < 0.5 ? 1.0 : ( zone < 1.5 ? 2.0 : ( zone < 2.5 ? 1.0 : 2.0 ) );
    vec3  acc = vec3( 0.0 );
    for ( int j = 0; j < 2; ++j )
    {
        float n = ( j == 0 ? n1 : n2 ) * zn;
        float sec = 6.2831853 / n;
        float a = abs( mod( th, sec ) - 0.5 * sec );
        float rr = zone < 0.5 ? 0.18 - r : ( zone < 1.5 ? abs( r - 0.3 ) : ( zone < 2.5 ? 0.8 - r : r - 0.8 ) );
        vec2  f = ( r + 0.0 * rr ) * vec2( cos( a ), sin( a ) );
        vec2  uv = f * 0.9 + 0.5 + 0.12 * ( hash22( vec2( zone, 2.0 ) ) - 0.5 );
        float fac = floor( th / sec );
        float bright = 0.6 + 0.5 * hash21( vec2( fac + zone * 17.0, 9.0 + float( j ) ) );
        acc += ( j == 0 ? 1.0 - mix8 : mix8 ) * imgLod( uv, 0.5 ) * bright;
    }
    float edge = smoothstep( 0.0, 0.03, abs( fract( r * 3.0 + 0.0 ) - 0.5 ) * 0.5 );
    finish( acc * ( 0.8 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) ) * ( 0.92 + 0.12 * edge ) );
}
