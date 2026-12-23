
const float MtReach = 0.25; ///< Distance to the outline that the maps' alpha of 1 stands for, screen heights.
const int   MtTable = 64;   ///< The column of the maps' bottom row where the table of the parts' middles starts.

/** What is true of a whole part: its middle and its size, and how light it is. */
struct MtPart
{
    vec2  mid;   ///< Its middle, 0..1.
    float r;     ///< The distance of its farthest point from the middle, screen heights.
    float light; ///< Its mean lightness, 0..1.
};

/** How a part stands: where it is carried, how it is turned and how large it looks. */
struct MtPose
{
    vec2  off;   ///< The way from its own place, screen heights.
    float turn;  ///< The turn about its middle, radians.
    vec2  size;  ///< Its size along the two axes of the tilt, 1 = its own.
    float tilt;  ///< The direction of the tilt's first axis, radians.
    float lit;   ///< The light on it, 1 = unchanged.
    float solid; ///< How opaque it is, 0..1.
    float high;  ///< How high it floats, 0..1: how far its shadow falls beside it and how soft it is.
};

/**  The screen's width in heights.
 *
 * @return
 *   The aspect ratio.
 **/
float mtAsp()
{
    return resolution.x / resolution.y;
}

/**  A part in its own place, untouched.
 *
 * @return
 *   The resting pose.
 **/
MtPose mtRest()
{
    return MtPose( vec2( 0.0 ), 0.0, vec2( 1.0 ), 0.0, 1.0, 1.0, 0.0 );
}

/**  A texel of a scene's map of parts.
 *
 * @param b  Whether the new scene's map is meant, else the old one's. (in)
 * @param i  The texel. (in)
 *
 * @return
 *   Red and green the middle of the texel's part, blue its number / 255, alpha the distance to the outline.
 **/
vec4 mtTexel( bool b, ivec2 i )
{
    return b ? texelFetch( texPartsB, i, 0 ) : texelFetch( texPartsA, i, 0 );
}

/**  How many parts a scene has.
 *
 * @param b  Whether the new scene is meant, else the old one. (in)
 *
 * @return
 *   Their number, 2..48.
 **/
int mtCount( bool b )
{
    return int( mtTexel( b, ivec2( MtTable, 0 ) ).b * 255.0 + 0.5 );
}

/**  Reads a part from the table of its map.
 *
 * @param b  Whether the new scene is meant, else the old one. (in)
 * @param k  The part's number: they are counted from the darkest to the lightest. (in)
 *
 * @return
 *   The part.
 **/
MtPart mtPart( bool b, int k )
{
    vec4 row = mtTexel( b, ivec2( k, 0 ) );
    return MtPart( mtTexel( b, ivec2( MtTable + k, 0 ) ).rg, 1.25 * row.r + 0.01, row.b );
}

/**  The distance of a place to the nearest outline.
 *
 * @param b  Whether the new scene is meant, else the old one. (in)
 * @param p  The place, 0..1. (in)
 *
 * @return
 *   The distance in screen heights, at most MtReach.
 **/
float mtDist( bool b, vec2 p )
{
    vec2  z = vec2( textureSize( texPartsA, 0 ) );
    vec2  u = clamp( p, 1.5 / z, 1.0 - 0.5 / z );
    float a = b ? textureLod( texPartsB, u, 0.0 ).a : textureLod( texPartsA, u, 0.0 ).a;
    return a * MtReach;
}

/**  How many pixels of the screen one texel of the maps is high: the factor that makes an outline one pixel wide.
 *
 * @return
 *   The factor, at least 1.
 **/
float mtSharp()
{
    return max( 1.0, resolution.y / float( textureSize( texPartsA, 0 ).y ) );
}

/**  The four texels of a map around a place: which parts meet there, and how much of the place each one has.
 *
 * @param b   Whether the new scene is meant, else the old one. (in)
 * @param p   The place, 0..1. (in)
 * @param id  The numbers of the four parts (mostly one and the same). (out)
 * @param w   Their shares, together 1, the border between two parts a pixel or two wide. (out)
 **/
