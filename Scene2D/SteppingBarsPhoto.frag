#version 330 core
/*****************************************************************************\
 *                              SteppingBarsPhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STEPPING BARS PHOTO: the stepping feet illusion: two bars run at one steady speed across a pattern of black and
 *  bright stripes, one bar light and one dark in the photo's colours, and they seem to move now in step, now to
 *  halt and run again, because their contrast with the stripes alternates.
 *
 *  The bars carry some of the photo; the stripes' spacing follows the spectral spread and the bars' speed the drive
 *  of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the bars' running (integrated)
 *    audioSpread     -> the stripes' spacing
 *
 *  Knobs: stripeP (the spacing of the stripes), hueP.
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

uniform float stripeP; ///< Stripe knob: the spacing of the stripes, 0..1.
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
    float asp = resolution.x / resolution.y;
    float sw = ( 0.045 + 0.05 * clamp( stripeP, 0.0, 1.0 ) ) * ( 0.8 + 0.5 * clamp( audioSpread, 0.0, 1.0 ) );
    vec3  cs = imgLod( p * 0.8 + 0.5, 3.0 );
    float stripe = mod( floor( p.x / sw ), 2.0 );
    vec3  col = cs * mix( 0.08, 1.25, stripe );
    float per = 2.0 * asp + 0.6;
    float x1 = mod( 0.02 * audioAdvance + 0.05 * sceneTime, per ) - 0.5 * per;
    float x2 = mod( 0.02 * audioAdvance + 0.05 * sceneTime + 0.5 * per, per ) - 0.5 * per;
    vec3  c_a = mix( imgLod( vec2( 0.25, 0.3 ), 6.0 ), imgLod( p * 0.8 + 0.5, 2.5 ), 0.35 );
    vec3  c_b = mix( imgLod( vec2( 0.75, 0.7 ), 6.0 ), imgLod( p * 0.8 + 0.5, 2.5 ), 0.35 );
    c_a = clamp( mix( vec3( luma( c_a ) ), c_a, 2.2 ), 0.0, 1.0 );
    c_b = clamp( mix( vec3( luma( c_b ) ), c_b, 2.2 ), 0.0, 1.0 );
    c_a *= 0.6 / max( luma( c_a ), 0.1 );
    c_b *= 0.6 / max( luma( c_b ), 0.1 );
    float h = 0.1;
    float b1 = smoothstep( 0.01, 0.0, abs( p.x - x1 ) - 0.19 ) * smoothstep( 0.01, 0.0, abs( p.y - 0.12 ) - h );
    float b2 = smoothstep( 0.01, 0.0, abs( p.x - x2 ) - 0.19 ) * smoothstep( 0.01, 0.0, abs( p.y + 0.12 ) - h );
    col = mix( col, c_a, b1 );
    col = mix( col, c_b, b2 );
    finish( col );
}
