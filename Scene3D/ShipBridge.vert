#version 330 core
/*****************************************************************************\
 *                              ShipBridge.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of ShipBridge.frag: the camera's path and where the craft stand (see there).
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
uniform int   meshVertexCount;  ///< Vertices of the first model.
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out float vYaw;    ///< How far the ship has swung (radians).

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    bool  second = gl_VertexID >= meshVertexCount;
    vec3  n = attrB.xyz, w = attrA.xyz * 176.0, local = attrA.xyz * 44.0; // four units are one metre
    float p = sceneProgress - 0.5, a = 0.5 * sin( 0.043 * time ), b = 0.5 * sin( 0.031 * time + 1.0 );
    vec3  eye, look, up = vec3( 0.0, 1.0, 0.0 );
    if ( viewP > 1.5 ) // along the windows
    {
        eye = vec3( 5.6 + 0.2 * a, 2.55 + 0.10 * b, -3.0 + 0.7 * p );
        look = normalize( vec3( -4.2 + 0.7 * a, 0.7, 5.6 ) - eye );
    }
    else if ( viewP > 0.5 ) // at a board, the glass above it
    {
        eye = vec3( -3.1 + 0.5 * p, 1.05 + 0.10 * b, 2.7 + 0.25 * p );
        look = normalize( vec3( -4.5 + 0.7 * a, 0.75 + 0.1 * b, 6.0 ) - eye );
    }
    else // behind the captain
    {
        eye = vec3( 2.5 - 0.7 * p, 2.05 + 0.12 * b, -4.4 + 0.9 * p );
        look = normalize( vec3( -0.8 + 0.6 * a, 0.95, 5.0 ) - eye );
    }
    eye *= 4.0;
    // Outside: everything turns about the ship, and is far: it hangs on the camera.
    float yaw = 0.17 * sin( 0.050 * sceneTime + 0.4 ) + ( viewP > 0.5 ? -0.30 : -0.06 );
    if ( second )
    {
        n = attrB.xyz;
        vec3 q = turnAbout( attrA.xyz, up, 0.02 * time );
        n = turnAbout( n, up, 0.02 * time );
        q = turnAbout( q, vec3( 1.0, 0.0, 0.0 ), 0.38 );
        n = turnAbout( n, vec3( 1.0, 0.0, 0.0 ), 0.38 );
        float far = 420.0 - 150.0 * smoothstep( 0.0, 1.0, sceneProgress ) - 0.25 * sceneTime;
        w = eye + turnAbout( vec3( 0.0, 0.10, 1.0 ) * far + q * 175.0, up, yaw );
        n = turnAbout( n, up, yaw );
        local = attrA.xyz;
    }
    vYaw = yaw;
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
    vPart = sky ? 0.0 : gl_VertexID >= meshVertexCount ? 2.0
                                                       : 1.0;
}
