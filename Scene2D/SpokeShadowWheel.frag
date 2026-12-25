#version 330 core
/*****************************************************************************\
 *                              SpokeShadowWheel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SPOKE SHADOW WHEEL: the shadow of a spoked wheel: spokes, rim and hub run across the photo, and when the wheel
 *  speeds up it seems to turn backwards, as wagon wheels do in the cinema, because the spokes repeat; the rim is a
 *  ring of soft shade, the spokes thin and soft, the hub a round shadow.
 *
 *  The turning follows the drive of the music.  Light warm, shade cool.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the turning of the wheel (integrated)
 *    audioSwell      -> the density of the shade
 *
 *  Knobs: spokeP (the number of spokes), hueP.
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

uniform float spokeP; ///< Spoke knob: the number of spokes, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The photo lit by a warm light and shaded by a soft shadow.
 *
 * @param c    The photo's colour. (in)
 * @param sh   The shadow, 0 lit .. 1 in shade. (in)
 * @param den  How dark the shade is, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 lightAndShade( vec3 c, float sh, float den )
{
    vec3 lit = c * vec3( 1.12, 1.03, 0.88 ) * 1.1;
    vec3 shade = c * vec3( 0.55, 0.66, 0.82 ) * ( 1.0 - 0.6 * den );
    return mix( lit, shade, clamp( sh, 0.0, 1.0 ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  cen = vec2( 0.15 * sin( 0.015 * sceneTime ), 0.02 );
    vec2  d = p - cen;
    float r = length( d ), a = atan( d.y, d.x );
    float N = floor( 12.5 + 18.0 * clamp( spokeP, 0.0, 1.0 ) ); // whole, or one gap is cut off
    float w = 0.08 * audioAdvance + 0.15 * sceneTime;
    float R = 0.46;
    float s = ( a - w ) / 6.2831853 * N;
    float sp = smoothstep( 0.1, 0.02, abs( fract( s ) - 0.5 - 0.0 ) * 2.0 - 0.9 + 0.0 );
    float spoke = smoothstep( 0.07, 0.0, abs( fract( s + 0.5 ) - 0.5 ) * r * 6.2831853 / N - 0.006 )
                  * smoothstep( R + 0.01, R - 0.03, r ) * smoothstep( 0.05, 0.09, r );
    float rim = smoothstep( 0.03, 0.0, abs( r - R ) - 0.016 );
    float rim2 = smoothstep( 0.02, 0.0, abs( r - R * 0.72 ) - 0.006 ) * 0.6;
    float hub = smoothstep( 0.075, 0.05, r );
    float sh = max( max( spoke, rim ), max( rim2, hub ) );
    vec3  c = imgLod( p * 0.8 + 0.5, 0.7 );
    finish( lightAndShade( c, sh, 0.5 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) ) );
}
