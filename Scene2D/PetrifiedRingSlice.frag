#version 330 core
/*****************************************************************************\
 *                              PetrifiedRingSlice.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PETRIFIED RING SLICE: a slice through a petrified tree trunk: annual rings, each a little irregular, coloured by
 *  the photo -- the pale early wood and the dark late wood of every year -- with cracks running out from the heart
 *  and minerals that have grown into the gaps as small bright crystals.
 *
 *  The density of the rings follows the swell; the heart drifts slowly with the music, so that the rings are never
 *  quite the same.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the density of the rings
 *    audioAdvance    -> the heart drifts (integrated)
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float crackP; ///< Crack knob: how many cracks, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    vec2  c0 = vec2( 0.15 * sin( 0.02 * audioAdvance + 0.01 * sceneTime ), 0.08 * cos( 0.017 * audioAdvance ) );
    vec2  d = p - c0;
    float r = length( d ), a = atan( d.y, d.x );
    float irr = 1.0 + 0.1 * fbm( vec2( cos( a ), sin( a ) ) * 1.5 + 3.0 ) + 0.04 * sin( 3.0 * a + r * 4.0 );
    // the density of the rings on the swell (since 04.12.2026, the spread until then: the whole slice is its rings, and
    // the spread's smoothing starts at its full pace in one frame -- the outer rings, which move r times as fast, stood
    // on the catalogue bench as a jump of 5.2; whole-frame geometry follows the swell and the slow bands, V7d)
    float N = ( 12.0 + 18.0 * clamp( audioSwell, 0.0, 1.0 ) );
    float s = r * irr * N;
    float yr = floor( s ), f = fract( s );
    float early = smoothstep( 0.0, 0.6, f ) * smoothstep( 1.0, 0.7, f );
    vec3  base = imgLod( vec2( fract( yr * 0.137 ), 0.4 + 0.3 * sin( yr ) ) * 0.8 + 0.1, 2.5 );
    vec3  pc = imgLod( p * 0.8 + 0.5, 1.5 );
    vec3  col = mix( base, pc, 0.45 ) * mix( 0.45, 1.15, early );
    float cr = smoothstep( 0.02 + 0.03 * clamp( crackP, 0.0, 1.0 ), 0.0,
                           abs( sin( a * 4.5 + 3.0 * fbm( d * 2.5 + 7.0 ) ) * r ) - 0.0 * r )
               * smoothstep( 0.1, 0.4, r );
    vec2  gc = p * 90.0;
    vec2  ic = floor( gc );
    float hc = hash21( ic );
    float crystal = smoothstep( 0.985, 0.992, hc )
                    * smoothstep( 0.22, 0.08, length( fract( gc ) - 0.2 - 0.6 * hash22( ic + 3.0 ) ) );
    col *= 1.0 - 0.75 * cr * clamp( crackP * 2.0, 0.2, 1.0 );
    col += crystal * vec3( 1.0, 0.95, 0.85 ) * 0.8;
    finish( col * 1.1 );
}
