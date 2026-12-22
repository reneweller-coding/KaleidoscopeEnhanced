#version 330 core
/*****************************************************************************\
 *                               CometTree.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of CometTree.frag: the camera's path and where the craft stand (see there).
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float fit2 = 0.5 / max( max( meshOrientExtent2.x, meshOrientExtent2.y ), meshOrientExtent2.z );
    vec3  q2 = ( meshOrient2 * attrA.xyz - meshOrientCenter2 ) * fit2, n2 = meshOrient2 * attrB.xyz;
    bool  second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, p = sceneProgress - 0.5;
    vec3  q = attrA.xyz, n = attrB.xyz, local = attrA.xyz, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    // The boughs give a little, the outer ones more, each in its own time; the ice stands still.
    float high = smoothstep( 0.0, 0.5, q.y ), out_ = high * ( 0.4 + 2.0 * length( q.xz ) );
    q += 0.0045 * out_
         * vec3( sin( 0.31 * time + 5.0 * q.x + 3.0 * q.y ), 0.6 * sin( 0.27 * time + 6.0 * q.z ),
                 cos( 0.29 * time + 5.0 * q.z + 2.0 * q.y ) );
    vec3 w = q * 190.0;
    if ( viewP > 1.5 ) // from the ice, up along the trunk
    {
        float a = 0.6 + 0.026 * t;
        eye = vec3( 62.0 * sin( a ), -13.0 + 12.0 * p, -62.0 * cos( a ) );
        look = normalize( vec3( 0.0, 36.0 + 8.0 * p, 0.0 ) - eye );
    }
    else if ( viewP > 0.5 ) // in the crown
    {
        float a = 2.4 - 0.026 * t;
        eye = vec3( 78.0 * sin( a ), 46.0 + 10.0 * p, -78.0 * cos( a ) );
        look = normalize( vec3( 0.0, 30.0, 0.0 ) - eye );
        look = normalize( look + 0.12 * cross( up, look ) );
    }
    else // all of it
    {
        float a = -0.7 + 0.022 * t;
        eye = vec3( 170.0 * sin( a ), 26.0 + 34.0 * p, -170.0 * cos( a ) ) * ( 1.0 - 0.22 * p );
        look = normalize( vec3( 0.0, 19.0, 0.0 ) - eye );
        up = normalize( vec3( 0.10, 1.0, 0.0 ) );
    }
    if ( second )
    {
        float a = -0.2 + 0.022 * t, len = 7.0 * ( sizeP > 0.01 ? sizeP : 1.0 );
        vec3  at = vec3( 104.0 * sin( a ), 20.0 + 5.0 * sin( 0.06 * time ), -104.0 * cos( a ) ),
              ahead = normalize( vec3( cos( a ), 0.06, sin( a ) ) );
        vec3  s = normalize( cross( up, ahead ) ), u = cross( ahead, s );
        w = at + ( s * q2.x + u * q2.y + ahead * q2.z ) * len;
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
