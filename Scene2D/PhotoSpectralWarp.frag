#version 330 core
/*****************************************************************************\
 *                              PhotoSpectralWarp.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHOTO SPECTRAL WARP: the photo pulled apart by its own colours -- every hue has a direction, red one way, blue
 *  another, green a third, and each point of the picture is carried, step by step, along the direction of the
 *  colour it meets, so the colours separate into streams that run out of the picture's coloured regions.
 *
 *  The compass of directions turns slowly, so the streams swing round.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the compass of hues turns (integrated)
 *    audioSwell      -> how far the streams run
 *    audioAdvance    -> the photo drifts (integrated)
 *
 *  Knobs: runP (the base run), saturP (how much a colour must be coloured to pull), photoP (photo share), hueP.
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

uniform float runP;   ///< Run knob: the base run, 0..1.
uniform float saturP; ///< Satur knob: how much a colour must be coloured to pull, 0..1.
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
/**  Hue of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The hue, 0..1.
 **/
float hueOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) ), mn = min( c.r, min( c.g, c.b ) ), d = mx - mn + 1e-5;
    float h = ( mx == c.r ) ? ( c.g - c.b ) / d : ( mx == c.g ) ? 2.0 + ( c.b - c.r ) / d
                                                                : 4.0 + ( c.r - c.g ) / d;
    return fract( h / 6.0 );
}
/**  Saturation of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The saturation, 0..1.
 **/
float satOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) );
    return ( mx - min( c.r, min( c.g, c.b ) ) ) / max( mx, 1e-3 );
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
    vec2  drift = 0.04 * vec2( sin( 0.015 * sceneTime + 0.01 * audioAdvance ), cos( 0.012 * sceneTime ) );
    vec2  uv = p * 0.5 + 0.5 + drift;
    float run = ( 0.004 + 0.008 * clamp( runP, 0.0, 1.0 ) ) * ( 0.5 + 1.2 * clamp( audioSwell, 0.0, 1.0 ) );
    float compass = 0.02 * audioPhase + 0.03 * sceneTime;
    float sat_min = 0.05 + 0.3 * clamp( saturP, 0.0, 1.0 );
    vec3  acc = vec3( 0.0 );
    float wsum = 0.0;
    vec2  x = uv;
    for ( int s = 0; s < 10; ++s )
    {
        vec3  c = imgLod( x, 1.5 );
        float h = hueOf( c ), sat = satOf( c );
        float pull_w = smoothstep( sat_min, sat_min + 0.25, sat );
        vec2  dir = vec2( cos( 6.2831853 * h + compass ), sin( 6.2831853 * h + compass ) );
        x -= dir * run * pull_w; // back along the stream to where the colour came from
        float w = 1.0 - float( s ) / 12.0;
        acc += imgLod( x, 0.3 ) * w;
        wsum += w;
    }
    vec3 col = acc / wsum;
    col = mix( col, imgLod( uv, 0.0 ), 0.2 * clamp( photoP, 0.0, 1.0 ) );
    finish( col * 1.08 );
}
