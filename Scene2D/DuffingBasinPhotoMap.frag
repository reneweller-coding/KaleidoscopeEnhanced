#version 330 core
/*****************************************************************************\
 *                              DuffingBasinPhotoMap.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DUFFING BASIN PHOTO MAP: the Duffing model: a pendulum in a double-well potential with damping and driving;
 *  every point of the phase plane is assigned the well in which it ends, and the photo colours the basins, so a
 *  tangle of interlocked spiral arms arises.
 *
 *  Ninety-six steps of the equation are run for every pixel, and the photo is read where the point lands (a
 *  different window for each well).
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the driving (the arms twist harder)
 *    audioHighSlow -> the damping (the spectral rolloff until 04.12.2026)
 *    audioAdvance -> the phase of the driving runs on (integrated)
 *
 *  Knobs: sizeP (the zoom into the phase plane), hueP.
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
uniform float audioHighSlow;  ///< The high band over about a second, 0..1: geometry may follow it (rule V7d).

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
    float zoom = 2.2 + 3.0 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) );
    vec2  s = p * zoom * vec2( 1.0, 1.0 );
    float x = s.x;
    float v = s.y;
    // (on the slowed treble since 04.12.2026: the damping reshapes the fractal basins of the whole frame, and on the
    // fast spectral rolloff they rearranged within frames -- 2 jumps of 5.4 on the catalogue bench with the event
    // piece; the whole frame's shape follows slow values, rule V7d)
    float dmp = 0.14 + 0.2 * clamp( audioHighSlow, 0.0, 1.0 );
    float gam = 0.1 + 0.28 * clamp( audioSwell, 0.0, 1.0 );
    float ph = 0.05 * audioAdvance + 0.03 * sceneTime;
    float dt = 0.1;
    float t = ph;
    float travel = 0.0;
    for ( int i = 0; i < 96; ++i )
    {
        float a = x - x * x * x - dmp * v + gam * cos( 1.1 * t );
        v += dt * a;
        x += dt * v;
        t += dt;
        travel += abs( v ) * dt;
    }
    float side = x > 0.0 ? 1.0 : -1.0;
    vec2  uv = vec2( x * 0.5 * side * 0.0 + ( x - side ) * 0.7, v * 0.9 ) * 0.5 + 0.5 + vec2( 0.18 * side, 0.0 );
    vec3  c = imgLod( uv, 0.6 );
    vec3  tint = side > 0.0 ? vec3( 1.05, 0.95, 0.85 ) : vec3( 0.85, 0.95, 1.08 );
    float arms = 0.65 + 0.35 * cos( 0.35 * travel + 2.0 * x );
    finish( c * tint * arms * 1.2 );
}
