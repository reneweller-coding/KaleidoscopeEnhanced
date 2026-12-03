#version 330 core
/*****************************************************************************\
 *                              FibonacciSpiralGridWarp.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FIBONACCI SPIRAL GRID WARP: pins on a phyllotaxis spiral whose angle and radius shift slightly with time: every
 *  pin pulls the photo along the spiral's tangent, a little more or less each, so the photo follows in spiral arms,
 *  smoothly dragged; the arms wind in both the clockwise and the other way where the pins' pulls change sign.
 *
 *  The shift follows the phase of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the pins' pull and the spiral's shift (integrated)
 *    audioSwell      -> the strength of the pull
 *
 *  Knobs: pinP (the size of the spiral's scale), hueP.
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

uniform float pinP; ///< Pin knob: the size of the spiral's scale, 0..1.
uniform float hueP; ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float c = 0.04 + 0.03 * clamp( pinP, 0.0, 1.0 );
    float ga = 2.3999632 + 0.002 * sin( 0.03 * audioPhase );
    float r = length( p );
    float k0 = r * r / ( c * c );
    vec2  D = vec2( 0.0 );
    float ws = 0.0;
    float amp = 1.4 + 1.6 * clamp( audioSwell, 0.0, 1.0 );
    for ( int i = -20; i <= 20; ++i )
    {
        float k = floor( k0 ) + float( i );
        if ( k < 0.0 )
            continue;
        float rr = c * sqrt( k );
        float th = k * ga;
        vec2  sp = rr * vec2( cos( th ), sin( th ) );
        vec2  tang = vec2( -sin( th ), cos( th ) );
        float d2 = dot( p - sp, p - sp );
        float wk = exp( -d2 / ( 0.8 * c * c ) );
        float pull = sin( 0.2 * audioPhase + 0.3 * k + 0.1 * sceneTime );
        D += wk * tang * pull * c * amp * 0.7;
        ws += wk;
    }
    D /= max( ws, 1e-3 );
    finish( imgLod( ( p + D ) * 0.8 + 0.5, 0.7 ) * 1.08 );
}
