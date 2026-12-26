#version 330 core
/*****************************************************************************\
 *                               RainPort.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of RainPort.frag: the camera's path and where the craft stand (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;             ///< Projection matrix.
uniform float eyeOff;            ///< Stereo eye offset (0 in mono).
uniform float time;              ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneTime;         ///< Seconds since this activation (starts at 0).
uniform float sceneProgress;     ///< Progress through this scene's solo time, 0..1.
uniform int   meshVertexCount;   ///< Vertices of the first model.
uniform int   meshInstances;     ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount;  ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient2;       ///< Rotation of the second model into its craft frame.
uniform vec3  meshOrientExtent2; ///< Half-extents of the second model in its craft frame.
uniform vec3  meshOrientCenter2; ///< Centre of the second model in its craft frame.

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

/**  Where a ship of the field is now.
 *
 * @param i  Which: 0 stands, 1 comes down, 2 goes up, others pass far out. (in)
 *
 * @return
 *   Its place in metres over the field.
 **/
vec3 ship( int i )
{
    float t = sceneTime;
    if ( i == 0 )
        return vec3( 95.0, 12.0, 60.0 );
    if ( i == 1 )
        return vec3( -40.0, 12.0 + 150.0 * exp( -t / 42.0 ), 150.0 + 90.0 * exp( -t / 38.0 ) );
    if ( i == 2 )
        return vec3( -165.0 - 0.0040 * t * t, 13.0 + 0.40 * t + 0.0085 * t * t, 20.0 + 0.0062 * t * t );
    float k = float( i );
    return vec3( 420.0 - 190.0 * ( k - 3.0 ) - ( 7.0 + 2.0 * k ) * t, 170.0 + 55.0 * k, 560.0 + 80.0 * k );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float fit2 = 0.5 / max( max( meshOrientExtent2.x, meshOrientExtent2.y ), meshOrientExtent2.z );
    vec3  q2 = ( meshOrient2 * attrA.xyz - meshOrientCenter2 ) * fit2, n2 = meshOrient2 * attrB.xyz;
    bool  second = gl_VertexID >= meshVertexCount, here = gl_InstanceID < meshInstances;
    vec3  n, w, local, up = vec3( 0.0, 1.0, 0.0 );
    if ( second )
    {
        float yaw = gl_InstanceID == 0 ? -2.5 : gl_InstanceID == 1 ? -3.0
                                            : gl_InstanceID == 2   ? -0.7
                                                                   : -1.45;
        float nose = gl_InstanceID == 2   ? -0.10 - 0.18 * smoothstep( 0.0, 70.0, sceneTime )
                     : gl_InstanceID == 1 ? -0.10 * exp( -sceneTime / 42.0 )
                                          : 0.0;
        vec3  q = turnAbout( turnAbout( q2, vec3( 1.0, 0.0, 0.0 ), nose ), up, yaw );
        n = turnAbout( turnAbout( n2, vec3( 1.0, 0.0, 0.0 ), nose ), up, yaw );
        w = ( q * 74.0 + ship( gl_InstanceID ) ) * 0.2; // five metres are one unit
        local = q2 + float( gl_InstanceID );
    }
    else
    {
        here = gl_InstanceID == 0;
        n = attrB.xyz;
        w = attrA.xyz * 200.0;
        local = attrA.xyz * 1000.0;
    }
    float p = sceneProgress - 0.5 + 0.0008 * sceneTime, a = sin( 0.041 * time );
    vec3  eye, look;
    if ( viewP > 1.5 )
    {
        eye = vec3( -205.0 + 26.0 * p, 58.0, -165.0 );
        look = normalize( vec3( 26.0 + 8.0 * a, 16.0, 130.0 ) - eye );
    }
    else if ( viewP > 0.5 )
    {
        eye = vec3( 148.0 - 26.0 * p, 9.0, -44.0 );
        look = normalize( vec3( 62.0 + 8.0 * a, 19.0, 90.0 ) - eye );
    }
    else
    {
        eye = vec3( 40.0 - 44.0 * p, 10.0, -118.0 );
        look = normalize( vec3( -18.0 + 10.0 * a, 27.0, 120.0 ) - eye );
    }
    eye *= 0.2;
    vEye = eye;
    if ( !here )
        w = eye - look * 50.0;
    if ( sky )
    {
        w = eye + attrA.xyz * ( gl_InstanceID == 0 ? 1.0 : 0.0 ); // one sky for all the instances;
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
