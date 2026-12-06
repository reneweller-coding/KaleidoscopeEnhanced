#version 330 core
/*****************************************************************************\
 *                              BilateralDreamGrid.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BILATERAL DREAM GRID: the photo melting into flat washes of colour and crystallising back -- a bilateral filter
 *  that averages each point with its neighbours only where their colours are alike, so the surfaces flow together
 *  while the edges hold.
 *
 *  How far it reaches and how alike the colours must be wander across the frame in slow swells, so the picture
 *  dissolves in some places while it sharpens in others, and the whole drifts.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> how far the smoothing reaches
 *    audioAdvance    -> the swells of smoothing travel and the photo drifts (integrated)
 *
 *  Knobs: reachP (the base reach), toleranceP (how unlike colours may still merge), photoP (photo share), hueP.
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

uniform float reachP;     ///< Reach knob: the base reach, 0..1.
uniform float toleranceP; ///< Tolerance knob: how unlike colours may still merge, 0..1.
uniform float photoP;     ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;       ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    vec2  drift = 0.04 * vec2( sin( 0.015 * sceneTime + 0.01 * audioAdvance ), cos( 0.012 * sceneTime ) );
    vec2  uv = p * 0.5 + 0.5 + drift;
    float swell_f = fbm( p * 1.8 + vec2( 0.04 * sceneTime + 0.03 * audioAdvance, -0.03 * sceneTime ) );
    float reach = ( 0.007 + 0.012 * clamp( reachP, 0.0, 1.0 ) ) * ( 0.5 + 1.2 * clamp( audioSwell, 0.0, 1.0 ) )
                  * ( 0.4 + 1.4 * swell_f );
    float tol = ( 0.12 + 0.3 * clamp( toleranceP, 0.0, 1.0 ) ) * ( 0.5 + swell_f );
    vec3  c0 = imgLod( uv, 0.3 );
    vec3  num = vec3( 0.0 );
    float den = 0.0;
    for ( int j = -3; j <= 3; ++j )
        for ( int i = -3; i <= 3; ++i )
        {
            vec2  o = vec2( float( i ), float( j ) );
            float ws = exp( -dot( o, o ) / 6.0 );
            vec3  c = imgLod( uv + o * reach, 1.5 );
            vec3  dc = c - c0;
            float w = ws * exp( -dot( dc, dc ) / ( tol * tol ) );
            num += c * w;
            den += w;
        }
    vec3 col = num / max( den, 1e-5 );
    col = mix( col, c0, 0.15 * clamp( photoP, 0.0, 1.0 ) );
    finish( col * 1.05 );
}
