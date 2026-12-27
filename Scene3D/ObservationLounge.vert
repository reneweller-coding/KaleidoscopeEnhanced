#version 330 core
/*****************************************************************************\
 *                           ObservationLounge.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of ObservationLounge.frag: the camera's path and where the craft stand (see there).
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

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out float vGlass;  ///< Where the glass lies as seen from the camera's place, radians to the right of +z.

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
    vec3  n = attrB.xyz, w = attrA.xyz * 176.0, local = attrA.xyz * 44.0; // four units are one metre
    float p = sceneProgress - 0.5 + 0.002 * sceneTime, a = 0.5 * sin( 0.039 * time ),
          b = 0.5 * sin( 0.029 * time + 1.0 );
    vec3  eye, look, up = vec3( 0.0, 1.0, 0.0 );
    if ( viewP > 1.5 ) // from the bar, the room before the glass
    {
        eye = vec3( 5.0 - 1.6 * p, 2.15 + 0.1 * b, -5.6 );
        look = normalize( vec3( -2.0 + 0.8 * a, 1.75, 6.0 ) - eye );
    }
    else if ( viewP > 0.5 ) // along the glass
    {
        eye = vec3( -8.2 + 1.8 * p, 2.1 + 0.1 * b, -1.6 );
        look = normalize( vec3( 5.0, 1.95, 5.6 + 0.6 * a ) - eye );
    }
    else // in the middle, before the sofas
    {
        eye = vec3( 0.8 * a, 2.1 + 0.12 * b, -4.9 + 1.7 * p );
        look = normalize( vec3( 0.9 * a, 2.15, 7.0 ) - eye );
    }
    eye *= 4.0;
    // where from this place the glass lies: what is outside has to pass there
    float glass = viewP > 1.5 ? -0.46 : viewP > 0.5 ? 0.82
                                                    : 0.0;
    vGlass = glass;
    if ( second ) // a ship that passes outside, bow first, on a straight line and at one speed; far, it hangs on the
                  // camera
    {
        float yaw = 1.15;
        vec3  course = vec3( sin( yaw ), 0.0, cos( yaw ) ); // where her bow (+z) points
        n = turnAbout( n2, vec3( 0.0, 1.0, 0.0 ), yaw + glass );
        w = eye
            + turnAbout( turnAbout( q2, vec3( 0.0, 1.0, 0.0 ), yaw ) * 150.0 + vec3( 0.0, 42.0, 330.0 )
                             + course * ( 3.2 * sceneTime - 130.0 ),
                         vec3( 0.0, 1.0, 0.0 ), glass );
        local = q2;
    }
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
