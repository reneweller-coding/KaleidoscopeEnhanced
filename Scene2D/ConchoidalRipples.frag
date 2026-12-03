#version 330 core
/*****************************************************************************\
 *                              ConchoidalRipples.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CONCHOIDAL RIPPLES: conchoidal fracture: concentric Wallner lines run out from the fracture points, and the
 *  photo breaks along the waves into shell-shaped flakes, each flake a little displaced and shaded by the slope of
 *  its ripple, so the surface looks like broken flint or glass.
 *
 *  The fracture point wanders with the phase of the music, the number of ripples follows the spectral spread.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the fracture point wanders (integrated)
 *    audioSpread     -> the number of ripples
 *
 *  Knobs: rippleP (how coarse the ripples are), hueP.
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

uniform float rippleP; ///< Ripple knob: how coarse the ripples are, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float t = 0.01 * sceneTime + 0.06 * audioPhase;
    vec2  c1 = vec2( 0.45 * sin( 2.0 * t ), 0.2 * sin( 3.0 * t + 1.0 ) );
    vec2  c2 = vec2( -0.5 * sin( 1.6 * t + 2.0 ), -0.2 * sin( 2.5 * t ) );
    vec2  d1 = p - c1, d2 = p - c2;
    float r1 = length( d1 ), r2 = length( d2 );
    float N = ( 8.0 + 12.0 * ( 1.0 - clamp( rippleP, 0.0, 1.0 ) ) ) * ( 0.7 + 0.6 * clamp( audioSpread, 0.0, 1.0 ) );
    float u1 = r1 * N, u2 = r2 * N * 0.9;
    bool  first = u1 < u2 * 1.0 + 0.0;
    float u = first ? u1 : u2;
    vec2  dd = first ? d1 / max( r1, 1e-3 ) : d2 / max( r2, 1e-3 );
    float sh = floor( u ), f = fract( u );
    vec2  off = ( hash22( vec2( sh, first ? 1.0 : 5.0 ) ) - 0.5 ) * 0.06;
    vec3  c = imgLod( ( p + off + dd * 0.03 * f ) * 0.8 + 0.5, 0.8 );
    float slope = 0.65 + 0.7 * smoothstep( 0.0, 1.0, f );
    float line = smoothstep( 0.0, 0.06, f );
    finish( c * slope * ( 0.55 + 0.45 * line ) * 1.1 );
}
