#version 330 core
/*****************************************************************************\
 *                              DriftRampBands.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DRIFT RAMP BANDS: rows of tone ramps -- the photo's colour fading from bright to dark and then flipping back at
 *  once -- which make the picture drift in the corner of the eye, as in the "peripheral drift" illusions; the rows
 *  run alternately one way and the other.
 *
 *  The ramps are the photo's own colours.  Their length follows the spectral spread and their direction turns
 *  slowly with the phase of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> the length of the ramps
 *    audioPhase      -> the direction of the ramps turns (integrated)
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
uniform float audioSpread;    ///< Spectral spread, 0..1.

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
    float N = 6.0 + 8.0 * clamp( rowsP, 0.0, 1.0 );
    float row = floor( ( 0.5 - p.y ) * N );
    float dirr = mod( row, 2.0 ) < 0.5 ? 1.0 : -1.0;
    float ang = 0.15 * audioPhase * 0.2 + 0.1 * sin( 0.03 * sceneTime );
    vec2  u = rot2( ang ) * p;
    float L = 0.06 + 0.1 * clamp( audioSpread, 0.0, 1.0 );
    float saw = fract( dirr * u.x / L );
    vec3  c = imgLod( p * 0.8 + 0.5, 1.2 );
    float fy = fract( ( 0.5 - p.y ) * N );
    float gapl = smoothstep( 0.0, 0.05, fy ) * smoothstep( 1.0, 0.95, fy );
    finish( c * mix( 0.14, 1.25, saw ) * ( 0.6 + 0.4 * gapl ) );
}
