#version 330 core
/*****************************************************************************\
 *                              PhotoWorlds.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHOTO WORLDS: what the scenes see that work on the photo as a picture.
 *
 *  Many a scene draws its waves, its glass, its threads on the photo and shows for the rest the photo as it is.
 *  For these the program does not hand out the photo but this picture of it (Source/LiveChamber.h,
 *  Engine/photo_worlds.tsv): the photo seen through mirrors, wells and round worlds that travel through it.
 *  Thirteen worlds, each with proportions of its own on every visit: wedge, triangles, the well, two wells, circles
 *  that touch, the hyperbolic glide, a disc of the curved world, the ball of mirrors, ellipses, turning stars,
 *  petals in groups, a field laid over a ball that rolls, and a shaft without an end.
 *
 *  All of them keep every angle, so that the photo stays sharp and undistorted in every piece.
 *
 *  Audio Reactivity (structure, not only light):
 *    sceneAdvance, audioHarmAdvance -> the way through the photo and through the world (integrated)
 *    audioPhase                     -> the chamber turns behind the mirrors (integrated)
 *    the drums, the bands           -> the form of what lies in the chamber: it swells, twists and frets
 *    (mirrorPlay())
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;             ///< Seconds since this scene was activated.
uniform float sceneAdvance;          ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;          ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                     ///< backwards).
uniform float audioLevel;            ///< Overall loudness, 0..1.
uniform float audioValence;          ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;            ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSnare;            ///< Snare envelope, 0..1.
uniform float audioHat;              ///< Hi-hat / cymbal onset envelope, 0..1.
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).
uniform vec3 startSeed; ///< Three random numbers of this activation (seed1 .. seed3 of the formulas): neither the music
                        ///< nor the " "modulation moves them, as they move the knobs.

uniform float hueP; ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
uniform sampler2D texEndless0; ///< The photo in tex0 with its surroundings
uniform sampler2D texEndless1; ///< The photo in tex1 with its surroundings
uniform vec4      endlessAmt;  ///< How much of its tile each of the four shows, 0 (mirrored at the edge) .. 1

/**  The photo t at uv, e its tile and on how much of that it shows.
 *
 * @param t    The photo. (in)
 * @param e    Its tile of 2 x 2 photos. (in)
 * @param on   How much of that it shows, 0..1. (in)
 * @param uv   The point. (in)
 * @param lod  The mip level. (in)
 *
 * @return
 *   The colour, and the depth map (w).
 **/
