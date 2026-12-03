#version 330 core
/*****************************************************************************\
 *                              DendrogramColourTree.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DENDROGRAM COLOUR TREE: a dendrogram: the colours of the photo are grouped into a tree of branchings that grows
 *  through the picture like root work, and every branch carries the mean colour of its group.
 *
 *  Thirty-two leaves at the bottom (the photo's colours along a line) join pairwise upwards; the higher a join, the
 *  coarser the average.  The leaves wander a little.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell       -> the thickness of the branches
 *    audioHarmAdvance -> the heights of the joins sway (integrated)
 *
 *  Knobs: sizeP (the height of the tree), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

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
/**  Distance from a point to a line segment.
 *
 * @param p  The point. (in)
 * @param a  One end of the segment. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float sdSeg( vec2 p, vec2 a, vec2 b )
{
    vec2  pa = p - a, ba = b - a;
    float h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 );
    return length( pa - ba * h );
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

/**  The horizontal place of a node of the colour tree at a level.
 *
 * @param lvl  The level. (in)
 * @param n    The node's number. (in)
 * @param asp  The aspect ratio. (in)
 *
 * @return
 *   The x coordinate.
 **/
float nodeX( float lvl, float n, float asp )
{
    float span = exp2( lvl );
    return ( ( n + 0.5 ) * span / 32.0 - 0.5 ) * asp * 0.96;
}
/**  The height of a node of the colour tree at a level (it sways).
 *
 * @param lvl  The level. (in)
 * @param n    The node's number. (in)
 * @param H    The tree's height. (in)
 * @param sw   The sway phase. (in)
 *
 * @return
 *   The y coordinate.
 **/
float nodeY( float lvl, float n, float H, float sw )
{
    float hh = hash21( vec2( lvl, n ) );
    return -0.45 + H * ( lvl / 5.0 + 0.06 * sin( 6.2831853 * hh + 0.1 * sw + 0.04 * sceneTime ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    float H = 0.8 + 0.3 * clamp( sizeP, 0.0, 1.0 );
    float lw = 0.004 + 0.008 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col = imgLod( p * 0.85 + 0.5, 2.5 ) * 0.2;
    float xn = ( p.x / asp / 0.96 + 0.5 ) * 32.0;
    for ( int L = 1; L <= 5; ++L )
    {
        float fl = float( L );
        float span = exp2( fl );
        float n0 = floor( xn / span );
        for ( int dn = -1; dn <= 1; ++dn )
        {
            float n = n0 + float( dn );
            if ( n < 0.0 || n >= 32.0 / span )
                continue;
            float cl = nodeX( fl - 1.0, 2.0 * n, asp );
            float cr = nodeX( fl - 1.0, 2.0 * n + 1.0, asp );
            float yl = fl == 1.0 ? -0.45 : nodeY( fl - 1.0, 2.0 * n, H, audioHarmAdvance );
            float yr = fl == 1.0 ? -0.45 : nodeY( fl - 1.0, 2.0 * n + 1.0, H, audioHarmAdvance );
            float yb = nodeY( fl, n, H, audioHarmAdvance );
            float d = sdSeg( p, vec2( cl, yb ), vec2( cr, yb ) );
            d = min( d, sdSeg( p, vec2( cl, yl ), vec2( cl, yb ) ) );
            d = min( d, sdSeg( p, vec2( cr, yr ), vec2( cr, yb ) ) );
            float cx = nodeX( fl, n, asp );
            vec3  c = imgLod( vec2( cx / asp * 0.85 + 0.5, 0.5 + 0.25 * sin( 0.3 * n + 0.05 * sceneTime ) ),
                              fl * 0.9 + 0.5 );
            c = mix( vec3( luma( c ) ), c, 1.3 );
            float w = lw * ( 1.0 + 0.25 * ( 5.0 - fl ) );
            float al = 1.0 - smoothstep( w * 0.4, w, d );
            col = mix( col, c * 1.25, al );
        }
    }
    for ( int i = 0; i < 32; ++i )
    {
        float cx = nodeX( 0.0, float( i ), asp );
        vec3  c = imgLod( vec2( cx / asp * 0.85 + 0.5, 0.5 + 0.25 * sin( 0.3 * float( i ) + 0.05 * sceneTime ) ), 1.0 );
        float d = length( p - vec2( cx, -0.45 ) );
        col = mix( col, c * 1.2, 1.0 - smoothstep( lw * 1.2, lw * 2.0, d ) );
    }
    finish( col );
}
