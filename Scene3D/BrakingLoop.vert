#version 330 core
/*****************************************************************************\
 *                              BrakingLoop.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of BrakingLoop.frag: the ship, slim, her nose to the star.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform int   meshInstances;    ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient;       ///< Rotation of the model into its craft frame (nose +Z, up +Y).
uniform vec3  meshOrientCenter; ///< Centre of the model in its craft frame.
uniform vec3  meshOrientExtent; ///< Half-extents of the model in its craft frame.

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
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

/**  Turns a ship's crew ring, and only it.
 *
 * @param q     The vertex in the ship's frame (one unit long, nose +Z). (in,out)
 * @param n     Its normal. (in,out)
 * @param ring  Where the ring sits along the ship, half its length, the height of its axis. (in)
 * @param a     Its angle in radians. (in)
 **/
void crewRing( inout vec3 q, inout vec3 n, vec3 ring, float a )
{
    if ( ring.y <= 0.0 || abs( q.z - ring.x ) > ring.y )
        return;
    float c = cos( a ), s = sin( a );
    q.xy = vec2( c * q.x - s * ( q.y - ring.z ), s * q.x + c * ( q.y - ring.z ) + ring.z );
    n.xy = vec2( c * n.x - s * n.y, s * n.x + c * n.y );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float t = sceneTime;
    vec3  n, q, w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    q = craft( meshOrient, meshOrientCenter, meshOrientExtent, n );
    crewRing( q, n, vec3( -0.180, 0.0640, 0.0 ), 0.10 * t );
    w = q * 60.0;
    if ( viewP > 1.5 ) // from ahead, far off
    {
        eye = vec3( 120.0, 34.0, 118.0 - 0.45 * t );
        look = normalize( vec3( -0.76, -0.20, -1.0 ) );
    }
    else if ( viewP > 0.5 ) // along her hull, back to the loop
    {
        eye = vec3( 11.0, 7.0, 40.0 - 0.16 * t );
        look = normalize( vec3( -0.20, -0.09, -1.0 ) );
    }
    else // from behind: loop, ship, star
    {
        eye = vec3( -84.0 + 0.36 * t, 36.0, -168.0 );
        look = normalize( vec3( 0.40, -0.17, 1.0 ) );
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
    vPart = sky ? 0.0 : 1.0;
}
