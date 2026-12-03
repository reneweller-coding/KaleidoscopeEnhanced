#version 330 core
/*****************************************************************************\
 *                              FresnelEdgeFringes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FRESNEL EDGE FRINGES: every strong edge of the photo diffracts light: behind it fine fringes run off, closer
 *  toward the dark side and overshooting, like the light behind a razor blade, so the picture looks drawn over in
 *  stripes.
 *
 *  The fringes' distance is estimated from the edge's gradient; the photo's colours stay.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> the fringes' wavelength
 *    audioSwell      -> their strength
 *    audioAdvance    -> the fringes drift away from the edges (integrated)
 *
 *  Knobs: reachP (how far the fringes reach), hueP.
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

uniform float reachP; ///< Reach knob: how far the fringes reach, 0..1.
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
    float t = sceneTime * 0.3 + 2.0 * audioAdvance;
    vec3  c = imgLod( uv, 0.4 );
    float e = 0.01;
    float L0 = luma( imgLod( uv, 1.5 ) );
    vec2  g = vec2( luma( imgLod( uv + vec2( e, 0.0 ), 1.5 ) ) - luma( imgLod( uv - vec2( e, 0.0 ), 1.5 ) ),
                    luma( imgLod( uv + vec2( 0.0, e ), 1.5 ) ) - luma( imgLod( uv - vec2( 0.0, e ), 1.5 ) ) )
              / ( 2.0 * e );
    float gm = length( g );
    float lb = luma( imgLod( uv, 3.5 ) );
    float d = ( L0 - lb ) / max( gm, 0.15 );
    float lam = 0.03 + 0.05 * ( 1.0 - clamp( audioSpread, 0.0, 1.0 ) );
    float reach = 0.04 + 0.12 * clamp( reachP, 0.0, 1.0 );
    float fr = sin( 6.2831853 * ( sqrt( abs( d ) / lam ) - 0.2 * t ) ) * exp( -abs( d ) / reach );
    float amp = smoothstep( 0.1, 0.8, gm ) * ( 0.4 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) );
    vec3  col = c * ( 1.0 + 0.8 * amp * fr );
    finish( col );
}