void mtAround( bool b, vec2 p, out ivec4 id, out vec4 w )
{
    ivec2 z = textureSize( texPartsA, 0 );
    vec2  g = clamp( p, vec2( 0.0 ), vec2( 1.0 ) ) * vec2( z ) - 0.5;
    ivec2 i = ivec2( floor( g ) );
    vec2  f = g - vec2( i );
    ivec2 lo = ivec2( 0, 1 ), hi = z - 1; // the bottom row is the table
    vec4  n = vec4( mtTexel( b, clamp( i, lo, hi ) ).b, mtTexel( b, clamp( i + ivec2( 1, 0 ), lo, hi ) ).b,
                    mtTexel( b, clamp( i + ivec2( 0, 1 ), lo, hi ) ).b, mtTexel( b, clamp( i + ivec2( 1, 1 ), lo, hi ) ).b );
    id = ivec4( n * 255.0 + 0.5 );
    w = vec4( ( 1.0 - f.x ) * ( 1.0 - f.y ), f.x * ( 1.0 - f.y ), ( 1.0 - f.x ) * f.y, f.x * f.y );
}

/**  How much of a place a part covers.
 *
 * @param b     Whether the part is one of the new scene, else of the old one. (in)
 * @param k     The part's number. (in)
 * @param p     The place in the scene's own picture, 0..1. (in)
 * @param grow  0 its exact outline .. 1 half a texel more all round: a part that has only just come loose leaves no
 *              seam behind. (in)
 *
 * @return
 *   0 outside, 1 inside, the outline smooth.
 **/
float mtCover( bool b, int k, vec2 p, float grow )
{
    vec2 px = 0.5 / resolution;
    vec2 in_ = smoothstep( -px, px, p ) * smoothstep( -px, px, 1.0 - p );
    if ( in_.x * in_.y <= 0.0 )
        return 0.0;
    ivec4 id;
    vec4  w;
    mtAround( b, p, id, w );
    float m = dot( w, vec4( equal( id, ivec4( k ) ) ) );
    return clamp( ( m - 0.5 ) * mtSharp() + 0.5 + 0.5 * grow, 0.0, 1.0 ) * in_.x * in_.y;
}

/**  The picture of a scene at a place.
 *
 * @param b  Whether the new scene is meant, else the old one. (in)
 * @param p  The place, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec4 mtLook( bool b, vec2 p )
{
    return b ? textureLod( tex1, p, 0.0 ) : textureLod( tex0, p, 0.0 );
}

/**  Where a part's own time stands: the parts start one after another, each takes the same share of the fade.
 *
 * @param d    The progress of the fade, 0..1. (in)
 * @param ord  The part's turn, 0 the first .. 1 the last. (in)
 * @param len  The share of the fade one part takes. (in)
 *
 * @return
 *   0 before its start .. 1 when it is done.
 **/
float mtTime( float d, float ord, float len )
{
    return clamp( ( d - clamp( ord, 0.0, 1.0 ) * ( 1.0 - len ) ) / len, 0.0, 1.0 );
}

/**  A way with a soft start and a soft end.
 *
 * @param t  The time, 0..1. (in)
 *
 * @return
 *   The way, 0..1.
 **/
float mtEase( float t )
{
    return t * t * t * ( t * ( t * 6.0 - 15.0 ) + 10.0 );
}

/**  A number of a part's own.
 *
 * @param k  The part. (in)
 * @param s  Which number. (in)
 *
 * @return
 *   0..1, always the same for the same two.
 **/
float mtHash( int k, float s )
{
    return hash21( vec2( float( k ) * 0.731 + 0.17, s * 1.37 + 0.29 ) );
}

/**  The place in the scene's own picture that a carried part shows at a place of the screen.
 *
 * @param q  The part. (in)
 * @param m  Its pose. (in)
 * @param p  The place on the screen, 0..1. (in)
 *
 * @return
 *   The place in the picture the part was cut from, 0..1.
 **/
