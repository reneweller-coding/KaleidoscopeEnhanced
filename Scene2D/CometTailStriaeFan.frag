#version 330 core
/*****************************************************************************\
 *                              CometTailStriaeFan.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COMET TAIL STRIAE FAN: comet tails: a dust tail with striae that come from outbursts, and an ion tail with
 *  knots; the photo is the colour of the dust grains, and the striae fan out.
 *
 *  The head glows at one side; behind it a curved fan of fine lines, every line bent by the radiation pressure on
 *  its grains, and a thin straight blue tail with knots that run outwards.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread  -> the number of striae (smoothed)
 *    sceneAdvance -> the striae sweep across the fan: the music carries them (integrated)
 *    audioPhase   -> the knots of the ion tail run outwards (integrated)
 *    audioSwell   -> the fan opens (slow)
 *    audioKick    -> the head and the ion tail flare (light only)
 *
 *  Knobs: sizeP (the width of the fan), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  head = vec2( -0.55, 0.25 );
    vec2  d = p - head;
    float r = length( d );
    float a = atan( d.y, d.x );
    float base = -0.35;
    float fan = ( 0.25 + 0.5 * clamp( sizeP, 0.0, 1.0 ) ) * ( 0.85 + 0.3 * clamp( audioSwell, 0.0, 1.0 ) );
    float kick = clamp( audioKick, 0.0, 1.0 );
    float curve = 0.9 * r;
    float aa = a - base - curve;
    float in_fan = exp( -pow( aa / fan, 2.0 ) ) * smoothstep( 0.03, 0.15, r ) * exp( -r * 0.9 );
    float N = 30.0 + 40.0 * clamp( audioSpread, 0.0, 1.0 );
    float s = ( aa / fan ) * N * 0.5 + 1.6 * sceneAdvance + 0.03 * sceneTime;
    float stria = pow( 0.5 + 0.5 * sin( 6.2831853 * s * 0.5 ), 3.0 )
                  * ( 0.5 + 0.5 * valueNoise2( vec2( floor( s ) * 3.0, r * 4.0 ) ) );
    vec3  c = imgLod( p * 0.85 + 0.5, 1.0 );
    vec3  dust = mix( vec3( 1.0, 0.9, 0.7 ), mix( vec3( luma( c ) ), c, 1.5 ), 0.55 );
    vec3  col = c * 0.1 + vec3( 0.01, 0.015, 0.03 );
    col += dust * in_fan * ( 0.3 + 1.1 * stria );
    float ion = exp( -pow( ( a - base * 1.0 + 0.0 ) / 0.03, 2.0 ) ) * smoothstep( 0.03, 0.2, r ) * exp( -r * 0.6 );
    float knot = 0.5 + 0.5 * sin( 30.0 * r - 3.0 * audioPhase - 1.2 * sceneTime );
    col += vec3( 0.3, 0.55, 1.0 ) * ion * ( 0.4 + 0.9 * knot ) * ( 1.0 + 0.6 * kick );
    float head_ = exp( -r * r / 0.0016 ) + 0.3 * exp( -r * r / 0.02 );
    col += vec3( 1.0, 0.95, 0.85 ) * head_ * ( 1.0 + 0.5 * kick );
    finish( col * 1.1 );
}
