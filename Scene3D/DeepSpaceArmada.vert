#version 330 core
/*****************************************************************************\
 *                            DeepSpaceArmada.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of DeepSpaceArmada.frag: the camera's path and where the craft stand (see there).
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
    bool  second = gl_VertexID >= meshVertexCount, mine = second == ( ( gl_InstanceID & 1 ) == 1 );
    if ( second )
    {
        q = q2;
        n = n2;
    }
    // Spread by two steps found by trial: over a minute no two come nearer than two ships' widths.
    float i = float( gl_InstanceID ), k = ( i + 0.5 ) / max( float( meshInstances ), 1.0 );
    vec2  f = fract( vec2( 0.2704 + i * 0.8940, 0.3822 + i * 0.4011 ) ) * 2.0 - 1.0;
    float h = fract( i * 0.3819660113 );
    float z = 21.0 + 215.0 * pow( k, 1.15 );
    float len = 20.0 * ( sizeP > 0.01 ? sizeP : 1.0 ) * ( 0.70 + 0.65 * h );
    vec3  local = q, at = vec3( f.x * ( 1.25 * z + 14.0 ), f.y * 0.44 * z, z );
    float yaw = 1.02;
    at += vec3( sin( yaw ), 0.0, cos( yaw ) ) * ( ( sceneTime - 20.0 ) * ( 0.75 + 0.45 * h ) );
    float c = cos( yaw ), s = sin( yaw ), roll = 0.60 * ( h - 0.5 ), cr = cos( roll ), sr = sin( roll );
    vec3  p = vec3( cr * q.x - sr * q.y, sr * q.x + cr * q.y, q.z ),
          m = vec3( cr * n.x - sr * n.y, sr * n.x + cr * n.y, n.z );
    vec3  w = vec3( c * p.x + s * p.z, p.y, -s * p.x + c * p.z ) * len + at;
    n = vec3( c * m.x + s * m.z, m.y, -s * m.x + c * m.z );
    if ( !mine )
        w = vec3( 0.0, 0.0, -50.0 ); // the other kind of this pair: nowhere
    vec3  eye = vec3( 0.0 ), up = vec3( 0.0, 1.0, 0.0 );
    float turn = 0.10 * sin( 0.04 * time );
    vec3  look = vec3( sin( turn ), 0.0, cos( turn ) );
    if ( sky )
    {
        w = eye + attrA.xyz;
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
