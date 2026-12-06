#version 330 core
/*****************************************************************************\
 *                              ThermalPaperFadePrint.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  THERMAL PAPER FADE PRINT: thermal paper: the photo burns in as darkness and fades again, fastest at the lightest
 *  and at the darkest places; the paper has roller streaks across and a yellowing that wanders.
 *
 *  The fading comes and goes with the phrase, so the print is strong, pale and strong again.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos -> the fading time (periodic over the phrase)
 *    audioSwell     -> the strength of the roller streaks
 *
 *  Knobs: sizeP (the width of the streaks), hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.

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
    vec2  fc = gl_FragCoord.xy;
    vec2  uv = p * 0.8 + 0.5 + 0.03 * vec2( sin( 0.05 * sceneTime ), cos( 0.04 * sceneTime ) );
    vec3  c = imgLod( uv, 0.5 );
    float l = luma( c );
    float d = 1.0 - l;
    float ext = smoothstep( 0.25, 0.0, d ) + smoothstep( 0.75, 1.0, d );
    float fade = 0.5 - 0.5 * cos( 6.2831853 * audioPhrasePos );
    float dens = clamp( d * ( 1.0 - fade * ( 0.35 + 0.6 * ext ) ), 0.0, 1.0 );
    float w = ( 1.0 + 3.0 * clamp( sizeP, 0.0, 1.0 ) ) * resolution.y / 270.0;
    float roll = valueNoise2( vec2( fc.y / ( 6.0 * w ), 3.0 + 0.05 * sceneTime ) ) - 0.5;
    float roll2 = valueNoise2( vec2( fc.y / ( 1.7 * w ), 9.0 - 0.07 * sceneTime ) ) - 0.5;
    float amp = 0.1 + 0.12 * clamp( audioSwell, 0.0, 1.0 );
    dens *= 1.0 + amp * ( roll + 0.5 * roll2 );
    float yel = 0.5 + 0.5 * sin( 1.4 * p.x - 0.7 * p.y + 0.05 * sceneTime );
    vec3  paper = mix( vec3( 0.94, 0.93, 0.86 ), vec3( 0.93, 0.86, 0.66 ), 0.25 + 0.5 * yel );
    vec3  ink = mix( vec3( 0.08, 0.07, 0.1 ), c * 0.35, 0.35 );
    vec3  col = mix( paper, ink, smoothstep( 0.0, 1.0, dens ) * 0.96 );
    finish( col * 1.05 );
}
