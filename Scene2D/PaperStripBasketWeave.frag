#version 330 core
/*****************************************************************************\
 *                              PaperStripBasketWeave.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PAPER STRIP BASKET WEAVE: basket weave of paper strips: the photo is cut into strips and woven over and under,
 *  and the shifting of the strips lets the crossings wander.
 *
 *  Horizontal and vertical strips each show the photo displaced by an amount of their own; at a crossing the strip
 *  that lies on top follows a checkerboard, and the one below is shadowed.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the strips shift (integrated)
 *    audioSpread  -> the number of strips (smoothed)
 *
 *  Knobs: sizeP (the strip width), hueP.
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
    float W = ( 0.07 + 0.08 * clamp( sizeP, 0.0, 1.0 ) ) * ( 1.0 + 0.2 * clamp( audioSpread, 0.0, 1.0 ) );
    vec2  g = p / W;
    vec2  ci = floor( g );
    vec2  f = fract( g );
    float t = 0.01 * audioAdvance + 0.02 * sceneTime;
    float hr = hash21( vec2( ci.y, 1.0 ) );
    float hc = hash21( vec2( ci.x, 2.0 ) );
    vec2  uv_h = vec2( p.x + ( hr - 0.5 ) * 0.6 * sin( t * 3.0 + 6.28 * hr ), p.y ) * 0.85 + 0.5;
    vec2  uv_v = vec2( p.x, p.y + ( hc - 0.5 ) * 0.6 * sin( t * 3.0 + 6.28 * hc ) ) * 0.85 + 0.5;
    vec3  c_h = imgLod( uv_h, 0.6 );
    vec3  c_v = imgLod( uv_v, 0.6 );
    c_h = mix( vec3( luma( c_h ) ), c_h, 1.2 );
    c_v = mix( vec3( luma( c_v ) ), c_v, 1.2 ) * vec3( 0.92, 0.95, 1.05 );
    float par = mod( ci.x + ci.y, 2.0 );
    float top_h = par < 0.5 ? 1.0 : 0.0;
    float shad_h = exp( -min( f.x, 1.0 - f.x ) * 10.0 ) * 0.45;
    float shad_v = exp( -min( f.y, 1.0 - f.y ) * 10.0 ) * 0.45;
    vec3  col = top_h > 0.5 ? c_h * ( 1.0 - shad_v * 0.0 ) : c_v;
    col *= top_h > 0.5 ? ( 1.0 - 0.0 ) : 1.0;
    float shadow = top_h > 0.5 ? 0.0 : 0.0;
    float curl = 0.85 + 0.2 * ( top_h > 0.5 ? sin( 3.1416 * f.x ) : sin( 3.1416 * f.y ) );
    float strip_edge = top_h > 0.5 ? min( f.y, 1.0 - f.y ) : min( f.x, 1.0 - f.x );
    float edge = smoothstep( 0.0, 0.05, strip_edge );
    float under = top_h > 0.5 ? exp( -min( f.x, 1.0 - f.x ) * 14.0 ) : exp( -min( f.y, 1.0 - f.y ) * 14.0 );
    col = col * curl * ( 0.35 + 0.65 * edge ) * ( 1.0 - 0.35 * under );
    finish( col * 1.15 );
}
