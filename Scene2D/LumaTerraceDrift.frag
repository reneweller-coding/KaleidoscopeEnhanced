#version 330 core
/*****************************************************************************\
 *                              LumaTerraceDrift.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LUMA TERRACE DRIFT: the photo stepped by brightness into five to twelve terraces, and every terrace drifts over
 *  the others with a vector of its own, the offsets joined softly at the terrace edges where a thin shade falls: a
 *  landscape of tones that slides.
 *
 *  Where the offsets agree the photo stands whole; the colours are its own.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> how many terraces (five to twelve, blended: terraces appear continuously)
 *    audioSwell      -> how far the terraces drift apart
 *    audioPhase      -> every terrace's own clock, faster for the higher ones (integrated)
 *
 *  Knobs: countP (the base number of terraces), reachP (how far they drift), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float countP; ///< Count knob: the base number of terraces, 0..1.
uniform float reachP; ///< Reach knob: how far they drift, 0..1.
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
    float t = sceneTime * 0.6 + 4.0 * audioPhase;
    float N = 5.0 + 7.0 * clamp( 0.5 * countP + 0.5 * clamp( audioSpread, 0.0, 1.0 ), 0.0, 1.0 );
    float amp = ( 0.5 + 0.9 * clamp( reachP, 0.0, 1.0 ) ) * ( 0.5 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) );
    float L = clamp( luma( imgLod( uv, 2.0 ) ), 0.0, 0.999 );
    float bp = L * N;
    vec2  off = vec2( 0.0 );
    float ws = 0.0;
    for ( int i = 0; i < 13; ++i )
    {
        float fi = float( i );
        float w = max( 0.0, 1.0 - abs( bp - fi - 0.5 ) ) * clamp( N - fi, 0.0, 1.0 );
        float a = 2.399 * fi;
        off += w * 0.09 * amp
               * vec2( cos( a + 0.2 * ( 1.0 + 0.35 * fi ) * t ), sin( 1.3 * a + 0.17 * ( 1.0 + 0.3 * fi ) * t ) );
        ws += w;
    }
    off /= max( ws, 1e-3 );
    vec3  col = imgLod( uv + off, 0.4 );
    float edge = 1.0 - smoothstep( 0.0, 0.14, min( fract( bp ), 1.0 - fract( bp ) ) );
    col *= 1.0 - 0.22 * edge;
    finish( col * 1.08 );
}
