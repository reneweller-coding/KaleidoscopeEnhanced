#version 330 core
/*****************************************************************************\
 *                              CrossStitchSwell.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CROSS STITCH SWELL: the photo in cross stitches, every cross in its colour, glossy threads and canvas behind
 *  them; the stitches breathe, swelling till they touch and shrinking back so the weave shows, and the gloss
 *  travels across the threads.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the stitches' size (the grid's scale breathes slightly) and the threads' weight
 *    audioPhase      -> the gloss travels (integrated)
 *
 *  Knobs: gridP (how many stitches), threadP (the thread's thickness), hueP.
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

uniform float gridP;   ///< Grid knob, 0..1.
uniform float threadP; ///< Thread knob: the thread's thickness, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float t = sceneTime * 0.3 + 2.0 * audioPhase;
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float N = ( 30.0 + 40.0 * clamp( gridP, 0.0, 1.0 ) ) * ( 1.0 - 0.06 * sw );
    vec2  q = p * N;
    vec2  cell = floor( q );
    vec2  f = fract( q ) - 0.5;
    vec3  c = imgLod( ( cell + 0.5 ) / N * 0.8 + 0.5, 1.5 );
    float w = 0.11 + 0.1 * clamp( threadP, 0.0, 1.0 ) + 0.05 * sw;
    float d1 = abs( f.x - f.y ) * 0.7071, d2 = abs( f.x + f.y ) * 0.7071;
    float a = smoothstep( w, w - 0.05, d1 ) * smoothstep( 0.55, 0.4, max( abs( f.x ), abs( f.y ) ) );
    float b = smoothstep( w, w - 0.05, d2 ) * smoothstep( 0.55, 0.4, max( abs( f.x ), abs( f.y ) ) );
    float top = a;
    float under = b * ( 1.0 - a );
    float gloss = 0.5 + 0.5 * sin( 6.2831853 * ( p.x * 0.7 + p.y * 0.4 ) + t );
    vec3  thread = c * ( 0.7 + 0.35 * cos( 6.2831853 * min( d1, d2 ) / ( 2.0 * w ) ) );
    vec3  canvas = vec3( 0.16, 0.14, 0.11 ) * ( 0.8 + 0.5 * hash21( cell ) ) + 0.05 * imgLod( p * 0.8 + 0.5, 4.0 );
    vec3  col = canvas;
    col = mix( col, thread * 0.8, under );
    col = mix( col, thread * ( 1.0 + 0.2 * gloss ), top );
    finish( col * 1.1 );
}
