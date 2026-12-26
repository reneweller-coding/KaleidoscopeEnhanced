#version 330 core
/*****************************************************************************\
 *                              SpringLatticeWarp.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SPRING LATTICE WARP: a triangular net of nodes, each moving on a small ellipse with its phase set by its place,
 *  so that a wave of deformation runs through the net and the photo, stretched on the net, follows it softly: the
 *  picture rolls like a sheet on a field of springs, with a fine mesh drawn over it so that the net can be seen.
 *
 *  The size of the ellipses follows the swell, the direction of the wave the phase of the music, and the wave runs
 *  once through every bar.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the size of the ellipses
 *    audioPhase      -> the direction of the wave turns (integrated)
 *    audioBarPhase   -> the wave runs once a bar
 *
 *  Knobs: netP (the fineness of the net), hueP.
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
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.
uniform float audioPhrasePos;   ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began (starts over at every change).

uniform float netP; ///< Net knob: the fineness of the net, 0..1.
uniform float hueP; ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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


/**  The position inside the bar (four beats), 0..1, continuous (it stands where the tempo is not known).
 *
 * @return
 *   The phase; it wraps once a bar.
 **/
float rhyBar()
{
    return audioBarPhase;
}
/**  The displacement of a node of the net.
 *
 * @param node  The node's place in the plane. (in)
 * @param kv    The wave vector. (in)
 * @param A     The size of the ellipse. (in)
 *
 * @return
 *   The displacement.
 **/
vec2 springNode( vec2 node, vec2 kv, float A )
{
    float at = dot( kv, node ), bar = 6.2831853 * rhyBar(); // (one turn a bar, both ways: it ends where it began)
    return A * vec2( cos( at - bar ), 0.6 * sin( 1.3 * at + 1.0 - bar ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float s = 0.22 - 0.12 * clamp( netP, 0.0, 1.0 );
    vec2  q = vec2( p.x + p.y * 0.57735, p.y * 1.1547 ) / s;
    vec2  i = floor( q ), f = q - i;
    bool  low_t = f.x + f.y < 1.0;
    vec2  n0 = low_t ? i : i + vec2( 1.0, 1.0 );
    vec2  n1 = low_t ? i + vec2( 1.0, 0.0 ) : i + vec2( 0.0, 1.0 );
    vec2  n2 = low_t ? i + vec2( 0.0, 1.0 ) : i + vec2( 1.0, 0.0 );
    vec3  w = low_t ? vec3( 1.0 - f.x - f.y, f.x, f.y ) : vec3( f.x + f.y - 1.0, 1.0 - f.y, 1.0 - f.x );
    float ang = 0.1 * audioPhase + 0.02 * sceneTime;
    vec2  kv = 5.0 * vec2( cos( ang ), sin( ang ) );
    float A = 0.05 + 0.1 * clamp( audioSwell, 0.0, 1.0 );
    vec2  P0 = s * vec2( n0.x - 0.5 * n0.y, 0.866 * n0.y ), P1 = s * vec2( n1.x - 0.5 * n1.y, 0.866 * n1.y ),
          P2 = s * vec2( n2.x - 0.5 * n2.y, 0.866 * n2.y );
    vec2  D = w.x * springNode( P0, kv, A ) + w.y * springNode( P1, kv, A ) + w.z * springNode( P2, kv, A );
    vec3  c = imgLod( ( p - D ) * 0.8 + 0.5, 0.7 );
    float mesh = smoothstep( 0.04, 0.0, min( w.x, min( w.y, w.z ) ) );
    finish( c * ( 1.0 - 0.35 * mesh ) * 1.08 );
}
