#version 330 core
/*****************************************************************************\
 *                              FiberOrientationPhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FIBER ORIENTATION PHOTO: a fibre plate in which every fibre has its own inclination: the photo is seen only
 *  where the fibres point at the eye; a field of inclination runs over the plate as a slow wave, so a region of
 *  sight sweeps across the picture and the rest lies dark, faintly lit.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioMelodyPitch -> the field's direction follows the melody (smoothed)
 *    audioAdvance    -> the field runs (integrated)
 *    audioSwell      -> the region of sight's width
 *
 *  Knobs: fibresP (how many fibres), hueP.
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
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 over the tracked range.

uniform float fibresP; ///< Fibres knob: how many fibres, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    vec2  uv = p * 0.8 + 0.5;
    float t = 0.1 * sceneTime + 0.8 * audioAdvance;
    float N = 20.0 + 30.0 * clamp( fibresP, 0.0, 1.0 );
    vec2  cell = floor( p * N );
    vec2  tilt = hash22( cell ) * 2.0 - 1.0;
    vec2  fld = vec2( sin( 1.7 * p.x + 0.4 * t + 1.5 * clamp( audioMelodyPitch, 0.0, 1.0 ) ),
                      cos( 2.1 * p.y - 0.3 * t ) );
    float sig = 0.6 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    float w = exp( -dot( tilt - fld, tilt - fld ) / ( sig * sig * 0.6 ) );
    vec3  col = imgLod( uv, 0.8 ) * ( 0.22 + 1.0 * w );
    finish( col );
}
