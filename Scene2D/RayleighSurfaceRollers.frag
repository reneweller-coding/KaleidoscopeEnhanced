#version 330 core
/*****************************************************************************\
 *                              RayleighSurfaceRollers.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RAYLEIGH SURFACE ROLLERS: Rayleigh waves at a surface: the photo moves in rolling ellipses that go round
 *  backwards and die away with depth -- at the top of the picture, the surface, the waves are large and the photo
 *  rolls round in tall ellipses, and toward the bottom the short waves vanish first and only the long ones are
 *  left; the waves run along the surface.
 *
 *  The depth they reach follows the spectral spread, the swell sets their height.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> how deep the waves reach (more spread, shorter waves too)
 *    audioSwell      -> the height of the waves
 *    audioAdvance    -> the waves run along the surface (integrated)
 *
 *  Knobs: waveP (the base size of the waves), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float waveP; ///< Wave knob.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float z = max( 0.5 - p.y, 0.0 );
    float A = ( 0.18 + 0.24 * clamp( waveP, 0.0, 1.0 ) ) * ( 0.6 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) );
    float reach = 0.3 + 1.0 * ( 1.0 - clamp( audioSpread, 0.0, 1.0 ) );
    vec2  D = vec2( 0.0 );
    for ( int i = 0; i < 16; ++i )
    {
        float fi = float( i );
        vec3  h = vec3( hash11( fi * 3.17 + 0.3 ), hash11( fi * 7.31 + 1.1 ), hash11( fi * 1.93 + 5.7 ) );
        float k = 2.0 * exp( h.x * 2.6 );
        float w = 0.7 * k * ( 1.0 + 0.04 * k );
        float ph = k * p.x - w * tt + 6.2831853 * h.z;
        float a = A * exp( -k * z * reach ) / ( 1.0 + 0.3 * k );
        D += a * vec2( -0.75 * cos( ph ), sin( ph ) );
    }
    vec3  c = imgLod( ( p + D * 1.6 ) * 0.8 + 0.5, 0.7 );
    float surf = smoothstep( 0.0, 0.05, z ) * 0.0 + 1.0;
    finish( c * ( 0.9 + 0.1 * exp( -z * 3.0 ) ) * 1.05 * surf );
}
