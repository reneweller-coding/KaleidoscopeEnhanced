#version 330 core
/*****************************************************************************\
 *                              SeaSpectrumPhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SEA SPECTRUM PHOTO: a sea after the Pierson-Moskowitz spectrum: dozens of waves of every length, the long ones
 *  faster than the short (deep water, omega over the root of k), in which the photo rocks in swells and never
 *  repeats; the photo is moved by the orbits of the water particles and shaded by the slope of the surface.
 *
 *  The spectrum of wave numbers is filled by the spectrum of the music -- the peak of the sea moves to the shorter
 *  waves as the music turns brighter (the spectral rolloff) and the sea spreads over more directions as the
 *  spectrum widens.  The sea runs on with the drive of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioRolloff    -> the peak wave number of the sea (bass: long waves, highs: short ones)
 *    audioSpread     -> the spread of the directions
 *    audioSwell      -> the height of the sea
 *    audioAdvance    -> the sea runs on (integrated)
 *
 *  Knobs: seaP (the base height of the sea), hueP.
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
uniform float audioRolloff;   ///< Spectral rolloff: how far the energy reaches into the highs, 0..1.
uniform float audioSpread;    ///< Spectral spread, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float seaP; ///< Sea knob: the base height of the sea, 0..1.
uniform float hueP; ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float k0 = 3.0 + 9.0 * clamp( audioRolloff, 0.0, 1.0 );
    float wind = 0.4 * sin( 0.02 * sceneTime );
    float spread_a = 0.5 + 1.8 * clamp( audioSpread, 0.0, 1.0 );
    float A = ( 0.1 + 0.18 * clamp( seaP, 0.0, 1.0 ) ) * ( 0.6 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) );
    vec2  D = vec2( 0.0 ), G = vec2( 0.0 );
    float eta = 0.0;
    for ( int i = 0; i < 32; ++i )
    {
        float fi = float( i );
        vec3  h = vec3( hash11( fi * 3.17 + 0.3 ), hash11( fi * 7.31 + 1.1 ), hash11( fi * 1.93 + 5.7 ) );
        float k = 1.5 * exp( h.x * 3.6 );
        float th = wind + ( h.y - 0.5 ) * spread_a;
        vec2  dir = vec2( cos( th ), sin( th ) );
        float w = 0.9 * sqrt( k );
        float ph = k * dot( p, dir ) - w * tt + 6.2831853 * h.z;
        float a = A * ( k0 / k ) * exp( -0.35 * ( k0 / k ) * ( k0 / k ) ) / 5.0;
        D += a * dir * cos( ph );
        eta += a * sin( ph );
        G += a * k * dir * cos( ph );
    }
    vec3  c = imgLod( ( p + D * 0.8 + vec2( 0.0, 0.3 * eta ) ) * 0.8 + 0.5, 0.7 );
    vec3  n = normalize( vec3( -G * 0.5, 1.0 ) );
    float lam = clamp( dot( n, normalize( vec3( -0.4, 0.5, 0.8 ) ) ), 0.0, 1.0 );
    float spec = pow( clamp( dot( n, normalize( vec3( -0.4, 0.5, 1.8 ) ) ), 0.0, 1.0 ), 40.0 );
    finish( c * ( 0.55 + 0.6 * lam ) + 0.25 * spec * mix( c, vec3( 1.0 ), 0.5 ) );
}
