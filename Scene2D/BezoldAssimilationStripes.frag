#version 330 core
/*****************************************************************************\
 *                              BezoldAssimilationStripes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BEZOLD ASSIMILATION STRIPES: the Bezold effect: fine lines of one colour make the surface look as if it were in
 *  that colour; the photo is covered with fine lines that reverse the impression.
 *
 *  Stripes of the photo's own saturated colour or of white lie over the picture; their width follows the music's
 *  spread, and the colour of the stripes alternates between bands of the picture.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread  -> the width of the lines (smoothed)
 *    audioAdvance -> the lines run and turn (integrated)
 *
 *  Knobs: sizeP (the number of lines), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.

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
    vec2  p = screenP();
    vec3  c = imgLod( p * 0.85 + 0.5, 0.8 );
    float ang = 0.4 + 0.01 * audioAdvance + 0.015 * sceneTime;
    float N = 40.0 + 70.0 * clamp( sizeP, 0.0, 1.0 );
    float s = dot( p, vec2( cos( ang ), sin( ang ) ) ) * N;
    float wd = 0.15 + 0.25 * clamp( audioSpread, 0.0, 1.0 );
    float st = 1.0 - smoothstep( wd, wd + 0.1, abs( fract( s ) - 0.5 ) * 2.0 );
    float band = floor( dot( p, vec2( -sin( ang ), cos( ang ) ) ) * 4.0 + 0.5 * sin( 0.05 * sceneTime ) );
    float kind = mod( band, 3.0 );
    vec3  sat = c / max( max( c.r, max( c.g, c.b ) ), 0.05 );
    vec3  hi = mix( vec3( luma( sat ) ), sat, 1.8 );
    vec3  stripe = kind < 0.5 ? vec3( 1.0 ) : ( kind < 1.5 ? clamp( hi, 0.0, 1.0 ) : vec3( 0.05, 0.06, 0.1 ) );
    vec3  col = mix( c, stripe * ( 0.6 + 0.5 * luma( c ) ), st * 0.8 );
    finish( col * 1.1 );
}
