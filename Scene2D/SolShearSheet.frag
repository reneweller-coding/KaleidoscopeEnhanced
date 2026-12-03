#version 330 core
/*****************************************************************************\
 *                              SolShearSheet.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SOL SHEAR SHEET: the Sol geometry as a shear: the photo is stretched exponentially in one direction and squeezed
 *  in the other, the amount set by the third coordinate, a height that runs across the picture in waves -- the
 *  sheet tilts like a sheet of corrugated iron, its ridges long and thin, its troughs wide and short; the photo's
 *  colour is shaded by the height.
 *
 *  The stretch grows with the swell and the axes turn with the phase of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the rate of the stretch
 *    audioPhase      -> the axes turn (integrated)
 *
 *  Knobs: waveP (the number of corrugations), hueP.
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

uniform float waveP; ///< Wave knob.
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
    float ang = 0.3 * audioPhase + 0.02 * sceneTime;
    vec2  q = rot2( ang ) * p;
    float k = 2.5 + 4.0 * clamp( waveP, 0.0, 1.0 );
    float h = 0.55 * sin( k * q.x + 0.3 * audioAdvance ) + 0.3 * sin( 0.7 * k * q.y - 0.2 * audioAdvance + 1.0 );
    float s = 0.7 + 0.8 * clamp( audioSwell, 0.0, 1.0 );
    vec2  w = vec2( q.x * exp( s * h ), q.y * exp( -s * h ) );
    vec3  c = imgLod( rot2( -ang ) * w * 0.8 + 0.5, 0.7 + max( 0.0, s * abs( h ) ) );
    finish( c * ( 0.75 + 0.4 * h ) * 1.08 );
}
