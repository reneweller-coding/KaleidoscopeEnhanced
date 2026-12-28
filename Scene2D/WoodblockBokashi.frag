#version 330 core
/*****************************************************************************\
 *                              WoodblockBokashi.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WOODBLOCK BOKASHI: a woodcut print in the Japanese manner: blocks of colour with the grain of the wood and soft
 *  gradations (bokashi), slightly out of register with one another; the colour blocks drift.
 *
 *  The photo gives the blocks: its brightness cut into a few steps, each step in the photo's colour there.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the misregistration of the blocks
 *    audioAdvance    -> the blocks drift (integrated)
 *
 *  Knobs: stepsP (how many blocks), hueP.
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

uniform float stepsP; ///< Steps knob: how many blocks, 0..1.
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
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
}
/**  What a pattern is drawn on: k = 0 the paper of one colour, 1 the paper's light on the photo's picture.
 *
 * @param p      The place, as screenP() gives it. (in)
 * @param paper  The paper's colour. (in)
 * @param k      How much of the picture it shows, 0..1. (in)
 *
 * @return
 *   The ground's colour.
 **/
vec3 groundOf( vec2 p, vec3 paper, float k )
{
    vec3  g = mix( richOf( p * 0.62 + 0.5, 3.6 ), richOf( p * 0.62 + 0.5, 1.5 ), 0.25 );
    float l = max( luma( g ), 0.004 );
    return mix( paper, luma( paper ) * g / l * ( 0.35 + 0.85 * l / ( 0.3 + l ) ), k );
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
    float t = 0.05 * sceneTime + 0.4 * audioAdvance;
    float S = 3.0 + 4.0 * clamp( stepsP, 0.0, 1.0 );
    float mis = 0.003 + 0.012 * clamp( audioSwell, 0.0, 1.0 );
    vec3  acc = vec3( 1.0 );
    vec3  paper = vec3( 0.95, 0.91, 0.82 );
    paper = groundOf( p, paper, 0.7 );
    vec3 col = paper;
    for ( int k = 0; k < 4; ++k )
    {
        float fk = float( k );
        vec2  off = mis * vec2( cos( t + 1.7 * fk ), sin( 0.8 * t + 2.3 * fk ) );
        vec2  uv = ( p + off ) * 0.8 + 0.5;
        vec3  c = imgLod( uv, 2.0 );
        float L = luma( c ) * S;
        float band = floor( L );
        float grad = fract( L );
        float grain = 0.88 + 0.2 * valueNoise2( vec2( p.x * 4.0 + fk, p.y * 160.0 + t ) );
        float cover = k == 0 ? smoothstep( 2.0, 0.0, L )
                             : ( k == 1 ? smoothstep( 0.0, 1.5, S - L ) * 0.7
                                        : ( k == 2 ? smoothstep( 0.5, 2.5, L ) * smoothstep( S, 1.0, L )
                                                   : smoothstep( S - 2.0, S, L ) * 0.6 ) );
        vec3  ink = c * 0.9 + 0.1 * vec3( 0.2 * fk );
        col *= mix( vec3( 1.0 ), ink * grain, clamp( cover * ( 0.5 + 0.5 * grad ), 0.0, 1.0 ) );
    }
    finish( col * 1.35 );
}
