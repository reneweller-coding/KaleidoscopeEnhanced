#version 330 core
/*****************************************************************************\
 *                             FoldingRings.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of FoldingRings.frag: the camera's path, the rings' places, and every link's place in its ring as it
 * turns inside out (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz) and texture v (w).

uniform mat4  projM;           ///< Projection matrix.
uniform float eyeOff;          ///< Stereo eye offset (0 in mono).
uniform float sceneTime;       ///< Seconds since this activation (starts at 0).
uniform float sceneAdvance;    ///< The music's advance since this activation (never jumps, never runs backwards).
uniform float audioPhrasePos;  ///< Position within the current 8-bar phrase, 0..1.
uniform int   meshVertexCount; ///< First vertex of the sky shell.
uniform int   meshInstances;   ///< Number of links.

uniform float formP; ///< 0 a tunnel of rings, 1 rings in rings, 2 columns of rings.
uniform float viewP; ///< Which of the two camera ways.

out vec2       vUV;     ///< Material texture coordinate.
out vec3       vNormal; ///< Surface normal.
out vec3       vPos;    ///< Position relative to the camera, along the world's axes.
out vec3       vLocal;  ///< Position in the link's own frame, metres.
flat out int   vKind;   ///< 0 the backdrop, 1 a link.
flat out ivec4 vLink;   ///< Its ring, its place in it, how many the ring has, the ring's place inside others.
flat out vec3  vEye;    ///< The camera's place.
flat out vec3  vEnd;    ///< Where the light comes from (unit).

/// The builder's sizes (Tools/workshop/folds.py): the longest side of the link's box and its middle.
const float LINK_SIZE = 7.5800;
const vec3  LINK_MID = vec3( -2.0, 0.0, 0.0 ); ///< Middle of its box, x mirrored as in the file.
const float NEAR = 0.20;                       ///< Twice the distance of the near plane.
const float TURN = 6.2831853;                  ///< A full turn.
const float LINK = 4.0;                        ///< From one hinge of a link to the other, metres.
const float REACH = 3.6;                       ///< Half a hinge's length, metres.

/**  Projects a world position through a camera that looks from an eye along a direction.
 *
 * @param w     The position (world). (in)
 * @param eye   The camera's place. (in)
 * @param look  The direction it looks in (unit). (in)
 * @param up    Which way is up for it. (in)
 *
 * @return
 *   The clip-space position, its depth without a far plane.
 *
 * The world is left-handed: x to the right, y up, z away from the camera.
 **/
vec4 project( vec3 w, vec3 eye, vec3 look, vec3 up )
{
    vec3 right = normalize( cross( up, look ) );
    vec3 top = cross( look, right );
    vec3 d = w - eye;
    vec3 vp = vec3( dot( right, d ), dot( top, d ), dot( look, d ) );
    vp.x -= eyeOff;
    vec4 clip = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    clip.x += eyeOff * 0.045 * clip.w;
    clip.z = clip.w - NEAR;
    return clip;
}

/**  Three pseudo-random numbers 0..1 from one.
 *
 * @param n  The number. (in)
 *
 * @return
 *   The three.
 **/
