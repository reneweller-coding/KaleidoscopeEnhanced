#version 330 core
/*****************************************************************************\
 *                              FeigenbaumCascadeLines.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FEIGENBAUM CASCADE LINES: the Feigenbaum diagram: the logistic map shows doublings as the parameter grows, all
 *  the way to chaos; the surface is filled with vertical strips of photo and the attractor of each strip as a
 *  density of points, and the parameter range wanders through the cascade.
 *
 *  The strips take the photo's colours; the dots are the attractor's values for that strip's parameter.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the parameter range moves over seconds (the picture sweeps through the cascade)
 *    audioAdvance -> the range wanders slowly (integrated)
 *
 *  Knobs: sizeP (the width of the range), hueP.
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
    vec2  q = gl_FragCoord.xy / resolution;
    float w = 0.5 + 0.9 * clamp( sizeP, 0.0, 1.0 );
    float cen = 3.2 + 0.4 * ( 0.5 + 0.5 * sin( 0.02 * audioAdvance + 0.015 * sceneTime ) )
                + 0.25 * clamp( audioSwell, 0.0, 1.0 );
    float r = clamp( cen - 0.5 * w + w * q.x, 2.9, 3.999 );
    float acc = 0.0;
    float sig = 0.006 + 0.01 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) );
    for ( int o = 0; o < 3; ++o )
    {
        float x = 0.21 + 0.3 * float( o );
        for ( int i = 0; i < 60; ++i )
            x = r * x * ( 1.0 - x );
        // 48 points of each orbit, each a third as bright (since 04.12.2026: with 14 the chaotic band was a few dozen
        // dots per column that the drifting window scattered anew every frame -- the shimmer measure 1.04 on the
        // catalogue bench; denser, the band reads as its density)
        for ( int i = 0; i < 48; ++i )
        {
            x = r * x * ( 1.0 - x );
            float d = ( q.y * 1.0 - ( 0.08 + 0.84 * x ) ) / sig;
            acc += exp( -d * d ) * ( 14.0 / 48.0 );
        }
    }
    vec2  p = vec2( ( q.x - 0.5 ) * resolution.x / resolution.y, q.y - 0.5 );
    vec3  c = imgLod( vec2( q.x, q.y ) * 0.85 + 0.075, 0.8 );
    float strip = 0.5 + 0.5 * sin( 80.0 * q.x );
    vec3  bg = c * 0.22;
    vec3 col = bg + c * ( 1.0 - exp( -acc * 0.5 ) ) * 1.0 + vec3( 1.0, 0.95, 0.8 ) * ( 1.0 - exp( -acc * 1.0 ) ) * 0.06;
    finish( col );
}
