#version 330 core
/*****************************************************************************\
 *                              MantisShrimpPolarisationBands.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MANTIS SHRIMP POLARISATION BANDS: mantis shrimp eyes: several bands that see colour and polarisation separately;
 *  in the picture the bands lie as stripes on top of each other, and each shows the photo in another channel mix.
 *
 *  Twelve bands slide slowly past each other; each has its own rotation of the colour channels, its own contrast
 *  like a polariser at another angle, and thin dark joints.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the bands slide (integrated)
 *    audioSwell   -> the differences between the bands' channel mixes
 *
 *  Knobs: sizeP (the number of bands), hueP.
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
    vec2  q = gl_FragCoord.xy / resolution;
    vec2  p = screenP();
    float N = 6.0 + 8.0 * clamp( sizeP, 0.0, 1.0 );
    float t = 0.01 * audioAdvance + 0.015 * sceneTime;
    float y = q.y * N + t * 0.0;
    float k = floor( y );
    float fy = fract( y );
    float h = hash21( vec2( k, 4.0 ) );
    float sl = ( h - 0.5 ) * 2.0 * 0.3 * ( 0.2 * audioAdvance + 0.6 * sceneTime ) * 0.1;
    vec3  c = imgLod( ( p + vec2( sl, 0.0 ) ) * 0.85 + 0.5, 0.6 );
    float d = ( 0.3 + 0.7 * clamp( audioSwell, 0.0, 1.0 ) );
    float a = 6.2831853 * h * d;
    mat3  M = mat3( 1.0 - d * 0.5, 0.0, 0.0, 0.0, 1.0 - d * 0.5, 0.0, 0.0, 0.0, 1.0 - d * 0.5 )
              + d * 0.5 * mat3( 0.0, cos( a ), sin( a ), sin( a ), 0.0, cos( a ), cos( a ), sin( a ), 0.0 );
    vec3  cc = M * c;
    float ang = 3.1415927 * h + 0.2 * sin( 0.2 * sceneTime + k );
    float pol = 0.5 + 0.5 * cos( 2.0 * ( ang - 1.0 ) + 3.0 * luma( c ) );
    cc *= 0.6 + 0.7 * mix( 1.0, pol, d );
    float edge = smoothstep( 0.0, 0.05, fy ) * ( 1.0 - smoothstep( 0.95, 1.0, fy ) );
    finish( cc * ( 0.3 + 0.7 * edge ) * 1.25 );
}
