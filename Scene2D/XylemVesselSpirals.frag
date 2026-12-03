#version 330 core
/*****************************************************************************\
 *                              XylemVesselSpirals.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  XYLEM VESSEL SPIRALS: water-conducting vessels with ring and spiral thickenings: tubes in longitudinal section,
 *  each with a wall spiral of its own; the photo flows as sap through the tubes.
 *
 *  Every tube is shaded like a cylinder, the wall thickening is a slanted band (its pitch differs from tube to
 *  tube), and the photo runs through each tube at its own speed.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the pitch of the spirals glides with the key (integrated)
 *    audioAdvance     -> the sap flows (integrated)
 *
 *  Knobs: sizeP (the number of tubes), hueP.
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
    float asp = resolution.x / resolution.y;
    float N = 6.0 + 8.0 * clamp( sizeP, 0.0, 1.0 );
    float k = floor( q.x * N );
    float fx = fract( q.x * N );
    float h = hash21( vec2( k, 2.0 ) );
    float flow = ( 0.02 + 0.03 * h ) * ( 0.5 * audioAdvance + 0.7 * sceneTime ) * ( mod( k, 2.0 ) < 0.5 ? 1.0 : -1.0 );
    float pitch = ( 10.0 + 14.0 * h ) * ( 1.0 + 0.2 * sin( 0.04 * audioHarmAdvance + 0.02 * sceneTime + k ) );
    float y = q.y * pitch + ( fx - 0.5 ) * 3.0;
    float wall = smoothstep( 0.55, 0.7, 0.5 + 0.5 * cos( 6.2831853 * y ) );
    float cyl = sqrt( max( 1.0 - pow( 2.0 * fx - 1.0, 2.0 ), 0.0 ) );
    vec2  uv = vec2( ( q.x - 0.5 ) * asp, q.y - 0.5 + flow );
    vec3  c = imgLod( uv * 0.85 + 0.5 + vec2( 0.0, 0.0 ), 0.6 );
    vec3  sap = c * ( 0.35 + 0.8 * cyl );
    vec3  thick = vec3( 0.45, 0.32, 0.2 ) * ( 0.4 + 0.6 * cyl ) + c * 0.2;
    vec3  col = mix( sap, thick, wall * 0.85 );
    float edge = smoothstep( 0.0, 0.06, fx ) * ( 1.0 - smoothstep( 0.94, 1.0, fx ) );
    finish( col * ( 0.2 + 0.8 * edge ) * 1.25 );
}
