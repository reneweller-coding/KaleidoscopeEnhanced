#version 330 core
/*****************************************************************************\
 *                             DownsideBase.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of DownsideBase.frag: the camera's path and where the craft stand (see there).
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
    vec3  n = attrB.xyz, local = attrA.xyz * 400.0, w = local, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    float high = smoothstep( 26.0, 70.0, w.y ); // only the crowns stir
    w += high
         * vec3( 0.55 * sin( 0.45 * time + 0.05 * w.z ), 0.20 * sin( 0.6 * time + 0.09 * w.x ),
                 0.45 * cos( 0.40 * time + 0.06 * w.x ) );
    if ( viewP > 1.5 )
    {
        eye = vec3( 58.0 - 16.0 * p, 25.0 - 5.0 * p, -74.0 + 10.0 * p );
        look = normalize( vec3( -2.0, 6.0, 34.0 ) - eye );
    }
    else if ( viewP > 0.5 )
    {
        eye = vec3( -84.0 + 8.0 * p, 4.2 + 0.8 * p, 99.0 - 9.0 * p );
        look = normalize( vec3( -30.0, 7.5, 46.0 ) - eye );
    }
    else
    {
        eye = vec3( 6.2 + 0.4 * sin( 0.10 * t ), 2.75, -49.0 + 26.0 * p + 0.10 * t );
        look = normalize( vec3( 6.0 + 7.0 * sin( 0.03 * time ), 6.6, 34.0 ) - eye );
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
