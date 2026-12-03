#version 330 core
/*****************************************************************************\
 *                              TonalRangeOrrery.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TONAL RANGE ORRERY: the photo split into shadows, midtones and highlights, and each range read from a place that
 *  circles its own centre, the three orbits in golden ratios so they almost never coincide; only at the turn of a
 *  phrase do all three come to rest and the photo stands whole.
 *
 *  The colours are the photo's.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the orbits' phases (integrated)
 *    audioPhrasePos  -> the radii close at the phrase's turn so the photo stands whole on the one
 *    audioSwell      -> the orbits' radius
 *
 *  Knobs: radiusP (the orbits' radius), hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float radiusP; ///< Radius knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float t = sceneTime * 0.3 + 2.0 * audioPhase;
    float pp = clamp( audioPhrasePos, 0.0, 1.0 );
    float close = smoothstep( 0.0, 0.12, min( pp, 1.0 - pp ) );
    float R = ( 0.04 + 0.1 * clamp( radiusP, 0.0, 1.0 ) ) * ( 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) ) * close;
    vec3  sum = vec3( 0.0 );
    float ws = 0.0;
    for ( int j = 0; j < 3; ++j )
    {
        float fj = float( j );
        float w = 0.3 * pow( 1.618034, fj );
        vec2  o = R * vec2( cos( w * t + 2.0 * fj ), sin( w * t * 1.1 + 2.0 * fj ) );
        vec3  c = imgLod( uv + o, 0.4 );
        float L = luma( c );
        float m = j == 0 ? 1.0 - smoothstep( 0.18, 0.5, L )
                         : ( j == 1 ? max( 0.0, 1.0 - abs( L - 0.5 ) * 4.0 ) : smoothstep( 0.5, 0.82, L ) );
        m += 0.02;
        sum += c * m;
        ws += m;
    }
    finish( sum / ws * 1.05 );
}
