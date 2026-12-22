#version 330 core
/*****************************************************************************\
 *                           MothballedStation.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of MothballedStation.frag: the camera's path and where the craft stand (see there).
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
out vec3  vShip;   ///< The ship's searchlight in the world.
out vec3  vBeam;   ///< The way it points (unit).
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

const float Dock = 2.40; ///< Where on the rim the ship puts in: radians round the axis from +x towards +z.

/**  How far the station has turned since it woke.
 *
 * @param p  The scene's progress. (in)
 *
 * @return
 *   The angle in radians: at rest until most of it is lit, then swinging round into its slow drift (added by the
 *   caller).
 **/
float turning( float p )
{
    float u = max( p - 0.76, 0.0 ) / 0.24;
    return 0.26 * u * u * ( 3.0 - 2.0 * u );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float fit2 = 0.5 / max( max( meshOrientExtent2.x, meshOrientExtent2.y ), meshOrientExtent2.z );
    vec3  q2 = ( meshOrient2 * attrA.xyz - meshOrientCenter2 ) * fit2, n2 = meshOrient2 * attrB.xyz;
    bool  second = gl_VertexID >= meshVertexCount;
    float size = 104.0 * ( sizeP > 0.01 ? sizeP : 1.0 );
    vec3  out_ = vec3( cos( Dock ), 0.0, sin( Dock ) );
    float turn = turning( sceneProgress ) + 0.012 * sceneTime * smoothstep( 0.76, 1.0, sceneProgress );
    // The approach: in along the berth's own line, slowing all the way.
    float u = clamp( sceneProgress / 0.44, 0.0, 1.0 ), far = pow( 1.0 - u, 3.0 );
    vec3  ship = out_ * ( 0.44 * size + 6.0 + 84.0 * far ) + vec3( 0.0, 15.0 * far * ( 1.0 - 0.4 * far ), 0.0 );
    ship = turnAbout( ship, vec3( 0.0, 1.0, 0.0 ), -turn );
    vec3 in_ = turnAbout( -normalize( out_ * ( 84.0 * 3.0 )
                                      + vec3( 0.0, 15.0 * ( 1.0 - 0.8 * far ), 0.0 ) * smoothstep( 0.0, 0.2, far ) ),
                          vec3( 0.0, 1.0, 0.0 ), -turn );
    vec3 w, n, local;
    if ( second )
    {
        vec3 side = normalize( cross( vec3( 0.0, 1.0, 0.0 ), in_ ) ), top = cross( in_, side );
        w = ship + ( side * q2.x + top * q2.y + in_ * q2.z ) * 11.0;
        n = side * n2.x + top * n2.y + in_ * n2.z;
        local = q2;
    }
    else
    {
        w = turnAbout( attrA.xyz, vec3( 0.0, 1.0, 0.0 ), -turn ) * size;
        n = turnAbout( attrB.xyz, vec3( 0.0, 1.0, 0.0 ), -turn );
        local = attrA.xyz;
    }
    vShip = ship + in_ * 5.0;
    vBeam = in_;
    float o = 0.010 * sceneTime;
    vec3  eye = viewP > 0.5 ? vec3( -58.0 + 30.0 * o, -17.0, 62.0 ) : vec3( -47.0 + 40.0 * o, 31.0 - 18.0 * o, 74.0 );
    vec3  up = normalize( vec3( viewP > 0.5 ? 0.12 : -0.08, 1.0, 0.0 ) );
    vec3 look = normalize( vec3( -10.0 + 14.0 * smoothstep( 0.30, 0.80, sceneProgress ), viewP > 0.5 ? 3.0 : -4.0, 8.0 )
                           - eye );
    vEye = eye;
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
