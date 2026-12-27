#version 330 core
/*****************************************************************************\
 *                              OpenHouse.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of OpenHouse.frag: a piece of a great hull with a round door in it, and the door's leaves.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform float sceneProgress;    ///< Progress through this scene's solo time, 0..1.
uniform int   meshVertexCount;  ///< Vertices of the first model.
uniform int   meshInstances;    ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2       vUV;     ///< Material texture coordinate.
out vec3       vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3       vPos;    ///< Position relative to the camera, along the world's axes.
out vec3       vWorld;  ///< Position in the scene, tens of metres.
out float      vPart;   ///< 0 the sky, 1 the first model, 2 the second.
flat out float vOpen;   ///< How far the door is open, 0..1.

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

const int   Leaves = 12; ///< The door's leaves (Tools/shipyard/reaches.py).
const float Hole = 30.0; ///< Radius of the opening, tens of metres.
const float Sill = -8.0; ///< How deep behind the skin the leaves lie.

/**  How far the door is open.
 *
 * @return
 *   0 shut, 1 open.
 **/
float open_()
{
    float x = clamp( ( sceneProgress - 0.05 ) / 0.80, 0.0, 1.0 );
    return x * x * ( 3.0 - 2.0 * x );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, i = float( gl_InstanceID ), o = open_();
    vec3  n = attrB.xyz, q = attrA.xyz, w, eye, look, up = vec3( 0.0, 1.0, 0.0 ), axis = vec3( 0.0, 0.0, 1.0 );
    if ( second )
    {
        // Every leaf draws back into the wall and turns a little as it goes.
        float a = 6.2831853 / float( Leaves ) * i - 0.55 * o;
        q = attrA.xyz * 70.0;
        q.x -= 33.0 * o;
        w = turnAbout( q, axis, a ) + vec3( 0.0, 0.0, Sill );
        n = turnAbout( n, axis, a );
    }
    else
        w = q * 160.0 + vec3( 0.0, gl_InstanceID == 0 ? 0.0 : -1e5, 0.0 );
    if ( viewP > 1.5 ) // from within
    {
        eye = vec3( -7.0, -8.0, -39.0 + 0.10 * t );
        look = normalize( vec3( 0.16, 0.18, 1.0 ) );
    }
    else if ( viewP > 0.5 ) // low over the skin
    {
        eye = vec3( -66.0 + 0.30 * t, -26.0, 17.0 );
        look = normalize( vec3( 1.0, 0.36, -0.30 ) );
    }
    else // from before it
    {
        eye = vec3( -52.0, 30.0, 92.0 - 0.32 * t );
        look = normalize( vec3( 0.54, -0.30, -1.0 ) );
    }
    vOpen = o;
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
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
