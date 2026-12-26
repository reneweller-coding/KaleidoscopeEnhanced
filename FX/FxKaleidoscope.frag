#version 330 core
/*****************************************************************************\
 *                              FxKaleidoscope.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FX KALEIDOSCOPE: real mirrors in front of whatever scene is playing.
 *
 *  A round chamber looks at the finished frame, turns slowly and wanders over it, and before it stand two mirrors
 *  whose petals are born and close again, or three mirrors with their endless field.  The scene stays sharp and
 *  undistorted behind them, every reflection takes a little light, and the frame's border never comes into the
 *  chamber.
 *
 *  (Until 25.12.2026 the frame was wrapped round the middle out to 1.5 heights and repeated beyond its border,
 *  every
 *  image as bright as the first, and a change of the count was a cross-fade of two pictures.)
 *
 *  Audio Reactivity (structure, not only light):
 *    sceneAdvance -> two mirrors: the petals are born and close (integrated)
 *    audioPhase   -> the chamber turns (integrated)
 *
 *  Knobs: tubeP (two mirrors for the lower half, then the three triangles), sizeP (how large the three mirrors'
 *  pattern
 *  is), pieceP (how much of the frame the chamber sees), startP (with how many petals it begins), hueP (unused).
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

uniform float tubeP;  ///< Tube knob: two mirrors for the lower half, then the three triangles, 0..1.
uniform float sizeP;  ///< Size knob, 0..1.
uniform float pieceP; ///< Stage P class knob (the photo taken apart), 0..1; 0: whole.
uniform float startP; ///< Start knob: with how many petals it begins, 0..1.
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

// ---- exact mirrors: the kaleidoscopes ----
// A ray is a vec4: xy the place it has come to, z how much a small step on the screen has grown on the way, w the
// reflections it took.  Every map here is a reflection, a turn, a shift, a zoom or an inversion in a circle; all of
// them keep angles and shapes, so the one number z gives the photo's mip level exactly (mirrorPhoto()) and no
// derivative has to be taken, which would break at every mirror.  "mirror" stands in every name because the modulation
// of a shader's numbers leaves such functions alone (Source/ShaderModScan.h, helperFunc()): mirrors at moved angles
// close to no pattern. What the library asks the photo as a whole goes through mirrorTap(), which stands in front of
// it: gen.py gives the scenes theirs, kaleido_lib.glsl the pass of the 2D chain lab.

/**  The ray of a place on the screen.
 *
 * @param p  The place (screenP()). (in)
 *
 * @return
 *   The ray: at the place, not grown, no reflection yet.
 **/
vec4 mirrorRay( vec2 p )
{
    return vec4( p, 1.0, 0.0 );
}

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

uniform float photoLives;        ///< 1: the photo is a running picture (a scene in the chamber, a video), else 0.
float gMirrorFine = 0.0; ///< How much fine drawing the photo has as a whole, 0..1: mirrorGrain() finds it on its way.
float gMirrorEven = 0.0; ///< How even the photo is, 0 (it has masses of light and shade or a strong drawing) .. 9:
                         ///< mirrorGrain() for mirrorForm().

/** The walk over the petals: how many there are at the beginning of each step. */
const float WalkFrom[9] = float[9]( 4.0, 6.0, 8.0, 12.0, 9.0, 6.0, 5.0, 10.0, 8.0 );
/** How many there are at its end. */
const float WalkTo[9] = float[9]( 6.0, 8.0, 12.0, 9.0, 6.0, 5.0, 10.0, 8.0, 4.0 );
/** The rosette's turn in each step, in degrees, that leaves every mirror where the step before put it. */
const float WalkTurn[9] = float[9]( 0.0, 30.0, 7.5, 22.5, 2.5, 32.5, 32.5, 14.5, 37.0 );
/** The turn that a whole round of the walk leaves behind, in degrees. */
const float WalkRound = 82.0;
/** The share of its light that every reflection leaves. */
const float Kept = 0.965;

