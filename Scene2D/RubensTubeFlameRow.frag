#version 330 core
/*****************************************************************************\
 *                              RubensTubeFlameRow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RUBENS TUBE FLAME ROW: the Rubens tube: a row of flames above a tube in which a sound wave stands, whose heights
 *  draw the wave; the picture is a row of luminous tongues on which the photo runs as colour, and the heights
 *  follow the modes.
 *
 *  Forty flames, each as tall as the pressure at its place; the photo colours the flames and the haze above them.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the mode glides with the key: a chord change moves it on (integrated)
 *    sceneAdvance     -> the mode drifts with the music (integrated)
 *    audioSwell       -> the height of the flames
 *    audioKick        -> the flames flare (light only)
 *
 *  Knobs: sizeP (the number of flames), hueP.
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
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).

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
    float asp = resolution.x / resolution.y;
    float N = 28.0 + 24.0 * clamp( sizeP, 0.0, 1.0 );
    float y0 = -0.34;
    float xn = ( p.x / asp + 0.5 );
    float i = floor( xn * N );
    float fx = fract( xn * N ) - 0.5;
    float xc = ( i + 0.5 ) / N;
    float mode = 2.0 + 3.5 * ( 0.5 + 0.5 * sin( 0.5 * audioHarmAdvance + 0.8 * sceneAdvance + 0.015 * sceneTime ) );
    float press = abs( cos( 3.1415927 * mode * xc + 0.4 * sin( 0.2 * sceneTime ) ) );
    float H = ( 0.1 + 0.55 * press ) * ( 0.55 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    float flick = 0.04 * sin( 3.0 * sceneTime + 9.0 * i ) + 0.03 * valueNoise2( vec2( i, 2.0 * sceneTime ) );
    H *= 1.0 + flick;
    float y = p.y - y0;
    float u = clamp( y / H, 0.0, 1.0 );
    float wd = 0.62 * ( 1.0 - pow( u, 1.2 ) ) * ( 0.6 + 0.4 * ( 1.0 - u ) );
    float wob = 0.12 * sin( 8.0 * u - 4.0 * sceneTime + i ) * u;
    float inside = ( 1.0 - smoothstep( wd - 0.1, wd, abs( fx + wob ) ) ) * step( 0.0, y )
                   * ( 1.0 - smoothstep( 0.97, 1.0, y / max( H, 1e-3 ) ) );
    vec3  c = imgLod( vec2( p.x * 0.85 / asp * 1.0 + 0.5, p.y * 0.85 + 0.5 ), 0.8 );
    vec3  hot = mix( c * 1.3, vec3( 1.0, 0.75, 0.35 ), 0.35 * ( 1.0 - u ) );
    vec3  col = imgLod( p * 0.85 + 0.5, 2.5 ) * 0.12;
    float haze = exp( -max( y, 0.0 ) * 4.0 ) * ( 0.25 + 0.5 * press ) * step( 0.0, y ) * 0.5;
    col += c * haze * 0.6;
    col = mix( col, hot * ( 1.3 + 0.45 * clamp( audioKick, 0.0, 1.0 ) ), inside );
    float tube = smoothstep( 0.0, 0.012, y0 - p.y ) * smoothstep( 0.1, 0.0, y0 - p.y - 0.02 );
    col += vec3( 0.25, 0.22, 0.2 ) * tube * ( 0.5 + 0.5 * step( 0.5, abs( fx ) * 0.0 + 0.6 ) );
    finish( col );
}
