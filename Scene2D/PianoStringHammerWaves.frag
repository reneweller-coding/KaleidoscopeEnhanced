#version 330 core
/*****************************************************************************\
 *                              PianoStringHammerWaves.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PIANO STRING HAMMER WAVES: the piano string: the hammer strikes at a fraction of the string's length and wakes a
 *  mixture of overtones that run as a wave train; sixty strings run in parallel through the photo, each with its
 *  own striking place.
 *
 *  The photo is drawn along with each string's displacement, and the string itself shines as a thin bright line in
 *  the photo's colour.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the striking place glides (integrated)
 *    audioSwell       -> the amplitude of the strings
 *
 *  Knobs: sizeP (the number of strings), hueP.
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

/**  The shape of a plucked string: a sum of seven harmonics with the hammer's weights.
 *
 * @param x  The place on the string 0..1. (in)
 * @param a  The striking place 0..1. (in)
 * @param t  The time. (in)
 *
 * @return
 *   The displacement.
 **/
float strg( float x, float a, float t )
{
    float s = 0.0;
    for ( int n = 1; n <= 7; ++n )
    {
        float fn = float( n );
        s += sin( 3.1415927 * fn * a ) / ( fn * fn ) * sin( 3.1415927 * fn * x ) * cos( fn * ( 1.2 + 0.07 * fn ) * t );
    }
    return s;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  q = gl_FragCoord.xy / resolution;
    float N = 30.0 + 40.0 * clamp( sizeP, 0.0, 1.0 );
    float row = floor( q.y * N );
    float fy = fract( q.y * N );
    float a = 0.12 + 0.3 * ( 0.5 + 0.5 * sin( 0.1 * audioHarmAdvance + 0.7 * row + 0.03 * sceneTime ) );
    float amp = 0.5 + 0.7 * clamp( audioSwell, 0.0, 1.0 );
    float t = 0.4 * sceneTime + 0.5 * row;
    float s = strg( q.x, a, t ) * amp;
    float yy = 0.5 + 0.45 * s * 2.0;
    float d = abs( fy - yy );
    float line = 1.0 - smoothstep( 0.03, 0.1, d );
    vec2  p = vec2( ( q.x - 0.5 ) * resolution.x / resolution.y, q.y - 0.5 + 0.03 * s * amp );
    vec3  c = imgLod( p * 0.85 + 0.5, 0.6 );
    float body = 0.35 + 0.35 * ( 1.0 - abs( 2.0 * fy - 1.0 ) );
    vec3  col = c * body + c * line * 1.3;
    finish( col * 1.1 );
}
