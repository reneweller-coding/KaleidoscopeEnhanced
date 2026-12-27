#version 330 core
/*****************************************************************************\
 *                              RimPassing.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of RimPassing.frag: the camera's path and where everything stands (see there).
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
uniform mat3  meshOrient2;       ///< Rotation of the second model into its craft frame.
uniform vec3  meshOrientCenter2; ///< Centre of the second model in its craft frame.
uniform vec3  meshOrientExtent2; ///< Half-extents of the second model in its craft frame.

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out float vRound;  ///< How far round the station a place lies, radians in the station's own frame.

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

const float Rim = 150.0;   ///< The rim's radius, tens of metres (Tools/shipyard/yonder.py, dock_rim).
const float Free = 0.6545; ///< The angle of the berth where the second model lies, radians.

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, sixth = 1.0471976 * float( gl_InstanceID );
    vec3  n, q, w, eye, look, up = vec3( 1.0, 0.0, 0.0 ); // out is up: the belt is the ground, the ships stand on it
    if ( viewP > 1.5 )                                    // beside the flank, the hub overhead
    {
        eye = vec3( Rim - 7.0, 0.0, -66.0 + 0.03 * t );
        look = normalize( vec3( -0.30, 1.0, 0.36 ) );
        up = vec3( -1.0, 0.0, 0.0 );
    }
    else if ( viewP > 0.5 ) // under the docks, the ships hang down like lamps
    {
        eye = vec3( Rim + 88.0, 0.0, -42.0 + 0.04 * t );
        look = normalize( vec3( -0.70, 1.0, 0.24 ) );
        up = vec3( -1.0, 0.0, 0.0 );
    }
    else
    {
        eye = vec3( Rim + 32.0, 0.0, -58.0 - 0.04 * t );
        look = normalize( vec3( -0.10, 1.0, 0.50 ) );
    }
    if ( second )
    {
        q = craft( meshOrient2, meshOrientCenter2, meshOrientExtent2, n );
        vec3 o = vec3( -cos( Free ), sin( Free ), 0.0 );
        mat3 h = heading( -o, vec3( 0.0, 0.0, 1.0 ) );
        w = h * q * 62.0 + o * ( Rim + 4.0 + 31.0 );
        n = h * n;
        vRound = Free + sixth;
    }
    else
    {
        w = attrA.xyz * Rim;
        n = attrB.xyz;
        q = w;
        vRound = atan( w.y, -w.x ) + sixth;
    }
    float a = -sixth - 0.020 * t; // the file is mirrored: its angles run the other way round
    float c = cos( a ), s = sin( a );
    w.xy = vec2( c * w.x - s * w.y, s * w.x + c * w.y );
    n.xy = vec2( c * n.x - s * n.y, s * n.x + c * n.y );
    if ( sky )
    {
        w = eye + attrA.xyz * ( gl_InstanceID == 0 ? 1.0 : 0.0 ); // one sky for all the instances
        n = q = vec3( 0.0 );
        vRound = 0.0;
    }
    gl_Position = project( w, eye, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n; // not normalised: its length is the shade (MeshImport.cpp)
    vPos = w - eye;
    vLocal = q;
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
