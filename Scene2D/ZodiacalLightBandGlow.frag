#version 330 core
/*****************************************************************************\
 *                              ZodiacalLightBandGlow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ZODIACAL LIGHT BAND GLOW: the zodiacal light: a cone of light along the ecliptic in the twilight sky, made by
 *  dust scattering, with the counter-glow; the photo sets colour and scattering, and the band turns slowly.
 *
 *  A wedge of glow rises from the horizon along a slanted axis, thinning with height, the faint counter-glow lies
 *  opposite, fine dust grain modulates it, and the photo is the twilight sky behind.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the brightness of the cone
 *    audioAdvance -> the band turns slowly (integrated)
 *
 *  Knobs: sizeP (the opening of the cone), hueP.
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
    float ang = 1.0 + 0.04 * sin( 0.01 * audioAdvance + 0.02 * sceneTime ) + 0.02 * audioAdvance * 0.1;
    vec2  ax = vec2( cos( ang ), sin( ang ) );
    vec2  nx = vec2( -ax.y, ax.x );
    vec2  q = p - vec2( -0.25, -0.55 );
    float along = dot( q, ax );
    float across = dot( q, nx );
    float wd = 0.12 + 0.25 * clamp( sizeP, 0.0, 1.0 );
    float w = wd * ( 0.5 + 1.0 * clamp( along / 1.2, 0.0, 1.0 ) ) * 1.0;
    float cone = exp( -pow( across / w, 2.0 ) ) * exp( -max( along, 0.0 ) * 1.8 ) * smoothstep( -0.1, 0.1, along );
    vec2  q2 = p - vec2( 0.5, 0.45 );
    float gegen = exp( -dot( q2, q2 ) / 0.04 ) * 0.25;
    float dust = 0.8 + 0.4 * fbm( p * 8.0 + vec2( 0.0, 0.01 * sceneTime ) );
    float br = ( cone + gegen ) * dust * ( 0.6 + 0.9 * clamp( audioSwell, 0.0, 1.0 ) );
    vec3  sky = imgLod( p * 0.85 + 0.5, 2.5 );
    vec3  dusk = mix( vec3( 0.02, 0.03, 0.09 ), vec3( 0.15, 0.1, 0.12 ), smoothstep( 0.5, -0.6, p.y ) );
    vec3  glow = mix( vec3( 1.0, 0.85, 0.6 ), sky * 1.5, 0.35 );
    vec3  col = dusk + sky * 0.2 + glow * br * 2.3;
    vec2  sg = p / 0.04;
    vec2  si = floor( sg );
    float star_b = 0.0;
    for ( int dy = -1; dy <= 1; ++dy )
        for ( int dx = -1; dx <= 1; ++dx )
        {
            vec2 cj = si + vec2( float( dx ), float( dy ) );
            vec2 hh = hash22( cj + 31.0 );
            if ( hh.x > 0.35 )
                continue;
            vec2  sp = ( cj + 0.2 + 0.6 * hash22( cj + 5.0 ) ) * 0.04;
            float dd = length( p - sp );
            star_b += exp( -dd * dd / ( 0.0016 * 0.0016 * ( 0.6 + hh.y ) ) ) * ( 0.5 + 0.5 * hh.y );
        }
    col += vec3( 1.0 ) * star_b * 0.5 * smoothstep( 0.0, 0.6, p.y + 0.5 );
    finish( col );
}
