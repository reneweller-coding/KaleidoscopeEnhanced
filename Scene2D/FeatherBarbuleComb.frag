#version 330 core
/*****************************************************************************\
 *                              FeatherBarbuleComb.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FEATHER BARBULE COMB: feathers: barbs and rays that hook into each other with barbules; a gust of wind opens a
 *  gap, and the vane closes again; the photo colours the rays.
 *
 *  Many parallel barbs run off a slanted shaft, each a thin line with fine barbules, and gusts push neighbouring
 *  barbs apart where they pass; the colour along each barb is the photo along it.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the opening of the gaps (the gusts' strength)
 *    audioAdvance -> the gusts run along the vane (integrated)
 *
 *  Knobs: sizeP (the spacing of the barbs), hueP.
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
    float sp = 0.012 + 0.016 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) );
    float ang = 0.9;
    vec2  ax = vec2( cos( ang ), sin( ang ) );
    vec2  nx = vec2( -ax.y, ax.x );
    float along = dot( p, ax );
    float across = dot( p, nx );
    float t = 0.03 * audioAdvance + 0.05 * sceneTime;
    float gust = 0.0;
    for ( int k = 0; k < 3; ++k )
    {
        float fk = float( k );
        float c = 0.5 * sin( 0.7 * t + 2.1 * fk ) * 1.2;
        float w = 0.12 + 0.05 * fk;
        gust += exp( -pow( ( along - c ) / w, 2.0 ) ) * ( 0.4 + 0.6 * sin( 1.3 * t * ( 1.0 + fk ) + fk ) );
    }
    float open = ( 0.3 + 0.9 * clamp( audioSwell, 0.0, 1.0 ) ) * gust;
    float sh = across + 0.03 * open * sin( across / sp * 0.3 ) + 0.04 * open * ( across / ( abs( across ) + 0.3 ) );
    float k = sh / sp;
    float f = fract( k );
    float barb = 1.0 - smoothstep( 0.1, 0.3, abs( f - 0.5 ) * 2.0 );
    float hairs = smoothstep( 0.55, 0.9, valueNoise2( vec2( along * 80.0, floor( k ) * 3.0 ) ) );
    vec3  c = imgLod( vec2( along * 0.85 / 1.78 * 1.2 + 0.5, ( floor( k ) * sp * 0.85 ) + 0.5 ) + 0.0 * p, 0.8 );
    vec3  pc = imgLod( p * 0.85 + 0.5, 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.3 );
    vec3  bg = pc * 0.35;
    vec3  col = bg + ( mix( c, pc, 0.5 ) ) * ( barb * ( 0.8 + 0.5 * hairs ) + 0.25 * hairs ) * 1.1;
    float shaft = 1.0 - smoothstep( 0.0, 0.012, abs( across - 0.0 ) );
    col = mix( col, vec3( 0.95, 0.9, 0.8 ), shaft * 0.6 );
    finish( col );
}
