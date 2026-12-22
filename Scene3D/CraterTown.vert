#version 330 core
/*****************************************************************************\
 *                              CraterTown.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of CraterTown.frag: the camera's path and where the craft stand (see there).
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
    float t = sceneTime, p = sceneProgress - 0.5;
    vec3  n = attrB.xyz, local = attrA.xyz * 1700.0, w = attrA.xyz * 425.0, eye, look,
          up = vec3( 0.0, 1.0, 0.0 ); // four metres to the unit
    if ( viewP > 1.5 )                // on the rim
    {
        float a = 2.62 + 0.012 * t;
        eye = vec3( 128.0 * sin( a ), 37.0 + 6.0 * p, 128.0 * cos( a ) );
        look = normalize( vec3( 18.0 * sin( 0.03 * time ), 17.0, 0.0 ) - eye );
    }
    else if ( viewP > 0.5 ) // over the roads, between the domes
    {
        float a = 0.35 - 0.020 * t;
        eye = vec3( 95.0 * sin( a ), 11.5 + 3.0 * p, 95.0 * cos( a ) );
        look = normalize( vec3( -26.0 * cos( a ), 8.0, 26.0 * sin( a ) ) - eye );
    }
    else // from above
    {
        float a = 0.8 + 0.022 * t;
        eye = vec3( 118.0 * sin( a ), 50.0 - 12.0 * p, 118.0 * cos( a ) ) * ( 1.0 - 0.18 * p );
        look = normalize( vec3( 0.0, 3.0, 0.0 ) - eye );
    }
    if ( second ) // down to the pad at (-330, 170); the file is mirrored in x
    {
        float high = 5.5 + 46.0 * exp( -0.055 * t ), a = 0.9 + 0.5 * exp( -0.05 * t ),
              len = 13.0 * ( sizeP > 0.01 ? sizeP : 1.0 );
        vec3  q = turnAbout( q2, up, a );
        w = q * len + vec3( 82.5 - 0.7 * ( high - 5.5 ), high, 42.5 + 0.4 * ( high - 5.5 ) );
        n = turnAbout( n2, up, a );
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
