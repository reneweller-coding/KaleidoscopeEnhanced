#version 330 core
/*****************************************************************************\
 *                              ProgressiveLensZones.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PROGRESSIVE LENS ZONES: a varifocal spectacle lens over the photo: far at the top, near at the bottom, between
 *  them a corridor of clear sight at whose sides the picture swims and bends in soft zones; the glass glides and
 *  tilts over the picture.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the corridor's width
 *    audioPhase      -> the glass glides and tilts (integrated)
 *
 *  Knobs: powerP (the addition: how much the near zone magnifies), hueP.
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

uniform float powerP; ///< Power knob: the addition: how much the near zone magnifies, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float t = sceneTime * 0.1 + 0.8 * audioPhase;
    vec2  c = 0.25 * vec2( sin( 0.7 * t ), cos( 0.5 * t ) );
    vec2  d = p - c;
    float cw = 0.14 + 0.2 * clamp( audioSwell, 0.0, 1.0 );
    float yy = d.y;
    float zoom = mix( 0.9, 0.9 - 0.55 * clamp( powerP + 0.3, 0.0, 1.0 ), smoothstep( 0.3, -0.3, yy ) );
    float corridor = cw + 0.25 * ( 0.5 - 0.5 * clamp( yy * 2.0, -1.0, 1.0 ) );
    float side = smoothstep( corridor * 0.7, corridor * 1.7, abs( d.x ) );
    float lens = smoothstep( 0.55, 0.3, length( vec2( d.x * 0.8, d.y ) ) );
    vec2  off = vec2( 0.35 * side * d.x * abs( d.x ) * 2.0 + 0.06 * side * d.y, 0.06 * side * d.x );
    vec2  pp = mix( p, c + d * zoom + off, lens );
    vec3  col = imgLod( pp * 0.8 + 0.5, 0.4 );
    float edge = lens * ( 1.0 - lens ) * 4.0;
    col *= 1.0 - 0.15 * edge;
    col += 0.08 * edge * vec3( 1.0 );
    finish( col * 1.05 );
}
