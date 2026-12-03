#version 330 core
/*****************************************************************************\
 *                              DepthFromFocusLayers.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DEPTH FROM FOCUS LAYERS: a depth read off the photo's sharpness -- where it is crisp it stands near, where it is
 *  soft it lies far -- and the picture lifted into that depth and seen through a slowly circling eye, by parallax
 *  mapping: the crisp parts slide over the soft ones, edges reveal what lies behind them, and the flat photo
 *  becomes a relief of layers floating at different distances.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the eye circles (integrated)
 *    audioSwell      -> the depth deepens
 *    audioAdvance    -> the photo drifts (integrated)
 *
 *  Knobs: depthP (the base depth), focusP (how sharpness turns to depth), photoP (photo share), hueP.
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

uniform float depthP; ///< Depth knob, 0..1.
uniform float focusP; ///< Focus knob: how sharpness turns to depth, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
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

/**  The pseudo-depth from sharpness: the photo's local contrast against its blur, smoothed.
 *
 * @param uv    The point. (in)
 * @param gain  How sharpness turns to depth. (in)
 *
 * @return
 *   The height, 0 (far) .. 1 (near).
 **/
float focusDepth( vec2 uv, float gain )
{
    vec3  a = imgLod( uv, 1.0 ), b = imgLod( uv, 3.5 );
    float s = length( a - b ) + 0.5 * length( imgLod( uv, 2.0 ) - imgLod( uv, 4.5 ) );
    return clamp( s * gain, 0.0, 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  drift = 0.04 * vec2( sin( 0.014 * sceneTime + 0.01 * audioAdvance ), cos( 0.011 * sceneTime ) );
    vec2  uv = p * 0.5 + 0.5 + drift;
    float gain = 2.5 + 5.0 * clamp( focusP, 0.0, 1.0 );
    float depth = ( 0.02 + 0.03 * clamp( depthP, 0.0, 1.0 ) ) * ( 0.7 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    float ang = 0.03 * audioPhase + 0.11 * sceneTime;
    vec2  view = vec2( cos( ang ), sin( ang ) * 0.7 ) + 0.4 * p;
    // parallax march: from the top of the relief down to where the ray meets it
    float layer = 1.0;
    vec2  cur = uv;
    float h = focusDepth( cur, gain );
    for ( int i = 0; i < 20; ++i )
    {
        if ( h >= layer )
            break;
        layer -= 0.05;
        cur += view * depth * 0.05;
        h = focusDepth( cur, gain );
    }
    vec3  col = imgLod( cur, 0.2 );
    float shade = 0.65 + 0.45 * h; // the near layers lit, the far ones in shade
    col *= shade;
    col = mix( col, imgLod( uv, 0.0 ), 0.12 * clamp( photoP, 0.0, 1.0 ) );
    finish( col * 1.08 );
}
