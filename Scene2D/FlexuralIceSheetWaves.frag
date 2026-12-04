#version 330 core
/*****************************************************************************\
 *                              FlexuralIceSheetWaves.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FLEXURAL ICE SHEET WAVES: bending waves of an ice sheet (omega proportional to k squared): the short waves run
 *  fast and ahead, the long ones slowly behind, so a disturbance fans out into a train of ever finer ripples; the
 *  ice cracks where the bending is greatest, thin dark cracks that open and close; the photo lies under the ice,
 *  seen through and shifted by the waves.
 *
 *  The height of the waves follows the swell of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the height of the waves (until 03.12.2026 the stiffness: their speed)
 *    audioAdvance    -> the waves run on (integrated)
 *
 *  Knobs: crackP (how many cracks), hueP.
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

uniform float crackP; ///< Crack knob: how many cracks, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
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
    float tt = 0.5 * sceneTime + 0.4 * audioAdvance;
    // A fixed stiffness: the speed of a wave times the clock is its place, and with the stiffness on the swell the
    // music set the pace of a clock that only grows, so every change of it moved the picture by the clock times the
    // change -- a whole new picture within a frame minutes into the scene (03.12.2026). The swell lifts the waves
    // instead.
    float stiff = 0.045;
    float lift = 0.7 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    vec2  D = vec2( 0.0 ), G = vec2( 0.0 );
    float eta = 0.0;
    for ( int i = 0; i < 32; ++i )
    {
        float fi = float( i );
        vec3  h = vec3( hash11( fi * 3.17 + 0.3 ), hash11( fi * 7.31 + 1.1 ), hash11( fi * 1.93 + 5.7 ) );
        float k = 2.0 * exp( h.x * 3.0 );
        float th = 6.2831853 * h.y;
        vec2  dir = vec2( cos( th ), sin( th ) );
        float w = stiff * k * k;
        float ph = k * dot( p, dir ) - w * tt + 6.2831853 * h.z;
        float a = 0.2 / pow( k, 0.9 ) * lift;
        D += a * dir * cos( ph );
        eta += a * k * k * sin( ph ) * 0.12;
        G += a * k * dir * cos( ph );
    }
    float crack_amt = 0.4 + 1.2 * clamp( crackP, 0.0, 1.0 );
    float crack = smoothstep( 0.05 * crack_amt, 0.0, abs( eta ) );
    vec3  c = imgLod( ( p + D * 1.2 ) * 0.8 + 0.5, 0.8 );
    vec3  ice = mix( c, vec3( 0.85, 0.93, 1.0 ), 0.25 );
    vec3  n = normalize( vec3( -G * 0.4, 1.0 ) );
    float lam = clamp( dot( n, normalize( vec3( -0.3, 0.5, 0.8 ) ) ), 0.0, 1.0 );
    finish( ice * ( 0.6 + 0.55 * lam ) * ( 1.0 - 0.7 * crack ) );
}
