#version 330 core
/*****************************************************************************\
 *                            NebulaShipyard.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of NebulaShipyard.frag: the camera's path and where the craft stand (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float time;             ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform float sceneProgress;    ///< Progress through this scene's solo time, 0..1.
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out vec3  vEye;    ///< The camera's place in the world.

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

/**  A place in the yard, given in the metres it was drawn in (its hull along z, the cranes on +y), in world units.
 *
 * @param m  The place in metres. (in)
 *
 * @return
 *   The world position; the hull lies along z.
 **/
vec3 yard( vec3 m )
{
    return m * 0.16;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool sky = gl_VertexID >= mesh2VertexCount;
    // The file has the yard standing on end (stations turn about y), mirrored in x and 1351 m to the unit.
    vec3  m = attrA.xyz * 1351.0 + vec3( -83.0, 0.0, 0.0 ); // still in the file's frame
    vec3  w = yard( vec3( m.x, -m.z + 38.0, m.y ) ), n = vec3( attrB.x, -attrB.z, attrB.y );
    vec3  local = w / 0.16;
    float t = sceneProgress * 690.0 + 0.9 * sceneTime, side = viewP > 0.5 ? -1.0 : 1.0;
    vec3  eye = yard(
        vec3( side * ( -168.0 + 14.0 * sin( 0.05 * time ) ), 34.0 + 22.0 * sin( 0.037 * time ), -590.0 + t ) );
    vec3  up = vec3( 0.0, 1.0, 0.0 );
    float yaw = side * ( 0.42 + 0.10 * sin( 0.043 * time ) );
    vec3  look = normalize( vec3( sin( yaw ), -0.05, cos( yaw ) ) );
    vEye = eye;
    if ( sky )
    {
        w = eye + attrA.xyz;
        n = vec3( 0.0 );
        local = vec3( 0.0 );
    }
    gl_Position = project( w, eye, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n; // not normalised: its length is the shade (MeshImport.cpp)
    vPos = w - eye;
    vLocal = local;
    vPart = sky ? 0.0 : 1.0;
}
