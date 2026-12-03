#version 330 core
/*****************************************************************************\
 *                              ContrastQuadtreeBloom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CONTRAST QUADTREE BLOOM: a quadtree that splits where the photo has contrast, as in image compression: flat
 *  places stay one big cell of one colour, busy places are cut into smaller and smaller cells; every cell is the
 *  photo's average colour there.
 *
 *  The threshold glides: the splits do not appear, they grow, the cells' joints fading in as the contrast beats the
 *  threshold.  The threshold follows the swell of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the threshold (more swell, fewer splits)
 *    audioAdvance    -> the quadtree's grid drifts slowly (integrated)
 *
 *  Knobs: depthP (how deep the quadtree goes), hueP.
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

uniform float depthP; ///< Depth knob, 0..1.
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
    float asp = resolution.x / resolution.y;
    vec2  x01 = vec2( p.x / asp + 0.5, 0.5 - p.y );
    vec2  drift = 0.03 * vec2( sin( 0.01 * audioAdvance + 0.01 * sceneTime ), cos( 0.012 * audioAdvance ) );
    float thr = 0.03 + 0.14 * clamp( audioSwell, 0.0, 1.0 );
    int   max_d = 4 + int( 3.0 * clamp( depthP, 0.0, 1.0 ) + 0.5 );
    vec2  uv_of = vec2( 0.5 ) + ( x01 - 0.5 ) * vec2( asp, 1.0 ) * 0.8 + drift;
    vec3  col = imgLod( vec2( 0.5 ) + ( vec2( 0.5 ) - 0.5 ) * 0.8, 6.5 );
    float lines = 0.0;
    float carry = 1.0;
    // The photo's mip for a cell: a cell's contrast and colour are its area's, not a point's.  At the LODs 0.6 d and
    // 0.7 (d + 1) a quadrant of the frame was judged by four single texels and painted with one: the modulation
    // scales the photo's mapping (the 0.8, +-20 %), the points ran over the photo's fine detail, and a quadrant fell
    // back to coarse and lit up for two frames -- in both runs of the catalogue bench, at the same second, with two
    // different pieces of music (03.12.2026).
    float photo_mip = log2( max( float( textureSize( tex0, 0 ).y ), 1.0 ) );
    for ( int d = 0; d < 8; ++d )
    {
        if ( d >= max_d )
            break;
        float n = exp2( float( d ) );
        float s_lod = max( float( d ) * 0.6, photo_mip + log2( 0.2 / n ) );
        float c_lod = max( float( d + 1 ) * 0.7, photo_mip + log2( 0.2 / n ) );
        vec2  cell = floor( x01 * n );
        vec2  ctr = ( cell + 0.5 ) / n;
        vec2  hs = vec2( 0.25 / n );
        float l0 = luma(
            imgLod( vec2( 0.5 ) + ( ctr + vec2( -hs.x, -hs.y ) - 0.5 ) * vec2( asp, 1.0 ) * 0.8 + drift, s_lod ) );
        float l1 = luma(
            imgLod( vec2( 0.5 ) + ( ctr + vec2( hs.x, -hs.y ) - 0.5 ) * vec2( asp, 1.0 ) * 0.8 + drift, s_lod ) );
        float l2 = luma(
            imgLod( vec2( 0.5 ) + ( ctr + vec2( -hs.x, hs.y ) - 0.5 ) * vec2( asp, 1.0 ) * 0.8 + drift, s_lod ) );
        float l3 = luma(
            imgLod( vec2( 0.5 ) + ( ctr + vec2( hs.x, hs.y ) - 0.5 ) * vec2( asp, 1.0 ) * 0.8 + drift, s_lod ) );
        float contrast = max( max( l0, l1 ), max( l2, l3 ) ) - min( min( l0, l1 ), min( l2, l3 ) );
        float w = smoothstep( thr * 0.7, thr * 1.3, contrast ) * carry;
        vec2  cc = vec2( 0.5 ) + ( ( ( floor( x01 * n * 2.0 ) + 0.5 ) / ( n * 2.0 ) ) - 0.5 ) * vec2( asp, 1.0 ) * 0.8
                   + drift;
        vec3  child = imgLod( cc, c_lod );
        col = mix( col, child, w );
        vec2  f = fract( x01 * n * 2.0 );
        float jn = smoothstep( 0.0, 0.05, min( min( f.x, 1.0 - f.x ), min( f.y, 1.0 - f.y ) ) );
        lines = max( lines, w * ( 1.0 - jn ) );
        carry = w;
    }
    finish( col * ( 1.0 - 0.5 * lines ) * 1.08 );
}
