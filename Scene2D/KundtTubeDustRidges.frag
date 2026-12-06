#version 330 core
/*****************************************************************************\
 *                              KundtTubeDustRidges.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KUNDT TUBE DUST RIDGES: Kundt's tube: dust in a tube in which a sound wave stands arranges itself in ridges at
 *  the nodes; the photo is dusted in vertical ridges whose distance is half a wavelength.
 *
 *  The dust is pulled to the nodes, so the photo is compressed there into thin standing walls, and between them it
 *  is stretched.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the wavelength glides with the harmony (integrated)
 *    audioSwell       -> the height of the ridges
 *
 *  Knobs: sizeP (the base wavelength), hueP.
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
    float lam = ( 0.1 + 0.12 * clamp( sizeP, 0.0, 1.0 ) )
                * ( 0.8 + 0.3 * sin( 0.05 * audioHarmAdvance + 0.02 * sceneTime ) );
    float k = 6.2831853 / lam;
    float a = 0.55 + 0.35 * clamp( audioSwell, 0.0, 1.0 );
    float x0 = p.x + 0.12 * sin( 0.015 * sceneTime );
    float xp = x0 + a / k * sin( k * x0 * 0.5 * 2.0 + 0.0 );
    float ridge = pow( 1.0 - abs( sin( 0.5 * k * x0 ) ), 3.0 );
    float dust = valueNoise2( vec2( p.x * 400.0, p.y * 6.0 + 0.0 * sceneTime ) ) * 0.5
                 + valueNoise2( vec2( p.x * 900.0, p.y * 40.0 ) ) * 0.5;
    vec2  uv = vec2( xp, p.y + 0.01 * sin( 40.0 * p.x ) ) * 0.85 + 0.5;
    vec3  c = imgLod( uv, 0.6 );
    float shade = 0.45 + 0.75 * ridge;
    vec3  col = c * shade * ( 0.8 + 0.4 * dust );
    col = mix( col, vec3( luma( col ) ) * vec3( 1.0, 0.95, 0.85 ), 0.2 );
    finish( col * 1.15 );
}
