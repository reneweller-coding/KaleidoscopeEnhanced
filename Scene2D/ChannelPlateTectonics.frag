#version 330 core
/*****************************************************************************\
 *                              ChannelPlateTectonics.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHANNEL PLATE TECTONICS: the red, green and blue plates of the photo slide over one another like continental
 *  plates, each on its own drift; along the ridges where plates meet the picture wrinkles into folded mountains of
 *  its own texture, and colour fringes appear only at those joints.
 *
 *  Elsewhere the three plates agree and the photo stands whole.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the plates' drift (integrated)
 *    audioSwell      -> the compression: how high the folds rise
 *
 *  Knobs: driftP (how far the plates may drift), ridgeP (how fine the ridges are), hueP.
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

uniform float driftP; ///< Drift knob: how far the plates may drift, 0..1.
uniform float ridgeP; ///< Ridge knob: how fine the ridges are, 0..1.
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
    vec2  uv = p * 0.8 + 0.5;
    float t = sceneTime * 0.6 + 4.0 * audioPhase;
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float dr = ( 0.3 + 0.7 * clamp( driftP, 0.0, 1.0 ) ) * 0.035;
    vec2  q = p * ( 1.4 + 2.0 * clamp( ridgeP, 0.0, 1.0 ) );
    float f = fbm( q + vec2( 0.02 * t, 0.0 ) );
    float ridge = exp( -pow( ( f - 0.5 ) / 0.07, 2.0 ) );
    dr *= 0.3 + 0.7 * ridge; // the plates agree away from the joints
    vec2  d_r = dr * vec2( cos( 0.13 * t ), sin( 0.11 * t ) );
    vec2  d_g = dr * vec2( cos( 0.13 * t + 2.1 ), sin( 0.11 * t + 2.1 ) );
    vec2  d_b = dr * vec2( cos( 0.13 * t + 4.2 ), sin( 0.11 * t + 4.2 ) );
    float fold = ridge * ( 0.01 + 0.03 * sw ) * sin( 60.0 * f + 0.5 * t );
    vec2  w = vec2( fold, -fold * 0.7 );
    vec3  col = vec3( imgLod( uv + d_r + w, 0.4 ).r, imgLod( uv + d_g - 0.5 * w, 0.4 ).g,
                      imgLod( uv + d_b + 0.5 * w, 0.4 ).b );
    vec3  base = imgLod( uv, 0.4 );
    col = mix( base, col, 0.5 + 0.5 * ridge );
    col *= 1.0 + 0.25 * ridge * sin( 60.0 * f + 0.5 * t );
    finish( col );
}
