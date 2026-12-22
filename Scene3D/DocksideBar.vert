#version 330 core
/*****************************************************************************\
 *                              DocksideBar.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of DocksideBar.frag: the camera's path and where the craft stand (see there).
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float t = sceneTime, p = sceneProgress - 0.5;
    vec3  n = attrB.xyz, local = attrA.xyz * 26.0, w = local, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    vec2  fan = vec2( -0.5, w.z > 0.0 ? 4.2 : -4.2 ); // the blades turn, slowly and evenly
    if ( w.y > 2.76 && w.y < 2.905 && length( w.xz - fan ) < 1.25 )
    {
        float a = 1.1 * time * ( w.z > 0.0 ? 1.0 : 0.83 ), c = cos( a ), s = sin( a );
        w.xz = fan + mat2( c, s, -s, c ) * ( w.xz - fan );
        n.xz = mat2( c, s, -s, c ) * n.xz;
    }
    if ( viewP > 1.5 )
    {
        eye = vec3( -1.25 + 0.10 * sin( 0.11 * t ), 1.52, 5.2 - 7.0 * p - 0.02 * t );
        look = normalize( vec3( 2.6, 1.32, eye.z - 3.6 + 1.2 * sin( 0.05 * time ) ) - eye );
    }
    else if ( viewP > 0.5 )
    {
        eye = vec3( 2.42, 1.66, -4.6 + 7.0 * p + 0.02 * t );
        look = normalize( vec3( -1.6, 1.22, eye.z + 3.8 + 1.2 * sin( 0.05 * time ) ) - eye );
    }
    else
    {
        eye = vec3( -0.52 + 0.10 * sin( 0.10 * t ), 1.70, -6.6 + 6.0 * p + 0.03 * t );
        look = normalize( vec3( 0.55 + 0.7 * sin( 0.045 * time ), 1.36, eye.z + 6.0 ) - eye );
    }
    vEye = eye;
    if ( sky )
    {
        w = eye + attrA.xyz;
        ;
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
