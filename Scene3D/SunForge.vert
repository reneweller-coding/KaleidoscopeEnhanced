#version 330 core
/*****************************************************************************\
 *                               SunForge.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of SunForge.frag: the camera's path and where the craft stand (see there).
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
uniform int   mesh2VertexCount;  ///< First vertex of the sky shell (the second model's run ends here).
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float fit2 = 0.5 / max( max( meshOrientExtent2.x, meshOrientExtent2.y ), meshOrientExtent2.z );
    vec3  q2 = ( meshOrient2 * attrA.xyz - meshOrientCenter2 ) * fit2, n2 = meshOrient2 * attrB.xyz;
    bool  second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, p = sceneProgress - 0.5, turn = 0.010 * time;
    vec3  axis = vec3( 0.0, 0.0, 1.0 ), q = turnAbout( attrA.xyz, axis, turn ), n = turnAbout( attrB.xyz, axis, turn ),
          local = attrA.xyz * 1000.0;
    vec3  w = q * 250.0, eye, look, up = vec3( 0.0, 1.0, 0.0 ); // four metres to the unit
    if ( viewP > 1.5 )                                          // from beyond the ring, the sun behind the forge's back
    {
        float a = 2.45 - 0.020 * t;
        eye = vec3( 128.0 * sin( a ), 44.0 - 20.0 * p, 128.0 * cos( a ) );
        look = normalize( vec3( 0.0, 0.0, 0.0 ) - eye );
        up = normalize( vec3( 0.20, 1.0, 0.0 ) );
    }
    else if ( viewP > 0.5 ) // near the drop, over the rolls
    {
        float a = 0.6 + 0.032 * t;
        eye = vec3( 47.0 * sin( a ), 17.0 + 6.0 * p, 47.0 * cos( a ) );
        look = normalize( vec3( -6.0 * cos( a ), 0.0, 6.0 * sin( a ) ) - eye );
        up = normalize( vec3( 0.12, 1.0, 0.0 ) );
    }
    else // from outside
    {
        float a = -0.75 + 0.024 * t;
        eye = vec3( 172.0 * sin( a ), 48.0 + 26.0 * p, 172.0 * cos( a ) ) * ( 1.0 - 0.24 * p );
        look = normalize( -eye );
        up = normalize( vec3( -0.12, 1.0, 0.0 ) );
    }
    if ( second )
    {
        float len = 62.0 * ( sizeP > 0.01 ? sizeP : 1.0 );
        vec3  ahead = normalize( vec3( 0.86, 0.10, 0.50 ) ), s = normalize( cross( vec3( 0.0, 1.0, 0.0 ), ahead ) ),
              u = cross( ahead, s );
        w = vec3( -30.0 + 0.45 * t, -92.0 + 4.0 * p, -34.0 + 0.26 * t ) + ( s * q2.x + u * q2.y + ahead * q2.z ) * len;
        n = s * n2.x + u * n2.y + ahead * n2.z;
        local = q2;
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
    vPart = sky ? 0.0 : gl_VertexID >= meshVertexCount ? 2.0
                                                       : 1.0;
}
