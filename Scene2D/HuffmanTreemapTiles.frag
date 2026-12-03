#version 330 core
/*****************************************************************************\
 *                              HuffmanTreemapTiles.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HUFFMAN TREEMAP TILES: a treemap of the photo: the area is cut into rectangles whose size follows how frequent
 *  the colour is (here: how bright), and the cutting wanders slowly between even and weighted halves; the picture
 *  is a tiling of seven levels of cuts, each rectangle in the colour of its own place.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the cuts' positions wander with the harmony (integrated)
 *    audioSwell       -> how strongly the cuts follow the brightness
 *
 *  Knobs: sizeP (the depth of the cutting), hueP.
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
    vec2  fc = gl_FragCoord.xy;
    vec2  q = fc / resolution;
    float asp = resolution.x / resolution.y;
    vec2  lo = vec2( 0.0 );
    vec2  hi = vec2( 1.0 );
    vec2  even = vec2( asp, 1.0 ); // the rectangle's size if every cut were even
    float follow = 0.45 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    int   maxd = 5 + int( floor( 2.99 * clamp( sizeP, 0.0, 1.0 ) ) );
    for ( int d = 0; d < 8; ++d )
    {
        if ( d >= maxd )
            break;
        // Which way a level cuts goes by the even halving (the size the rectangle has without the wandering), so it
        // is fixed for the level.  By the rectangle's own shape it flipped whenever the wandering cuts carried a
        // rectangle across the square, and everything inside it was laid out anew in one frame (11 to 18 times the
        // neighbourhood on the rechecks of the catalogue bench, 03.12.2026).
        bool vert = even.x >= even.y;
        even *= vert ? vec2( 0.5, 1.0 ) : vec2( 1.0, 0.5 );
        float fd = float( d );
        vec2  ext = hi - lo;
        float lod = max( 0.0, 5.5 - fd * 0.9 );
        vec2  m1, m2;
        if ( vert )
        {
            m1 = vec2( lo.x + 0.25 * ext.x, lo.y + 0.5 * ext.y );
            m2 = vec2( lo.x + 0.75 * ext.x, lo.y + 0.5 * ext.y );
        }
        else
        {
            m1 = vec2( lo.x + 0.5 * ext.x, lo.y + 0.25 * ext.y );
            m2 = vec2( lo.x + 0.5 * ext.x, lo.y + 0.75 * ext.y );
        }
        float l1 = luma( imgLod( ( m1 - 0.5 ) * vec2( asp, 1.0 ) * 0.85 + 0.5, lod ) );
        float l2 = luma( imgLod( ( m2 - 0.5 ) * vec2( asp, 1.0 ) * 0.85 + 0.5, lod ) );
        float sw = ( 0.15 + l1 ) / ( 0.3 + l1 + l2 );
        float s = mix( 0.5, clamp( sw, 0.28, 0.72 ), follow );
        s += 0.1 * sin( 0.08 * audioHarmAdvance * ( 1.0 + 0.3 * fd ) + 1.7 * fd + 0.05 * sceneTime );
        s = clamp( s, 0.2, 0.8 );
        if ( vert )
        {
            float mid = lo.x + s * ext.x;
            if ( q.x < mid )
                hi.x = mid;
            else
                lo.x = mid;
        }
        else
        {
            float mid = lo.y + s * ext.y;
            if ( q.y < mid )
                hi.y = mid;
            else
                lo.y = mid;
        }
    }
    vec2  cen = 0.5 * ( lo + hi );
    vec2  ext = hi - lo;
    vec3  c = imgLod( ( cen - 0.5 ) * vec2( asp, 1.0 ) * 0.85 + 0.5,
                      max( 0.0, log2( min( ext.x * asp, ext.y ) * 270.0 / 2.0 ) ) );
    vec2  dm = min( q - lo, hi - q ) * resolution / ( resolution.y / 270.0 );
    float edge = smoothstep( 0.0, 1.6, min( dm.x, dm.y ) );
    finish( c * ( 0.2 + 0.8 * edge ) * 1.15 );
}