vec3 dice( float n )
{
    vec3 p = fract( vec3( n ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p += dot( p, p.yzx + 33.33 );
    return fract( ( p.xxy + p.yzz ) * p.zyx );
}

/**  Where the tunnel's middle line runs.
 *
 * @param z  Way along it, metres. (in)
 *
 * @return
 *   Its place to the side and up.
 **/
vec2 line( float z )
{
    return vec2( 7.0 * sin( 0.021 * z ) + 2.0 * sin( 0.050 * z + 1.0 ), 4.0 * sin( 0.027 * z + 2.0 ) );
}

/** Where a link hangs: a point of it is o + x * ex + y * ey + z * ez. */
struct Frame
{
    vec3 o;  ///< The middle of its first hinge.
    vec3 ex; ///< To the middle of the second one (unit).
    vec3 ey; ///< Along the first hinge (unit).
    vec3 ez; ///< Along the second (unit).
};

/**  A link's place in a kaleidocycle, a closed ring of links hinge on hinge that turns inside out.
 *
 * @param many  How many links the ring has, an even number. (in)
 * @param i     Which of them. (in)
 * @param t     How far the ring is turned, radians; after a full turn it is as before. (in)
 *
 * @return
 *   The place; the ring lies round Z.
 *
 * Every hinge lies in a plane through the ring's axis, and these planes are mirrors: so all even hinges move alike, and
 * all odd ones.  A link is rigid when its two hinges stay at right angles, tan(t0) * tan(t1) = -cos(a), and its length
 * is theirs in common perpendicular; that gives both radii.
 **/
Frame place( int many, int i, float t )
{
    float a = TURN / float( many ), c = cos( a ), s = sin( a );
    float k = 1.0 / sqrt( sin( t ) * sin( t ) + c * c * cos( t ) * cos( t ) );
    vec2  h1 = vec2( sin( t ), -c * cos( t ) ) * k; // the second hinge: outwards and along the axis
    vec3  e0 = vec3( cos( t ), 0.0, sin( t ) ), e1 = vec3( h1.x * c, h1.x * s, h1.y );
    vec3  w = cross( e0, e1 );
    float r0 = LINK * k * ( c * c / s + sin( t ) * sin( t ) * s );
    vec3  p = vec3( r0, 0.0, -0.5 * LINK * w.z );
    if ( i % 2 != 0 ) // the mirror image, seen from the next hinge
    {
        p.y = -p.y;
        w.y = -w.y;
        e0.y = -e0.y;
        e1.y = -e1.y;
    }
    float b = a * float( i + i % 2 ), cb = cos( b ), sb = sin( b );
    mat2  r = mat2( cb, sb, -sb, cb );
    p.xy = r * p.xy;
    w.xy = r * w.xy;
    e0.xy = r * e0.xy;
    e1.xy = r * e1.xy;
    return Frame( p, w, e0, e1 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= meshVertexCount, hide = false;
    int   id = gl_InstanceID;
    float t = sceneTime, turn = TURN * audioPhrasePos + 0.10 * t + 0.45 * sceneAdvance;
    vec3  eye, look, roof = vec3( 0.0, 1.0, 0.0 ), n = vec3( -attrB.x, attrB.yz );

    // which ring, where it stands, how it lies: its axis and what is up for it
    int  many, i, ring, nest = 0;
    vec3 at, axis, top = vec3( 0.0, 1.0, 0.0 );
    if ( formP < 0.5 )
    {
        float z = 3.0 * t;
        vec2  o = 1.7 * vec2( sin( 0.06 * t ), cos( 0.045 * t ) );
        eye = vec3( line( z ) + o, z );
        look = vec3( line( z + 22.0 ) - ( viewP < 0.5 ? 0.2 : 1.4 ) * o, z + 22.0 ) - eye;
        roof = vec3( sin( 0.35 * sin( 0.04 * t ) ), 1.0, 0.0 );
        many = 16;
        i = id % 16;
        ring = int( floor( z / 8.8 ) ) - 1 + id / 16;
        float q = 8.8 * float( ring );
        at = vec3( line( q ), q );
        axis = normalize( vec3( line( q + 1.0 ) - line( q - 1.0 ), 2.0 ) );
        turn += 0.55 * float( ring );
        float roll = 0.19635 * float( ring ) + 0.03 * t * ( ring % 2 == 0 ? 1.0 : -1.0 );
        top = vec3( sin( roll ), cos( roll ), 0.0 );
        vEnd = vec3( 0.0, 0.1, 1.0 );
        hide = id > 223;
    }
    else if ( formP < 1.5 )
    {
        float a = ( viewP < 0.5 ? 0.24 : 0.80 ) * sin( 0.045 * t + 0.6 ),
              r = viewP < 0.5 ? 35.0 + 7.0 * sin( 0.037 * t ) : 31.0 + 4.0 * sin( 0.05 * t );
        eye = vec3( r * sin( a ), 5.0 * sin( 0.034 * t + 1.0 ), -r * cos( a ) );
        look = vec3( viewP < 0.5 ? 0.0 : 7.0 * sin( 0.03 * t ), 0.0, 0.0 ) - eye;
        int k = id % 60;
        ring = id / 60;
        nest = k < 8 ? 0 : k < 28 ? 1
                                  : 2;
        many = nest == 0 ? 8 : nest == 1 ? 20
                                         : 32;
        i = k - ( nest == 0 ? 0 : nest == 1 ? 8
                                            : 28 );
        at = ring == 0 ? vec3( 0.0 ) : ring == 1 ? vec3( 47.0, 17.0, 26.0 )
                                   : ring == 2   ? vec3( -49.0, -13.0, 36.0 )
                                                 : vec3( -16.0, 40.0, 70.0 );
        axis = ring == 0 ? vec3( 0.0, 0.0, 1.0 ) : normalize( vec3( at.x * 0.6, at.y * 0.4, 70.0 ) );
        turn = ( nest == 1 ? -1.0 : 1.0 ) * turn + 1.1 * float( nest ) + 0.8 * float( ring );
        float roll = ( nest == 1 ? -0.020 : 0.026 ) * t + 0.4 * float( ring );
        top = vec3( sin( roll ), cos( roll ), 0.0 );
        vEnd = vec3( 0.10, 0.25, 1.0 );
    }
    else
    {
        float y = 1.7 * t, a = 0.060 * t, r = viewP < 0.5 ? 25.0 : 19.0;
        eye = vec3( r * sin( a ), y, -r * cos( a ) );
        look = vec3( 0.0, y + ( viewP < 0.5 ? 1.5 : 7.0 ), 0.0 ) + vec3( 4.0 * cos( a ), 0.0, 4.0 * sin( a ) ) - eye;
        many = 12;
        i = id % 12;
        int k = id / 12, tower = k < 9 ? 0 : k < 15 ? 1
                                                    : 2;
        int row = k - ( tower == 0 ? 0 : tower == 1 ? 9
                                                    : 15 ),
            rows = tower == 0 ? 9 : tower == 1 ? 6
                                               : 5;
        ring = int( floor( y / 8.4 ) ) - rows / 2 + row;
        hide = k > 19;
        at = ( tower == 0 ? vec3( 0.0 ) : tower == 1 ? vec3( 31.0, 0.0, 17.0 )
                                                     : vec3( -25.0, 0.0, 27.0 ) )
             + vec3( 0.0, 8.4 * float( ring ), 0.0 );
        axis = vec3( 0.0, 1.0, 0.0 );
        float roll = 0.2618 * float( ring ) + ( 0.05 + 0.01 * float( tower ) ) * t * ( ring % 2 == 0 ? 1.0 : -1.0 );
        top = vec3( sin( roll ), 0.0, cos( roll ) );
        turn += 0.7 * float( ring ) + 2.0 * float( tower );
        nest = tower;
        vEnd = vec3( sin( a + 2.6 ), 0.55, -cos( a + 2.6 ) );
    }
    look = normalize( look );
    vEnd = normalize( vEnd );

    vec3 p = attrA.xyz * LINK_SIZE + LINK_MID;
    p.x = -p.x;
    Frame f = place( many, i, turn );
    vec3  side = normalize( cross( top, axis ) ), high = cross( axis, side );
    mat3  lie = mat3( side, high, axis );
    vec3  w = at + lie * ( f.o + f.ex * p.x + f.ey * p.y + f.ez * p.z );
    n = lie * ( f.ex * n.x + f.ey * n.y + f.ez * n.z );
    vKind = 1;
    vLink = ivec4( ring, i, many, nest );
    if ( hide )
        w = eye - look * 80.0;
    if ( sky )
    {
        w = eye + attrA.xyz * ( id == meshInstances - 1 ? 1.0 : 0.0 ); // one backdrop for all, the last to be drawn
        n = vec3( 0.0 );
        vKind = 0;
    }
    gl_Position = project( w, eye, look, normalize( roof ) );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;
    vUV = vec2( attrA.w, attrB.w );
    vNormal = n;
    vPos = w - eye;
    vLocal = p;
    vEye = eye;
}
