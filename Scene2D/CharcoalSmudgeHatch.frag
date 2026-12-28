#version 330 core
/*****************************************************************************\
 *                              CharcoalSmudgeHatch.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHARCOAL SMUDGE HATCH: a charcoal drawing: the photo as hatching in charcoal, with smudged areas and lifted
 *  lights; the hatching wanders in strips and is smudged with a finger.
 *
 *  Two sets of strokes (the second only in the dark places), a soft smear of the same darkness taken from a blurred
 *  copy, the paper's tooth that catches the charcoal, and an eraser that lifts the lights.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the direction of the hatching turns (integrated)
 *    audioSwell   -> the smudging (the share of the soft smear)
 *
 *  Knobs: sizeP (the stroke spacing), hueP.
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
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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
    vec2  fc = gl_FragCoord.xy;
    float px = resolution.y / 270.0;
    vec2  uv = p * 0.85 + 0.5;
    vec3  c = imgLod( uv, 0.8 );
    float l = luma( c );
    float dark = clamp( 1.0 - l * 1.1, 0.0, 1.0 );
    float ang = 0.7 + 0.01 * audioAdvance + 0.015 * sceneTime;
    float sp = 55.0 + 60.0 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) );
    float s1 = dot( p, vec2( cos( ang ), sin( ang ) ) ) * sp + 1.2 * fbm( p * 5.0 );
    float s2 = dot( p, vec2( cos( ang + 0.95 ), sin( ang + 0.95 ) ) ) * sp * 0.9 + 1.2 * fbm( p * 5.0 + 4.0 );
    float w1 = pow( dark, 1.2 ) * 0.9;
    float st1 = 1.0 - smoothstep( w1 * 0.5, w1 * 0.5 + 0.12, abs( fract( s1 ) - 0.5 ) );
    float w2 = pow( max( dark - 0.35, 0.0 ) * 1.5, 1.3 ) * 0.9;
    float st2 = ( 1.0 - smoothstep( w2 * 0.5, w2 * 0.5 + 0.12, abs( fract( s2 ) - 0.5 ) ) ) * step( 0.001, w2 );
    float tooth = valueNoise2( fc / px * 0.7 ) * 0.6 + valueNoise2( fc / px * 1.9 + 5.0 ) * 0.4;
    float catchc = smoothstep( 0.25, 0.75, tooth + 0.2 * dark );
    float hatch = max( st1, st2 ) * catchc;
    float smear = dark * 0.55 * smoothstep( 0.1, 0.7, imgLod( uv, 3.5 ).r * 0.0 + 1.0 - luma( imgLod( uv, 3.5 ) ) );
    float sm = 0.2 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float ink = clamp( hatch * ( 0.6 + 0.5 * dark ) + smear * sm * ( 0.5 + 0.5 * tooth ), 0.0, 1.0 );
    float lift = smoothstep( 0.78, 0.95, l );
    ink *= 1.0 - lift * 0.8;
    vec3 paper = vec3( 0.93, 0.9, 0.84 ) * ( 0.93 + 0.1 * tooth );
    paper = groundOf( p, paper, 0.9 );
    vec3 charcoal = vec3( 0.06, 0.06, 0.07 ) + 0.12 * c;
    finish( mix( paper, charcoal, ink ) );
}
