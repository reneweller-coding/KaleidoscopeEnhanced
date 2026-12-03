#version 330 core
/*****************************************************************************\
 *                              TsunamiShoalingPhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TSUNAMI SHOALING PHOTO: a wave running toward a beach: as the water shallows the wave grows shorter and slower,
 *  higher and steeper; the photo piles up and overturns: the swell rises from the open water at the top of the
 *  picture and breaks on the shore at its foot, the crests tipping forward (the photo folded over itself).
 *
 *  A train of long waves comes in, the height of the waves follows the swell of the music, and the sea draws back
 *  and returns with the drive.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the height of the waves
 *    audioAdvance    -> the train runs in (integrated)
 *
 *  Knobs: slopeP (how steep the beach is), hueP.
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

uniform float slopeP; ///< Slope knob: how steep the beach is, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float tt = 0.4 * sceneTime + 0.3 * audioAdvance;
    float shore = -0.38;
    float d = max( p.y - shore, 0.0 );
    float L = 0.7 + 0.8 * ( 1.0 - clamp( slopeP, 0.0, 1.0 ) );
    float depth = clamp( d / L, 0.02, 1.0 );
    float th = 9.0 * ( sqrt( L ) - sqrt( max( d, 0.0 ) * 0.0 + L ) ) + 0.0;
    float th2 = 7.0 * ( 2.0 * sqrt( d + 0.02 ) / sqrt( 0.5 * L ) );
    float ph = th2 + tt * 1.4;
    float amp = ( 0.025 + 0.06 * clamp( audioSwell, 0.0, 1.0 ) ) * pow( depth, -0.25 );
    float env = 0.6 + 0.4 * sin( 0.7 * ph * 0.25 + 1.0 );
    float steep = smoothstep( 1.0, 0.1, depth );
    float dy = amp * env * ( sin( ph ) + 0.35 * steep * sin( 2.0 * ph + 1.0 ) );
    float dx = amp * env * steep * 3.2 * cos( ph ) * 0.3;
    vec3  c = imgLod( ( p + vec2( dx, dy ) ) * 0.8 + 0.5, 0.7 );
    float foam = smoothstep( 0.35, 0.0, depth ) * smoothstep( 0.2, 1.0, sin( ph ) * env ) * 0.5;
    finish( c * ( 0.85 + 0.25 * cos( ph ) * env * steep ) + foam * vec3( 1.0, 1.0, 0.95 ) );
}
