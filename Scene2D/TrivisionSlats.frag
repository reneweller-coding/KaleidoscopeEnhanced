#version 330 core
/*****************************************************************************\
 *                              TrivisionSlats.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRIVISION SLATS: the photo on a row of three-sided prism strips like an old advertising hoarding: the strips
 *  turn in a wave one after another, each showing three different windows of the picture on its three faces; as a
 *  strip turns its present face squeezes to one side while the next widens from the other.
 *
 *  The wave runs across the strips.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the wave of turns (integrated)
 *    audioSpread     -> how many strips (their width), blended by the strips' fading
 *    audioSwell      -> the shading on the turning faces
 *
 *  Knobs: stripsP (the base number of strips), shiftP (how different the three windows are), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float stripsP; ///< Strips knob: the base number of strips, 0..1.
uniform float shiftP;  ///< Shift knob: how different the three windows are, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float t = sceneTime * 0.12 + 0.5 * audioPhase;
    float N = 14.0 + 22.0 * clamp( stripsP, 0.0, 1.0 );
    float X = p.x / 1.7778 + 0.5;
    float gx = X * N;
    float i = floor( gx );
    float u = fract( gx );
    float ph = t - 0.045 * i;
    float s = fract( ph );
    float f = floor( ph );
    float xb = 1.0 - smoothstep( 0.0, 1.0, s );
    float shift = 0.12 + 0.3 * clamp( shiftP, 0.0, 1.0 );
    bool  cur = u < xb;
    float fcur = cur ? f : f + 1.0;
    float fc = mod( fcur, 3.0 );
    float uf = cur ? u / max( xb, 1e-3 ) : ( u - xb ) / max( 1.0 - xb, 1e-3 );
    float wid = cur ? xb : 1.0 - xb;
    vec2  win = vec2( fc * shift, 0.35 * fc * shift ) - vec2( shift, 0.35 * shift );
    vec2  uv = vec2( ( i + uf ) / N, p.y * 0.8 + 0.5 );
    uv.x = 0.1 + 0.8 * uv.x;
    vec3 col = imgLod( uv + win, 0.4 );
    col *= 0.55 + 0.45 * wid + 0.12 * clamp( audioSwell, 0.0, 1.0 );
    col *= 1.0 - 0.25 * smoothstep( 0.9, 1.0, u ) * 0.0 - 0.18 * smoothstep( 0.97, 1.0, u );
    finish( col * 1.1 );
}
