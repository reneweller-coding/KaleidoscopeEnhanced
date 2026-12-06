#version 330 core
/*****************************************************************************\
 *                              RawSilkSlubShimmer.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RAW SILK SLUB SHIMMER: raw silk: irregular threads with knots that shimmer in changing colours; the photo sets
 *  the colour of warp and weft, and the shimmer wanders.
 *
 *  Vertical warp threads of varying thickness with slubs (thick places), horizontal weft threads with another
 *  colour, plain weave; the sheen is a colour shift that depends on the thread's angle to the wandering light.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioRoughness -> the density of the slubs
 *    audioAdvance   -> the shimmer wanders (integrated)
 *
 *  Knobs: sizeP (the thread width), hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.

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
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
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
    float W = 0.008 + 0.01 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = p / W;
    vec2  ci = floor( g );
    vec2  f = fract( g );
    float la = 0.02 * audioAdvance + 0.04 * sceneTime;
    float hw = hash21( vec2( ci.x, 3.0 ) );
    float hf = hash21( vec2( ci.y, 9.0 ) );
    float slub_w = smoothstep( 1.0 - ( 0.15 + 0.3 * clamp( audioRoughness, 0.0, 1.0 ) ), 1.0,
                               valueNoise2( vec2( ci.x * 0.7, p.y * 14.0 + 3.0 * hw ) ) );
    float slub_f = smoothstep( 1.0 - ( 0.15 + 0.3 * clamp( audioRoughness, 0.0, 1.0 ) ), 1.0,
                               valueNoise2( vec2( ci.y * 0.7, p.x * 14.0 + 5.0 * hf ) ) );
    float w_warp = 0.7 + 0.3 * slub_w;
    float w_weft = 0.7 + 0.3 * slub_f;
    float over = mod( ci.x + ci.y, 2.0 );
    float tw = over < 0.5 ? 1.0 : 0.0;
    vec3  cw = imgLod( vec2( p.x, p.y ) * 0.85 + 0.5, 1.5 );
    vec3  cf = imgLod( vec2( p.x + 0.04, p.y - 0.03 ) * 0.85 + 0.5, 1.5 );
    cw = mix( vec3( luma( cw ) ), cw, 1.4 );
    cf = mix( vec3( luma( cf ) ), cf, 1.4 ).bgr * vec3( 1.05, 1.0, 0.9 );
    float across = tw > 0.5 ? f.x : f.y;
    float cyl = sqrt( max( 1.0 - pow( 2.0 * across - 1.0, 2.0 ), 0.0 ) );
    float thick = tw > 0.5 ? w_warp : w_weft;
    vec3  base = tw > 0.5 ? cw : cf;
    float ang = ( tw > 0.5 ? 0.0 : 1.5707963 ) + la;
    vec3  shim = 0.5 + 0.5 * cos( 6.2831853 * ( vec3( 0.0, 0.33, 0.67 ) + 0.4 * cos( ang * 2.0 + 3.0 * across ) ) );
    vec3  col = base * ( 0.35 + 0.8 * cyl ) * ( 0.6 + 0.5 * thick )
                + shim * pow( cyl, 4.0 ) * 0.35 * ( 0.5 + 0.5 * slub_w * 0.0 + 0.5 );
    finish( col * 1.2 );
}
