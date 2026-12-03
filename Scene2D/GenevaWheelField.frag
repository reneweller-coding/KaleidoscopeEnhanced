#version 330 core
/*****************************************************************************\
 *                              GenevaWheelField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GENEVA WHEEL FIELD: a field of Maltese-cross drives that turn the photo on step by step, each with its own
 *  pause: a driver pin turns steadily and carries the cross on by a quarter turn (or a sixth) per revolution, the
 *  exact kinematics of the Geneva drive, so that the cross rests and moves again in the soft rhythm of the
 *  mechanism (no jerk: the cross sets off and comes to rest with zero speed).
 *
 *  The photo lies on each wheel and steps with it.  The pins make one turn a bar; each wheel's phase is its own.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBarPhase   -> the driver pins turn once a bar (continuous), each wheel with its own phase
 *    audioSwell      -> the light on the wheels
 *
 *  Knobs: sizeP (the size of the wheels), hueP.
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

/**  The angle of a Geneva-driven wheel for a given angle of the driver (the exact drive).
 *
 * @param Phi  The driver's angle in turns, any value. (in)
 * @param n    The number of slots. (in)
 *
 * @return
 *   The wheel's angle in radians.
 **/
float genevaAngle( float Phi, float n )
{
    float lam = sin( 3.1415927 / n );
    float phi0 = 1.5707963 - 3.1415927 / n;
    float u = Phi * 6.2831853 + 3.1415927;
    float wraps = floor( u / 6.2831853 );
    float phi = u - wraps * 6.2831853 - 3.1415927;
    float pc = clamp( phi, -phi0, phi0 );
    float th = atan( lam * sin( pc ), 1.0 - lam * cos( pc ) );
    return wraps * 6.2831853 / n + th;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float s = 0.4 - 0.15 * clamp( sizeP, 0.0, 1.0 );
    vec2  cell = floor( p / s + 0.5 );
    vec2  d = p - cell * s;
    float h = hash21( cell );
    float n = h < 0.5 ? 4.0 : 6.0;
    // The driver turns on the music's advance, about a turn in two seconds.  On the bar's phase it started over
    // at every bar: the wheel's count of steps went back by one, and the photo on it -- not symmetric as the cross
    // is -- stood a step back in the frame of the wrap (11 jumps in 21 s on the catalogue bench, 03.12.2026).
    float Phi = 0.25 * sceneTime + 1.6 * audioAdvance + h * 3.0;
    float th = genevaAngle( Phi, n );
    float R = 0.46 * s;
    float r = length( d );
    vec2  dr = rot2( th ) * d;
    float a = atan( dr.y, dr.x );
    float slot_ang = abs( mod( a * n / 6.2831853 + 0.5, 1.0 ) - 0.5 ) * 6.2831853 / n;
    float lateral = sin( slot_ang ) * r;
    float slot = smoothstep( 0.05 * s + 0.01, 0.05 * s - 0.01, lateral ) * smoothstep( 0.28 * R, 0.34 * R, r );
    float disc = smoothstep( R, R - 0.012, r );
    vec2  uv = rot2( -th ) * d * 1.0 / s * 0.5 + 0.5 + 0.2 * vec2( sin( cell.x ), cos( cell.y ) );
    vec3  c = imgLod( uv, 0.8 );
    float body = disc * ( 1.0 - slot * 0.95 );
    vec3  col = vec3( 0.04 ) + c * ( 0.8 + 0.3 * clamp( audioSwell, 0.0, 1.0 ) ) * body;
    finish( col * 1.15 );
}
