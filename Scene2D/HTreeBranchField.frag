#version 330 core
/*****************************************************************************\
 *                              HTreeBranchField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  H TREE BRANCH FIELD: the H tree: a fractal of H shapes, each smaller and turned, that fills a surface; the
 *  picture shows a field of H trees in which the photo flows.
 *
 *  The plane is folded into one quadrant, the cross bar and the four ends of the H are drawn, and the plane is
 *  mapped to the next, smaller H at one of the ends; seven levels, with the photo running along the lines.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread  -> the dividing ratio of the branches (smoothed)
 *    audioAdvance -> the photo flows along the lines (integrated)
 *
 *  Knobs: sizeP (the thickness of the lines), hueP.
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
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP() * 1.6;
    float ratio = 0.7071 + 0.1 * ( clamp( audioSpread, 0.0, 1.0 ) - 0.5 );
    float lw = 0.012 + 0.018 * clamp( sizeP, 0.0, 1.0 );
    vec2  q = p;
    float scale = 1.0;
    float dmin = 1e3;
    float lvl_best = 0.0;
    for ( int i = 0; i < 7; ++i )
    {
        q = abs( q );
        float d1 = sdSeg( q, vec2( 0.0, 0.0 ), vec2( 0.5, 0.0 ) );
        float d2 = sdSeg( q, vec2( 0.5, 0.0 ), vec2( 0.5, 0.5 ) );
        float d = min( d1, d2 ) * scale;
        if ( d < dmin )
        {
            dmin = d;
            lvl_best = float( i );
        }
        q = vec2( q.y, q.x ) - vec2( 0.5, 0.5 );
        q = vec2( q.y, -q.x ) / ratio;
        q = rot2( 0.0 ) * q;
        scale *= ratio;
    }
    float w = lw * ( 1.0 + 0.0 * lvl_best );
    float line = 1.0 - smoothstep( w * 0.4, w, dmin * 1.0 );
    vec2  fl = p + vec2( 0.3, 0.1 ) * ( 0.03 * audioAdvance + 0.04 * sceneTime );
    vec3  c = imgLod( fl * 0.5 * 0.85 + 0.5, 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.4 );
    vec3 bg = imgLod( p * 0.5 * 0.85 + 0.5, 2.0 ) * 0.2;
    finish( bg + c * line * 1.6 + c * exp( -dmin * 30.0 ) * 0.25 );
}
