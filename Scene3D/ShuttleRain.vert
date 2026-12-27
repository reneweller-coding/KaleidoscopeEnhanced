#version 330 core
/*****************************************************************************\
 *                              ShuttleRain.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of ShuttleRain.frag: the wheel over the world, the shuttles on their ways.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;             ///< Projection matrix.
uniform float eyeOff;            ///< Stereo eye offset (0 in mono).
uniform float sceneTime;         ///< Seconds since this activation (starts at 0).
uniform int   meshVertexCount;   ///< Vertices of the first model.
uniform int   meshInstances;     ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount;  ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient;        ///< Rotation of the model into its craft frame (nose +Z, up +Y).
uniform vec3  meshOrientCenter;  ///< Centre of the model in its craft frame.
uniform vec3  meshOrientExtent;  ///< Half-extents of the model in its craft frame.
uniform mat3  meshOrient2;       ///< Rotation of the second model into its craft frame.
uniform vec3  meshOrientCenter2; ///< Centre of the second model in its craft frame.
uniform vec3  meshOrientExtent2; ///< Half-extents of the second model in its craft frame.

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out vec3  vWorld;  ///< Position in the scene, tens of metres.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.

/**  Projects a world position through a camera that looks from an eye towards a target.
 *
 * @param w     The position (world). (in)
 * @param eye   The camera's place. (in)
 * @param look  The direction it looks in (unit). (in)
 * @param up    Which way is up for it. (in)
 *
 * @return
 *   The clip-space position.  Its depth is that of a projection without a far plane: hulls and halls run on for
 *   more than the engine's 220 units, and what lies behind stays behind.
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
    clip.z = clip.w - 1.0;
    return clip;
}

/**  Turns a vector about an axis.
 *
 * @param v  The vector. (in)
 * @param k  The axis (unit). (in)
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The turned vector.
 **/
vec3 turnAbout( vec3 v, vec3 k, float a )
{
    float c = cos( a ), s = sin( a );
    return v * c + cross( k, v ) * s + k * dot( k, v ) * ( 1.0 - c );
}

/**  Takes a vertex of a model into its craft's own frame: one unit long, nose +Z, top +Y, its middle at the origin.
 *
 * @param o  Rotation of the file into that frame. (in)
 * @param c  Centre of the box there. (in)
 * @param e  Half its size. (in)
 * @param n  The normal, turned with it; its length stays the shade. (out)
 *
 * @return
 *   The place.
 **/
vec3 craft( mat3 o, vec3 c, vec3 e, out vec3 n )
{
    n = o * attrB.xyz;
    return ( o * attrA.xyz - c ) * ( 0.5 / max( max( e.x, e.y ), e.z ) );
}

/**  The frame of a craft that heads somewhere.
 *
 * @param d   Where its nose points (unit). (in)
 * @param up  Which way its top points, roughly. (in)
 *
 * @return
 *   Its right, its top and its nose as the columns of a matrix.
 **/
mat3 heading( vec3 d, vec3 up )
{
    vec3 x = normalize( cross( up, d ) );
    return mat3( x, cross( d, x ), d );
}

const int   Flock = 14;                           ///< How many shuttles are under way.
const float Ball = 5200.0;                        ///< The world's radius, tens of metres.
const vec3  Mid = vec3( -300.0, -5390.0, 900.0 ); ///< Its middle.

/**  A place on a shuttle's way between the station and the ground.
 *
 * @param i  Which shuttle. (in)
 * @param u  How far down, 0 at the station, 1 where the clouds are. (in)
 *
 * @return
 *   The place, tens of metres.
 **/
vec3 track( int i, float u )
{
    float a = fract( float( i ) * 0.6180 + 0.21 ), b = fract( float( i ) * 0.7549 + 0.43 );
    vec3  from = vec3( 44.0, 12.0, 168.0 ), to = vec3( -230.0 + 520.0 * a, -270.0, 420.0 + 620.0 * b );
    vec3  p = mix( from, to, vec3( u, u * u * ( 1.4 - 0.4 * u ), u ) ); // level at first, then steeper and steeper
    return p + vec3( 26.0 * ( b - 0.5 ), 0.0, 0.0 ) * sin( 3.1415927 * u );
}

/**  How far a shuttle is on its way; every other one comes up.
 *
 * @param i   Which shuttle. (in)
 * @param up  +1 down, -1 up. (out)
 *
 * @return
 *   0 .. 1.
 **/
float when( int i, out float up )
{
    up = i % 2 == 0 ? 1.0 : -1.0;
    float first = fract( float( i ) * 0.3819 + 0.10 ),
          t = fract( first + sceneTime / ( 62.0 + 17.0 * fract( float( i ) * 0.77 ) ) );
    return up > 0.0 ? t : 1.0 - t;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, down;
    vec3  n, q, w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    if ( second )
    {
        q = craft( meshOrient2, meshOrientCenter2, meshOrientExtent2, n );
        float u = when( gl_InstanceID, down );
        vec3  p = track( gl_InstanceID, u ),
              d = normalize( track( gl_InstanceID, u + 0.01 ) - track( gl_InstanceID, u - 0.01 ) ) * down;
        mat3  h = heading( d, up );
        // They come out of the docks and go into the clouds small.
        w = h * q * 15.0 * smoothstep( 0.0, 0.03, u ) * smoothstep( 1.0, 0.95, u ) + p;
        n = h * n;
    }
    else
    {
        q = craft( meshOrient, meshOrientCenter, meshOrientExtent, n );
        vec3 X = normalize( vec3( 0.25, 1.0, -0.40 ) );
        mat3 h = heading( normalize( cross( vec3( 1.0, 0.0, 0.1 ), X ) ), X );
        w = h * turnAbout( q, vec3( 0.0, 1.0, 0.0 ), 0.030 * t ) * 190.0 + vec3( 44.0, 12.0, 168.0 );
        n = h * turnAbout( n, vec3( 0.0, 1.0, 0.0 ), 0.030 * t );
        if ( gl_InstanceID > 0 )
            w = vec3( 0.0, -1e5, 0.0 );
    }
    if ( viewP > 1.5 ) // from among the clouds, up
    {
        eye = vec3( 20.0 + 0.4 * t, -236.0, 330.0 );
        look = normalize( vec3( 0.06, 0.66, -0.55 ) );
    }
    else if ( viewP > 0.5 ) // over the wheel, down
    {
        eye = vec3( 40.0 + 0.4 * t, 118.0, 40.0 );
        look = normalize( vec3( 0.0, -0.66, 1.0 ) );
    }
    else
    {
        eye = vec3( -26.0 + 0.5 * t, 26.0, -10.0 );
        look = normalize( vec3( 0.13, -0.27, 1.0 ) );
    }
    if ( sky )
    {
        w = eye + attrA.xyz * ( gl_InstanceID == 0 ? 1.0 : 0.0 ); // one sky for all the instances
        n = q = vec3( 0.0 );
    }
    gl_Position = project( w, eye, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n; // not normalised: its length is the shade (MeshImport.cpp)
    vPos = w - eye;
    vWorld = w;
    vLocal = q;
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