vec2 mtSource( MtPart q, MtPose m, vec2 p )
{
    vec2  a = vec2( mtAsp(), 1.0 );
    vec2  s = ( p - q.mid ) * a - m.off;
    float c = cos( m.turn ), n = sin( m.turn );
    s = vec2( c * s.x + n * s.y, c * s.y - n * s.x );
    c = cos( m.tilt );
    n = sin( m.tilt );
    s = vec2( c * s.x + n * s.y, c * s.y - n * s.x ) / max( m.size, vec2( 1e-3 ) );
    s = vec2( c * s.x - n * s.y, c * s.y + n * s.x );
    return q.mid + s / a;
}

/**  Lays a carried part over a picture, its shadow first.
 *
 * @param col  The picture so far. (in,out)
 * @param b    Whether the part is one of the new scene, else of the old one. (in)
 * @param k    The part's number. (in)
 * @param q    The part. (in)
 * @param m    Its pose. (in)
 * @param p    The place on the screen, 0..1. (in)
 **/
void mtLay( inout vec4 col, bool b, int k, MtPart q, MtPose m, vec2 p )
{
    vec2  a = vec2( mtAsp(), 1.0 );
    float big = q.r * max( m.size.x, m.size.y );
    if ( m.solid <= 0.0 || length( ( p - q.mid ) * a - m.off ) > big + 0.08 * m.high + 0.004 )
        return;
    if ( m.high > 0.0 )
    {
        vec2  o = vec2( -0.035, 0.05 ) * m.high; // the light comes from the upper left
        vec2  s = mtSource( q, m, p + o / a );
        float c = mtCover( b, k, s, 0.0 );
        if ( c > 0.0 )
            col.rgb *= 1.0 - 0.55 * m.solid * smoothstep( 0.0, 0.25, m.high ) * c
                             * smoothstep( 0.0, 0.012 + 0.05 * m.high, mtDist( b, s ) );
    }
    vec2  s = mtSource( q, m, p );
    float c = mtCover( b, k, s, 1.0 - smoothstep( 0.0, 0.05, m.high ) ) * m.solid;
    if ( c > 0.0 )
        col = mix( col, vec4( mtLook( b, s ).rgb * m.lit, 1.0 ), c );
}

/**  Where the time of one part stands (each transition has its own).
 *
 * @param b  Whether the part is one of the new scene, else of the old one. (in)
 * @param k  The part's number. (in)
 * @param d  The progress of the fade, 0..1. (in)
 *
 * @return
 *   0 before the part starts .. 1 when it is done.
 **/
float mtTimeOf( bool b, int k, float d );

/**  How much of a place belongs to parts that have not started yet, and how much to parts that are done.
 *
 * @param b  Whether the new scene's parts are meant, else the old one's. (in)
 * @param p  The place, 0..1. (in)
 * @param d  The progress of the fade, 0..1. (in)
 *
 * @return
 *   x: the share that still rests, y: the share that is done; the outlines between them smooth.
 **/
vec2 mtStill( bool b, vec2 p, float d )
{
    ivec4 id;
    vec4  w;
    mtAround( b, p, id, w );
    float t = mtTimeOf( b, id.x, d );
    if ( all( equal( id, ivec4( id.x ) ) ) )
        return vec2( t <= 0.0 ? 1.0 : 0.0, t >= 1.0 ? 1.0 : 0.0 );
    vec4 tt = vec4( t, mtTimeOf( b, id.y, d ), mtTimeOf( b, id.z, d ), mtTimeOf( b, id.w, d ) );
    vec2 s = vec2( dot( w, vec4( lessThanEqual( tt, vec4( 0.0 ) ) ) ), dot( w, vec4( greaterThanEqual( tt, vec4( 1.0 ) ) ) ) );
    return clamp( ( s - 0.5 ) * mtSharp() + 0.5, 0.0, 1.0 );
}

/**  What shows where the parts of both scenes are away: the two scenes out of focus, at half their light.
 *
 * @param p  The place, 0..1. (in)
 * @param d  The progress of the fade, 0..1. (in)
 *
 * @return
 *   The ground.
 **/
vec4 mtGround( vec2 p, float d )
{
    float r = 0.03 * resolution.y;
    return vec4( 0.5 * mix( trBlurA( p, r ).rgb, trBlurB( p, r ).rgb, smoothstep( 0.25, 0.75, d ) ), 1.0 );
}
