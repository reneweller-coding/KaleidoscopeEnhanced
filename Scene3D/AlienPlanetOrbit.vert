#version 330 core
/*****************************************************************************\
 *                           AlienPlanetOrbit.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of AlienPlanetOrbit.frag: the camera's path and where the craft stand (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;             ///< Projection matrix.
uniform float eyeOff;            ///< Stereo eye offset (0 in mono).
uniform float time;              ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneTime;         ///< Seconds since this activation (starts at 0).
uniform int   meshVertexCount;   ///< Vertices of the first model.
uniform int   meshInstances;     ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount;  ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient;        ///< Rotation of the model into its craft frame (nose +Z, up +Y).
uniform vec3  meshOrientExtent;  ///< Half-extents of the model in its craft frame.
uniform vec3  meshOrientCenter;  ///< Centre of the model in its craft frame.
uniform mat3  meshOrient2;       ///< Rotation of the second model into its craft frame.
uniform vec3  meshOrientExtent2; ///< Half-extents of the second model in its craft frame.
uniform vec3  meshOrientCenter2; ///< Centre of the second model in its craft frame.

uniform float sizeP; ///< Size of the craft, 1 = as staged.
uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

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
    float fit = 0.5 / max( max( meshOrientExtent.x, meshOrientExtent.y ), meshOrientExtent.z );
    vec3  q = ( meshOrient * attrA.xyz - meshOrientCenter ) * fit, n = meshOrient * attrB.xyz; // one unit long, nose +Z
    float fit2 = 0.5 / max( max( meshOrientExtent2.x, meshOrientExtent2.y ), meshOrientExtent2.z );
    vec3  q2 = ( meshOrient2 * attrA.xyz - meshOrientCenter2 ) * fit2, n2 = meshOrient2 * attrB.xyz;
    bool  second = gl_VertexID >= meshVertexCount, here = true;
    float t = sceneTime, id = float( gl_InstanceID ), size = sizeP > 0.01 ? sizeP : 1.0;
    vec3  w, local = q;
    if ( second ) // the mother ship, above and behind the file
    {
        here = gl_InstanceID == 0;
        float yaw = 0.75, c = cos( yaw ), s = sin( yaw );
        vec3  p = q2 * 58.0 * size;
        w = vec3( c * p.x + s * p.z, p.y, c * p.z - s * p.x )
            + ( viewP > 0.5 ? vec3( -14.0, 4.0, 40.0 ) : vec3( 38.0, 25.0, 92.0 ) );
        n = vec3( c * n2.x + s * n2.z, n2.y, c * n2.z - s * n2.x );
        local = q2;
    }
    else // the shuttles, one after another down the same curve
    {
        float u = 7.0 + 75.0 * id / float( meshInstances ) + 0.55 * t;
        vec3  o = viewP > 0.5 ? vec3( 8.0, 1.0, 14.0 ) : vec3( -5.0, 1.6, 4.0 );
        vec3  at = o + vec3( 0.0042 * u * u - 0.08 * u, -0.0016 * u * u - 0.02 * u, u );
        vec3  ahead = normalize( vec3( 0.0084 * u - 0.08, -0.0032 * u - 0.02, 1.0 ) );
        float bank = -0.30 + 0.10 * sin( 0.3 * t + 1.7 * id );
        vec3  side = normalize( cross( vec3( sin( bank ), cos( bank ), 0.0 ), ahead ) ), top = cross( ahead, side );
        w = at + ( side * q.x + top * q.y + ahead * q.z ) * 5.6 * size;
        n = side * n.x + top * n.y + ahead * n.z;
        local += id;
    }
    float a = 0.05 * sin( 0.033 * time );
    vec3  eye = vec3( 0.6 * sin( 0.05 * time ), 2.6 + 0.4 * sin( 0.043 * time ), -2.0 );
    vec3  look = normalize( vec3( a + ( viewP > 0.5 ? 0.02 : 0.05 ), -0.10, 1.0 ) ),
          up = normalize( vec3( -0.13, 1.0, 0.0 ) );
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
