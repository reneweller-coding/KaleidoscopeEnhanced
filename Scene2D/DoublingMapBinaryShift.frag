#version 330 core
/*****************************************************************************\
 *                              DoublingMapBinaryShift.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DOUBLING MAP BINARY SHIFT: the doubling map x -> 2x mod 1: the bit stream of the coordinates shifts to the left,
 *  and in every step the photo is folded onto itself; the picture shows the intermediate stages as fine stripes
 *  that gather into Cantor-like patterns.
 *
 *  The folding is the continuous tent version of the doubling, applied to both axes a gliding number of times, and
 *  the stages are cross-faded, so no step is a jump.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the number of foldings wanders (integrated)
 *    audioSwell   -> the coupling: how much of the first stages stays in the picture
 *
 *  Knobs: sizeP (the zoom into the photo), hueP.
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
    float zoom = 0.6 + 0.5 * clamp( sizeP, 0.0, 1.0 );
    vec2  u = p * zoom * vec2( 1.0, 1.0 ) + 0.5;
    float nf = 1.0 + 4.5 * ( 0.5 + 0.5 * sin( 0.03 * audioAdvance + 0.04 * sceneTime ) );
    float cp = 0.3 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    vec2  x = fract( u * 0.5 + 0.25 ) * 0.999 + 0.0005;
    x = clamp( x, 0.0, 1.0 );
    vec3  sum = vec3( 0.0 );
    float ws = 0.0;
    for ( int n = 0; n < 7; ++n )
    {
        float w = clamp( nf - float( n ), 0.0, 1.0 );
        vec3  c = imgLod( x * 0.9 + 0.05, 0.4 + 0.2 * float( n ) );
        // A stage's share goes from 1 to the coupling as it fades in: taken as "1 for the newest stage, the coupling
        // for the others", the stage before fell from 1 to the coupling in the frame the number of foldings passed a
        // whole number (8 times the neighbourhood on the rechecks of the catalogue bench, 03.12.2026).
        float sw = mix( 1.0, cp, w );
        sum += c * w * sw;
        ws += w * sw;
        x = vec2( 1.0 ) - abs( 2.0 * x - vec2( 1.0 ) );
        x += 0.002 * vec2( sin( 0.2 * sceneTime + float( n ) ), cos( 0.17 * sceneTime ) );
        x = clamp( x, 0.0, 1.0 );
    }
    vec3  col = sum / max( ws, 1e-3 );
    float bit = floor( 2.0 * x.x );
    col *= 0.9 + 0.1 * bit;
    finish( col * 1.1 );
}
