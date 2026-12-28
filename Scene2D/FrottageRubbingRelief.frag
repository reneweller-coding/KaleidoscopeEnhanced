#version 330 core
/*****************************************************************************\
 *                              FrottageRubbingRelief.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FROTTAGE RUBBING RELIEF: frottage: a sheet over a structure, rubbed with a pencil; the photo is the relief under
 *  the sheet, and the stroke wanders across the surface.
 *
 *  Parallel pencil strokes run over the relief and mark it where it is high; the stroke direction and width change
 *  slowly, and a wide soft band shows where the pencil is just passing.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the direction of the strokes turns and the pencil wanders (integrated)
 *    audioSpread  -> the width of the pencil (smoothed)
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
uniform float audioSpread;    ///< Spectral spread, 0..1 (0 a single tone .. 1 the whole range).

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
    float ang = 0.5 + 0.015 * audioAdvance + 0.02 * sceneTime;
    vec2  ax = vec2( cos( ang ), sin( ang ) );
    float sp = 60.0 + 80.0 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) );
    float s = dot( p, vec2( -ax.y, ax.x ) ) * sp + 0.8 * fbm( p * 6.0 );
    float pen = 0.35 + 0.4 * clamp( audioSpread, 0.0, 1.0 );
    float stroke = 1.0 - smoothstep( pen * 0.5, pen * 0.5 + 0.2, abs( fract( s ) - 0.5 ) );
    vec2  uv = p * 0.85 + 0.5;
    vec3  c = imgLod( uv, 0.8 );
    float relief = luma( c ) * 0.7
                   + 0.3
                         * ( luma( imgLod( uv + vec2( 0.004, 0.004 ), 1.0 ) )
                             - luma( imgLod( uv - vec2( 0.004, 0.004 ), 1.0 ) ) )
                         * 6.0;
    float tooth = valueNoise2( fc / px * 0.9 ) * 0.6 + valueNoise2( fc / px * 2.3 + 3.0 ) * 0.4;
    float mark = smoothstep( 0.35, 0.8, relief * 1.2 + ( tooth - 0.5 ) * 0.7 );
    float band = exp( -pow( dot( p, ax ) - 0.45 * sin( 0.04 * audioAdvance + 0.05 * sceneTime ), 2.0 ) / 0.18 );
    float ink = stroke * mark * ( 0.5 + 0.5 * band );
    vec3  paper = vec3( 0.96, 0.94, 0.9 ) * ( 0.94 + 0.08 * tooth );
    paper = groundOf( p, paper, 0.9 );
    vec3 pencil = mix( vec3( 0.15, 0.15, 0.2 ), c * 0.5, 0.45 );
    finish( mix( paper, pencil, ink * 0.95 ) );
}
