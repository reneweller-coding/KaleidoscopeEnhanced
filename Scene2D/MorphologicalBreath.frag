#version 330 core
/*****************************************************************************\
 *                              MorphologicalBreath.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MORPHOLOGICAL BREATH: mathematical morphology breathing through the photo -- opening (the darkest under a round
 *  brush, then the brightest of those) rounds away every bright speck smaller than the brush, closing does the same
 *  to the dark ones.
 *
 *  The brush grows and shrinks and the two take turns, so the picture rounds itself off into soft pebbled shapes
 *  and crystallises back into its detail, light and shade alternately giving way.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the brush's size: loud passages round the picture off
 *    audioAdvance    -> the photo drifts (integrated)
 *
 *  Knobs: brushP (the base brush), turnP (how often opening and closing take turns), photoP (photo share), hueP.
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

uniform float brushP; ///< Brush knob: the base brush, 0..1.
uniform float turnP;  ///< Turn knob: how often opening and closing take turns, 0..1.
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

/**  Erosion or dilation of the photo by a round brush: the darkest (or brightest) of the points on two rings.
 *
 * @param uv    The point. (in)
 * @param r     The brush's radius. (in)
 * @param dark  True for erosion (the darkest), false for dilation (the brightest). (in)
 *
 * @return
 *   The chosen colour.
 **/
vec3 morph( vec2 uv, float r, bool dark )
{
    vec3  best = imgLod( uv, 0.8 );
    float bl = luma( best );
    for ( int k = 0; k < 10; ++k )
    {
        float a = 0.6283185 * float( k );
        float rr = k % 2 == 0 ? r : 0.55 * r;
        vec3  c = imgLod( uv + rr * vec2( cos( a ), sin( a ) ), 0.8 );
        float l = luma( c );
        if ( dark ? l < bl : l > bl )
        {
            bl = l;
            best = c;
        }
    }
    return best;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  drift = 0.04 * vec2( sin( 0.015 * sceneTime + 0.01 * audioAdvance ), cos( 0.012 * sceneTime ) );
    vec2  uv = p * 0.5 + 0.5 + drift;
    float r = ( 0.01 + 0.014 * clamp( brushP, 0.0, 1.0 ) ) * ( 0.4 + 1.2 * clamp( audioSwell, 0.0, 1.0 ) );
    float turn = 0.5 + 0.5 * sin( ( 0.15 + 0.3 * clamp( turnP, 0.0, 1.0 ) ) * sceneTime );
    // opening: the brightest of the eroded; closing: the darkest of the dilated (the second step on a ring of six)
    vec3 opened = morph( uv, r, true ), closed = morph( uv, r, false );
    for ( int k = 0; k < 6; ++k )
    {
        float a = 1.0471976 * float( k ) + 0.3;
        vec2  o = 0.6 * r * vec2( cos( a ), sin( a ) );
        vec3  e = morph( uv + o, r, true ), d = morph( uv + o, r, false );
        if ( luma( e ) > luma( opened ) )
            opened = e;
        if ( luma( d ) < luma( closed ) )
            closed = d;
    }
    vec3 col = mix( opened, closed, smoothstep( 0.2, 0.8, turn ) );
    col = mix( col, imgLod( uv, 0.0 ), 0.15 * clamp( photoP, 0.0, 1.0 ) );
    finish( col * 1.07 );
}
