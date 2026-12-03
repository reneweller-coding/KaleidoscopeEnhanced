#version 330 core
/*****************************************************************************\
 *                              ReedAndCaneLattice.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  REED AND CANE LATTICE: the photo seen through woven cane, the Viennese weave: every octagon of the weave is a
 *  hole onto the photo with the light behind it, the small squares between them smaller holes, and the strands
 *  themselves cane-coloured, shaded round and tinted by the photo.
 *
 *  The holes widen as the music swells and the weave slides slowly.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the holes' size
 *    audioPhase      -> the weave slides (integrated)
 *
 *  Knobs: cellsP (the weave's fineness), strandP (the strands' width), hueP.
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

uniform float cellsP;  ///< Cells knob: the weave's fineness, 0..1.
uniform float strandP; ///< Strand knob: the strands' width, 0..1.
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
    vec2  uv = p * 0.8 + 0.5;
    float t = sceneTime * 0.05 + 0.4 * audioPhase;
    float N = 8.0 + 12.0 * clamp( cellsP, 0.0, 1.0 );
    vec2  q = p * N + vec2( 0.4 * sin( t ), 0.3 * cos( 1.3 * t ) );
    vec2  f = fract( q ) - 0.5;
    vec2  g = fract( q + 0.5 ) - 0.5;
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float r1 = 0.36 + 0.08 * sw - 0.1 * clamp( strandP, 0.0, 1.0 );
    float oct = max( max( abs( f.x ), abs( f.y ) ), ( abs( f.x ) + abs( f.y ) ) * 0.7071 );
    float sq = max( abs( g.x ), abs( g.y ) );
    float h1 = smoothstep( r1, r1 - 0.04, oct );
    float h2 = smoothstep( 0.1 + 0.05 * sw, 0.06 + 0.05 * sw, sq );
    float hole = max( h1, h2 );
    float diag = 0.5 + 0.5 * sin( 6.2831853 * ( q.x + q.y ) * 2.0 );
    vec3  cane = vec3( 0.62, 0.46, 0.27 ) * ( 0.55 + 0.4 * diag ) * ( 0.5 + 0.7 * imgLod( uv, 4.0 ) );
    vec3  behind = imgLod( uv, 0.5 ) * 1.2;
    finish( mix( cane, behind, hole ) );
}
