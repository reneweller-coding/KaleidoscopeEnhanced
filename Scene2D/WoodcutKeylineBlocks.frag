#version 330 core
/*****************************************************************************\
 *                              WoodcutKeylineBlocks.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WOODCUT KEYLINE BLOCKS: a woodcut with tone blocks: several blocks are printed one after another, each in a
 *  colour, a little off register; the photo gives the colour of every block, and the register drifts.
 *
 *  Four colour blocks (cut from the photo's brightness bands) are overprinted by multiplication with a slow drift
 *  between them, and a black key block of edge lines lies on top.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the offset between the blocks
 *    audioSpread  -> the number of blocks in force (smoothed)
 *
 *  Knobs: sizeP (the coarseness of the cut), hueP.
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
    float off = 0.004 + 0.03 * clamp( audioSwell, 0.0, 1.0 );
    float n = 2.0 + 2.0 * clamp( audioSpread, 0.0, 1.0 );
    float lod = 1.2 + 2.0 * clamp( sizeP, 0.0, 1.0 );
    vec3  col = vec3( 0.95, 0.93, 0.87 );
    for ( int k = 0; k < 4; ++k )
    {
        float fk = float( k );
        float on = clamp( n - fk, 0.0, 1.0 );
        vec2  o = off * vec2( cos( 1.7 * fk + 0.05 * sceneTime ), sin( 1.3 * fk + 0.04 * sceneTime ) );
        vec3  c = imgLod( ( p + o ) * 0.85 + 0.5, lod );
        float l = luma( c );
        float lo = 0.15 + 0.2 * fk;
        float mask = smoothstep( lo, lo + 0.08, 1.0 - l ) * smoothstep( lo + 0.35, lo + 0.25, 1.0 - l + 0.0 )
                     + smoothstep( lo + 0.3, lo + 0.4, 1.0 - l );
        mask = clamp( mask, 0.0, 1.0 );
        vec3 ink = mix( vec3( 0.3, 0.35, 0.5 ), c * 0.8, 0.55 );
        if ( k == 1 )
            ink = mix( vec3( 0.55, 0.3, 0.2 ), c * 0.9, 0.5 );
        if ( k == 2 )
            ink = mix( vec3( 0.25, 0.45, 0.4 ), c * 0.9, 0.5 );
        if ( k == 3 )
            ink = mix( vec3( 0.4, 0.3, 0.45 ), c * 0.7, 0.4 );
        col *= mix( vec3( 1.0 ), ink * 1.3 + 0.2, mask * on * 0.9 );
    }
    vec3  c0 = imgLod( p * 0.85 + 0.5, 1.5 );
    float e = 0.005;
    float gx = luma( imgLod( p * 0.85 + 0.5 + vec2( e, 0.0 ), 1.5 ) )
               - luma( imgLod( p * 0.85 + 0.5 - vec2( e, 0.0 ), 1.5 ) );
    float gy = luma( imgLod( p * 0.85 + 0.5 + vec2( 0.0, e ), 1.5 ) )
               - luma( imgLod( p * 0.85 + 0.5 - vec2( 0.0, e ), 1.5 ) );
    float key = smoothstep( 0.03, 0.09, length( vec2( gx, gy ) ) );
    col = mix( col, vec3( 0.05, 0.04, 0.05 ), key * 0.85 );
    finish( col * ( 0.95 + 0.07 * valueNoise2( p * 200.0 ) ) );
}