vec4 photoTap( sampler2D t, sampler2D e, float on, vec2 uv, float lod )
{
    float w = on;
    vec4  c = vec4( 0.0 );
    if ( w < 1.0 )
        c = textureLod( t, mirrorUV( uv ), lod ) * ( 1.0 - w );
    if ( w > 0.0 )
        c += textureLod( e, 0.5 * uv, lod ) * w;
    return c;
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
    return ( interpolation * photoTap( tex0, texEndless0, endlessAmt.x, uv, lod )
             + ( 1.0 - interpolation ) * photoTap( tex1, texEndless1, endlessAmt.y, uv, lod ) )
        .rgb;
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

/**  The photo at a mip level, as imgLod() gives it, read only from the one photo that shows while the two do not
 * cross-fade.
 *
 * @param p  The place on the photo. (in)
 * @param l  The level. (in)
 *
 * @return
 *   The colour.
 **/
vec3 mirrorTap( vec2 p, float l )
{
    if ( interpolation >= 1.0 )
        return photoTap( tex0, texEndless0, endlessAmt.x, p, l ).rgb;
    if ( interpolation <= 0.0 )
        return photoTap( tex1, texEndless1, endlessAmt.y, p, l ).rgb;
    return imgLod( p, l );
}

// ---- exact mirrors: the kaleidoscopes ----
// A ray is a vec4: xy the place it has come to, z how much a small step on the screen has grown on the way, w the
// reflections it took.  Every map here is a reflection, a turn, a shift, a zoom or an inversion in a circle; all of
// them keep angles and shapes, so the one number z gives the photo's mip level exactly (mirrorPhoto()) and no
// derivative has to be taken, which would break at every mirror.  "mirror" stands in every name because the modulation
// of a shader's numbers leaves such functions alone (Source/ShaderModScan.h, helperFunc()): mirrors at moved angles
// close to no pattern. What the library asks the photo as a whole goes through mirrorTap(), which stands in front of
// it: gen.py gives the scenes theirs, kaleido_lib.glsl the pass of the 2D chain lab.

/**  Zooms, turns and shifts a ray.
 *
 * @param r  The ray. (in)
 * @param k  The zoom: above 1 the picture becomes smaller. (in)
 * @param a  The turn in radians. (in)
 * @param c  The shift, after the zoom. (in)
 *
 * @return
 *   The ray.
 **/
vec4 mirrorMove( vec4 r, float k, float a, vec2 c )
{
    return vec4( k * ( rot2( a ) * r.xy ) + c, r.z * k, r.w );
}

/**  Reflects a place in a line through the origin if it lies behind it.
 *
 * @param p  The place. (in)
 * @param n  The line's normal, of length 1, towards the side that stays. (in)
 *
 * @return
 *   The place in front of the line.
 **/
vec2 mirrorAcross( vec2 p, vec2 n )
{
    return p - 2.0 * min( dot( p, n ), 0.0 ) * n;
}

/**  Two mirrors that meet in the origin at a whole fraction of a half turn: a rosette of n petals.
 *
 * @param r  The ray. (in)
 * @param n  The petals, a whole number: the mirrors stand at pi / n. (in)
 *
 * @return
 *   The ray between the mirrors: at an angle of 0 (the one mirror, along +x) .. pi / n (the other one).
 *
 * The angle is folded, never cut: atan() jumps by a whole turn left of the origin, a multiple of the pair of sectors,
 * and the fold gives the same place on both sides of the jump.
 **/
vec4 mirrorWedge( vec4 r, float n )
{
    float a = 3.14159265 / n, u = abs( mod( atan( r.y, r.x ) + a, 2.0 * a ) - a );
    return vec4( length( r.xy ) * vec2( cos( u ), sin( u ) ), r.z, r.w );
}

/**  A rosette whose number of petals changes without a seam: new petals open out of a mirror like a fan.
 *
 * @param r  The ray. (in)
 * @param m  How many places new petals open at, a whole number: the symmetry that stays all the time. (in)
 * @param g  The full petals between two such places, a whole number. (in)
 * @param b  How far the new petals have opened, 0..1. (in)
 *
 * @return
 *   The ray between the mirrors: at an angle of 0 .. pi / (m * (g + b)).
 *
 * The full turn is parted into m equal groups; each has g full petals and, in its outer corner, one that is b of a full
 * one wide.  Every border between two sectors is a mirror with the same edge of the picture on both sides, whatever b
 * is: 0..a | a..0 | 0..a | a..0 | 0..ba | ba..0 | 0..a ...  From b = 0 to 1 the rosette goes from m * g to m * (g + 1)
 * petals.
 **/
vec4 mirrorFan( vec4 r, float m, float g, float b )
{
    float s = 3.14159265 / m, a = s / ( g + b );
    float f = abs( mod( atan( r.y, r.x ) + s, 2.0 * s ) - s ); // 0 in a group's middle .. s where the new petal opens
    float u = a - abs( mod( g * a - f, 2.0 * a ) - a );        // the last full petal ends at g * a
    return vec4( length( r.xy ) * vec2( cos( u ), sin( u ) ), r.z, r.w );
}

/**  Three mirrors: the tube whose field has no end.
 *
 * @param r     The ray. (in)
 * @param kind  The triangle, 0..2. (in)
 * @param d     The triangle's height (0) or its short side from the origin (1, 2): the mirrors' distance. (in)
 *
 * @return
 *   The ray in the triangle with a corner in the origin; its reflections are the mirrors between the origin's star
 *   and the place, so they are the same all round the star.
 *
 * The three triangles that close to a pattern of the plane: 0  60-60-60 degrees: three kinds of stars of six 1
 * 45-45-90 degrees: stars of eight and of four 2  30-60-90 degrees: stars of twelve, of six and of four
 **/
vec4 mirrorTriangle( vec4 r, int kind, float d )
{
    vec2 p = r.xy / d;
    if ( kind == 1 )
    {
        float n = floor( abs( p.x ) ) + floor( abs( p.y ) ) + floor( 0.5 * abs( p.x + p.y ) )
                  + floor( 0.5 * abs( p.x - p.y ) );
        p = abs( mod( p + 1.0, 2.0 ) - 1.0 );
        return vec4( d * ( p.y > p.x ? p.yx : p ), r.z, r.w + n );
    }
    vec3  u = abs( vec3( p.x, dot( p, vec2( 0.5, 0.8660254 ) ), dot( p, vec2( -0.5, 0.8660254 ) ) ) );
    float n = floor( u.x ) + floor( u.y ) + floor( u.z );
    // the honeycomb of the shifts: the nearest centre
    const vec2 C = vec2( 2.0, 3.4641016 );
    vec2       a = mod( p + 0.5 * C, C ) - 0.5 * C, b = mod( p, C ) - 0.5 * C;
    p = dot( a, a ) < dot( b, b ) ? a : b;
    p.x = abs( p.x );
    if ( kind == 0 )
    {
        p = mirrorAcross( p, vec2( 0.5, -0.8660254 ) );
        p = mirrorAcross( p, vec2( 0.5, 0.8660254 ) );
        return vec4( d * p, r.z, r.w + n );
    }
    vec3 v = abs( vec3( r.y, dot( r.xy, vec2( 0.8660254, 0.5 ) ), dot( r.xy, vec2( 0.8660254, -0.5 ) ) ) )
             / ( 1.7320508 * d );
    n += floor( v.x ) + floor( v.y ) + floor( v.z );
    p.y = abs( p.y );
    p = mirrorAcross( p, vec2( 0.8660254, -0.5 ) );
    p = mirrorAcross( p, vec2( 0.5, -0.8660254 ) );
    return vec4( d * p, r.z, r.w + n );
}

/**  The tube's axis in a triangle of mirrorTriangle(): the point with the smallest circle round it that holds the
 * triangle.
 *
 * @param kind  The triangle, 0..2. (in)
 * @param d     Its size, as given to mirrorTriangle(). (in)
 *
 * @return
 *   xy the point, z the circle's radius.
 **/
vec3 mirrorAxis( int kind, float d )
{
    return d * ( kind == 0 ? vec3( 0.6666667, 0.0, 0.6666667 ) : kind == 1 ? vec3( 0.5, 0.5, 0.7071068 )
                                                                           : vec3( 0.5, 0.2886751, 0.5773503 ) );
}

/**  Carries a ray across one of the three plain worlds without bending it: the sphere (seen from its pole:
 * stereographic projection), the plane, the hyperbolic plane (the unit disc).
 *
 * @param r     The ray. (in)
 * @param curv  The world: 1 sphere, 0 plane, -1 hyperbolic plane. (in)
 * @param u     The direction, of length 1. (in)
 * @param a     How far, in the world's own length (on the sphere 2 pi is a whole turn). (in)
 *
 * @return
 *   The ray.
 *
 * A turn of the sphere, a shift of the plane, a glide along a straight line of the hyperbolic plane; each keeps every
 * distance of its world.
 **/
vec4 mirrorCarry( vec4 r, float curv, vec2 u, float a )
{
    if ( abs( curv ) < 0.5 )
        return vec4( r.xy + a * u, r.zw );
    float c = curv > 0.0 ? cos( 0.5 * a ) : cosh( 0.5 * a ), s = curv > 0.0 ? sin( 0.5 * a ) : sinh( 0.5 * a );
    vec2  z = r.xy, n = c * z + s * u;
    vec2  w = vec2( c - curv * s * dot( u, z ), -curv * s * ( u.x * z.y - u.y * z.x ) ); // c - curv * s * conj(u) * z
    float l = max( dot( w, w ), 1e-12 );
    return vec4( vec2( dot( n, w ), n.y * w.x - n.x * w.y ) / l, r.z / l, r.w );
}

/**  Three mirrors at pi / 2, pi / p and pi / q: the sphere, the plane or the hyperbolic plane laid out with stars of
 * p and of q petals, whichever the angles make it.
 *
 * @param r  The ray, in units of the middle tile's inner radius (mirrorWorldSize() of the world's own). (in)
 * @param p  The petals round the origin, a whole number from 3. (in)
 * @param q  The petals round the other corners, a whole number from 3. (in)
 *
 * @return
 *   The ray in the triangle at the origin, between the angles 0 and pi / p; its reflections count the tiles between
 *   the middle one and the place.
 *
 * The corner with the p petals is the origin.  A mirror of a round world is a circle on the flat screen, so the third
 * mirror is an inversion.
 **/
vec4 mirrorWorld( vec4 r, float p, float q )
{
    float a = 3.14159265 / p, sp = sin( a ), cq = cos( 3.14159265 / q ), k = cq * cq - sp * sp;
    float s = sqrt( max( abs( k ), 1e-9 ) ), x = k > 0.0 ? ( cq - sp ) / s : ( sp - cq ) / s; // the inner radius in the
                                                                                              // world's own
    float c = ( k > 0.0 ? cq : -cq ) / ( s * x ), R2 = sp * sp / ( s * s * x * x );           // the third mirror
    for ( int i = 0; i < 28; ++i )
    {
        float u = abs( mod( atan( r.y, r.x ) + a, 2.0 * a ) - a );
        r.xy = length( r.xy ) * vec2( cos( u ), sin( u ) );
        if ( abs( k ) < 1e-4 )
        { // the plane: the third mirror is straight
            if ( r.x <= 1.0 )
                break;
            r.x = 2.0 - r.x;
        }
        else
        {
            vec2  d = r.xy - vec2( c, 0.0 );
            float l = dot( d, d );
            if ( k > 0.0 ? l >= R2 : l <= R2 )
                break;
            float f = R2 / max( l, 1e-12 );
            r.xy = vec2( c, 0.0 ) + f * d;
            r.z *= f;
        }
        r.w += 1.0;
    }
    return r;
}

/**  The inner radius of the middle tile of mirrorWorld() in the world's own measure (the unit disc, the sphere's
 * stereographic picture, the plane).
 *
 * @param p  The petals round the origin. (in)
 * @param q  The petals round the other corners. (in)
 *
 * @return
 *   The radius; 1 for a plane, whose size is free.
 **/
float mirrorWorldSize( float p, float q )
{
    float sp = sin( 3.14159265 / p ), cq = cos( 3.14159265 / q ), k = cq * cq - sp * sp;
    return abs( k ) < 1e-4 ? 1.0 : abs( cq - sp ) / sqrt( abs( k ) );
}

/**  The tube's axis in the triangle of mirrorWorld(): the middle of its longest side, with the circle that holds it.
 *
 * @param p  The petals round the origin. (in)
 * @param q  The petals round the other corners. (in)
 *
 * @return
 *   xy the point, z the circle's radius, in units of the tile's inner radius.
 **/
vec3 mirrorWorldAxis( float p, float q )
{
    float a = 3.14159265 / p, h = 1.0 / ( tan( a ) * tan( 3.14159265 / q ) ), w = mirrorWorldSize( p, q );
    float v = abs( h - 1.0 ) < 1e-4 ? 1.0 / cos( a ) : sqrt( abs( h - 1.0 ) / ( h + 1.0 ) ) / w; // the far corner's
                                                                                                 // distance
    return 0.5 * v * vec3( cos( a ), sin( a ), 1.0 );
}

/**  How long the straight line through the middles of the tiles of a hyperbolic mirrorWorld() is before it repeats
 * itself.
 *
 * @param p  The petals round the origin. (in)
 * @param q  The petals round the other corners. (in)
 *
 * @return
 *   The period in hyperbolic length.
 *
 * It runs from the origin through the middle of a side.  Where a mirror crosses it at a right angle it turns back into
 * itself, and two such places next to each other are half a period apart: the tile's middle and its side's for an even
 * p, the side's middle and the next corner's or side's for an odd one.
 **/
float mirrorWorldPeriod( float p, float q )
{
    float a = 3.14159265 / p, b = 3.14159265 / q;
    float inner = acosh( cos( b ) / sin( a ) );
    if ( mod( p, 2.0 ) < 0.5 )
        return 2.0 * inner;
    float outer = acosh( 1.0 / ( tan( a ) * tan( b ) ) );
    return 2.0 * ( inner + outer + ( mod( q, 2.0 ) < 0.5 ? 0.0 : acosh( cos( a ) / sin( b ) ) ) );
}

/**  A way along the ribbon's middle line, folded at the two nearest places where a mirror crosses the line at a right
 * angle.
 *
 * @param x  The way in hyperbolic length. (in)
 * @param p  The petals round the origin. (in)
 * @param q  The petals round the other corners. (in)
 *
 * @return
 *   The place on the half period that ends at the middle of the origin tile's side.
 *
 * The way may be as long as it likes, and the place stays near the origin, where the numbers are exact.  The fold is a
 * reflection of the world itself: it changes neither the pattern nor, on either side of the fold, how many mirrors
 * mirrorWorld() counts.  A mod() over the period kept the pattern, too, but for an odd p the two ends of a period lie a
 * different number of tiles from the origin, and the row's light stepped there: a line across the picture.
 **/
float mirrorGlide( float x, float p, float q )
{
    float full = mirrorWorldPeriod( p, q ), side = acosh( cos( 3.14159265 / q ) / sin( 3.14159265 / p ) );
    return side - 0.5 * full + abs( mod( x - side, full ) - 0.5 * full );
}

/**  The hyperbolic plane as an endless ribbon: from the ribbon to the unit disc.
 *
 * @param r  The ray on the ribbon: x the way along the line in hyperbolic length, y -pi/2 .. pi/2 its two far
 *           edges. (in)
 *
 * @return
 *   The ray in the unit disc.
 *
 * Along the ribbon's middle runs a straight line of the hyperbolic plane; a glide along it is a plain shift of the
 * ribbon.
 **/
vec4 mirrorRibbon( vec4 r )
{
    float d = cosh( r.x ) + cos( r.y );
    return vec4( vec2( sinh( r.x ), sin( r.y ) ) / d, r.z / d, r.w );
}

/**  The way into a well: circles round the middle become upright lines, rays from it level ones; growing by a factor
 * becomes a shift.
 *
 * @param r  The ray. (in)
 * @param t  The shift of the pattern that a whole turn round the middle amounts to: the pattern of the plane closes
 *           round the well only if this is one of its own shifts. (in)
 *
 * @return
 *   The ray on the plane of the pattern.
 **/
vec4 mirrorWell( vec4 r, vec2 t )
{
    float l = max( length( r.xy ), 1e-5 );
    vec2  w = vec2( log( l ), atan( r.y, r.x ) ), k = vec2( t.y, -t.x ) / 6.2831853; // k * (2 pi i) = t
    return vec4( k.x * w.x - k.y * w.y, k.x * w.y + k.y * w.x, r.z * length( k ) / l, r.w );
}

/**  The way from one well into another: what grows out of the one shrinks into the other.
 *
 * @param r  The ray. (in)
 * @param c  Half the distance of the two wells, at -c and +c on the level line. (in)
 * @param t  The shift of the pattern that a whole turn round a well amounts to (mirrorWell()). (in)
 *
 * @return
 *   The ray on the plane of the pattern.
 **/
vec4 mirrorTwoWells( vec4 r, float c, vec2 t )
{
    vec2  u = r.xy + vec2( c, 0.0 ), v = r.xy - vec2( c, 0.0 );
    float m = max( dot( v, v ), 1e-9 ), l = max( dot( u, u ), 1e-9 );
    // (z + c) / (z - c), whose size grows along the way and whose angle is the turn
    vec2 q = vec2( dot( u, v ), u.y * v.x - u.x * v.y ) / m;
    return mirrorWell( vec4( q, r.z * 2.0 * c / m, r.w ), t );
}

/**  Round mirrors that touch: a ring of n of them, one inside the ring and one round it.
 *
 * @param r  The ray; the centres of the ring's mirrors lie at distance 1 from the origin, one on +x. (in)
 * @param n  The mirrors in the ring, a whole number from 3. (in)
 *
 * @return
 *   The ray in one of the two gaps between the mirrors, at an angle of 0 .. pi / n: the inner gap below the radius
 *   cos(pi / n), the outer one above it.
 *
 * Each shows all the others, and itself in them, without end.
 **/
vec4 mirrorRing( vec4 r, float n )
{
    float a = 3.14159265 / n, s = sin( a ), i2 = ( 1.0 - s ) * ( 1.0 - s ), o2 = ( 1.0 + s ) * ( 1.0 + s );
    for ( int i = 0; i < 30; ++i )
    {
        float u = abs( mod( atan( r.y, r.x ) + a, 2.0 * a ) - a ), l = max( dot( r.xy, r.xy ), 1e-12 ), f;
        r.xy = sqrt( l ) * vec2( cos( u ), sin( u ) );
        vec2  d = r.xy - vec2( 1.0, 0.0 );
        float m = max( dot( d, d ), 1e-12 );
        if ( l < i2 )
        {
            f = i2 / l;
            r.xy *= f;
        }
        else if ( l > o2 )
        {
            f = o2 / l;
            r.xy *= f;
        }
        else if ( m < s * s )
        {
            f = s * s / m;
            r.xy = vec2( 1.0, 0.0 ) + f * d;
        }
        else
            break;
        r.z *= f;
        r.w += 1.0;
    }
    return r;
}

/**  Three mirrors that meet in a point, as in a tube that narrows: a direction seen in them.
 *
 * @param d  The direction. (in)
 * @param p  The group, 3, 4 or 5. (in)
 * @param n  Returns the reflections. (out)
 *
 * @return
 *   The direction between the mirrors: x >= 0, y >= 0 and in front of the third one; its corners are
 *   mirrorCorner().
 *
 * The groups of the solids: 3 tetrahedron, 4 cube and octahedron, 5 dodecahedron and icosahedron.
 **/
vec3 mirrorSolid( vec3 d, float p, out float n )
{
    float c = cos( 3.14159265 / p );
    vec3  m = vec3( -0.5, -c, sqrt( 0.75 - c * c ) );
    n = 0.0;
    for ( int i = 0; i < 5; ++i )
    {
        n += ( d.x < 0.0 ? 1.0 : 0.0 ) + ( d.y < 0.0 ? 1.0 : 0.0 );
        d.xy = abs( d.xy );
        float b = dot( d, m );
        if ( b < 0.0 )
        {
            d -= 2.0 * b * m;
            n += 1.0;
        }
    }
    return d;
}

/**  The three corners between the mirrors of mirrorSolid().
 *
 * @param p  The group, 3, 4 or 5. (in)
 * @param i  The corner: 0 where 2 petals meet, 1 where 3 meet, 2 where p meet. (in)
 *
 * @return
 *   The corner's direction, of length 1.
 **/
vec3 mirrorCorner( float p, int i )
{
    float c = cos( 3.14159265 / p ), s = sqrt( 0.75 - c * c );
    return i == 0 ? vec3( 0.0, 0.0, 1.0 ) : normalize( i == 1 ? vec3( 0.0, s, c ) : vec3( s, 0.0, 0.5 ) );
}

/**  The photo's mean colour (both photos while they cross-fade); a scene asks once and hands it on.
 *
 * @return
 *   The colour.
 **/
vec3 mirrorMean()
{
    return mirrorTap( vec2( 0.5 ), 10.0 );
}

/**  The photo's light at a place, blurred to a mip level.
 *
 * @param p  The place on the photo. (in)
 * @param l  The level. (in)
 *
 * @return
 *   The light.
 **/
float mirrorLight( vec2 p, float l )
{
    return dot( mirrorTap( p, l ), vec3( 0.299, 0.587, 0.114 ) );
}

uniform float photoLives;        ///< 1: the photo is a running picture (a scene in the chamber, a video), else 0.
float gMirrorFine = 0.0; ///< How much fine drawing the photo has as a whole, 0..1: mirrorGrain() finds it on its way.
float gMirrorEven = 0.0; ///< How even the photo is, 0 (it has masses of light and shade or a strong drawing) .. 9:
                         ///< mirrorGrain() for mirrorForm().

/**  How coarse the photo's pattern is, as a factor for the size of a piece cut out of it.
 *
 * @return
 *   Below 1 for a photo of many small things, 1 for one in the middle, above 1 for one of few broad masses.
 *
 * A watercolour has one cloud where a heap of splinters has forty: the same chamber would show nothing of the one and
 * noise of the other.  Six places tell: how much of the photo's contrast is left when it is blurred to eight by eight
 * fields.  Sets gMirrorFine for mirrorWiden() and gMirrorEven for mirrorForm().  A running picture is taken for one in
 * the middle: its lights pass over the six places, and the pieces would jump in size (26.12.2026).
 **/
float mirrorGrain()
{
    if ( photoLives > 0.5 )
    {
        gMirrorFine = 0.5;
        gMirrorEven = 0.0;
        return 1.0;
    }
    float all = mirrorLight( vec2( 0.5 ), 10.0 ), broad = 0.0, fine = 0.002;
    for ( int i = 1; i < 7; ++i )
    {
        vec2  p = fract( 0.5 + float( i ) * vec2( 0.7548777, 0.5698403 ) );
        float l = mirrorLight( p, 7.0 );
        broad += abs( l - all );
        fine += abs( mirrorLight( p, 2.0 ) - l );
    }
    gMirrorFine = smoothstep( 0.10, 0.30, fine / ( 6.0 * all + 0.3 ) );
    vec2 c = vec2( broad, fine ) / ( 6.0 * all + 0.12 );
    gMirrorEven = clamp( 0.30 / ( c.x + 0.004 ) - 1.0, 0.0, 9.0 ) * ( 1.0 - smoothstep( 0.30, 0.45, c.y ) );
    return exp2( 2.6 * ( broad / ( broad + fine ) - 0.39 ) );
}

/**  How much of the photo a chamber shows so that the things in it stay recognisable: about as much as it is large on
 * the screen, less of a photo of small things, more of one of broad masses (mirrorGrain()).
 *
 * @param s  The chamber's radius on the screen (of the picture's height). (in)
 * @param k  A knob, 0 few things and large .. 1 many and small. (in)
 *
 * @return
 *   The chamber's radius on the photo for mirrorChamber().
 *
 * A small chamber with half a photo of splinters in it is noise, whatever the mirrors do.
 **/
float mirrorPiece( float s, float k )
{
    return clamp( s * max( mix( 0.62, 1.20, k ) * mirrorGrain(), mix( 0.55, 0.80, k ) ), 0.09, 0.485 );
}

/**  A larger piece where the photo as a whole is plain or dark: a chamber in an even sky, in the white of a
 * watercolour or in its night shows no pattern, so it takes in more.
 *
 * @param k  The chamber's radius on the photo (mirrorPiece(), which has to come first). (in)
 *
 * @return
 *   The radius, up to one and a half times as large.
 *
 * Seven places spread over the photo tell, each seen only in broad fields.  What lies in a place counts by its light
 * and its drawing; the fine drawing counts for the photo as a whole (gMirrorFine), for a heap of splinters looks plain
 * in broad fields and is not.  The size belongs to the photo and not to the place the chamber has come to: it travels,
 * and one that grew over every empty spot would pump.  A running picture gets a middle size.
 **/
float mirrorWiden( float k )
{
    if ( photoLives > 0.5 )
        return min( 1.3 * k, 0.485 );
    float all = max( mirrorLight( vec2( 0.5 ), 10.0 ), 0.02 ), much = 0.0;
    for ( int i = 0; i < 7; ++i )
    {
        float a = 2.3999632 * float( i );
        vec2  c = fract( 0.5 + float( i ) * vec2( 0.7548777, 0.5698403 ) ),
              e = max( 0.6 * k, 0.11 ) * vec2( cos( a ), sin( a ) );
        float m = mirrorLight( c, 9.0 ),
              d = abs( mirrorLight( c + e, 7.5 ) - m ) + abs( mirrorLight( c - e, 7.5 ) - m );
        much += smoothstep( 0.2, 0.7, m / all ) * max( smoothstep( 0.0, 0.16, d / ( 2.0 * m + 0.14 ) ), gMirrorFine );
    }
    return min( k * mix( 1.5, 1.0, 0.1428571 * much ), 0.485 );
}

/**  The way of the chamber: it travels THROUGH the photo, on and on, so that new things keep coming in at one mirror
 * and go out at the other.
 *
 * @param id  Which chamber of the picture, 0..1: every one begins somewhere else and takes a way of its own. (in)
 *
 * @return
 *   Where the chamber's middle is, in photos.
 *
 * The first kaleidoscope of 2015 swept its wedge over the whole photo and had it filled anew within seconds; those of
 * December 2026 swayed by a twentieth of the photo within minutes and seemed to stand still (26.12.2026). The way has
 * no end: beyond its edge the photo goes on with pieces of itself (photoTap()).  It winds a little, so that it comes by
 * the same place at another height each time.  The music sets the pace -- a lively piece carries the chamber three
 * times as fast as a drone, a change of the harmony a step ahead -- and nothing ever carries it back.
 *
 * Where it begins and where it goes belongs to one start of the scene (startSeed) and not to the scene's knobs: the
 * music plays those, and a direction that turns a little is a leap of photos once the way is long.
 **/
vec2 mirrorWay( float id )
{
    float s = 0.018 * sceneTime + 0.30 * sceneAdvance + 0.05 * audioHarmAdvance, a = 6.2831853 * ( id + startSeed.x );
    vec2  d = vec2( cos( a ), sin( a ) );
    return vec2( 4.7 * startSeed.y + 3.1 * id, 5.3 * startSeed.z + 7.7 * id ) + s * d
           + 0.15 * sin( 2.3 * s + 6.0 * startSeed.y ) * vec2( -d.y, d.x );
}

/**  What the music does to the things in the chamber: it changes their form, and through the mirrors the form of
 * every star.
 *
 * @param q  The place in the chamber, a disc of radius 1. (in)
 *
 * @return
 *   The place whose things are seen there.
 *
 * The mirrors stand still, so does the rim: no beat moves the picture as a whole. - the kick brings what lies in the
 * middle nearer, so that the petals swell; - the snare turns the middle against the rim; - the hi-hat frets every edge;
 * - the glass lies in waves, one for each part of the spectrum: long ones by the bass, short ones by the treble; they
 * wander with the music and are gone in silence.
 **/
vec2 mirrorPlay( vec2 q )
{
    float heart = 1.0 - smoothstep( 0.0, 1.3, length( q ) ), t = 0.34 * clamp( audioSnare, 0.0, 1.0 ) * heart;
    q = ( 1.0 - 0.24 * clamp( audioKick, 0.0, 1.0 ) * heart ) * ( cos( t ) * q + sin( t ) * vec2( -q.y, q.x ) );
    for ( int i = 0; i < 4; ++i )
    {
        float k = float( i ), f = 2.4 * exp2( 0.8 * k ), a = 2.4 * k + 0.6;
        vec2  d = vec2( cos( a ), sin( a ) ); // across its way: a wave shears and never zooms
        q += 0.34 / f * clamp( audioSpectrumSlow[2 + 7 * i], 0.0, 1.0 )
             * sin( f * dot( d, q ) + 1.9 * k + 1.6 * sceneAdvance ) * vec2( -d.y, d.x );
    }
    return q + 0.012 * clamp( audioHat, 0.0, 1.0 ) * sin( 26.0 * q.yx + vec2( 0.0, 1.7 ) );
}

/**  The object chamber at the tube's end: where in the photo a place between the mirrors looks.
 *
 * @param r  The ray between the mirrors. (in)
 * @param c  The tube's axis and the circle that holds all places between the mirrors: xy, z the radius. (in)
 * @param k  The circle's radius on the photo, up to 0.5. (in)
 * @param a  The chamber's turn. (in)
 * @param w  Where it is: the place its middle looks at, in photos from the photo's middle. (in)
 *
 * @return
 *   The ray on the photo.
 *
 * The chamber turns round the tube's axis and travels through the photo (mirrorWay()), and the music moves what lies in
 * it (mirrorPlay()).
 **/
vec4 mirrorChamber( vec4 r, vec3 c, float k, float a, vec2 w )
{
    return vec4( 0.5 + w + k * ( rot2( a ) * mirrorPlay( ( r.xy - c.xy ) / c.z ) ), r.z * k / c.z, r.w );
}

/**  How much brighter mirrorShine() makes a photo: a dark one up to 2.6 times, a pale one 0.8 times.
 *
 * @param mean  The mean colour it is exposed for. (in)
 *
 * @return
 *   The factor.
 **/
float mirrorGain( vec3 mean )
{
    return clamp( 0.46 / max( luma( mean ), 0.03 ), 0.8, 2.6 );
}

/**  The size of a broad field on the photo, a twenty-fifth of the picture's height, as a mip level.
 *
 * @param r  The ray on the photo. (in)
 *
 * @return
 *   The level.
 **/
float mirrorField( vec4 r )
{
    return max( log2( 40.0 * r.z ), 0.0 );
}

/**  A broad white field, held back.
 *
 * @param b     The photo's colour over a broad field round the place (mirrorField()). (in)
 * @param mean  The mean colour the photo is exposed for, as given to mirrorShine(). (in)
 *
 * @return
 *   A factor for the light, 0.45 .. 1.
 *
 * The mirrors repeat what the chamber shows over the whole picture, so a white patch of the photo becomes a white
 * screen, its drawing burnt away and no room left above it for the music.  Such a field comes to rest a little below
 * white, however bright the photo is made; small highlights and bright colours keep their light.
 **/
float mirrorWhite( vec3 b, vec3 mean )
{
    float w = max( min( b.r, min( b.g, b.b ) ) * mirrorGain( mean ) - 0.5, 0.0 );
    return 1.0 / ( 1.0 + 0.6 * w * w / ( w + 0.15 ) );
}

/**  The photo where a ray looks, at the mip level that belongs to the ray's way, its broad white fields held back.
 *
 * @param r     The ray on the photo. (in)
 * @param mean  The mean colour the photo is exposed for, as given to mirrorShine(). (in)
 *
 * @return
 *   The colour.
 **/
vec3 mirrorPhoto( vec4 r, vec3 mean )
{
    return mirrorWhite( mirrorTap( r.xy, mirrorField( r ) ), mean )
           * imgLod( r.xy, max( log2( r.z * 1024.0 / resolution.y ) - 0.4, 0.0 ) );
}

/**  The light the eye gets used to while it looks into a chamber: the mean of what the chamber shows, mixed with the
 * whole photo's.
 *
 * @param mean  The photo's mean colour (mirrorMean()). (in)
 * @param k     The chamber's radius on the photo, as given to mirrorChamber(). (in)
 * @param w     Where the chamber is, as given to mirrorChamber(). (in)
 *
 * @return
 *   The colour, for mirrorShine() and mirrorShade() in place of the photo's mean.
 *
 * All of the picture is made of the one chamber, so exposing for it (mirrorShine()) is even over the frame and as slow
 * as the way through the photo; without it a chamber in a dark corner of the photo is a dark screen for half a minute.
 **/
vec3 mirrorSeen( vec3 mean, float k, vec2 w )
{
    vec2  c = 0.5 + w;
    float l = log2( 1024.0 * k ) - 1.0;
    vec3  s = mirrorTap( c, l );
    for ( int i = 0; i < 4; ++i )
    {
        float a = 0.7854 + 1.5707963 * float( i );
        s += mirrorTap( c + 0.42 * k * vec2( cos( a ), sin( a ) ), l );
    }
    return mix( mean, 0.2 * s, 0.7 );
}

/**  The photo's own broad light and shade, made stronger.
 *
 * @param r     The ray on the photo. (in)
 * @param k     The chamber's radius on the photo (mirrorPiece(), which has to come first: it looks how even the
 *              photo is). (in)
 * @param mean  What the chamber shows on the mean (mirrorSeen()). (in)
 *
 * @return
 *   A factor for the light, 0.3 .. 1.3.
 *
 * A felt, a plaster, a meadow is one even texture: whatever the mirrors do with it is a texture again, and no star
 * stands out.  What little light and shade lies in such a photo is raised here until the chamber has a bright and a
 * dark side; a photo with masses or a strong drawing of its own stays as it is.
 **/
float mirrorForm( vec4 r, float k, vec3 mean )
{
    if ( gMirrorEven <= 0.01 )
        return 1.0;
    // fields of about a third of the chamber; four reads half a field apart, so that their borders do not show
    float m = max( log2( 1024.0 * k ) - 0.8, 0.0 ), e = exp2( m - 11.0 ), l = 0.0;
    for ( int i = 0; i < 4; ++i )
        l += 0.25 * mirrorLight( r.xy + e * vec2( i < 2 ? -1.0 : 1.0, i == 0 || i == 2 ? -1.0 : 1.0 ), m );
    float d = gMirrorEven * log2( max( l, 0.002 ) / max( luma( mean ), 0.002 ) ), x = d / ( 1.0 + abs( d ) );
    return exp2( 1.05 * x - 0.65 * x * x );
}

/** How the scene looks at this picture (LiveChamber): x the world, 0..1 over all of them; y a number its proportions
 * are taken from, 0..1; z how many of its own heights the picture shows in x, w in y. */
uniform vec4 worldAt;

/** So many worlds there are. */
const float Worlds = 13.0;
/** From the middle to a corner of a frame of 16 to 9. */
const float Corner = 1.02;

/**  One of the proportions of this visit.
 *
 * @param i  Which. (in)
 *
 * @return
 *   0..1.
 **/
float roll( float i )
{
    return fract( worldAt.y * ( 37.0 + 11.0 * i ) + 0.618034 * i );
}

/**  The field whose straight mirrors become the ellipses and hyperbolas round two points: the inverse of z = c
 * cosh(w).
 *
 * @param r  The ray. (in)
 * @param c  How far each of the two points stands from the middle. (in)
 *
 * @return
 *   The ray: x across the ellipses (0 on the line between the points), y round them.
 **/
vec4 mirrorEllipse( vec4 r, float c )
{
    float a = length( r.xy + vec2( c, 0.0 ) ), b = length( r.xy - vec2( c, 0.0 ) );
    float ch = max( 0.5 * ( a + b ) / c, 1.0 ), co = clamp( 0.5 * ( a - b ) / c, -1.0, 1.0 );
    return vec4( log( ch + sqrt( ch * ch - 1.0 ) ), ( r.y < 0.0 ? -1.0 : 1.0 ) * acos( co ),
                 r.z / max( sqrt( a * b ), 1e-3 ), r.w );
}

/**  Winds up the field of squares round every corner where its stars stand.
 *
 * @param r     The ray in the field, before mirrorTriangle(). (in)
 * @param d     Its size, as for mirrorTriangle(). (in)
 * @param turn  How far the middle of each kind of star is turned. (in)
 *
 * @return
 *   The ray: turned inside a star, the same as before on its border.
 **/
vec4 mirrorSpring( vec4 r, float d, vec3 turn )
{
    for ( int i = 0; i < 4; ++i )
    {
        vec2  o = i == 0 ? vec2( 0.0 ) : i == 1 ? vec2( 1.0 )
                                     : i == 2   ? vec2( 1.0, 0.0 )
                                                : vec2( 0.0, 1.0 );
        float s = i < 2 ? 0.7071068 : 0.2928932;
        vec2  v = mod( r.xy / d - o + 1.0, 2.0 ) - 1.0;
        float t = 1.0 - dot( v, v ) / ( s * s );
        if ( t <= 0.0 )
            continue;
        float w = turn[min( i, 2 )], shear = 4.0 * w * t * ( 1.0 - t );
        return vec4( r.xy + d * ( rot2( w * t * t ) * v - v ), r.z * ( 1.0 + 0.35 * abs( shear ) ), r.w );
    }
    return r;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // the scene's own frame: it stretches this picture and shows a part of it
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * worldAt.zw;
    vec4  r = vec4( p, sqrt( worldAt.z * worldAt.w ), 0.0 );
    int   kind = int( min( floor( Worlds * worldAt.x ), Worlds - 1.0 ) ),
          tube = int( min( floor( 3.0 * roll( 0.0 ) ), 2.0 ) );
    float go = sceneTime + 14.0 * sceneAdvance;
    float big, spin = 0.022 * sceneTime + 0.40 * audioPhase;
    vec3  axis;
    r = mirrorMove( r, 1.0, ( roll( 1.0 ) < 0.5 ? 1.0 : -1.0 ) * ( 0.010 * sceneTime + 0.05 * audioPhase ),
                    vec2( 0.0 ) );
    if ( kind == 0 )
    { // the tube: petals round the middle
        r = mirrorWedge( r, 4.0 + floor( 4.99 * roll( 2.0 ) ) );
        axis = Corner * vec3( 0.5, 0.2, 0.56 );
        big = axis.z;
    }
    else if ( kind == 1 )
    { // three or four mirrors: the whole field
        float d = mix( 0.34, 0.56, roll( 2.0 ) );
        r = mirrorTriangle( mirrorMove( r, 1.0, 0.0, 0.010 * go * vec2( 0.8, 0.6 ) ), tube, d );
        axis = mirrorAxis( tube, d );
        big = axis.z;
    }
    else if ( kind == 2 || kind == 3 )
    { // a well that winds inwards without end, or two
        float m = 2.0 + floor( 2.99 * roll( 2.0 ) ), n = 1.0 + floor( 2.99 * roll( 3.0 ) ),
              c = mix( 0.42, 0.60, roll( 4.0 ) );
        vec2  t = tube == 1 ? vec2( 2.0 * m, 2.0 * n ) : vec2( 2.0 * m + n, 1.7320508 * n );
        r = kind == 2 ? mirrorWell( r, t ) : mirrorTwoWells( r, c, t );
        float size = length( t ) / 6.2831853;
        vec2  up = vec2( t.y, -t.x ) / length( t );
        r.xy -= size * up * 0.055 * go;
        r = mirrorTriangle( r, tube, 1.0 );
        axis = mirrorAxis( tube, 1.0 );
        big = ( kind == 2 ? 0.42 : 0.6 * c ) * axis.z / size;
    }
    else if ( kind == 4 )
    { // a ring of circles that touch, rolling over the ball
        float n = 3.0 + floor( 3.99 * roll( 2.0 ) ), a = 3.14159265 / n, ca = cos( a ), sa = sin( a );
        float way = 0.045 * go, dir = 6.2831853 * roll( 3.0 ) + 0.3 * way, size = mix( 0.50, 0.70, roll( 4.0 ) );
        r = mirrorCarry( mirrorMove( r, 1.0 / size, 0.0, vec2( 0.0 ) ), 1.0, vec2( cos( dir ), sin( dir ) ),
                         way + 6.2831853 * roll( 5.0 ) );
        r = mirrorRing( mirrorMove( r, ca, 0.0, vec2( 0.0 ) ), n );
        float e = step( dot( r.xy, r.xy ), ca * ca ) > 0.5 ? 1.0 - sa : 1.0 + sa;
        vec2  A = vec2( e, 0.0 ), B = ca * vec2( ca, sa ), C = e * vec2( ca, sa ), m = 0.5 * ( A + B );
        axis = vec3( m, max( length( A - m ), length( C - m ) ) );
        big = size * axis.z / ca;
    }
    else if ( kind == 5 )
    { // along a ribbon of the hyperbolic plane
        float k = floor( 3.99 * roll( 2.0 ) ), w = mix( 2.1, 2.5, roll( 3.0 ) );
        vec2  s = k < 0.5 ? vec2( 7.0, 3.0 ) : k < 1.5 ? vec2( 5.0, 4.0 )
                                           : k < 2.5   ? vec2( 6.0, 4.0 )
                                                       : vec2( 5.0, 5.0 );
        float size = mirrorWorldSize( s.x, s.y );
        r = mirrorMove( r, w, 0.0, vec2( 0.0 ) );
        r.x = mirrorGlide( r.x + 0.060 * go, s.x, s.y );
        r = mirrorWorld( mirrorMove( mirrorRibbon( r ), 1.0 / size, 0.0, vec2( 0.0 ) ), s.x, s.y );
        axis = mirrorWorldAxis( s.x, s.y );
        big = 2.0 * size * axis.z / w;
    }
    else if ( kind == 6 )
    { // a disc of the curved world, wandering below the eye
        float k = floor( 3.99 * roll( 2.0 ) ), cell = 1.35;
        vec2  s = k < 0.5 ? vec2( 6.0, 4.0 ) : k < 1.5 ? vec2( 5.0, 4.0 )
                                           : k < 2.5   ? vec2( 4.0, 5.0 )
                                                       : vec2( 7.0, 3.0 );
        float size = mirrorWorldSize( s.x, s.y ), way = 0.035 * go;
        r = mirrorCarry( mirrorMove( r, 1.0 / cell, 0.0, vec2( 0.0 ) ), -1.0,
                         vec2( cos( 0.37 * way ), sin( 0.37 * way ) ), 1.2 * sin( 0.61 * way ) );
        r = mirrorWorld( mirrorMove( r, 1.0 / size, 0.0, vec2( 0.0 ) ), s.x, s.y );
        axis = mirrorWorldAxis( s.x, s.y );
        big = cell * size * axis.z;
    }
    else if ( kind == 7 )
    { // the ball of mirrors, seen from inside, turning
        float n, q = 4.0 + floor( 1.99 * roll( 2.0 ) ), a = 0.045 * go, b = 0.6 * a + 6.28 * roll( 3.0 );
        vec3  d = normalize( vec3( p, 0.75 ) );
        d.xz = rot2( a ) * d.xz;
        d.xy = rot2( b ) * d.xy;
        d = mirrorSolid( d, q, n );
        vec3 mid = normalize( mirrorCorner( q, 0 ) + mirrorCorner( q, 1 ) + mirrorCorner( q, 2 ) );
        vec3 u1 = normalize( cross( mid, vec3( 0.0, 1.0, 0.0 ) ) ), u2 = cross( mid, u1 );
        r = vec4( vec2( dot( d, u1 ), dot( d, u2 ) ) / dot( d, mid ), r.z / 0.75, n );
        axis = vec3( 0.0, 0.0, 0.42 );
        big = 0.32;
    }
    else if ( kind == 8 )
    { // ellipses and hyperbolas for mirrors
        float d = 3.14159265 / ( 3.0 + floor( 2.99 * roll( 2.0 ) ) );
        r = mirrorEllipse( r, mix( 0.26, 0.5, roll( 3.0 ) ) * ( 1.0 + 0.15 * sin( 0.031 * go ) ) );
        r.x -= 0.026 * go;
        r = mirrorTriangle( r, 1, d );
        axis = mirrorAxis( 1, d );
        big = 0.26;
    }
    else if ( kind == 9 )
    { // stars that wind up and unwind
        float d = mix( 0.34, 0.50, roll( 2.0 ) );
        r = mirrorMove( r, 1.0, 0.0, 0.010 * go * vec2( 0.8, 0.6 ) );
        r = mirrorSpring( r, d, mix( 0.8, 1.5, roll( 3.0 ) ) * sin( 0.10 * go + vec3( 0.0, 2.0943951, 4.1887902 ) ) );
        r = mirrorTriangle( r, 1, d );
        axis = mirrorAxis( 1, d );
        big = axis.z;
    }
    else if ( kind == 10 )
    { // petals in groups, the new ones opening and closing
        float m = 3.0 + floor( 1.99 * roll( 2.0 ) );
        r = mirrorFan( r, m, 1.0 + floor( 1.99 * roll( 3.0 ) ), 0.5 - 0.5 * cos( 0.045 * go + 6.28 * roll( 4.0 ) ) );
        axis = Corner * vec3( 0.5, 0.2, 0.59 );
        big = axis.z;
    }
    else if ( kind == 11 )
    { // the whole field laid over a ball that rolls
        float d = mix( 0.55, 0.85, roll( 2.0 ) ), dir = 6.2831853 * roll( 3.0 ) + 0.012 * go;
        r = mirrorCarry( mirrorMove( r, 1.15, 0.0, vec2( 0.0 ) ), 1.0, vec2( cos( dir ), sin( dir ) ),
                         0.050 * go + 6.28 * roll( 4.0 ) );
        r = mirrorTriangle( r, tube, d );
        axis = mirrorAxis( tube, d );
        big = 0.8 * axis.z;
    }
    else
    { // a shaft of mirrors, going down without end
        float m = 3.0 + floor( 2.99 * roll( 2.0 ) ), size = 2.0 * m / 6.2831853;
        r = mirrorWell( r, vec2( 0.0, 2.0 * m ) );
        r.x -= size * 0.060 * go;
        r = mirrorTriangle( r, 1, 1.0 );
        axis = mirrorAxis( 1, 1.0 );
        big = 0.42 * axis.z / size;
    }
    vec2  wander = mirrorWay( 0.0 );
    float piece = mirrorWiden( mirrorPiece( big, 0.5 + 0.4 * roll( 6.0 ) ) );
    vec4  u = mirrorChamber( r, axis, piece, spin, wander );
    vec3  mean = mirrorSeen( mirrorMean(), piece, wander );
    vec3  col = mirrorForm( u, piece, mean ) * mirrorPhoto( u, mean );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
