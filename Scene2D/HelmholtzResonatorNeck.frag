#version 330 core
/*****************************************************************************\
 *                              HelmholtzResonatorNeck.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HELMHOLTZ RESONATOR NECK: Helmholtz resonators: hollow spheres with a narrow neck that resonate at one
 *  frequency; the picture is a field of openings whose columns of air swing as whirling circles out of the photo.
 *
 *  Each opening belongs to one of three bands (low, mid, high) whose strength activates it; an active opening
 *  whirls the photo behind it.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBass, audioMid, audioHigh -> the activation of the openings of each band (light and swirl strength)
 *    audioAdvance -> the whirls turn (integrated)
 *
 *  Knobs: sizeP (the size of the openings), hueP.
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
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioMidSlow;   ///< The middle band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioHighSlow;  ///< The high band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float S = 0.1 + 0.08 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = p / S;
    vec2  ci = floor( g + 0.5 );
    vec2  d = ( g - ci ) * S;
    float R = S * 0.42;
    float h = hash21( ci );
    float band = h < 0.33 ? audioBassSlow : ( h < 0.66 ? audioMidSlow : audioHighSlow );
    float act = 0.3 + 0.7 * clamp( band, 0.0, 1.0 );
    float r = length( d );
    float swirl = ( 2.5 + 4.0 * act ) * pow( max( 1.0 - r / R, 0.0 ), 2.0 ) * ( h > 0.5 ? 1.0 : -1.0 );
    float rot = swirl + 0.05 * audioAdvance + 0.04 * sceneTime * ( h > 0.5 ? 1.0 : -1.0 );
    vec2  q = ci * S + rot2( rot ) * d * ( 0.9 + 0.2 * act );
    vec3  c = imgLod( q * 0.85 + 0.5, 0.6 );
    float inside = 1.0 - smoothstep( R * 0.95, R, r );
    float rim = smoothstep( R * 0.95, R, r ) * ( 1.0 - smoothstep( R * 1.12, R * 1.22, r ) );
    vec3  plate = imgLod( p * 0.85 + 0.5, 2.0 ) * 0.16 + vec3( 0.04 );
    vec3  col = plate + c * inside * ( 0.55 + 0.7 * act ) + vec3( 0.7, 0.55, 0.3 ) * rim * 0.45;
    finish( col * 1.15 );
}
