#version 330 core
/*****************************************************************************\
 *                              TriHalftoneTiles.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRI HALFTONE TILES: a halftone of triangles: every triangle of a triangular lattice grows with the brightness,
 *  the apexes pointing up and down in turn, the lattice rolling as a wave across the picture; each triangle in the
 *  photo's colour at its place.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> the triangles' size
 *    audioPhase      -> the wave of the lattice (integrated)
 *
 *  Knobs: gridP (the lattice's fineness), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpread;    ///< Spectral spread, 0..1 (0 a single tone .. 1 the whole range).

uniform float gridP; ///< Grid knob, 0..1.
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
    float t = 0.1 * sceneTime + 0.8 * audioPhase;
    float N = ( 14.0 + 20.0 * clamp( gridP, 0.0, 1.0 ) ) * ( 0.9 + 0.2 * clamp( audioSpread, 0.0, 1.0 ) );
    vec2  q = p * N + 0.4 * vec2( sin( 0.6 * t + p.y * 2.0 ), 0.0 );
    vec2  s = vec2( q.x + q.y * 0.57735, q.y * 1.1547 );
    vec2  f = floor( s );
    vec2  fr = s - f;
    float up = fr.x + fr.y > 1.0 ? 1.0 : 0.0;
    vec2  cs = f + ( up > 0.5 ? vec2( 0.6667 ) : vec2( 0.3333 ) );
    float y = cs.y / 1.1547;
    vec2  centre = vec2( cs.x - y * 0.57735, y );
    // (a triangle's colour is the mean of the piece it stands for: a single dot of a running picture flickered)
    vec3  c = imgLod( centre / N * 0.8 + 0.5, clamp( log2( 1024.0 * 0.8 / N ) - 0.7, 1.5, 6.0 ) );
    vec2  d = q - centre;
    float k = up > 0.5 ? -1.0 : 1.0;
    float L = clamp( luma( c ), 0.1, 1.0 );
    float tri = smoothstep( 0.03, -0.03, max( abs( d.x ) * 0.866 + d.y * 0.5 * k, -d.y * k ) - 0.33 * L * 1.6 * 0.8 );
    vec3  col = vec3( 0.05 ) + c * 1.2 * tri;
    finish( col );
}
