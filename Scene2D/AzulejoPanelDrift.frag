#version 330 core
/*****************************************************************************\
 *                              AzulejoPanelDrift.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  AZULEJO PANEL DRIFT: azulejo panels: the photo is split into tiles, each with its own pattern repeat at the
 *  edges; the tiles slide against each other like gears, and cobalt lines appear at the joints.
 *
 *  Every tile shows the photo mirrored four-fold inside itself, rows and columns move in opposite directions, and
 *  the joints are drawn in deep blue with a thin white glaze line.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the sliding of rows and columns (integrated)
 *    audioSwell   -> the width of the blue joints
 *
 *  Knobs: sizeP (the size of the tiles), hueP.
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
    float S = 0.12 + 0.12 * clamp( sizeP, 0.0, 1.0 );
    float sl = 0.02 * audioAdvance + 0.03 * sceneTime;
    vec2  q = p / S;
    float row = floor( q.y );
    float colx = floor( q.x );
    float dirx = mod( row, 2.0 ) < 0.5 ? 1.0 : -1.0;
    q.x += dirx * sl * 3.0;
    float diry = mod( floor( q.x ), 2.0 ) < 0.5 ? 1.0 : -1.0;
    q.y += diry * sl * 1.5;
    vec2  ci = floor( q );
    vec2  f = fract( q );
    vec2  m = abs( f - 0.5 ) * 2.0;
    vec2  uv = ( ci + 0.5 ) * S * 0.0 + ( 1.0 - m - 0.5 ) * 0.55 + 0.5
               + 0.08 * vec2( sin( 1.7 * ci.x + ci.y ), cos( 1.3 * ci.y - ci.x ) );
    vec3  c = imgLod( uv, 0.6 );
    float jw = 0.025 + 0.05 * clamp( audioSwell, 0.0, 1.0 );
    float ed = min( min( f.x, 1.0 - f.x ), min( f.y, 1.0 - f.y ) );
    float joint = 1.0 - smoothstep( jw * 0.5, jw, ed );
    float glaze = smoothstep( jw, jw + 0.012, ed ) * ( 1.0 - smoothstep( jw + 0.012, jw + 0.03, ed ) );
    vec3  blue = vec3( 0.08, 0.2, 0.62 );
    vec3  col = mix( c * 1.1, blue, joint );
    col = mix( col, vec3( 0.95 ), glaze * 0.45 );
    finish( col );
}
