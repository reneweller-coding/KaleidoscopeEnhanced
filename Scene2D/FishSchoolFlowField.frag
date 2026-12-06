#version 330 core
/*****************************************************************************\
 *                              FishSchoolFlowField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FISH SCHOOL FLOW FIELD: a school of fish as a flow field: thousands of particles that mirror their neighbours
 *  form eddies and currents that carry the photo along.
 *
 *  Seven vortices wander on slow orbits and push the photo round them (the Lamb-Oseen form), and between them thin
 *  streaks of fish-like swimmers drift along the flow.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the vortices wander (integrated)
 *    audioSwell   -> the circulation of the vortices (the alignment)
 *
 *  Knobs: sizeP (the size of the vortices), hueP.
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
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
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
    float asp = resolution.x / resolution.y;
    float rc = 0.08 + 0.12 * clamp( sizeP, 0.0, 1.0 );
    float gam = 0.05 + 0.1 * clamp( audioSwell, 0.0, 1.0 );
    vec2  q = p;
    float t = 0.03 * audioAdvance + 0.04 * sceneTime;
    for ( int k = 0; k < 7; ++k )
    {
        float fk = float( k );
        vec2  h = hash22( vec2( fk, 2.2 ) );
        vec2  c = vec2( 0.8 * asp * 0.5 * sin( 0.9 * t * ( 0.5 + h.x ) + 6.28 * h.y ),
                        0.4 * sin( 1.1 * t * ( 0.5 + h.y ) + 6.28 * h.x ) );
        vec2  d = p - c;
        float r2 = dot( d, d ) + 1e-4;
        float sgn = h.x > 0.5 ? 1.0 : -1.0;
        float ang = sgn * gam * 8.0 * ( 1.0 - exp( -r2 / ( rc * rc ) ) ) / ( 1.0 + 4.0 * r2 / ( rc * rc ) ) * 0.0
                    + sgn * gam * 6.0 * exp( -r2 / ( rc * rc * 4.0 ) );
        q = c + rot2( ang ) * ( q - c );
    }
    vec3  col = imgLod( q * 0.85 + 0.5, 0.6 );
    vec2  s = rot2( 0.5 * sin( 0.3 * t ) ) * q;
    float fish = valueNoise2( vec2( s.x * 6.0 - 3.0 * t, s.y * 90.0 ) )
                 * valueNoise2( vec2( s.x * 11.0 - 5.0 * t, s.y * 140.0 + 5.0 ) );
    col = col * ( 0.85 + 0.3 * smoothstep( 0.1, 0.4, fish ) );
    col += vec3( 0.7, 0.85, 1.0 ) * smoothstep( 0.35, 0.6, fish ) * 0.18;
    finish( col * 1.1 );
}
