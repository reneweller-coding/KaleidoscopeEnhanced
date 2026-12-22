#version 330 core
/*****************************************************************************\
 *                           AbandonedStarGate.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of AbandonedStarGate.frag: the camera's path and where the craft stand (see there).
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

uniform float sizeP; ///< Size of the craft, 1 = as staged.
uniform float turnP; ///< How the wheel stands at the start, radians.

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float size = 170.0 * ( sizeP > 0.01 ? sizeP : 1.0 );
    // The wheel faces the camera: its axis lies along the way, tipped a little.
    float a = turnP + 0.010 * sceneTime, c = cos( a ), s = sin( a );
    vec3  p = attrA.xyz, n = attrB.xyz, local = attrA.xyz;
    p.xz = vec2( c * p.x + s * p.z, -s * p.x + c * p.z );
    n.xz = vec2( c * n.x + s * n.z, -s * n.x + c * n.z );
    const float ct = 0.9553365, st = 0.2955202; // 0.3 radians
    vec3        w = vec3( p.x, ct * p.z + st * p.y, st * p.z - ct * p.y ) * size;
    n = vec3( n.x, ct * n.z + st * n.y, st * n.z - ct * n.y );
    float t = sceneProgress * 140.0 + 0.30 * sceneTime;
    vec3  eye = vec3( 30.0 - 0.05 * t, -29.0 + 0.09 * t, -128.0 + t ),
          up = normalize( vec3( 0.10 * sin( 0.03 * time ), 1.0, 0.0 ) );
    vec3  look = normalize( vec3( -0.10 + 0.0004 * t, 0.07 - 0.0006 * t, 1.0 ) );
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
