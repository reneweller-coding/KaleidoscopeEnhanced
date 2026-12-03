#version 330 core
/*****************************************************************************\
 *                              BitPlaneGrayCascade.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BIT PLANE GRAY CASCADE: the eight Gray-code bit planes of the photo's brightness, each shifted by its own motion
 *  (the finer the plane, the faster it runs), and joined again by Gray decoding.
 *
 *  Where the planes agree the photo stands whole; where they slip it breaks into bands and clots of brightness.  At
 *  the start and end of every phrase all motions die away and the photo closes up, then the planes are released
 *  again.  The photo's colours are kept.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos  -> the planes' motions die at the phrase's ends and rise between them (continuous)
 *    audioPhase      -> the planes' directions turn (integrated)
 *    audioSwell      -> the planes' reach
 *
 *  Knobs: reachP (how far the planes drift), planesP (how many planes slip), hueP.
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

uniform float reachP;  ///< Reach knob: how far the planes drift, 0..1.
uniform float planesP; ///< Planes knob: how many planes slip, 0..1.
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
    float live = smoothstep( 0.0, 0.2, min( pp, 1.0 - pp ) * 2.0 );
    float reach = ( 0.5 + 0.9 * clamp( reachP, 0.0, 1.0 ) ) * ( 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) ) * live;
    int   n_slip = 3 + int( 4.99 * clamp( planesP, 0.0, 1.0 ) );
    float prev = 0.0;
    float rec = 0.0;
    for ( int k = 1; k <= 8; ++k )
    {
        float fk = float( k );
        vec2  sh = ( float( k >= 9 - n_slip ? 1 : 0 ) + 0.6 ) * reach * 0.03 * fk
                   * vec2( cos( 0.7 * fk + 0.3 * t ), sin( 0.9 * fk + 0.25 * t ) );
        float L = clamp( luma( imgLod( uv + sh, 0.6 ) ), 0.0, 0.999 );
        float g = step( 0.5, fract( L * exp2( fk - 1.0 ) * 0.5 + 0.25 ) );
        float b = k == 1 ? g : abs( prev - g );
        prev = b;
        rec += b * exp2( -fk );
    }
    rec += 0.5 / 256.0;
    vec3 c = imgLod( uv, 0.5 );
    vec3 col = c * ( rec / max( luma( c ), 0.04 ) );
    finish( col * 1.05 );
}
