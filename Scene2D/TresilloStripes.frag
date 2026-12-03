#version 330 core
/*****************************************************************************\
 *                              TresilloStripes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRESILLO STRIPES: stripes whose widths run in the pattern three-three-two, the Cuban tresillo, repeated across
 *  the picture; every stripe carries the photo with another shift, and the whole row of stripes runs along with the
 *  bar.
 *
 *  A new section changes the pattern -- tresillo, son clave, habanera, a second clave -- and the old and new
 *  patterns cross over in six seconds.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBarPhase   -> the stripes run one period a bar (eight eighths)
 *    audioSectionId/Prev/Age -> the pattern changes, crossing over
 *    audioSwell      -> the stripes' brightness
 *
 *  Knobs: sizeP (the width of one bar's period), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.
uniform float audioPhrasePos;   ///< Position within the current 8-bar phrase, 0..1.

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
}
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


/**  The position inside the bar (four beats), 0..1, continuous (it stands where the tempo is not known).
 *
 * @return
 *   The phase; it wraps once a bar.
 **/
float rhyBar()
{
    return audioBarPhase;
}
/**  How far a section change has been taken over: 0 right after it, 1 six seconds later.
 *
 * @return
 *   The blend, 0..1.
 **/
float rhySecBlend()
{
    return smoothstep( 0.0, 6.0, audioSectionAge );
}
/**  The previous section's number, folded into a count of choices.
 *
 * @param n  How many choices. (in)
 *
 * @return
 *   0 .. n-1.
 **/
float rhySecPrev( float n )
{
    return mod( max( audioSectionPrev, 0.0 ), n );
}
/**  The current section's number, folded into a count of choices.
 *
 * @param n  How many choices. (in)
 *
 * @return
 *   0 .. n-1.
 **/
float rhySecCur( float n )
{
    return mod( max( audioSectionId, 0.0 ), n );
}

/**  The width of a stripe in a rhythm pattern, in eighths of a bar.
 *
 * @param pat  The pattern: 0 tresillo 3-3-2, 1 son clave, 2 habanera 3-1-2-2, 3 a clave of six short stripes. (in)
 * @param k    The stripe in the period. (in)
 *
 * @return
 *   The width, 0 where the period has no such stripe.
 **/
float stripeWidth( float pat, int k )
{
    if ( pat < 0.5 )
        return k == 0 ? 3.0 : ( k == 1 ? 3.0 : ( k == 2 ? 2.0 : 0.0 ) );
    if ( pat < 1.5 )
        return k == 0 ? 1.5 : ( k == 1 ? 1.5 : ( k == 2 ? 2.0 : ( k == 3 ? 1.0 : ( k == 4 ? 2.0 : 0.0 ) ) ) );
    if ( pat < 2.5 )
        return k == 0 ? 3.0 : ( k == 1 ? 1.0 : ( k == 2 ? 2.0 : ( k == 3 ? 2.0 : 0.0 ) ) );
    return k == 0 ? 1.5
                  : ( k == 1 ? 1.5 : ( k == 2 ? 1.0 : ( k == 3 ? 1.0 : ( k == 4 ? 1.5 : ( k == 5 ? 1.5 : 0.0 ) ) ) ) );
}
/**  The picture under one rhythm pattern.
 *
 * @param p    The pixel. (in)
 * @param pat  The pattern. (in)
 * @param W    The width of an eighth in screen units. (in)
 * @param sh   The running of the stripes in eighths. (in)
 *
 * @return
 *   The colour.
 **/
vec3 stripePattern( vec2 p, float pat, float W, float sh )
{
    float x = p.x / W + sh;
    float per = floor( x / 8.0 );
    float xm = x - per * 8.0;
    float acc = 0.0;
    int   kk = 0;
    float f = 0.0;
    float wk = 1.0;
    for ( int k = 0; k < 6; ++k )
    {
        float w = stripeWidth( pat, k );
        if ( w > 0.0 && xm >= acc )
        {
            kk = k;
            f = ( xm - acc ) / w;
            wk = w;
        }
        acc += w;
    }
    // a stripe's photo window by its place in the pattern alone: the bar's running (sh) starts over at every bar
    // line, a whole period back, and with the period's number in it every stripe changed its window there
    // (the jump screening, 02.12.2026)
    float sid = float( kk ) + pat * 3.0;
    float h = hash21( vec2( sid, 1.3 ) );
    vec2  uv = vec2( p.x * 0.8 + 0.5 + 0.35 * ( h - 0.5 ),
                     p.y * 0.8 + 0.5 + 0.3 * ( hash21( vec2( sid, 8.1 ) ) - 0.5 ) );
    vec3  c = imgLod( uv, 0.7 );
    float edge = smoothstep( 0.0, 0.04, f ) * smoothstep( 1.0, 0.96, f );
    return c * ( 0.55 + 0.25 * wk ) * edge * 1.1;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float W = 0.05 + 0.07 * clamp( sizeP, 0.0, 1.0 );
    float sh = rhyBar() * 8.0;
    vec3  a = stripePattern( p, rhySecPrev( 4.0 ), W, sh );
    vec3  b = stripePattern( p, rhySecCur( 4.0 ), W, sh );
    finish( mix( a, b, rhySecBlend() ) * ( 0.95 + 0.25 * clamp( audioSwell, 0.0, 1.0 ) ) );
}
