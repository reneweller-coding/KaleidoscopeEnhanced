#version 330 core
/*****************************************************************************\
 *                              StillSphere.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of StillSphere.frag: the ships that keep watch, on two rounds about the sphere, and the camera's path.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform int   meshInstances;    ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient;       ///< Rotation of the model into its craft frame (nose +Z, up +Y).
uniform vec3  meshOrientCenter; ///< Centre of the model in its craft frame.
uniform vec3  meshOrientExtent; ///< Half-extents of the model in its craft frame.

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2      vUV;     ///< Material texture coordinate.
out vec3      vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3      vPos;    ///< Position relative to the camera, along the world's axes.
out vec3      vLocal;  ///< Position in the model's own frame.
out float     vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out float     vLamp;   ///< Factor for the piece's own lamps.
flat out vec3 vEye;    ///< The camera's place, the sphere's middle the origin.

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

/**  Takes a vertex of a model into its craft's own frame: one unit long, nose +Z, top +Y, its middle at the origin.
 *
 * @param o  Rotation of the file into that frame. (in)
 * @param c  Centre of the box there. (in)
 * @param e  Half its size. (in)
 * @param n  The normal, turned with it; its length stays the shade. (out)
 *
 * @return
 *   The place.
 **/
vec3 craft( mat3 o, vec3 c, vec3 e, out vec3 n )
{
    n = o * attrB.xyz;
    return ( o * attrA.xyz - c ) * ( 0.5 / max( max( e.x, e.y ), e.z ) );
}

/**  The frame of a craft that heads somewhere.
 *
 * @param d   Where its nose points (unit). (in)
 * @param up  Which way its top points, roughly. (in)
 *
 * @return
 *   Its right, its top and its nose as the columns of a matrix.
 **/
mat3 heading( vec3 d, vec3 up )
{
    vec3 x = normalize( cross( up, d ) );
    return mat3( x, cross( d, x ), d );
}

const float Radius = 60.0; ///< The sphere's, tens of metres.

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float t = sceneTime, a, r, len = 30.0;
    vec3  n, q, w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    int   i = gl_InstanceID, ring = i % 2;
    vec3  axis = ring == 0 ? normalize( vec3( 0.16, 1.0, 0.10 ) ) : normalize( vec3( -0.34, 1.0, -0.22 ) );
    vec3  X = normalize( cross( axis, vec3( 0.0, 0.0, 1.0 ) ) ), Y = cross( axis, X );
    float n2 = 0.5 * float( meshInstances ), way = ring == 0 ? 1.0 : -1.0;
    a = 6.2831853 * float( i / 2 ) / n2 + way * ( ring == 0 ? 0.021 : 0.015 ) * t;
    r = ring == 0 ? 104.0 : 148.0;
    vec3 out_ = cos( a ) * X + sin( a ) * Y, along = ( cos( a ) * Y - sin( a ) * X ) * way;
    q = craft( meshOrient, meshOrientCenter, meshOrientExtent, n );
    mat3 h = heading( along, normalize( axis * 0.8 + out_ * 0.6 ) );
    w = h * q * len + out_ * r;
    n = h * n;
    if ( viewP > 1.5 ) // with one of the ships on its round
    {
        float b = 0.6 + 0.021 * t;
        vec3  A = normalize( vec3( 0.16, 1.0, 0.10 ) ), U = normalize( cross( A, vec3( 0.0, 0.0, 1.0 ) ) ),
              V = cross( A, U );
        eye = ( cos( b ) * U + sin( b ) * V ) * 142.0 + A * 13.0;
        look = normalize( -( cos( b + 0.38 ) * U + sin( b + 0.38 ) * V ) * 0.2 * 142.0
                          + ( cos( b ) * V - sin( b ) * U ) * 62.0 - ( cos( b ) * U + sin( b ) * V ) * 72.0 );
        up = A;
    }
    else if ( viewP > 0.5 ) // from below
    {
        eye = vec3( 30.0 - 0.35 * t, -92.0, -178.0 );
        look = normalize( vec3( -0.06, 0.47, 1.0 ) );
    }
    else
    {
        eye = vec3( -46.0 + 0.45 * t, 26.0, -224.0 );
        look = normalize( vec3( 0.10, -0.10, 1.0 ) );
    }
    if ( sky )
    {
        w = eye + attrA.xyz * ( gl_InstanceID == 0 ? 1.0 : 0.0 ); // one sky for all the instances
        n = q = vec3( 0.0 );
    }
    gl_Position = project( w, eye, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n; // not normalised: its length is the shade (MeshImport.cpp)
    vPos = w - eye;
    vLocal = q;
    vLamp = float( i );
    vPart = sky ? 0.0 : 1.0;
    vEye = eye;
}
