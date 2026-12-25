#version 330 core
/*****************************************************************************\
 *                              BrushedMetalGlint.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BRUSHED METAL GLINT: brushed metal: concentric brush tracks as on the bottom of a pan throw a bow-tie of light
 *  (anisotropic gloss) that circles with the light source; the photo colours the metal and the band wanders over
 *  it, with the fine grain of the brushing across it.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the light circles (integrated)
 *    audioSwell      -> the band's width
 *
 *  Knobs: grainP (the brushing's grain), hueP.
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

uniform float grainP; ///< Grain knob: the brushing's grain, 0..1.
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
    float t = 0.12 * sceneTime + 1.0 * audioPhase;
    vec2  c = 0.15 * vec2( sin( 0.2 * t ), cos( 0.17 * t ) );
    vec2  d = p - c;
    float th = atan( d.y, d.x );
    float w = 0.25 + 0.35 * clamp( audioSwell, 0.0, 1.0 );
    float s1 = sin( th - t ), s2 = sin( th - t + 3.14159265 );
    float I = exp( -pow( s1 / w, 2.0 ) ) + exp( -pow( s2 / w, 2.0 ) ) + 0.15;
    float r = length( d );
    float fine = mix( valueNoise2( vec2( r * 900.0, th * 3.0 ) ),
                      valueNoise2( vec2( r * 900.0, ( th - 6.2831853 ) * 3.0 ) ),
                      smoothstep( 2.5, 3.1415927, th ) ); // closed round the turn
    float brush = 0.9 + 0.1 * valueNoise2( vec2( r * ( 250.0 + 400.0 * clamp( grainP, 0.0, 1.0 ) ), 3.0 ) )
                  + 0.06 * fine;
    vec3  col = imgLod( uv, 1.5 ) * ( 0.28 + 0.95 * I ) * brush;
    col += 0.1 * I * vec3( 1.0, 0.97, 0.92 ) * brush;
    finish( col );
}
