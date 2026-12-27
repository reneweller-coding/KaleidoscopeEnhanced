#version 330 core
/*****************************************************************************\
 *                              YoungStation.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of YoungStation.frag: the unfinished wheel, the pieces on their way to it and the camera (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform int   meshVertexCount;  ///< Vertices of the first model.
uniform int   meshInstances;    ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, lamp = 0.0;
    vec3  n = attrB.xyz, q = attrA.xyz * 100.0, w = q, eye, look, up = vec3( 0.0, 1.0, 0.0 ), z = vec3( 0.0, 0.0, 1.0 );
    if ( second ) // three pieces in file, on the way to the place where the ring goes on: 155 degrees in the yard's
                  // drawing
    {
        const float Slot = 2.7053;
        w = turnAbout( q, z, -Slot )
            + vec3( -82.0 * cos( Slot ), 82.0 * sin( Slot ), -52.0 - 74.0 * float( gl_InstanceID ) + 0.34 * t );
        n = turnAbout( n, z, -Slot );
    }
    else
        w *= gl_InstanceID == 0 ? 1.0 : 0.0;
    // Wheel and pieces go round as one: to those who steer the tugs the station stands still.
    float a = 0.013 * t + ( viewP > 0.5 && viewP < 1.5 ? 0.25 : 0.0 );
    w = turnAbout( w, z, a );
    n = turnAbout( n, z, a );
    if ( viewP > 1.5 )
    {
        eye = vec3( -190.0 + 0.35 * t, 96.0, -250.0 );
        look = normalize( vec3( 0.52, -0.30, 1.0 ) );
    }
    else if ( viewP > 0.5 )
    {
        eye = vec3( 128.0, 12.0 + 0.16 * t, -96.0 );
        look = normalize( vec3( -0.42, 0.16, 1.0 ) );
    }
    else
    {
        eye = vec3( 118.0 - 0.10 * t, 66.0, -262.0 + 0.30 * t );
        look = normalize( vec3( -0.40, -0.13, 1.0 ) );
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
    vLocal = q;
    vWorld = w;
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
