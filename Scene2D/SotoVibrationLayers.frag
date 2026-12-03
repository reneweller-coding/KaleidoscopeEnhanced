#version 330 core
/*****************************************************************************\
 *                              SotoVibrationLayers.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SOTO VIBRATION LAYERS: several thin line gratings at different depths in front of the photo: as the parallax
 *  glides, the gratings slide over one another and the whole picture begins to vibrate with moire, as in Jesus
 *  Rafael Soto's layered pieces.
 *
 *  The lines are fine, dark and slightly tinted by the photo; each grating is slanted a few degrees against the
 *  others.  The parallax runs with the drive of the music, the number of layers follows the spectral spread (each
 *  layer fading in).
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the parallax glides (integrated)
 *    audioSpread     -> the number of layers (each fading in)
 *
 *  Knobs: lineP (how fine the lines are), hueP.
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

uniform float lineP; ///< Line knob: how fine the lines are, 0..1.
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
    vec3  c = imgLod( p * 0.8 + 0.5, 0.8 );
    vec3  col = c * 1.15;
    float nl = 2.0 + 3.0 * clamp( audioSpread, 0.0, 1.0 );
    float per = 0.011 + 0.014 * ( 1.0 - clamp( lineP, 0.0, 1.0 ) );
    for ( int i = 0; i < 5; ++i )
    {
        float fi = float( i );
        float depth = 0.25 + 0.2 * fi;
        float shift = depth * 0.22 * sin( 0.05 * audioAdvance + 0.02 * sceneTime );
        float ang = 0.05 * ( fi - 2.0 );
        float x = dot( p, vec2( cos( ang ), sin( ang ) ) ) + shift;
        float line = smoothstep( 0.28, 0.5, abs( fract( x / ( per * ( 1.0 + 0.12 * fi ) ) ) - 0.5 ) );
        float w = clamp( nl - fi, 0.0, 1.0 );
        col *= 1.0 - 0.6 * w * line;
    }
    finish( col );
}
