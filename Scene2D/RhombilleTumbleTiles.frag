#version 330 core
/*****************************************************************************\
 *                              RhombilleTumbleTiles.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RHOMBILLE TUMBLE TILES: the rhombille tiling, the tumbling blocks: every hexagon of a honeycomb is cut into
 *  three rhombi, each of which shows the photo turned by a third of a turn from its neighbour, and each rhombus
 *  tilts its picture slowly back and forth in its own phase; the three faces are shaded a little (top, left, right)
 *  so that the blocks seem to tumble.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the faces' tilts (integrated)
 *    audioSpread     -> the blocks' size (the spectrum's width)
 *    audioSwell      -> the shading's depth
 *
 *  Knobs: sizeP (the blocks' size), tiltP (how far the pictures tilt), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float sizeP; ///< Size knob, 0..1.
uniform float tiltP; ///< Tilt knob, 0..1.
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
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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
    float t = sceneTime * 0.2 + 1.5 * audioPhase;
    float N = ( 3.5 + 5.0 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) ) ) * ( 0.95 + 0.1 * clamp( audioSpread, 0.0, 1.0 ) );
    vec2  q = p * N;
    vec2  r = vec2( 1.0, 1.7320508 );
    vec2  h = r * 0.5;
    vec2  a = mod( q, r ) - h;
    vec2  b = mod( q - h, r ) - h;
    vec2  gv = dot( a, a ) < dot( b, b ) ? a : b;
    vec2  centre = q - gv;
    float ang = atan( gv.y, gv.x ) + 3.14159265;
    float face = floor( ang / 2.0943951 + 0.5 * 0.0 );
    face = clamp( face, 0.0, 2.0 );
    float fi = face + 3.0 * hash21( floor( centre * 2.0 + 0.5 ) );
    float tilt = ( 0.15 + 0.5 * clamp( tiltP, 0.0, 1.0 ) ) * sin( t + 2.0 * fi );
    vec2  d = rot2( 2.0943951 * face + tilt ) * gv * 0.6;
    vec2  uv = ( centre / N ) * 0.5 * 0.8 + 0.5 + d / N * 3.0;
    float sh = 0.25 + 0.2 * clamp( audioSwell, 0.0, 1.0 );
    float shade = face < 0.5 ? 1.0 : ( face < 1.5 ? 1.0 - sh : 1.0 - 1.7 * sh );
    vec3  col = imgLod( uv, 0.5 ) * shade;
    float edge = smoothstep(
        0.0, 0.06,
        0.5 - max( abs( gv.x * 0.866 + gv.y * 0.5 ), max( abs( gv.y ), abs( gv.x * 0.866 - gv.y * 0.5 ) ) ) );
    finish( col * ( 0.85 + 0.2 * edge ) * 1.1 );
}
