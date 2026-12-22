#version 330 core
/*****************************************************************************\
 *                             GoldenMirror.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of GoldenMirror.frag: the camera's path and where the craft stand (see there).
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
    vec3  q = attrA.xyz, n = attrB.xyz, local = attrA.xyz * 184.0, w = attrA.xyz * 184.0, eye, look,
          up = vec3( 0.0, 1.0, 0.0 );
    if ( viewP > 1.5 ) // the warm side
    {
        float a = 2.5 + 0.022 * t;
        eye = vec3( 150.0 * sin( a ), -118.0 + 22.0 * p, 150.0 * cos( a ) );
        look = normalize( vec3( 0.0, -42.0, 0.0 ) - eye );
    }
    else if ( viewP > 0.5 ) // over the mirror, from its rim towards the middle
    {
        float a = 0.5 + 0.030 * t;
        eye = vec3( 33.0 * cos( a ), 33.0 * sin( a ), 17.0 - 5.0 * p );
        look = normalize( vec3( -9.0 * cos( a ), -9.0 * sin( a ), 0.0 ) - eye );
        up = normalize( vec3( 0.35 * cos( a ), 0.35 * sin( a ), 1.0 ) );
    }
    else // before it, going round
    {
        float a = 0.62 - 0.026 * t;
        eye = vec3( 122.0 * sin( a ), 16.0 + 24.0 * p, 122.0 * cos( a ) ) * ( 1.0 - 0.22 * p );
        look = normalize( vec3( 0.0, -17.0, 0.0 ) - eye );
        up = normalize( vec3( 0.09, 1.0, 0.0 ) );
    }
    if ( second ) // a tender goes round it with somebody who polishes
    {
        float a = 1.9 - 0.045 * t, len = 15.0 * ( sizeP > 0.01 ? sizeP : 1.0 );
        vec3  at = vec3( 62.0 * cos( a ), 16.0 + 6.0 * sin( 0.05 * time ), 46.0 + 14.0 * sin( a ) );
        vec3  ahead = normalize( vec3( 62.0 * sin( a ), 0.0, -14.0 * cos( a ) ) ), s = normalize( cross( up, ahead ) ),
              u = cross( ahead, s );
        w = at + ( s * q2.x + u * q2.y + ahead * q2.z ) * len;
        n = s * n2.x + u * n2.y + ahead * n2.z;
        local = q2;
        if ( viewP > 0.5 && viewP < 1.5 )
            w = eye - look * 50.0;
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
