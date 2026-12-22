#version 330 core
/*****************************************************************************\
 *                             CylinderWorld.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of CylinderWorld.frag: the camera's path and where the craft stand (see there).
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
uniform float dirP;  ///< Which way it goes: 1 or -1.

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

/**  How far a strip's river runs from the strip's middle (river() in Tools/shipyard/places.py).
 *
 * @param z  Metres along the cylinder. (in)
 * @param k  Which strip, 0..2. (in)
 *
 * @return
 *   The angle, radians.
 **/
float river( float z, float k )
{
    return 0.17 * sin( z / 900.0 + 1.7 * k ) + 0.07 * sin( z / 370.0 + 2.9 * k );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float go = dirP >= 0.0 ? 1.0 : -1.0, z = go * ( -300.0 + 330.0 * sceneProgress + 0.55 * sceneTime ); // tens of
                                                                                                         // metres
    vec3 n = attrB.xyz, local = attrA.xyz, w = attrA.xyz * 960.0, eye, look, up;
    if ( viewP > 1.5 ) // along the river, round its bends, under no bridge
    {
        float a = river( z * 10.0, 0.0 ), b = river( z * 10.0 + go * 420.0, 0.0 );
        vec3  o = vec3( -sin( a ), -cos( a ), 0.0 ), f = vec3( -sin( b ), -cos( b ), 0.0 ); // outwards: the ground; the
                                                                                            // files are mirrored in x
        eye = o * 153.4 + vec3( 0.0, 0.0, z );
        look = normalize( f * 151.0 + vec3( 0.0, 0.0, z + go * 42.0 ) - eye + vec3( 0.0, 2.2, 0.0 ) );
        up = normalize( vec3( 0.35 * sin( a ), 1.0, 0.0 ) );
    }
    else if ( viewP > 0.5 ) // high up, near the thread
    {
        float a = 0.6 + 0.012 * sceneTime;
        eye = vec3( 44.0 * sin( a ), 44.0 * cos( a ), z );
        look = normalize( vec3( -0.32 * sin( a ), -0.32 * cos( a ), go ) );
        up = normalize( vec3( sin( a ), cos( a ), 0.0 ) );
    }
    else // over the hills
    {
        float a = 0.10 * sin( 0.035 * time );
        eye = vec3( 118.0 * sin( a ), -118.0 * cos( a ), z );
        look = normalize( vec3( 0.16 * sin( 0.041 * time ), 0.03, go ) );
        up = normalize( vec3( -0.7 * sin( a ), 1.0, 0.0 ) );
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
