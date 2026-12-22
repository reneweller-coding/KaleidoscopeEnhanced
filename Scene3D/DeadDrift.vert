#version 330 core
/*****************************************************************************\
 *                               DeadDrift.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of DeadDrift.frag: the camera's path and where the craft stand (see there).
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

/**  Where the searchers are.
 *
 * @param i  Which. (in)
 *
 * @return
 *   Its place.
 **/
vec3 craft( int i )
{
    float k = float( i ), a = 0.9 + 2.25 * k + ( i == 1 ? -0.018 : 0.021 ) * sceneTime;
    return vec3( ( 104.0 + 10.0 * k ) * sin( a ), 38.0 - 34.0 * k + 5.0 * sin( 0.05 * time + k ),
                 ( 128.0 - 8.0 * k ) * cos( a ) );
}

/**  Where its light points.
 *
 * @param i  Which. (in)
 *
 * @return
 *   A place on the hull, moving slowly along it.
 **/
vec3 aim( int i )
{
    float k = float( i ), t = sceneTime;
    return vec3( 8.0 * sin( 0.13 * t + k ), 6.0 * sin( 0.10 * t + 2.0 * k ), ( i == 1 ? -38.0 : i == 0 ? 44.0
                                                                                                       : 0.0 )
                                                                                 + 48.0 * sin( 0.075 * t + 2.1 * k ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float fit2 = 0.5 / max( max( meshOrientExtent2.x, meshOrientExtent2.y ), meshOrientExtent2.z );
    vec3  q2 = ( meshOrient2 * attrA.xyz - meshOrientCenter2 ) * fit2, n2 = meshOrient2 * attrB.xyz;
    bool  second = gl_VertexID >= meshVertexCount, here = second ? gl_InstanceID < meshInstances : gl_InstanceID == 0;
    float t = sceneTime, p = sceneProgress - 0.5, roll = 0.35 + 0.014 * t;
    vec3  axis = vec3( 0.0, 0.0, 1.0 ), local = attrA.xyz, n = turnAbout( attrB.xyz, axis, roll ),
          w = turnAbout( attrA.xyz * 245.0, axis, roll ), eye, look, up = vec3( 0.0, 1.0, 0.0 );
    if ( viewP > 1.5 ) // behind a searcher
    {
        vec3 o = craft( 0 ), f = normalize( aim( 0 ) - o );
        eye = o - f * 34.0 + vec3( 0.0, 11.0, 0.0 ) + 6.0 * normalize( cross( up, f ) );
        look = normalize( vec3( 0.0, 0.0, 12.0 ) - eye );
    }
    else if ( viewP > 0.5 ) // near, over its back
    {
        eye = vec3( -66.0 + 14.0 * p, 44.0 - 8.0 * p, 66.0 - 74.0 * p );
        look = normalize( vec3( -4.0, 6.0, -24.0 - 40.0 * p ) - eye );
        up = normalize( vec3( 0.18, 1.0, 0.0 ) );
    }
    else
    {
        float a = -1.05 + 0.22 * p + 0.0022 * t;
        eye = vec3( 172.0 * sin( a ), 44.0 - 16.0 * p, 172.0 * cos( a ) ) * ( 1.0 - 0.16 * p );
        look = normalize( vec3( 0.0, -2.0, 6.0 ) - eye );
        up = normalize( vec3( -0.14, 1.0, 0.0 ) );
    }
    if ( second )
    {
        vec3 o = craft( gl_InstanceID ), f = normalize( aim( gl_InstanceID ) - o ),
             s = normalize( cross( up.y > 0.5 ? vec3( 0.0, 1.0, 0.0 ) : up, f ) ), u = cross( f, s );
        w = o + ( s * q2.x + u * q2.y + f * q2.z ) * 15.0;
        n = s * n2.x + u * n2.y + f * n2.z;
        local = q2;
    }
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
