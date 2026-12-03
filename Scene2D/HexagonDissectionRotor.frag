#version 330 core
/*****************************************************************************\
 *                              HexagonDissectionRotor.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HEXAGON DISSECTION ROTOR: the hexagon divided into seven smaller ones, each turned by the same angle (19.1
 *  degrees, the angle of the seven-fold dissection) and each divided again: rosettes of the photo that turn within
 *  themselves, level in level, in a flower that never ends.
 *
 *  The turns grow with the swell and the flower winds slowly.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> how far each level turns the next (the twist)
 *    audioPhase      -> the flower winds (integrated)
 *
 *  Knobs: levelsP (how many levels), hueP.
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

uniform float levelsP; ///< Levels knob: how many levels, 0..1.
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
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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
    float t = sceneTime * 0.05 + 0.4 * audioPhase;
    vec2  q = rot2( t ) * p * 1.2;
    float tw = 0.333473 * ( 0.6 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) );
    int   levels = 1 + int( 2.0 * clamp( levelsP, 0.0, 1.0 ) );
    float acc = 0.0;
    float path = 0.0;
    for ( int i = 0; i < 6; ++i )
    {
        if ( i >= levels )
            break;
        float best = dot( q, q );
        vec2  c = vec2( 0.0 );
        float id = 0.0;
        for ( int j = 0; j < 6; ++j )
        {
            float a = 1.0471976 * float( j ) + 0.5236;
            vec2  cj = 0.76 * vec2( cos( a ), sin( a ) );
            float d = dot( q - cj, q - cj );
            if ( d < best )
            {
                best = d;
                c = cj;
                id = float( j + 1 );
            }
        }
        q = rot2( -tw ) * ( q - c ) * 2.6457513;
        acc += tw;
        path = path * 7.0 + id;
    }
    vec2 uv = rot2( acc * 0.5 ) * q * 0.45 + 0.5;
    vec3 col = imgLod( uv, 1.3 * float( levels ) + 0.3 ) * ( 0.82 + 0.3 * hash21( vec2( mod( path, 241.0 ), 6.0 ) ) );
    finish( col * 1.05 );
}
