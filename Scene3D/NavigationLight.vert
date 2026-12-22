#version 330 core
/*****************************************************************************\
 *                            NavigationLight.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of NavigationLight.frag: the camera's path and where the craft stand (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;             ///< Projection matrix.
uniform float eyeOff;            ///< Stereo eye offset (0 in mono).
uniform float sceneTime;         ///< Seconds since this activation (starts at 0).
uniform float sceneProgress;     ///< Progress through this scene's solo time, 0..1.
uniform int   meshVertexCount;   ///< Vertices of the first model.
uniform int   meshInstances;     ///< Number of instances the scene draws (the entry's instances).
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

/**  Three pseudo-random numbers 0..1 from one.
 *
 * @param n  The number. (in)
 *
 * @return
 *   The three.
 **/
vec3 dice( float n )
{
    vec3 p = fract( vec3( n ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p += dot( p, p.yzx + 33.33 );
    return fract( ( p.xxy + p.yzz ) * p.zyx );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float fit2 = 0.5 / max( max( meshOrientExtent2.x, meshOrientExtent2.y ), meshOrientExtent2.z );
    vec3  q2 = ( meshOrient2 * attrA.xyz - meshOrientCenter2 ) * fit2, n2 = meshOrient2 * attrB.xyz;
    bool  second = gl_VertexID >= meshVertexCount, here = second || gl_InstanceID == 0;
    float t = sceneTime, p = sceneProgress - 0.5, id = float( gl_InstanceID );
    vec3  n = attrB.xyz, local = attrA.xyz, w = attrA.xyz * 160.0, eye, look, up = vec3( 0.0, 1.0, 0.0 ),
          h = dice( id + 6.1 );
    if ( viewP > 1.5 ) // at the height of the gallery, a little above the beams
    {
        float a = 0.7 + 0.026 * t;
        eye = vec3( 60.0 * sin( a ), 66.0 + 5.0 * p, -60.0 * cos( a ) );
        look = normalize( vec3( 0.0, 45.0, 0.0 ) - eye );
    }
    else if ( viewP > 0.5 ) // up along the mast
    {
        float a = -0.5 - 0.022 * t;
        eye = vec3( 58.0 * sin( a ), -58.0 + 14.0 * p, -58.0 * cos( a ) );
        look = normalize( vec3( 0.0, 26.0, 0.0 ) - eye );
        up = normalize( vec3( 0.0, 1.0, 0.0 ) );
    }
    else // from some way off
    {
        float a = 0.3 + 0.020 * t;
        eye = vec3( 178.0 * sin( a ), 74.0 + 20.0 * p, -178.0 * cos( a ) ) * ( 1.0 - 0.20 * p );
        look = normalize( vec3( 0.0, 6.0, 0.0 ) - eye );
        up = normalize( vec3( 0.05, 1.0, 0.0 ) );
    }
    if ( second ) // three lanes: the ships keep them, and go on for ever
    {
        float lane = mod( id, 3.0 ), a = 0.4 + lane * 2.0943951,
              len = 40.0 * ( sizeP > 0.01 ? sizeP : 1.0 ) * ( 0.8 + 0.4 * h.x );
        vec3  ahead = vec3( sin( a ), 0.0, cos( a ) ), s = vec3( ahead.z, 0.0, -ahead.x );
        float along = mod( 900.0 * ( floor( id / 3.0 ) + 0.55 * lane + 0.3 * h.y )
                                   / max( floor( float( meshInstances ) / 3.0 ), 1.0 )
                               + 3.2 * t,
                           900.0 )
                      - 450.0;
        w = ahead * along + s * ( 92.0 + 26.0 * h.z ) + vec3( 0.0, 34.0 - 24.0 * lane, 0.0 )
            + ( s * q2.x + vec3( 0.0, 1.0, 0.0 ) * q2.y + ahead * q2.z ) * len;
        n = s * n2.x + vec3( 0.0, 1.0, 0.0 ) * n2.y + ahead * n2.z;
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
