#version 330 core
/*****************************************************************************\
 *                              TriboluminescentCrackTrails.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRIBOLUMINESCENT CRACK TRAILS: triboluminescence: breaking crystals flash along the crack lines; the picture
 *  shows cracks running through the photo, with blue light flickering at the tips, without any jolting (soft
 *  pulses).
 *
 *  A coarse Voronoi net is the crack network; a crack opens where the distance between the neighbouring cells falls
 *  below a slowly growing limit, a glowing front runs along the edges as the limit passes, and a dark line stays
 *  behind it.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the cracks run on (the limit grows) (integrated)
 *    audioSwell   -> the brightness of the light at the tips
 *
 *  Knobs: sizeP (the size of the fragments), hueP.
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
    float S = 0.2 + 0.16 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = p / S;
    vec2  gi = floor( g );
    float d1 = 1e3;
    float d2 = 1e3;
    for ( int dy = -1; dy <= 1; ++dy )
        for ( int dx = -1; dx <= 1; ++dx )
        {
            vec2  cj = gi + vec2( float( dx ), float( dy ) );
            vec2  h = hash22( cj );
            vec2  pt = cj + 0.5 + 0.4 * ( h - 0.5 ) * 2.0;
            float d = length( g - pt );
            if ( d < d1 )
            {
                d2 = d1;
                d1 = d;
            }
            else if ( d < d2 )
                d2 = d;
        }
    float web = d2 - d1;
    float cyc = fract( 0.02 * audioAdvance + 0.025 * sceneTime );
    float lim = 0.02 + 0.55 * cyc;
    float seed = fbm( p * 4.0 + 3.0 ) * 0.3;
    float open = smoothstep( lim - 0.02, lim, web + seed * 0.0 + 0.25 * ( 1.0 - hash21( floor( g * 0.5 ) ) ) * 0.0 );
    float crack = 1.0 - smoothstep( 0.0, 0.03, web ) * 1.0;
    float reach = 1.0 - smoothstep( lim * 0.2, lim * 0.2 + 0.1, web - ( 0.0 ) );
    float front = exp( -pow( ( web - ( 0.02 + 0.3 * ( 1.0 - cyc ) ) ) / 0.025, 2.0 ) )
                  * ( 0.4 + 0.6 * fbm( p * 20.0 + 0.05 * sceneTime ) );
    float line = 1.0 - smoothstep( 0.0, 0.02 + 0.015 * ( 1.0 - cyc ), web );
    // The cracks fade out at the cycle's end and in at its start: the web grew again from nothing in one frame, the
    // cracks half gone at once (04.12.2026).
    float visible = smoothstep( 0.0, 0.5, cyc * 1.6 - web * 0.8 + 0.3 * seed ) * smoothstep( 0.0, 0.06, cyc )
                    * ( 1.0 - smoothstep( 0.9, 1.0, cyc ) );
    vec3  c = imgLod( p * 0.85 + 0.5, 0.6 );
    vec3  col = c * ( 0.5 + 0.5 * smoothstep( 0.0, 0.2, web ) * 0.8 );
    col = mix( col, vec3( 0.02, 0.02, 0.03 ), line * 0.9 * visible );
    float glow = exp( -pow( web / 0.06, 2.0 ) ) * ( 0.5 + 0.5 * sin( 40.0 * p.x + 3.0 * sceneTime ) ) * 0.3 * visible;
    col += vec3( 0.35, 0.55, 1.0 ) * ( glow * 1.5 + front * 0.8 * visible * 0.0 )
           * ( 0.4 + 1.2 * clamp( audioSwell, 0.0, 1.0 ) ) * line;
    col += vec3( 0.4, 0.6, 1.0 ) * exp( -pow( web / 0.012, 2.0 ) ) * ( 0.2 + 0.8 * ( 1.0 - cyc ) )
           * ( 0.5 + 1.0 * clamp( audioSwell, 0.0, 1.0 ) ) * visible * 0.6;
    finish( col * 1.1 );
}
