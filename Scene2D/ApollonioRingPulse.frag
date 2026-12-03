#version 330 core
/*****************************************************************************\
 *                              ApollonioRingPulse.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  APOLLONIO RING PULSE: Apollonio's circles: rings with a gap, in rows, each row turning the opposite way to the
 *  next, the gaps passing one another like the hands of a lot of clocks; the rings are cut from the photo (its
 *  colour and its detail) on a dark ground.
 *
 *  The turn follows the phase of the music, the size of the gaps its swell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the rings turn (integrated; the rows alternate)
 *    audioSwell      -> the size of the gaps
 *
 *  Knobs: sizeP (the size of the rings), hueP.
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
    float s = 0.3 - 0.12 * clamp( sizeP, 0.0, 1.0 );
    vec2  cell = floor( p / s + 0.5 );
    vec2  d = p - cell * s;
    float r = length( d ), a = atan( d.y, d.x );
    float dirr = mod( cell.y, 2.0 ) < 0.5 ? 1.0 : -1.0;
    float rot = dirr * ( 0.5 * audioPhase + 0.06 * sceneTime ) + 0.7 * hash21( cell );
    float gap = 0.45 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float da = abs( mod( a - rot + 3.1415927, 6.2831853 ) - 3.1415927 );
    float ring = smoothstep( 0.012, 0.0, abs( r - 0.34 * s ) - 0.12 * s ) * smoothstep( gap - 0.06, gap + 0.06, da );
    vec3  c = imgLod( p * 0.8 + 0.5, 0.7 );
    vec3  bg = imgLod( p * 0.8 + 0.5, 4.0 ) * 0.12;
    finish( mix( bg, c * 1.2, ring ) );
}
