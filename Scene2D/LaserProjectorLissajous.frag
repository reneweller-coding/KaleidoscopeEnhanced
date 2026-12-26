#version 330 core
/*****************************************************************************\
 *                              LaserProjectorLissajous.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LASER PROJECTOR LISSAJOUS: a laser projector that scans the picture with a single point on a Lissajous figure:
 *  the photo appears as a dense net of line paths whose frequency ratio glides; where the figure is denser the
 *  picture stands brighter, and between the lines it is dark.
 *
 *  Two figures of neighbouring ratios blend into each other, so the net slowly reknits itself.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the frequency ratio steps through simple ratios with the harmony (integrated)
 *    audioAdvance     -> the phase of the figure
 *    audioSwell       -> the brightness of the lines
 *
 *  Knobs: sizeP (the line width), hueP.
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
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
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
/**  Distance from a point to a line segment.
 *
 * @param p  The point. (in)
 * @param a  One end of the segment. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float sdSeg( vec2 p, vec2 a, vec2 b )
{
    vec2  pa = p - a, ba = b - a;
    float h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 );
    return length( pa - ba * h );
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

/**  The sum of the line values of a Lissajous figure drawn as a polyline of 140 segments.
 *
 * @param p    The point. (in)
 * @param a    The first frequency. (in)
 * @param b    The second frequency. (in)
 * @param phi  The phase. (in)
 * @param W    The line width. (in)
 *
 * @return
 *   The accumulated line value.
 **/
float fig( vec2 p, float a, float b, float phi, float W )
{
    float acc = 0.0;
    vec2  q0 = vec2( 0.82 * sin( phi ), 0.0 );
    for ( int i = 1; i <= 140; ++i )
    {
        float s = 6.2831853 * float( i ) / 140.0;
        vec2  q1 = vec2( 0.82 * sin( a * s + phi ), 0.46 * sin( b * s ) );
        acc += 1.0 - smoothstep( 0.0, W, sdSeg( p, q0, q1 ) );
        q0 = q1;
    }
    return acc;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  uv = p * 0.8 + 0.5;
    vec3  c = imgLod( uv, 0.8 );
    float K = 0.006 + 0.012 * clamp( sizeP, 0.0, 1.0 );
    float ph = 0.07 * audioHarmAdvance + 0.01 * sceneTime;
    float n0 = floor( ph );
    float f = smoothstep( 0.0, 1.0, fract( ph ) );
    float a0 = 3.0 + mod( n0, 3.0 );
    float b0 = a0 + 1.0 + mod( floor( n0 / 3.0 ), 2.0 );
    float a1 = 3.0 + mod( n0 + 1.0, 3.0 );
    float b1 = a1 + 1.0 + mod( floor( ( n0 + 1.0 ) / 3.0 ), 2.0 );
    float phi = 0.3 * audioAdvance + 0.05 * sceneTime;
    float d0 = fig( p, a0, b0, phi, K );
    float d1 = fig( p, a1, b1, phi, K );
    float dens = mix( d0, d1, f );
    float gain = 0.9 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col = c * ( 0.18 + gain * dens * 0.9 );
    finish( col * 1.2 );
}
