#version 330 core
/*****************************************************************************\
 *                              ChairTilingZoom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHAIR TILING ZOOM: the chair tiling: an L of three squares divides into four smaller L's of half the size, which
 *  divide again without end, and the picture zooms into the corner where the pattern is the same at every scale;
 *  each chair carries the photo turned the way the chair is, so the photo lies at skew angles in every cell.
 *
 *  The zoom never jumps: after one halving the picture is the same.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the zoom (integrated; one halving per cycle)
 *    audioPhase      -> the photo's own turn in the chairs (integrated)
 *    audioSwell      -> the depth of the division that shows
 *
 *  Knobs: depthP (how deep the division shows), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float depthP; ///< Depth knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The sub-chair that holds a cell of the chair divided into four, with its box corner, its missing cell and its
 * turn.
 *
 * @param cell  The cell (0..3 each) of the doubled chair. (in)
 * @param box   The sub-chair's box corner. (out)
 * @param miss  The sub-chair's missing corner (0 lower left, 1 lower right, 2 upper left, 3 upper right). (out)
 *
 * @return
 *   True if the cell belongs to a sub-chair.
 **/
bool chairSub( ivec2 cell, out vec2 box, out int miss )
{
    box = vec2( 0.0 );
    miss = 3;
    if ( cell == ivec2( 0, 0 ) || cell == ivec2( 1, 0 ) || cell == ivec2( 0, 1 ) )
    {
        box = vec2( 0.0, 0.0 );
        miss = 3;
        return true;
    }
    if ( cell == ivec2( 0, 2 ) || cell == ivec2( 0, 3 ) || cell == ivec2( 1, 3 ) )
    {
        box = vec2( 0.0, 2.0 );
        miss = 1;
        return true;
    }
    if ( cell == ivec2( 1, 1 ) || cell == ivec2( 2, 1 ) || cell == ivec2( 1, 2 ) )
    {
        box = vec2( 1.0, 1.0 );
        miss = 3;
        return true;
    }
    if ( cell == ivec2( 2, 0 ) || cell == ivec2( 3, 0 ) || cell == ivec2( 3, 1 ) )
    {
        box = vec2( 2.0, 0.0 );
        miss = 2;
        return true;
    }
    return false;
}
/**  The picture of one state of the division: the photo in the sub-chair reached, turned as the chair is, at the
 * level its size on screen asks for, and the tile's own brightness.
 *
 * @param q     The point in the sub-chair reached, 0..2. (in)
 * @param rot   The sub-chair's turn in quarter turns. (in)
 * @param path  The code of the way down the division (the tile's own brightness). (in)
 * @param used  How many levels the division went down. (in)
 * @param f     The zoom's fraction of a level. (in)
 *
 * @return
 *   The colour.
 *
 * One function for both pictures of the level that fades in (main()): the modulation moves each number of the source
 * on its own (ShaderModScan), and written out twice only one copy moved -- the two pictures differed by it, and the
 * picture jumped whenever a level came or went (ChairTilingZoom on the review bench: the whole frame 18 % brighter
 * from one frame to the next, 03.12.2026).
 **/
vec3 chairShown( vec2 q, int rot, float path, float used, float f )
{
    float ang = 1.5707963 * float( rot ) + 0.1 * ( sceneTime * 0.3 + 3.0 * audioPhase );
    vec2  uv = rot2( ang ) * ( q - 1.0 ) * 0.5 * 0.9 + 0.5;
    return imgLod( uv, max( used - f - 1.0, 0.0 ) + 0.3 ) * ( 0.85 + 0.25 * hash21( vec2( mod( path, 877.0 ), 2.0 ) ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float run = 0.012 * sceneTime + 0.03 * audioAdvance;
    float f = fract( run );
    vec2  v = vec2( ( p.x / 1.7778 + 0.5 ) * 1.78, ( 0.5 - p.y ) * 0.98 );
    vec2  q = v * exp2( -f );
    int   rot = 0;
    float path = 0.0;
    float used = 0.0;
    // + f: the zoom's own level.  The picture zooms out by two over one turn of `run`, and at the wrap the frame
    // lies inside the first sub-chair, whose step is the identity (box 0, nothing missing but the far corner): one
    // level more before the wrap is the same picture as one level less after it.  With the depth left alone every
    // tile split in two at the wrap, once a turn (some 50 s: one jump at 10.9 times its neighbourhood on the review
    // bench, 03.12.2026, in a window that happened to hold a wrap).  The tile's key below counts the missing corner
    // from 3, so that identity steps in front leave it alone, and the photo's level follows the tile's size on
    // screen (used - f).
    float depth = 1.0 + 1.2 * clamp( depthP, 0.0, 1.0 ) + 0.6 * clamp( audioSwell, 0.0, 1.0 ) + f;
    // The deepest level of the division fades in (w_last): the picture of the level above is kept and mixed with it.
    // As `if (float(i) >= depth) break` the level came and went whole, every tile at once from one frame to the
    // next, whenever the swell carried `depth` over a whole number (02.12.2026).
    vec2  q_par = q;
    int   rot_par = 0;
    float path_par = 0.0;
    float used_par = 0.0;
    float w_last = 1.0;
    for ( int i = 0; i < 9; ++i )
    {
        float w = clamp( depth - float( i ), 0.0, 1.0 );
        if ( w <= 0.0 )
            break;
        vec2 P = q * 2.0;
        vec2 box;
        int  miss;
        if ( !chairSub( ivec2( floor( P ) ), box, miss ) )
            break;
        q_par = q;
        rot_par = rot;
        path_par = path;
        used_par = used;
        w_last = w;
        vec2 l = P - box - 1.0;
        if ( miss == 2 )
        {
            l = vec2( l.y, -l.x );
            rot += 1;
        }
        else if ( miss == 1 )
        {
            l = vec2( -l.y, l.x );
            rot += 3;
        }
        else if ( miss == 0 )
        {
            l = -l;
            rot += 2;
        }
        q = l + 1.0;
        path = path * 1.7 + float( miss ) - 3.0;
        used += 1.0;
    }
    vec3 col = chairShown( q, rot, path, used, f );
    if ( w_last < 1.0 )
        col = mix( chairShown( q_par, rot_par, path_par, used_par, f ), col, w_last );
    finish( col * 1.05 );
}
