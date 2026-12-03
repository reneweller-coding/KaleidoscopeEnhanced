#version 330 core
/*****************************************************************************\
 *                              CircleSquaringCollage.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CIRCLE SQUARING COLLAGE: circles whose areas equal the squares beside them: a checkerboard of cells in which the
 *  shape of the photo window glides from round to square in one cell while it glides from square to round in the
 *  next, the area staying the same; outside the shape the photo lies dimmed.
 *
 *  The glide follows the swell, the windows drift slowly.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the glide from round to square (and back in the neighbour)
 *    audioAdvance    -> the windows' drift (integrated)
 *
 *  Knobs: cellsP (how many cells), hueP.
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

uniform float cellsP; ///< Cells knob: how many cells, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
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
    vec2  uv0 = p * 0.8 + 0.5;
    float t = sceneTime * 0.1 + 0.8 * audioAdvance;
    float N = 3.0 + 4.0 * clamp( cellsP, 0.0, 1.0 );
    vec2  q = p * N;
    vec2  cell = floor( q );
    vec2  f = fract( q ) - 0.5;
    float par = mod( cell.x + cell.y, 2.0 );
    float s = 0.5 + 0.5 * sin( 0.3 * t + 3.0 * clamp( audioSwell, 0.0, 1.0 ) );
    float g = par < 0.5 ? s : 1.0 - s;
    float nexp = 2.0 / max( 1.0 - g * 0.97, 0.03 );
    float r = mix( 0.399, 0.354, g );
    float sh = pow( pow( abs( f.x ), nexp ) + pow( abs( f.y ), nexp ), 1.0 / nexp );
    float m = smoothstep( r, r * 0.9, sh );
    vec2  win = ( hash22( cell ) - 0.5 ) * 0.15;
    vec2  uv = f * 0.5 + 0.5 + win + 0.05 * vec2( sin( t + cell.x ), cos( t + cell.y ) );
    vec3  inner = imgLod( uv, 0.5 ) * 1.1;
    vec3  outer = imgLod( uv0, 0.8 ) * 0.4;
    finish( mix( outer, inner, m ) );
}
