#version 330 core
/*****************************************************************************\
 *                              EInkParticleDrift.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  E-INK PARTICLE DRIFT: electronic paper: the photo is made of white and black particles in microcapsules that
 *  move slowly in a few grey levels; the earlier state stays behind as a ghost and dissolves in clouds, so the
 *  picture is always reached in a streaky, never in a finished way.
 *
 *  The grey levels are the paper's, the colour is only a trace on top.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the number of grey levels glides between four and sixteen
 *    audioSwell       -> how far the particles have settled (the ghost's strength)
 *
 *  Knobs: sizeP (the size of the capsules), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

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
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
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

/**  Soft quantisation of a brightness to n steps.
 *
 * @param l  The brightness. (in)
 * @param n  The number of steps. (in)
 *
 * @return
 *   The quantised brightness.
 **/
float quantL( float l, float n )
{
    float x = l * ( n - 1.0 );
    return ( floor( x ) + smoothstep( 0.35, 0.65, fract( x ) ) ) / ( n - 1.0 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  fc = gl_FragCoord.xy;
    vec2  uv = p * 0.8 + 0.5;
    float lv = 4.0 + 12.0 * ( 0.5 + 0.5 * sin( 0.1 * audioHarmAdvance + 0.03 * sceneTime ) );
    vec3  c = imgLod( uv, 0.5 );
    float l = luma( c );
    vec2  gh = 0.03 * vec2( sin( 0.05 * sceneTime ), cos( 0.04 * sceneTime ) );
    float lg = luma( imgLod( uv + gh, 1.5 ) );
    float q = quantL( l, lv );
    float qg = quantL( lg, lv );
    float S = ( 3.0 + 4.0 * clamp( sizeP, 0.0, 1.0 ) ) * resolution.y / 270.0;
    float cap = valueNoise2( fc / S + 0.2 * sceneTime * vec2( 1.0, -0.6 ) );
    float cloud = fbm( p * 3.0 + 0.04 * sceneTime );
    float ghost = ( 0.25 + 0.4 * clamp( audioSwell, 0.0, 1.0 ) ) * smoothstep( 0.35, 0.7, cloud );
    float g = mix( q, qg, ghost );
    g += ( cap - 0.5 ) * 0.12;
    vec3 paper = vec3( 0.93, 0.92, 0.88 );
    vec3 col = paper * ( 0.06 + 0.94 * g );
    col = mix( col, c * ( 0.2 + 0.8 * g ) * 1.15, 0.22 );
    finish( col );
}
