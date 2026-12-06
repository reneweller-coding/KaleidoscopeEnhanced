#version 330 core
/*****************************************************************************\
 *                              IkatFeather.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  IKAT FEATHER: ikat, the cloth whose yarn is dyed before weaving: every row of yarn of the photo sits slightly
 *  shifted, so all edges look softly feathered and the picture shimmers as if under water.
 *
 *  The shift of the rows is a smooth random function of the row, fine and coarse parts mixed by the roughness of
 *  the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> how far the rows are shifted
 *    audioRoughness  -> how much of the shift is fine, row-by-row (the rest is coarse and flowing)
 *    audioAdvance    -> the shifts drift (integrated)
 *
 *  Knobs: rowsP (how many rows), reachP (the base shift), hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.

uniform float rowsP;  ///< Rows knob: how many rows, 0..1.
uniform float reachP; ///< Reach knob: the base shift, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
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
    vec2  uv = p * 0.8 + 0.5;
    float t = sceneTime * 0.15 + 1.2 * audioAdvance;
    float rows = 50.0 + 90.0 * clamp( rowsP, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float coarse = valueNoise2( vec2( p.y * 6.0, 0.7 * t ) ) - 0.5;
    float fine = valueNoise2( vec2( floor( p.y * rows ) * 0.37, 0.8 * t + 3.0 ) ) - 0.5;
    float mid = valueNoise2( vec2( p.y * 24.0, 0.5 * t + 9.0 ) ) - 0.5;
    float A = ( 0.03 + 0.08 * clamp( reachP, 0.0, 1.0 ) ) * ( 0.5 + 1.0 * clamp( audioSwell, 0.0, 1.0 ) );
    float shift = A * ( coarse * ( 1.2 - rough ) + mid * 1.0 + fine * ( 0.4 + 1.2 * rough ) );
    vec3  col = imgLod( uv + vec2( shift, 0.0 ), 0.5 );
    vec3  col2 = imgLod( uv + vec2( shift * 0.6 + 0.004, 0.0 ), 0.8 );
    finish( mix( col, col2, 0.35 ) * 1.05 );
}