/**  Where the mirrors look for a place of the picture.
 *
 * @param p  The place, screen heights from the middle. (in)
 *
 * @return
 *   xy the place in the scene's picture, 0..1; z how much larger a pixel is there; w the reflections on the way.
 **/
vec4 mirrored( vec2 p )
{
    float wide = resolution.x / resolution.y, corner = 0.5 * length( vec2( wide, 1.0 ) );
    int   tube = int( clamp( floor( 6.0 * tubeP ) - 2.0, 0.0, 3.0 ) );
    vec4  r = mirrorRay( p );
    vec3  axis = corner * vec3( 0.5, 0.2, 0.57 );
    if ( tube == 0 )
    {
        float walk = 9.0 * startP + 0.022 * sceneTime + 0.45 * sceneAdvance, st = floor( walk );
        int   i = int( mod( st, 9.0 ) );
        float a = WalkFrom[i], b = WalkTo[i], m = abs( b - a ), open = smoothstep( 0.1, 0.9, walk - st );
        r = mirrorMove( r, 1.0, 0.010 * sceneTime + radians( WalkTurn[i] + WalkRound * floor( st / 9.0 ) ),
                        vec2( 0.0 ) );
        r = mirrorFan( r, m, min( a, b ) / m, b > a ? open : 1.0 - open );
    }
    else
    {
        float d = mix( 0.50, 0.80, sizeP );
        r = mirrorMove( r, 1.0, 0.008 * sceneTime,
                        0.3 * d * vec2( sin( 0.027 * sceneTime ), cos( 0.021 * sceneTime ) ) );
        r = mirrorTriangle( r, tube - 1, d );
        axis = mirrorAxis( tube - 1, d );
    }
    // the chamber on the frame: as large as on the screen or larger, and never over the border
    float k = min( axis.z * mix( 0.85, 1.25, pieceP ), 0.49 );
    vec2  room = 0.5 * vec2( wide, 1.0 ) - k,
          at = room * vec2( 0.8, 1.0 ) * sin( vec2( 0.0171, 0.0137 ) * sceneTime + 6.28 * vec2( startP, pieceP ) );
    vec2  q = at + rot2( 0.021 * sceneTime + 0.15 * audioPhase ) * ( r.xy - axis.xy ) * k / axis.z;
    return vec4( q / vec2( wide, 1.0 ) + 0.5, r.z * k / axis.z, r.w );
}

/**  The light of a place of the scene, from a mip level of about eight rows.
 *
 * @param uv  The place, 0..1. (in)
 *
 * @return
 *   Its luminance.
 **/
float coarseLight( vec2 uv )
{
    return luma( imgLod( uv, max( log2( resolution.y / 8.0 ), 0.0 ) ) );
}

/**  How much brighter the mirrored picture has to be to be as bright as the scene.
 *
 * @return
 *   The factor, 0.5 .. 2.
 *
 * The mirrors repeat a part of the frame all the way round: a small bright form that crossed it lit the whole
 * frame and was gone four frames later (0.31 -> 0.11 of the full light, 24.12.2026), and a dark corner in it left the
 * screen black.  Both lights come from the same 24 places, spread evenly over the picture.
 **/
float sceneLight()
{
    float scene = 0.0, folded = 0.0;
    for ( int i = 0; i < 24; ++i )
    {
        vec2 s = vec2( ( float( i ) + 0.5 ) / 24.0, fract( 0.618034 * float( i ) + 0.5 ) );
        vec4 r = mirrored( ( s - 0.5 ) * vec2( resolution.x / resolution.y, 1.0 ) );
        scene += coarseLight( s );
        folded += coarseLight( r.xy ) * pow( Kept, r.w );
    }
    return clamp( ( scene + 0.48 ) / ( folded + 0.48 ), 0.5, 2.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec4 r = mirrored( gl_FragCoord.xy / resolution.y - 0.5 * vec2( resolution.x / resolution.y, 1.0 ) );
    fragColor = vec4( imgLod( r.xy, max( log2( r.z ), 0.0 ) ) * pow( Kept, r.w ) * sceneLight(), 1.0 );
}
