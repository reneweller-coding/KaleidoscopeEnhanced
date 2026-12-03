#version 330 core
/*****************************************************************************\
 *                              RileyFallVerticals.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RILEY FALL VERTICALS: vertical lines in sine waves whose amplitude grows from the top of the picture to the
 *  bottom as in Bridget Riley's "Fall": at the top the lines stand almost straight and quiet, lower down they swell
 *  into a swirl.
 *
 *  The lines carry the photo: its colour and its brightness give the colour and the thickness of every line, on a
 *  dark ground.  The place of the swell moves with the drive of the music and the wave's frequency follows the
 *  spectral spread.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the swirl's place moves (integrated)
 *    audioSpread     -> the frequency of the wave
 *
 *  Knobs: lineP (the number of lines), hueP.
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

uniform float lineP; ///< Line knob: the number of lines, 0..1.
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
    float asp = resolution.x / resolution.y;
    float N = 40.0 + 60.0 * clamp( lineP, 0.0, 1.0 );
    float yy = 0.5 - p.y + 0.12 * sin( 0.04 * audioAdvance + 0.02 * sceneTime );
    float amp = 0.02 + 0.2 * pow( clamp( yy, 0.0, 1.5 ), 1.6 );
    float fq = 5.0 + 6.0 * clamp( audioSpread, 0.0, 1.0 );
    float x = p.x
              + amp * sin( fq * p.y + 0.5 * audioAdvance + 0.1 * sceneTime ) * ( 0.5 + 0.5 * sin( 2.0 * yy + 1.0 ) );
    float xs = x * N;
    float f = abs( fract( xs ) - 0.5 );
    vec3  c = imgLod( vec2( x * 0.8 + 0.5, p.y * 0.8 + 0.5 ), 1.0 );
    float th = 0.1 + 0.32 * luma( c );
    float line = smoothstep( th + 0.05, th - 0.05, f );
    finish( vec3( 0.03 ) + c * 1.3 * line );
}
