#version 330 core
/*****************************************************************************\
 *                              CloudStreetRolls.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CLOUD STREET ROLLS: cloud streets: rolls in the air make parallel bands of cloud with gaps of blue sky; the
 *  photo sets the colour of cloud and gap, and the bands wander with a slight cross slope.
 *
 *  The bands are stripes whose clouds thin out between and thicken along (stretched noise), the sky in the gaps is
 *  darker and bluer, and the bands slowly run sideways.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread  -> the number of bands (smoothed)
 *    audioAdvance -> the bands wander (integrated)
 *
 *  Knobs: sizeP (the cloud cover), hueP.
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
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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
    float ang = 0.35 + 0.01 * sin( 0.03 * audioAdvance + 0.02 * sceneTime );
    vec2  ax = vec2( cos( ang ), sin( ang ) );
    vec2  nx = vec2( -ax.y, ax.x );
    float along = dot( p, ax );
    float across = dot( p, nx );
    float N = 5.0 + 6.0 * clamp( audioSpread, 0.0, 1.0 );
    float t = 0.02 * audioAdvance + 0.03 * sceneTime;
    float b = across * N + 0.4 * fbm( vec2( along * 1.2, across * 0.5 ) ) + t;
    float roll = 0.5 + 0.5 * cos( 6.2831853 * b );
    float cloud_n = fbm( vec2( along * 2.5 - 2.0 * t, across * 12.0 ) ) * 0.6
                    + fbm( vec2( along * 6.0 - 3.0 * t, across * 24.0 ) ) * 0.4;
    float cover = 0.35 + 0.35 * clamp( sizeP, 0.0, 1.0 );
    float cl = smoothstep( cover + 0.1, cover + 0.45, roll * 0.55 + cloud_n * 0.6 );
    vec3  c = imgLod( p * 0.85 + 0.5, 1.0 );
    vec3  sky = mix( vec3( 0.25, 0.45, 0.8 ), c * 0.9, 0.4 );
    vec3  cloud = mix( vec3( 0.95, 0.96, 1.0 ), c * 1.3, 0.3 ) * ( 0.8 + 0.3 * cloud_n );
    finish( mix( sky, cloud, cl ) * 1.1 );
}
