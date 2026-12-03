#version 330 core
/*****************************************************************************\
 *                              AnorthoscopeSlitDistortion.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ANORTHOSCOPE SLIT DISTORTION: Plateau's anorthoscope: a heavily distorted picture, seen through a narrow
 *  rotating slit, appears undistorted to the eye.
 *
 *  Here the photo is stretched into polar coordinates, and two crossed slits scan it, so the picture is only there
 *  as the sum of the slits; between the slits it lies as a pale stretched ghost.
 *
 *  Audio Reactivity (structure, not only light):
 *    sceneAdvance -> the slits turn: the music carries most of the turn (integrated)
 *    audioSwell   -> the width of the slits
 *    audioKick    -> the picture in the slits flares (light only)
 *
 *  Knobs: sizeP (the stretch of the picture), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float sizeP; ///< Size knob, 0..1.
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
    float r = length( p );
    float a = atan( p.y, p.x );
    float th = 0.02 * sceneTime + 0.7 * sceneAdvance;
    float st = 0.7 + 0.9 * clamp( sizeP, 0.0, 1.0 );
    vec2  uv = vec2( abs( a ) / 3.1415927 * 0.75 + 0.125 + 0.02 * th, r * st );
    uv = vec2( uv.x * 0.7, uv.y * 0.9 + 0.1 );
    vec3  c = imgLod( uv, 0.5 );
    float w = 0.02 + 0.05 * clamp( audioSwell, 0.0, 1.0 );
    float d1 = abs( dot( p, vec2( -sin( th ), cos( th ) ) ) );
    float d2 = abs( dot( p, vec2( -sin( th + 1.5708 + 0.3 ), cos( th + 1.5708 + 0.3 ) ) ) );
    float s1 = 1.0 - smoothstep( w, w * 2.2, d1 );
    float s2 = 1.0 - smoothstep( w, w * 2.2, d2 );
    float slits = max( s1, s2 );
    vec3  ghost = imgLod( uv, 2.0 ) * 0.22;
    finish( ( c * slits * ( 1.4 + 0.5 * clamp( audioKick, 0.0, 1.0 ) ) + ghost ) * 1.1 );
}
