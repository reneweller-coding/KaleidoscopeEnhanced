#version 330 core
/*****************************************************************************\
 *                              OrganPipeFormantStack.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ORGAN PIPE FORMANT STACK: organ pipes: stopped and open, with standing waves in the tube and eddies at the lip;
 *  the picture is a field of pipes whose interior is filled with the photo as a cut through the antinodes of the
 *  wave, lined up in a pipe front.
 *
 *  The pipes grow in length with the scale (the key), and the overtone mixture, drifting with the harmony, decides
 *  how many bulges the wave in the pipe has.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the scale slides: the lengths of the pipes follow the key (integrated)
 *    audioHarmAdvance -> the overtone mixture: the number of bulges (slow)
 *
 *  Knobs: sizeP (the number of pipes), hueP.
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
    float N = 12.0 + 12.0 * clamp( sizeP, 0.0, 1.0 );
    float xn = p.x / asp * 0.96 + 0.5;
    float i = floor( xn * N );
    float fx = fract( xn * N );
    float tilt = 0.5 + 0.5 * sin( 0.05 * audioHarmAdvance + 0.02 * sceneTime );
    float L = 0.3 + 0.62 * pow( 1.0 - i / N, 0.6 + 0.7 * tilt );
    float y0 = -0.5;
    float y = p.y - y0;
    float u = clamp( y / L, 0.0, 1.0 );
    // the number of bulges drifts with the harmony: on the rolloff (~0.2 s) every change of timbre moved the bands
    // at the pipes' top by up to half a period within a few frames (the jump screening of 02.12.2026)
    float k = 1.0 + 3.0 * ( 0.5 + 0.5 * sin( 0.11 * audioHarmAdvance + 0.013 * sceneTime + 1.3 ) );
    float bulge = 0.5 + 0.5 * cos( 3.1415927 * k * u * 2.0 + 0.4 * sceneTime );
    float inside = step( 0.0, y ) * step( y, L ) * smoothstep( 0.0, 0.07, fx ) * ( 1.0 - smoothstep( 0.93, 1.0, fx ) );
    float mouth = smoothstep( 0.0, 0.03, y ) * ( 1.0 - smoothstep( 0.1, 0.13, y ) );
    vec3  c = imgLod( vec2( p.x * 0.85 / asp + 0.5, p.y * 0.85 + 0.5 ), 0.8 );
    vec3  pipe = c * ( 0.35 + 0.8 * bulge ) * ( 0.8 + 0.3 * sin( 3.1415927 * fx ) );
    pipe += vec3( 0.4, 0.35, 0.25 ) * mouth * 0.4;
    vec3 wood = imgLod( p * 0.85 + 0.5, 2.5 ) * 0.14 + vec3( 0.03, 0.02, 0.015 );
    finish( mix( wood, pipe * 1.2, inside ) );
}
