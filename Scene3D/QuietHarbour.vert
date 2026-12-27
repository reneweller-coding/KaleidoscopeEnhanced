#version 330 core
/*****************************************************************************\
 *                              QuietHarbour.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of QuietHarbour.frag: where the sleeping hulls lie and how the camera goes between them (see there).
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
flat out vec3 vHome;   ///< The camera's place.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    const vec3 Berth[7] = vec3[7]( vec3( -420.0, -70.0, 560.0 ), vec3( 260.0, 96.0, 820.0 ),
                                   vec3( 640.0, -190.0, 760.0 ), vec3( -260.0, -230.0, 1400.0 ),
                                   vec3( 980.0, 210.0, 1650.0 ), vec3( -1150.0, 250.0, 1750.0 ),
                                   vec3( 250.0, -60.0, 2500.0 ) );
    bool       sky = gl_VertexID >= mesh2VertexCount;
    float      t = sceneTime;
    vec3       n, q, w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    int        i = min( gl_InstanceID, 6 );
    q = craft( meshOrient, meshOrientCenter, meshOrientExtent, n );
    // They all go the same slow way round the dark sun, nose to stern.
    vec3 d = normalize( vec3( 1.0, 0.0, 0.10 + 0.05 * float( i % 3 ) ) );
    mat3 h = heading( d, up );
    w = h * q * 520.0 + Berth[i] + d * 2.2 * t;
    n = h * n;
    if ( viewP > 1.5 ) // from under the nearest keel
    {
        eye = vec3( -330.0 + 0.8 * t, -210.0, 170.0 + 2.2 * t );
        look = normalize( vec3( 0.20, 0.24, 1.0 ) );
    }
    else if ( viewP > 0.5 ) // from high over the row
    {
        eye = vec3( 420.0 - 1.6 * t, 330.0, 60.0 + 1.6 * t );
        look = normalize( vec3( -0.16, -0.24, 1.0 ) );
    }
    else // down the harbour's middle
    {
        eye = vec3( -30.0, 26.0, 2.8 * t );
        look = normalize( vec3( 0.05, 0.02, 1.0 ) );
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
    vHome = eye;
}
