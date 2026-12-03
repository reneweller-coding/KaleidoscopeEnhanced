#version 330 core
/*****************************************************************************\
 *                              NilTwistCarpet.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NIL TWIST CARPET: the Heisenberg geometry (Nil): moving across the plane twists the photo by the area swept
 *  over, so the carpet turns the farther it is dragged: the angle of the photo at a place is the cross of the drag
 *  with the place, a twist that grows linearly outward and shears the picture into whirls.
 *
 *  The drag wanders in a Lissajous with the drive of the music, the strength of the twist follows the swell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the drag wanders (integrated)
 *    audioSwell      -> the strength of the twist
 *
 *  Knobs: dragP (how far the carpet is dragged), hueP.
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

uniform float dragP; ///< Drag knob: how far the carpet is dragged, 0..1.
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
    float t = 0.03 * audioAdvance + 0.015 * sceneTime;
    float L = 0.5 + 1.5 * clamp( dragP, 0.0, 1.0 );
    vec2  a = L * vec2( sin( 1.0 * t + 0.4 ), sin( 1.31 * t + 2.0 ) );
    float kap = 1.4 + 2.4 * clamp( audioSwell, 0.0, 1.0 );
    float ang = kap * ( a.x * p.y - a.y * p.x );
    vec2  q = rot2( ang ) * ( p - 0.15 * a );
    float shade = 0.9 + 0.2 * cos( ang * 2.0 );
    finish( imgLod( q * 0.8 + 0.5, 0.7 + 0.5 * abs( ang ) ) * shade * 1.05 );
}
