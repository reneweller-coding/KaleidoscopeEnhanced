#version 330 core
/*****************************************************************************\
 *                              CafeWallPhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CAFE WALL PHOTO: the cafe wall illusion: rows of photo tiles, light and dark by turns like a checkerboard, with
 *  narrow grey joints between the rows, each row pushed sideways by a fraction of a tile, so that the straight
 *  joints seem to lean, now one way, now the other.
 *
 *  The tiles are the photo itself, lightened and darkened.  The push of the rows breathes with the phase of the
 *  music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the push of the rows breathes (integrated)
 *    audioSwell      -> the contrast of the tiles
 *
 *  Knobs: rowsP (how many rows), hueP.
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

uniform float rowsP; ///< Rows knob: how many rows, 0..1.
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
    float N = 7.0 + 8.0 * clamp( rowsP, 0.0, 1.0 );
    float ry = ( 0.5 - p.y ) * N;
    float row = floor( ry );
    float fy = fract( ry );
    float tw = 1.7 / N;
    float push = 0.25 + 0.16 * sin( 0.35 * audioPhase + 0.02 * sceneTime );
    float xx = p.x / tw + mod( row, 2.0 ) * push * 2.0;
    float tile = mod( floor( xx ) + row, 2.0 );
    vec3  c = imgLod( p * 0.8 + 0.5, 0.8 );
    float sw = clamp( audioSwell, 0.0, 1.0 );
    vec3  col = c * mix( 0.18 - 0.08 * sw, 1.2, tile );
    float mortar = 1.0 - smoothstep( 0.0, 0.05, fy ) * smoothstep( 1.0, 0.95, fy );
    col = mix( col, vec3( 0.48 ) * ( 0.6 + 0.8 * imgLod( p * 0.8 + 0.5, 5.0 ) ), mortar * 0.9 );
    finish( col );
}
