#version 330 core
/*****************************************************************************\
 *                              GeyserGate.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of GeyserGate.frag: the camera's path and where the ships stand (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;             ///< Projection matrix.
uniform float eyeOff;            ///< Stereo eye offset (0 in mono).
uniform float time;              ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneTime;         ///< Seconds since this activation (starts at 0).
uniform int   meshVertexCount;   ///< Vertices of the first model.
uniform int   mesh2VertexCount;  ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient;        ///< Rotation of the model into its craft frame (nose +Z, up +Y).
uniform vec3  meshOrientCenter;  ///< Centre of the model in its craft frame.
uniform vec3  meshOrientExtent;  ///< Half-extents of the model in its craft frame.
uniform mat3  meshOrient2;       ///< Rotation of the second model into its craft frame.
uniform vec3  meshOrientCenter2; ///< Centre of the second model in its craft frame.
uniform vec3  meshOrientExtent2; ///< Half-extents of the second model in its craft frame.

uniform float viewP;  ///< Which of the scene's camera places (see the file description of the .frag).
uniform float ringZP; ///< Where the crew ring sits along the ship (-0.5 stern .. 0.5 bow).
uniform float ringWP; ///< Half the length of what turns with it (0: no ring turns).
uniform float axisP;  ///< Height of the ring's axis over the middle of the ship's box, ship lengths.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime;
    vec3  n, q, w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    // Everything flies on over the ground along z: the camera a little slower than the ships.
    vec3 ship, mate;
    if ( viewP > 1.5 ) // the ships come out of the fountains towards us
    {
        eye = vec3( 0.0, 27.0, 1.3 * t );
        look = normalize( vec3( -0.10, 0.05, 1.0 ) );
        ship = vec3( -40.0, 41.0, 196.0 - 0.9 * t );
        mate = vec3( 58.0, 60.0, 330.0 - 0.9 * t );
    }
    else if ( viewP > 0.5 ) // over the leading ship's shoulder
    {
        eye = vec3( 0.0, 46.0, 2.6 * t );
        look = normalize( vec3( 0.13, -0.08, 1.0 ) );
        ship = vec3( 27.0, 31.0, 72.0 + 3.0 * t );
        mate = vec3( -46.0, 47.0, 210.0 + 2.9 * t );
    }
    else
    {
        eye = vec3( 0.0, 20.0, 2.4 * t );
        look = normalize( vec3( -0.07, 0.07, 1.0 ) );
        ship = vec3( -41.0, 42.0, 118.0 + 2.9 * t );
        mate = vec3( 74.0, 60.0, 260.0 + 2.8 * t );
    }
    float way = viewP > 1.5 ? -1.0 : 1.0;
    if ( second )
    {
        q = craft( meshOrient2, meshOrientCenter2, meshOrientExtent2, n );
        mat3 h = heading( normalize( vec3( -0.10, 0.02, way ) ), up );
        w = h * q * 52.0 + mate;
        n = h * n;
    }
    else
    {
        q = craft( meshOrient, meshOrientCenter, meshOrientExtent, n );
        crewRing( q, n, vec3( ringZP, ringWP, axisP ), 0.29 * time );
        mat3 h = heading( normalize( vec3( 0.12, 0.03, way ) ), up );
        w = h * q * 60.0 + ship;
        n = h * n;
    }
    if ( sky )
    {
        w = eye + attrA.xyz;
        n = q = vec3( 0.0 );
    }
    gl_Position = project( w, eye, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n; // not normalised: its length is the shade (MeshImport.cpp)
    vPos = w - eye;
    vLocal = q;
    vWorld = w;
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
