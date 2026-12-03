#version 330 core
/*****************************************************************************\
 *                              ThresholdSeesawSpin.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  THRESHOLD SEESAW SPIN: the photo divided at a brightness threshold: the dark half turns one way about the middle
 *  of the picture and the light half the other, each drawn only where its own brightness lies on its own side of
 *  the threshold, and the threshold wanders.
 *
 *  The parts join where the turns come back to nothing.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the threshold wanders with it
 *    audioAdvance    -> the turns (integrated, never a jump)
 *
 *  Knobs: turnP (how far the halves turn), thresholdP (the base threshold), hueP.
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

uniform float turnP;      ///< Turn knob: how far the halves turn, 0..1.
uniform float thresholdP; ///< Threshold knob: the base threshold, 0..1.
uniform float hueP;       ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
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
    float t = sceneTime * 0.3 + 2.0 * audioAdvance;
    float th = 0.35 + 0.3 * clamp( thresholdP, 0.0, 1.0 ) + 0.12 * ( clamp( audioSwell, 0.0, 1.0 ) - 0.5 );
    float ang = ( 0.3 + 0.7 * clamp( turnP, 0.0, 1.0 ) ) * sin( 0.4 * t );
    vec2  q1 = rot2( ang ) * p, q2 = rot2( -ang ) * p;
    vec3  c1 = imgLod( q1 * 0.8 + 0.5, 0.4 ), c2 = imgLod( q2 * 0.8 + 0.5, 0.4 );
    float w1 = 1.0 - smoothstep( th - 0.05, th + 0.05, luma( c1 ) );
    float w2 = smoothstep( th - 0.05, th + 0.05, luma( c2 ) );
    vec3  c0 = imgLod( p * 0.8 + 0.5, 0.4 );
    vec3  col = ( c1 * w1 + c2 * w2 + c0 * 0.02 ) / ( w1 + w2 + 0.02 );
    finish( col * 1.05 );
}
